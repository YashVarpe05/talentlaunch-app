import { triggerCareerAgentInBackground } from "@/lib/career-agent/runner";
import { after } from "next/server";
import { apiData, apiLogError, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { finishResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
type Context = { params: Promise<{ sessionId: string }> };

async function POSTHandler(request: Request, context: Context) {
  const access = await requireInterviewApiAccess(request);
  if (access.response) return access.response;
  const { sessionId } = await context.params;
  if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
  const limited = await enforceFixedWindowLimit(access.userId, "interview_finish", 30, 3_600);
  if (limited) return limited;
  try { const session = await finishResumeInterviewSession(access.userId, sessionId); after(async () => { await refreshCareerMemoryInBackground(access.userId); await triggerCareerAgentInBackground(access.userId, "interview_finished", request); }); return apiData(request, session); }
  catch (error) { if (error instanceof ResumeInterviewError) return apiProblem(request, error.status, "INTERVIEW_ERROR", error.message, error.status >= 500); apiLogError(request, "interview_intelligence.finish_failed", error); return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Interview session could not be completed.", true); }
}

export const POST = withApiContract(POSTHandler);
