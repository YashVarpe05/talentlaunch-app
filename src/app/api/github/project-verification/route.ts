import { apiData, apiLogError, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import {
  GithubProjectVerificationError,
  verifyGithubProject,
} from "@/lib/github-project-verification-service";
import { getAuthUserId } from "@/lib/server-auth";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to verify GitHub project evidence.");
  const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
  if (!isApiUuid(projectId)) {
    return apiProblem(request, 400, "VALIDATION_FAILED", "A valid projectId is required.", false, {
      projectId: "Choose a saved project to verify.",
    });
  }

  try {
    const user = await ensureAppUser();
    return apiData(request, await verifyGithubProject({ userId, projectId, user }));
  } catch (error) {
    if (error instanceof GithubProjectVerificationError) {
      return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
    }
    apiLogError(request, "github.project_verification_failed", error);
    return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "GitHub project evidence is temporarily unavailable.", true);
  }
}

export const GET = withApiContract(GETHandler);
