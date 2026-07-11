import { withApiContract } from "@/lib/api-contract";
import { restoreResumeVariantToDraft, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ variantId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to restore this Resume Variant.");
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  try { return resumeData(request, await restoreResumeVariantToDraft(userId, variantId)); }
  catch (error) {
    if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The variant could not be restored.", true);
  }
}

export const POST = withApiContract(POSTHandler);
