import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
import { invalidPostingId, jobFeedFailure } from "@/lib/job-feed-api";
import { getJobPosting } from "@/lib/job-recommendations";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function read(request: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view this job.");
  const { id } = await ctx.params;
  const invalid = invalidPostingId(request, id);
  if (invalid) return invalid;
  try {
    const job = await getJobPosting(id);
    if (!job) return apiProblem(request, 404, "JOB_NOT_FOUND", "That job is no longer available.");
    return apiData(request, { job });
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

export const GET = withApiContract(read);
