import { after } from "next/server";
import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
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
    if (error instanceof CareerAgentUnavailableError) return apiProblem(request, 503, "CAREER_AGENT_UNAVAILABLE", error.message, true);
    throw error;
  }
}

export const GET = withApiContract(GETHandler);
