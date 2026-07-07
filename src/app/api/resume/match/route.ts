import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { extractResumeText } from "@/lib/extract";
import { matchResume, parseCategory } from "@/lib/ai";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { storeResumeFile } from "@/lib/resume-storage";
import { analyzeProjectGap } from "@/lib/project-gap";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = await ensureAppUser();

  const form = await req.formData();
  const file = form.get("resume");
  const jdText = String(form.get("jd") ?? "").trim();
  const category = parseCategory(form.get("category"));

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach your resume." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 400 });
  }
  if (jdText.length < 30 || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json(
      { error: "Paste a fuller job description (at least a few lines)." },
      { status: 400 },
    );
  }

  let resumeText: string;
  try {
    resumeText = await extractResumeText(file);
  } catch {
    return NextResponse.json(
      { error: "Couldn't read that file. Upload a text-based PDF or DOCX." },
      { status: 400 },
    );
  }
  if (resumeText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "Your resume looks empty or image-based — ATS can't read it. Upload a text PDF/DOCX." },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(userId, user?.current_plan ?? "free", "resume_match");
  if (limited) return limited;

  try {
    const result = await matchResume({ resumeText, jdText, category });
    const resumeId = await persistMatch({ userId, file, resumeText, jdText, category, result });
    // Do the JD's required skills show up in the candidate's projects? If
    // not, recommend pushable portfolio templates that close the gap.
    const projectSuggestion = analyzeProjectGap({
      resumeText,
      jdSkills: [...result.matched_skills, ...result.missing_skills],
      category,
    });
    // Include the extracted text so the optimize step can reuse it without
    // re-uploading and re-parsing the same file.
    return NextResponse.json({ ...result, resumeText, resumeId, projectSuggestion });
  } catch (e) {
    console.error("[resume/match] failed:", e);
    return NextResponse.json({ error: "Scoring service is unavailable — try again." }, { status: 502 });
  }
}

/**
 * Best-effort history persistence: a JD row + a resumes row, with the
 * original upload stashed in Storage for re-download. Never throws — a
 * history-write failure must not fail the match the user is waiting on.
 */
async function persistMatch(args: {
  userId: string;
  file: File;
  resumeText: string;
  jdText: string;
  category?: string;
  result: Awaited<ReturnType<typeof matchResume>>;
}): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data: jd, error: jdError } = await supabase
      .from("job_descriptions")
      .insert({
        user_id: args.userId,
        title: args.result.jd_title,
        category: args.category ?? null,
        raw_text: args.jdText,
      })
      .select("id")
      .single();
    if (jdError || !jd) throw jdError ?? new Error("job_descriptions insert returned no row");

    const bytes = new Uint8Array(await args.file.arrayBuffer());
    const storagePath = await storeResumeFile(
      args.userId,
      args.file.name,
      bytes,
      args.file.type || "application/octet-stream",
    );

    const { data: resume, error: resumeError } = await supabase
      .from("resumes")
      .insert({
        user_id: args.userId,
        jd_id: jd.id,
        original_name: args.file.name,
        storage_path: storagePath,
        ats_score: args.result.total_score,
        match_breakdown: args.result,
      })
      .select("id")
      .single();
    if (resumeError || !resume) throw resumeError ?? new Error("resumes insert returned no row");

    return resume.id as string;
  } catch (e) {
    console.error("[resume/match] history persist failed:", e);
    return null;
  }
}
