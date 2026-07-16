import { withApiContract } from "@/lib/api-contract";
import { createResumeVariant, listResumeVariants, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { isResumeUuid, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Resume Variants are temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view Resume Variants.");
  try { return resumeData(request, await listResumeVariants(userId)); } catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to create a Resume Variant.");
  try {
    const body = await readResumeJson(request, 350_000);
    const limited = await enforceFixedWindowLimit(userId, "resume_variant_create", 8, 600);
    if (limited) return limited;
    if (typeof body.applicationId === "string" && !isResumeUuid(body.applicationId)) {
      return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid application ID.");
    }
    const activateDraft = body.activateDraft === true;
    if (activateDraft && (!Number.isInteger(body.expectedDraftRevision) || Number(body.expectedDraftRevision) < 0)) {
      return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "A current non-negative draft revision is required to activate a Resume Variant.");
    }
    const applicationId = typeof body.applicationId === "string" && isResumeUuid(body.applicationId) ? body.applicationId : null;
    return resumeData(request, await createResumeVariant({
      userId, name: typeof body.name === "string" ? body.name : "", type: body.type,
      targetRole: typeof body.targetRole === "string" ? body.targetRole : null,
      company: typeof body.company === "string" ? body.company : null,
      applicationId, markdown: typeof body.markdown === "string" ? body.markdown : "",
      jobTargetSource: body.jobTargetSource,
      jobDescription: typeof body.jobDescription === "string" ? body.jobDescription : null,
      settings: body.settings,
      hiddenSections: body.hiddenSections,
      activateDraft,
      expectedDraftRevision: typeof body.expectedDraftRevision === "number" ? body.expectedDraftRevision : undefined,
    }), 201);
  } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
