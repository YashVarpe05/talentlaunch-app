import { apiData, apiLogError, apiProblem, readApiJson, withApiContract } from "@/lib/api-contract";
import { analyzePortfolio, getPortfolioIntelligenceState, PortfolioIntelligenceError } from "@/lib/portfolio-intelligence-service";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceDailyLimit } from "@/lib/usage";
import { ensureAppUser } from "@/lib/users";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

function failure(request: Request, error: unknown) {
  if (error instanceof PortfolioIntelligenceError) return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "portfolio.request_failed", error);
  return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Portfolio Intelligence is temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view Portfolio Intelligence.");
  try { return apiData(request, await getPortfolioIntelligenceState(userId)); }
  catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to analyze a portfolio.");
  const user = await ensureAppUser();
  if (!user || user.id !== userId || user.account_status !== "active") return apiProblem(request, 403, "ACCOUNT_INACTIVE", "This account is not active.");
  const limited = await enforceDailyLimit(userId, user.current_plan, "portfolio_scan");
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 4_096);
    if (typeof body.url !== "string") return apiProblem(request, 400, "VALIDATION_FAILED", "Portfolio URL is required.", false, { url: "Enter a portfolio URL." });
    const result = await analyzePortfolio({ userId, url: body.url, force: body.force === true });
    after(() => refreshCareerMemoryInBackground(userId));
    return apiData(request, result);
  } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
