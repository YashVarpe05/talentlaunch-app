import { NextResponse } from "next/server";
import { finishResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId) return NextResponse.json({ error: "sessionId required" }, { status: 400 });

  try {
    const session = await finishResumeInterviewSession(userId, sessionId);
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[resume/interview/finish] failed:", error);
    return NextResponse.json({ error: "Could not finish interview session." }, { status: 502 });
  }
}
