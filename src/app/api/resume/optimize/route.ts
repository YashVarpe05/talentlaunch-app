import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { extractResumeText } from "@/lib/extract";
import { AiBusyError, optimizeResume, parseCategory } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { enforceDailyLimit } from "@/lib/usage";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { withAiRequestContext } from "@/lib/llm";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "@/lib/resume-foundation";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const gate = await requireFeature("resume_optimize", req);
  if (gate.response) return gate.response;

  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_UPLOAD_BYTES + 512 * 1024) {
    return NextResponse.json({ error: "Resume request too large." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a multipart resume request." }, { status: 400 });
  const file = form.get("resume");
  const resumeTextField = String(form.get("resumeText") ?? "").trim();
  const jdText = String(form.get("jd") ?? "").trim();
  const category = parseCategory(form.get("category"));
  const resumeId = String(form.get("resumeId") ?? "").trim() || null;

  if (jdText.length < 30 || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Job description required (and within limits)." }, { status: 400 });
  }

  // Accept pre-extracted text (from the match step — avoids re-uploading and
  // re-parsing the same file) or a fresh file upload.
  let resumeText: string;
  if (resumeTextField) {
    if (resumeTextField.length > MAX_TEXT_CHARS) {
      return NextResponse.json({ error: "Resume text too large." }, { status: 413 });
    }
    resumeText = resumeTextField;
  } else {
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Resume file required." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File too large (max 5 MB)." }, { status: 413 });
    }
    try {
      resumeText = await extractResumeText(file);
    } catch {
      return NextResponse.json({ error: "Couldn't read that file." }, { status: 400 });
    }
  }

  if (resumeText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      { error: "Your resume looks empty or image-based — ATS can't read it. Upload a text PDF/DOCX." },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_optimize");
  if (limited) return limited;

  try {
    const result = await withAiRequestContext(gate.user.id, () =>
      optimizeResume({ resumeText, jdText, category }),
    );
    const resumeDocument = buildCanonicalResumeDocument(result.markdown, { source: "builder" }).document;
    if (resumeId) await persistOptimized(req, resumeId, gate.user.id, result, resumeDocument);
    return NextResponse.json({ ...result, resumeDocument });
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    apiLogError(req, "resume_optimize.failed", e);
    return NextResponse.json({ error: "Optimization service is unavailable — try again." }, { status: 502 });
  }
}

/** Merge the optimized markdown + change list into the resume's existing
 *  match_breakdown jsonb — best-effort, never blocks the response. */
async function persistOptimized(
  request: Request,
  resumeId: string,
  userId: string,
  result: Awaited<ReturnType<typeof optimizeResume>>,
  document: CanonicalResumeDocument,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    const { data: existing } = await supabase
      .from("resumes")
      .select("match_breakdown")
      .eq("id", resumeId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!existing) return; // not this user's resume — don't write
    const merged = { ...(existing.match_breakdown as object), optimized_markdown: result.markdown, optimized_document: document, changes: result.changes };
    await supabase.from("resumes").update({ match_breakdown: merged }).eq("id", resumeId).eq("user_id", userId);
  } catch (e) {
    apiLogError(request, "resume_optimize.history_persist_failed", e);
  }
}

export const POST = withApiContract(POSTHandler);
