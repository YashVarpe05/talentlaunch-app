import { apiLogError, withApiContract } from "@/lib/api-contract";
import {
  getGithubResumeReviewState,
  GithubResumeReviewError,
  refreshGithubResumeReviewState,
} from "@/lib/github-resume-review-service";
import { ProfileSyncError } from "@/lib/profile-sync-service";
import { ResumeBuilderError } from "@/lib/resume-builder-repository";
import { ResumeBuilderSourceError } from "@/lib/resume-builder-sources";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError || error instanceof ResumeBuilderSourceError || error instanceof ProfileSyncError || error instanceof GithubResumeReviewError) {
    return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  }
  apiLogError(request, "github.resume_review_failed", error);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "GitHub Resume evidence is temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review GitHub Resume evidence.");
  try {
    return resumeData(request, await getGithubResumeReviewState(userId));
  } catch (error) {
    return failure(request, error);
  }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to refresh GitHub Resume evidence.");
  try {
    const limited = await enforceFixedWindowLimit(userId, "github_scan", 5, 3_600);
    if (limited) return limited;
    return resumeData(request, await refreshGithubResumeReviewState(userId, await ensureAppUser()));
  } catch (error) {
    return failure(request, error);
  }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
