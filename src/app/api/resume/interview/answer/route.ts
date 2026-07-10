import { NextResponse } from "next/server";
import { answerResumeInterviewQuestion, ResumeInterviewError } from "@/lib/resume-interview";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  const questionId = typeof body?.questionId === "string" ? body.questionId.trim() : "";
  const answer = typeof body?.answer === "string" ? body.answer.trim() : "";

  if (!sessionId) return NextResponse.json({ error: "sessionId required" }, { status: 400 });
  if (!questionId) return NextResponse.json({ error: "questionId required" }, { status: 400 });
  if (answer.length < 12) return NextResponse.json({ error: "Answer is too short." }, { status: 400 });

  try {
    const session = await answerResumeInterviewQuestion({ userId, sessionId, questionId, answer });
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[resume/interview/answer] failed:", error);
    return NextResponse.json({ error: "Could not save interview answer." }, { status: 502 });
  }
}
