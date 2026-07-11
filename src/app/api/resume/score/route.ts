import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { matchResume, parseCategory } from "@/lib/ai";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { handleResumeApiError, readResumeJson } from "@/lib/resume-api";
import { normalizeCanonicalResumeDocument, resumeDocumentToText } from "@/lib/resume-foundation";

export const runtime = "nodejs";

// Live re-scoring while the user edits the optimized resume.
async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_TEXT_CHARS * 2 + 8_192);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const { jdText } = body;
  let resumeText = typeof body.resumeText === "string" ? body.resumeText : "";
  if (body.document) {
    try {
      resumeText = resumeDocumentToText(normalizeCanonicalResumeDocument(body.document));
    } catch {
      return NextResponse.json({ error: "document must match the canonical Resume JSON schema." }, { status: 400 });
    }
  }
  if (!resumeText || typeof jdText !== "string" || jdText.trim().length < 30) {
    return NextResponse.json({ error: "document (or resumeText) and jdText required." }, { status: 400 });
  }
  if (resumeText.length > MAX_TEXT_CHARS || jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Input too large." }, { status: 413 });
  }

  try {
    const result = await matchResume({
      resumeText,
      jdText,
      category: parseCategory(body.category),
    });
    return NextResponse.json(result);
  } catch (e) {
    apiLogError(req, "resume_score.failed", e);
    return NextResponse.json({ error: "Scoring service is unavailable." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
