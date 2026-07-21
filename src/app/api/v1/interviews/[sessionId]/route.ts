import { apiData, apiLogError, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { getResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";

export const runtime = "nodejs";
type Context = { params: Promise<{ sessionId: string }> };

async function GETHandler(request: Request, context: Context) {
  const access = await requireInterviewApiAccess(request);
  if (access.response) return access.response;
  const { sessionId } = await context.params;
  if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
  try { const session = await getResumeInterviewSession(access.userId, sessionId); return session ? apiData(request, session) : apiProblem(request, 404, "NOT_FOUND", "Interview session not found."); }
  catch (error) { if (error instanceof ResumeInterviewError) return apiProblem(request, error.status, "INTERVIEW_ERROR", error.message, error.status >= 500); apiLogError(request, "interview_intelligence.read_failed", error); return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Interview session is temporarily unavailable.", true); }
}

export const GET = withApiContract(GETHandler);
