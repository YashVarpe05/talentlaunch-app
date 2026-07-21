import { readApiJson, withApiContract } from "@/lib/api-contract";
import { GithubResumeReviewError, recordGithubResumeReviewDecision } from "@/lib/github-resume-review-service";
import { isTailoringRejectionReason, isTailoringReviewOutcome } from "@/lib/application-tailoring-review-contract";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to save a GitHub evidence decision.");
  const limited = await enforceFixedWindowLimit(userId, "ai_feedback", 100, 3_600);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 12_000);
    if (!isTailoringReviewOutcome(body.outcome)) {
      return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", "Invalid GitHub evidence decision.");
    }
    if (!Number.isInteger(body.expectedDraftRevision) || Number(body.expectedDraftRevision) < 0) {
      return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", "A current draft revision is required.");
    }
    return resumeData(request, await recordGithubResumeReviewDecision({
      userId,
      baseVersionId: typeof body.baseVersionId === "string" ? body.baseVersionId : "",
      profileVersionId: typeof body.profileVersionId === "string" ? body.profileVersionId : "",
      recommendationId: typeof body.recommendationId === "string" ? body.recommendationId : "",
      suggestionId: typeof body.suggestionId === "string" ? body.suggestionId : null,
      outcome: body.outcome,
      reasonCode: isTailoringRejectionReason(body.reasonCode) ? body.reasonCode : null,
      expectedDraftRevision: Number(body.expectedDraftRevision),
    }));
  } catch (error) {
    if (error instanceof GithubResumeReviewError) {
      return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    }
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The GitHub evidence decision could not be saved.", true);
  }
}

export const POST = withApiContract(POSTHandler);
