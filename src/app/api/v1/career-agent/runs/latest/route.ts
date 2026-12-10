import { after } from "next/server";
import { apiData, apiLogError, apiProblem, withApiContract } from "@/lib/api-contract";
import { CareerAgentUnavailableError, getLatestCareerAgentRun } from "@/lib/career-agent/repository";
import { advanceCareerAgentRun } from "@/lib/career-agent/runner";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The newest run. A run that is still working is advanced after the response, so a student viewing
 * the page finishes a run that was cut off; clients poll this route for progress.
 */
async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to see your career plan.");
  const limited = await enforceFixedWindowLimit(userId, "career_agent", 240, 3_600);
  if (limited) return limited;
  try {
    const run = await getLatestCareerAgentRun(userId);
    if (run?.status === "running") after(async () => { await advanceCareerAgentRun(userId, run).catch(() => undefined); });
    return apiData(request, { run });
  } catch (error) {
    // The plan is an extra on the dashboard, so missing storage is logged for operators and the
    // student sees a calm "not available yet" instead of a failing request.
    if (error instanceof CareerAgentUnavailableError) {
      apiLogError(request, "career_agent_unavailable", error);
      return apiData(request, { run: null, unavailable: true });
    }
    throw error;
  }
}

export const GET = withApiContract(GETHandler);
