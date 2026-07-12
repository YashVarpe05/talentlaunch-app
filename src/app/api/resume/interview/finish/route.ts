import { apiLogError, withApiContract } from "@/lib/api-contract";
import { requireAdminApi } from "@/lib/admin";
import { NextResponse } from "next/server";
import { finishResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const auth = await requireAdminApi(req);
  if (auth.response) return auth.response;
  const userId = auth.admin.id;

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
    after(() => refreshCareerMemoryInBackground(userId));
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
