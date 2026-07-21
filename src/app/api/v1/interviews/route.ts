import { apiData, apiLogError, apiProblem, readApiJson, withApiContract } from "@/lib/api-contract";
import { requireInterviewApiAccess } from "@/lib/interview-access";
import { getInterviewWorkspace, InterviewIntelligenceError, startInterviewIntelligenceSession } from "@/lib/interview-intelligence-service";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

function failure(request: Request, error: unknown) {
  if (error instanceof InterviewIntelligenceError) return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "interview_intelligence.request_failed", error);
  return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Interview Intelligence is temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const access = await requireInterviewApiAccess(request);
  if (access.response) return access.response;
  try { return apiData(request, await getInterviewWorkspace(access.userId)); }
  catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const access = await requireInterviewApiAccess(request);
  if (access.response) return access.response;
  const limited = await enforceFixedWindowLimit(access.userId, "interview_prep", 30, 86_400);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 8_192);
    return apiData(request, await startInterviewIntelligenceSession({ userId: access.userId, applicationId: body.applicationId, interviewType: body.interviewType, difficulty: body.difficulty, targetRole: body.targetRole, company: body.company, customFocus: body.customFocus, questionCount: body.questionCount }), 201);
  } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
