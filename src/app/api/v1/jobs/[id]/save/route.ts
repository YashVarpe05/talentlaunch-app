import { after } from "next/server";

import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
import { analyzeApplication } from "@/lib/application-intelligence-service";
import { triggerCareerAgentInBackground } from "@/lib/career-agent/runner";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { invalidPostingId, jobFeedFailure } from "@/lib/job-feed-api";
import { getJobPosting, saveJobPostingToTracker } from "@/lib/job-recommendations";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function save(request: Request, ctx: Ctx) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to save jobs.");
  const { id } = await ctx.params;
  const invalid = invalidPostingId(request, id);
  if (invalid) return invalid;
  const limited = await enforceFixedWindowLimit(userId, "job_save", 60, 3600);
  if (limited) return limited;
  try {
    const posting = await getJobPosting(id);
    if (!posting) return apiProblem(request, 404, "JOB_NOT_FOUND", "That job is no longer available.");
    const { application, created } = await saveJobPostingToTracker(userId, posting);
    if (created) {
      after(async () => {
        await analyzeApplication(userId, application.id).catch(() => undefined);
        await refreshCareerMemoryInBackground(userId);
        await triggerCareerAgentInBackground(userId, "job_saved", request);
      });
    }
    return apiData(request, { applicationId: application.id, created }, created ? 201 : 200);
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

export const POST = withApiContract(save);
