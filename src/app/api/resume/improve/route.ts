import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { AiBusyError, generateResumeImprovement, improveResumeLine } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { parseResumeImprovementRequest } from "@/lib/resume-improvement";
import { handleResumeApiError, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";

const KINDS = new Set(["bullet", "para", "heading", "summary"]);

// POST { text, kind, jdText? } → { improved } — rewrite one resume line.
async function POSTHandler(req: Request) {
  // Part of the paid optimize feature — same gate as the editor it lives in.
  const gate = await requireFeature("resume_optimize", req);
  if (gate.response) return gate.response;

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_TEXT_CHARS * 2);
  } catch (error) {
    return handleResumeApiError(req, error);
  }

  if (body?.mode === "suggestion") {
    const parsed = parseResumeImprovementRequest(body);
    if (!parsed.value) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_optimize");
    if (limited) return limited;
    try {
      const suggestion = await withAiRequestContext(gate.user.id, () => generateResumeImprovement(parsed.value!));
      return NextResponse.json({ suggestion });
    } catch (error) {
      if (error instanceof AiBusyError) return NextResponse.json({ error: error.message }, { status: 503 });
      apiLogError(req, "resume_improve.suggestion_failed", error);
      return NextResponse.json({ error: "Couldn't generate that suggestion. Try again." }, { status: 502 });
    }
  }

  const text = String(body?.text ?? "").trim();
  const kind = String(body?.kind ?? "bullet");
  const jdText = typeof body?.jdText === "string" ? body.jdText : undefined;

  if (!text) return NextResponse.json({ error: "Nothing to improve." }, { status: 400 });
  if (text.length > 2000) return NextResponse.json({ error: "That line is too long to improve." }, { status: 413 });
  if (!KINDS.has(kind)) return NextResponse.json({ error: "Invalid block kind." }, { status: 400 });
  if (jdText && jdText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Job description too large." }, { status: 413 });
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "resume_optimize");
  if (limited) return limited;

  try {
    const improved = await withAiRequestContext(gate.user.id, () =>
      improveResumeLine({ text, kind: kind as "bullet" | "para" | "heading" | "summary", jdText }),
    );
    return NextResponse.json({ improved });
  } catch (e) {
    if (e instanceof AiBusyError) return NextResponse.json({ error: e.message }, { status: 503 });
    apiLogError(req, "resume_improve.failed", e);
    return NextResponse.json({ error: "Couldn't improve that line — try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
