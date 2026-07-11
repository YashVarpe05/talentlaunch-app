import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { finishResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";
import { getAuthUserId } from "@/lib/server-auth";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, 2_048);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
  if (!isResumeUuid(sessionId)) return NextResponse.json({ error: "A valid sessionId is required." }, { status: 400 });

  try {
    const session = await finishResumeInterviewSession(userId, sessionId);
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    apiLogError(req, "resume_interview.finish_failed", error);
    return NextResponse.json({ error: "Could not finish interview session." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
