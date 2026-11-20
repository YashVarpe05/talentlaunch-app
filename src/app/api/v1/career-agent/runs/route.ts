import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
import { CareerAgentUnavailableError } from "@/lib/career-agent/repository";
import { startCareerAgentRun } from "@/lib/career-agent/runner";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Manual "Refresh my plan": recomputes the run for the student's current data. */
async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to build your career plan.");
  const limited = await enforceFixedWindowLimit(userId, "career_agent", 10, 3_600);
  if (limited) return limited;
  try {
    return apiData(request, { run: await startCareerAgentRun(userId, "manual", { force: true }) });
  } catch (error) {
    if (error instanceof CareerAgentUnavailableError) return apiProblem(request, 503, "CAREER_AGENT_UNAVAILABLE", error.message, true);
    throw error;
  }
}

export const POST = withApiContract(POSTHandler);
