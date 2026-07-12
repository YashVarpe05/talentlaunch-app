import "server-only";

import { apiLogError, apiProblem } from "./api-contract";
import { EnterpriseWorkspaceError } from "./enterprise-workspace";
import { recruiterApiUser } from "./recruiter-api";

export { recruiterApiUser as enterpriseApiUser };

export function enterpriseApiFailure(request: Request, event: string, error: unknown): Response {
  if (error instanceof EnterpriseWorkspaceError) return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, event, error);
  return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Enterprise Workspace is temporarily unavailable.", true);
}
