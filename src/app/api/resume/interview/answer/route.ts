import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { answerResumeInterviewQuestion, ResumeInterviewError } from "@/lib/resume-interview";
import { getAuthUserId } from "@/lib/server-auth";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, 12_288);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  const questionId = typeof body?.questionId === "string" ? body.questionId.trim() : "";
  const answer = typeof body?.answer === "string" ? body.answer.trim() : "";

  if (!isResumeUuid(sessionId)) return NextResponse.json({ error: "A valid sessionId is required." }, { status: 400 });
  if (!questionId || questionId.length > 120) return NextResponse.json({ error: "A valid questionId is required." }, { status: 400 });
  if (answer.length < 12) return NextResponse.json({ error: "Answer is too short." }, { status: 400 });
  if (answer.length > 8_000) return NextResponse.json({ error: "Answer is too long." }, { status: 413 });

  try {
    const session = await answerResumeInterviewQuestion({ userId, sessionId, questionId, answer });
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    apiLogError(req, "resume_interview.answer_failed", error);
    return NextResponse.json({ error: "Could not save interview answer." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
