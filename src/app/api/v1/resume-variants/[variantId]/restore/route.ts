import { withApiContract } from "@/lib/api-contract";
import { restoreResumeVariantToDraft, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import type { ResumeVariantRebaseChoice } from "@/lib/resume-variants";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ variantId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to restore this Resume Variant.");
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  try {
    const raw = await request.text();
    if (raw.length > 1_000) return resumeProblem(request, 413, "DOCUMENT_SCHEMA_INVALID", "Resume Variant restore input is too large.");
    const input = raw ? JSON.parse(raw) as Record<string, unknown> : {};
    if (input.rebase !== undefined && typeof input.rebase !== "boolean") return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The rebase option must be true or false.");
    if (!Number.isInteger(input.expectedRevision) || Number(input.expectedRevision) < 0) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "A current non-negative draft revision is required.");
    if (input.resolutions !== undefined && (!input.resolutions || typeof input.resolutions !== "object" || Array.isArray(input.resolutions))) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Resume Variant conflict choices must be an object.");
    const entries = Object.entries(input.resolutions as Record<string, unknown> | undefined ?? {});
    if (entries.length > 40 || entries.some(([key, value]) => key.length < 2 || key.length > 100 || (value !== "current" && value !== "variant"))) {
      return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Resume Variant conflict choices are invalid.");
    }
    const resolutions = Object.fromEntries(entries) as Record<string, ResumeVariantRebaseChoice>;
    return resumeData(request, await restoreResumeVariantToDraft(userId, variantId, { rebase: input.rebase === true, resolutions, expectedRevision: Number(input.expectedRevision) }));
  }
  catch (error) {
    if (error instanceof SyntaxError) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Resume Variant restore input must be valid JSON.");
    if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The variant could not be restored.", true);
  }
}

export const POST = withApiContract(POSTHandler);
