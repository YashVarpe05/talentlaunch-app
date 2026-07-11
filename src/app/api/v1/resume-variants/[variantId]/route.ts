import { withApiContract } from "@/lib/api-contract";
import { archiveResumeVariant, getResumeVariant, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The Resume Variant is temporarily unavailable.", true);
}

type Context = { params: Promise<{ variantId: string }> };

async function GETHandler(request: Request, context: Context) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view this Resume Variant.");
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  try { return resumeData(request, await getResumeVariant(userId, variantId)); } catch (error) { return failure(request, error); }
}

async function DELETEHandler(request: Request, context: Context) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to archive this Resume Variant.");
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  try { await archiveResumeVariant(userId, variantId); return resumeData(request, { archived: true }); } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const DELETE = withApiContract(DELETEHandler);
