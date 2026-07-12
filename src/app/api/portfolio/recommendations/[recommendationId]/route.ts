import { apiData, apiLogError, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { PortfolioIntelligenceError, reviewPortfolioRecommendation } from "@/lib/portfolio-intelligence-service";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

type Context = { params: Promise<{ recommendationId: string }> };

async function PATCHHandler(request: Request, context: Context) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review portfolio recommendations.");
  const { recommendationId } = await context.params;
  if (!isApiUuid(recommendationId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Recommendation ID is invalid.");
  try {
    const body = await readApiJson(request, 2_048);
    const state = await reviewPortfolioRecommendation({ userId, recommendationId, decision: body.decision, reason: body.reason });
    after(() => refreshCareerMemoryInBackground(userId));
    return apiData(request, state);
  } catch (error) {
    if (error instanceof PortfolioIntelligenceError) return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
    apiLogError(request, "portfolio.recommendation_review_failed", error);
    return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The portfolio recommendation could not be reviewed.", true);
  }
}

export const PATCH = withApiContract(PATCHHandler);
