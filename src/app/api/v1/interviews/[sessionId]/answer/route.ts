import { apiData, apiLogError, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { answerResumeInterviewQuestion, ResumeInterviewError } from "@/lib/resume-interview";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;
type Context = { params: Promise<{ sessionId: string }> };

async function POSTHandler(request: Request, context: Context) {
  const access = await requireInterviewApiAccess(request);
  if (access.response) return access.response;
  const { sessionId } = await context.params;
  if (!isApiUuid(sessionId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Interview session ID is invalid.");
  const limited = await enforceFixedWindowLimit(access.userId, "interview_answer", 120, 3_600);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 12_288);
    const questionId = typeof body.questionId === "string" ? body.questionId.trim() : "";
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    if (questionId.length < 2 || questionId.length > 120 || answer.length < 12 || answer.length > 8_000) return apiProblem(request, 422, "VALIDATION_FAILED", "Question and an answer between 12 and 8,000 characters are required.");
    return apiData(request, await answerResumeInterviewQuestion({ userId: access.userId, sessionId, questionId, answer }));
  } catch (error) { if (error instanceof ResumeInterviewError) return apiProblem(request, error.status, "INTERVIEW_ERROR", error.message, error.status >= 500); apiLogError(request, "interview_intelligence.answer_failed", error); return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Interview answer could not be saved.", true); }
}

export const POST = withApiContract(POSTHandler);
