import { withApiContract } from "@/lib/api-contract";
import { getResumeResource } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request, context: { params: Promise<{ resumeId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view this resume.");
  try {
    const { resumeId } = await context.params;
    if (!isResumeUuid(resumeId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The resume ID is invalid.");
    const resume = await getResumeResource(userId, resumeId);
    if (!resume) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "The resume was not found.");
    return resumeData(request, resume);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const GET = withApiContract(GETHandler);
