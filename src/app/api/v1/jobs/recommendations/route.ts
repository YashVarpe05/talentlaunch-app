import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
import { jobFeedFailure } from "@/lib/job-feed-api";
import { getJobRecommendations } from "@/lib/job-recommendations";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
export const maxDuration = 60;

async function read(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to see recommended jobs.");
  const limited = await enforceFixedWindowLimit(userId, "job_feed", 120, 3600);
  if (limited) return limited;
  try {
    return apiData(request, await getJobRecommendations(userId));
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

// Recomputing ranks up to 150 postings against the Resume, so a forced refresh has its own tighter
// limit. The daily snapshot already refreshes when the Resume version or the feed day changes.
async function refresh(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to refresh recommended jobs.");
  const limited = await enforceFixedWindowLimit(userId, "job_feed", 10, 3600);
  if (limited) return limited;
  try {
    return apiData(request, await getJobRecommendations(userId, { force: true }));
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

export const GET = withApiContract(read);
export const POST = withApiContract(refresh);
