import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { ApplicationTailoringReviewError, startApplicationTailoringReview } from "@/lib/application-tailoring-review";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review tailoring changes.");
  const { id } = await context.params;
  if (!isApiUuid(id)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "Invalid application ID.");
  const limited = await enforceFixedWindowLimit(userId, "tailoring_review_start", 12, 600);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 8_000);
    const recommendationId = typeof body.recommendationId === "string" ? body.recommendationId.trim() : null;
    return resumeData(request, await startApplicationTailoringReview({ userId, applicationId: id, recommendationId }), 201);
  } catch (error) {
    if (error instanceof ApplicationTailoringReviewError) {
      return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    }
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The tailoring review could not be started.", true);
  }
}

export const POST = withApiContract(POSTHandler);
