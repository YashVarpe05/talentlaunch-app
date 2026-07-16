import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { ApplicationTailoringReviewError, recordApplicationTailoringDecision } from "@/lib/application-tailoring-review";
import { isTailoringRejectionReason, isTailoringReviewOutcome } from "@/lib/application-tailoring-review-contract";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to save a tailoring decision.");
  const { id } = await context.params;
  if (!isApiUuid(id)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid application ID.");
  const limited = await enforceFixedWindowLimit(userId, "tailoring_review_decision", 100, 3_600);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 12_000);
    const variantId = typeof body.variantId === "string" && isApiUuid(body.variantId) ? body.variantId : null;
    const outcome = body.outcome;
    if (!variantId) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid Resume Variant ID.");
    if (!isTailoringReviewOutcome(outcome)) return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", "Invalid tailoring decision.");
    if (!Number.isInteger(body.expectedDraftRevision) || Number(body.expectedDraftRevision) < 0) {
      return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", "A current draft revision is required.");
    }
    const reasonCode = isTailoringRejectionReason(body.reasonCode) ? body.reasonCode : null;
    return resumeData(request, await recordApplicationTailoringDecision({
      userId,
      applicationId: id,
      variantId,
      planFingerprint: typeof body.planFingerprint === "string" ? body.planFingerprint : "",
      recommendationId: typeof body.recommendationId === "string" ? body.recommendationId : "",
      suggestionId: typeof body.suggestionId === "string" ? body.suggestionId : null,
      outcome,
      reasonCode,
      expectedDraftRevision: Number(body.expectedDraftRevision),
    }));
  } catch (error) {
    if (error instanceof ApplicationTailoringReviewError) {
      return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    }
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The tailoring decision could not be saved.", true);
  }
}

export const POST = withApiContract(POSTHandler);
