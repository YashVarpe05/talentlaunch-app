import { apiData, apiProblem, readApiJson, withApiContract } from "@/lib/api-contract";
import { invalidPostingId, jobFeedFailure } from "@/lib/job-feed-api";
import { getJobPosting, recordJobInteraction } from "@/lib/job-recommendations";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function record(request: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to update jobs.");
  const { id } = await ctx.params;
  const invalid = invalidPostingId(request, id);
  if (invalid) return invalid;
  const body = await readApiJson(request, 512);
  const action = body.action;
  if (action !== "dismissed" && action !== "apply_clicked") {
    return apiProblem(request, 400, "VALIDATION_FAILED", "action must be dismissed or apply_clicked.", false, { action: "Unsupported job action." });
  }
  const limited = await enforceFixedWindowLimit(userId, "job_save", 60, 3600);
  if (limited) return limited;
  try {
    if (!await getJobPosting(id)) return apiProblem(request, 404, "JOB_NOT_FOUND", "That job is no longer available.");
    await recordJobInteraction(userId, id, action);
    return apiData(request, { recorded: true, action });
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

export const POST = withApiContract(record);
