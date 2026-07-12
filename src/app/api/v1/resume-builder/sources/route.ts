import { apiLogError, withApiContract } from "@/lib/api-contract";
import { getResumeBuilderSourceContext, refreshResumeBuilderGithubSource, ResumeBuilderSourceError } from "@/lib/resume-builder-sources";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { ensureAppUser } from "@/lib/users";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderSourceError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "resume_builder.sources_failed", error);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Resume sources are temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review Resume sources.");
  try {
    return resumeData(request, await getResumeBuilderSourceContext(userId, await ensureAppUser()));
  } catch (error) {
    return failure(request, error);
  }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to refresh Resume sources.");
  try {
    const limited = await enforceFixedWindowLimit(userId, "github_scan", 5, 3_600);
    if (limited) return limited;
    return resumeData(request, await refreshResumeBuilderGithubSource(userId, await ensureAppUser()));
  } catch (error) {
    return failure(request, error);
  }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
