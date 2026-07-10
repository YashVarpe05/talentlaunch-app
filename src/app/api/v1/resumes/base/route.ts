import { handleResumeApiError, resumeData, resumeProblem } from "@/lib/resume-api";
import { getBaseResumeWithLegacyFallback } from "@/lib/resume-service";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view your Base Resume.");
  try {
    const resume = await getBaseResumeWithLegacyFallback(userId);
    if (!resume) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "No Base Resume exists yet.");
    return resumeData(request, resume);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

