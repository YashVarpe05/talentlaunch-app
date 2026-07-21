import { apiLogError, withApiContract } from "@/lib/api-contract";
import { CareerIntelligenceError, getCareerIntelligence, getSavedCareerIntelligence } from "@/lib/career-service";
import { readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof CareerIntelligenceError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "career_profile.request_failed", error);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Career Intelligence is temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view Career Intelligence.");
  try {
    return resumeData(request, await getSavedCareerIntelligence(userId));
  } catch (error) {
    return failure(request, error);
  }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to update Career Intelligence.");
  try {
    const body = await readResumeJson(request, 2_048);
    return resumeData(request, await getCareerIntelligence(userId, typeof body.targetRole === "string" ? body.targetRole : ""));
  } catch (error) {
    return failure(request, error);
  }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
