import { after } from "next/server";
import { apiData, apiLogError, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { requireAdminApi } from "@/lib/admin";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { finishResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";

export const runtime = "nodejs";
type Context = { params: Promise<{ sessionId: string }> };

async function POSTHandler(request: Request, context: Context) {
  const auth = await requireAdminApi(request);
  if (auth.response) return auth.response;
  const { sessionId } = await context.params;
  if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
  try { const session = await finishResumeInterviewSession(auth.admin.id, sessionId); after(() => refreshCareerMemoryInBackground(auth.admin.id)); return apiData(request, session); }
  catch (error) { if (error instanceof ResumeInterviewError) return apiProblem(request, error.status, "INTERVIEW_ERROR", error.message, error.status >= 500); apiLogError(request, "interview_intelligence.finish_failed", error); return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Interview session could not be completed.", true); }
}

export const POST = withApiContract(POSTHandler);
