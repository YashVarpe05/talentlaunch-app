import { withApiContract } from "@/lib/api-contract";
import { archiveResumeVariant, getResumeVariant, ResumeBuilderError, updateResumeVariant } from "@/lib/resume-builder-repository";
import { isResumeUuid, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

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

async function PATCHHandler(request: Request, context: Context) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to update this Resume Variant.");
  const { variantId } = await context.params;
  if (!isResumeUuid(variantId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
  try {
    const body = await readResumeJson(request, 350_000);
    const limited = await enforceFixedWindowLimit(userId, "resume_variant_update", 20, 600);
    if (limited) return limited;
    const activateDraft = body.activateDraft === true;
    if (activateDraft && (!Number.isInteger(body.expectedDraftRevision) || Number(body.expectedDraftRevision) < 0)) {
      return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "A current non-negative draft revision is required to activate a Resume Variant.");
    }
    return resumeData(request, await updateResumeVariant({
      userId,
      variantId,
      expectedUpdatedAt: typeof body.expectedUpdatedAt === "string" ? body.expectedUpdatedAt : "",
      name: typeof body.name === "string" ? body.name : "",
      type: body.type,
      targetRole: typeof body.targetRole === "string" ? body.targetRole : null,
      company: typeof body.company === "string" ? body.company : null,
      jobTargetSource: body.jobTargetSource,
      jobDescription: typeof body.jobDescription === "string" ? body.jobDescription : null,
      markdown: typeof body.markdown === "string" ? body.markdown : "",
      settings: body.settings,
      hiddenSections: body.hiddenSections,
      activateDraft,
      expectedDraftRevision: typeof body.expectedDraftRevision === "number" ? body.expectedDraftRevision : undefined,
    }));
  } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const PATCH = withApiContract(PATCHHandler);
export const DELETE = withApiContract(DELETEHandler);
