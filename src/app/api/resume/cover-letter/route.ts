import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { AiBusyError, generateCoverLetter } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { handleResumeApiError, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";

// POST { resumeText, jdText, company?, role? } → { coverLetter }
// Paid (part of the resume optimization flow); rate-limited per plan.
async function POSTHandler(req: Request) {
  const gate = await requireFeature("cover_letter", req);
  if (gate.response) return gate.response;

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_TEXT_CHARS * 2 + 8_192);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const resumeText = String(body.resumeText ?? "").trim();
  const jdText = String(body.jdText ?? "").trim();
  if (resumeText.length < 100) {
    return NextResponse.json({ error: "Paste your resume text (the letter is tailored from it)." }, { status: 400 });
  }
  if (jdText.length < 30) {
    return NextResponse.json({ error: "A job description is required." }, { status: 400 });
  }
  if (resumeText.length > MAX_TEXT_CHARS || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Input too large." }, { status: 413 });
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "cover_letter");
  if (limited) return limited;

  try {
    const coverLetter = await withAiRequestContext(gate.user.id, () =>
      generateCoverLetter({
        resumeText,
        jdText,
        company: typeof body.company === "string" ? body.company : undefined,
        role: typeof body.role === "string" ? body.role : undefined,
      }),
    );
    return NextResponse.json({ coverLetter });
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    apiLogError(req, "resume_cover_letter.failed", e);
    return NextResponse.json({ error: "Cover letter is unavailable — try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
