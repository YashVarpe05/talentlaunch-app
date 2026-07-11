import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { matchResume, parseCategory } from "@/lib/ai";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { ensureAppUser } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { storeResumeFile } from "@/lib/resume-storage";
import { analyzeProjectGap } from "@/lib/project-gap";
import { getAuthUserId } from "@/lib/server-auth";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "@/lib/resume-foundation";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = await ensureAppUser();

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_UPLOAD_BYTES + 512 * 1024) {
    return NextResponse.json({ error: "Resume request too large." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a multipart resume request." }, { status: 400 });
  const file = form.get("resume");
  const jdText = String(form.get("jd") ?? "").trim();
  const category = parseCategory(form.get("category"));

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach your resume." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 413 });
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
  } catch (err) {
    apiLogError(req, "resume_match.extraction_failed", err);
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
  const resumeDocument = buildCanonicalResumeDocument(resumeText, { originalName: file.name, source: "upload" }).document;

  try {
    const result = await matchResume({ resumeText, jdText, category });
    const resumeId = await persistMatch({ request: req, userId, file, resumeText, resumeDocument, jdText, category, result });
    const projectSuggestion = analyzeProjectGap({
      resumeText,
      jdSkills: [...result.matched_skills, ...result.missing_skills],
      category,
    });
    return NextResponse.json({ ...result, resumeText, resumeDocument, resumeId, projectSuggestion });
  } catch (e) {
    apiLogError(req, "resume_match.analysis_failed", e);
    return NextResponse.json({ error: "Scoring service is unavailable — try again." }, { status: 502 });
  }
}

/**
 * Best-effort history persistence: a JD row + a resumes row, with the
 * original upload stashed in Storage for re-download. Never throws — a
 * history-write failure must not fail the match the user is waiting on.
 */
async function persistMatch(args: {
  request: Request;
  userId: string;
  file: File;
  resumeText: string;
  resumeDocument: CanonicalResumeDocument;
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
        parsed_data: args.resumeDocument,
        ats_score: args.result.total_score,
        match_breakdown: args.result,
      })
      .select("id")
      .single();
    if (resumeError || !resume) throw resumeError ?? new Error("resumes insert returned no row");

    return resume.id as string;
  } catch (e) {
    apiLogError(args.request, "resume_match.history_persist_failed", e);
    return null;
  }
}

export const POST = withApiContract(POSTHandler);
