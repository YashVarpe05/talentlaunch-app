import "server-only";

import { apiLogError, apiProblem } from "./api-contract";
import { RecruiterWorkspaceError } from "./recruiter-workspace";
import { getAuthUserId } from "./server-auth";

export async function recruiterApiUser(request: Request): Promise<{ userId: string; response?: never } | { userId?: never; response: Response }> {
  const userId = await getAuthUserId();
  return userId ? { userId } : { response: apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to use Recruiter Workspace.") };
}

export function recruiterApiFailure(request: Request, event: string, error: unknown): Response {
  if (error instanceof RecruiterWorkspaceError) return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, event, error);
  return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Recruiter Workspace is temporarily unavailable.", true);
}
