import { withApiContract } from "@/lib/api-contract";
import { getResumeUploadSession } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { publicUploadSession } from "@/lib/resume-service";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request, context: { params: Promise<{ uploadSessionId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view this upload.");
  try {
    const { uploadSessionId } = await context.params;
    if (!isResumeUuid(uploadSessionId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The upload session ID is invalid.");
    const session = await getResumeUploadSession(userId, uploadSessionId);
    if (!session) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "The upload session was not found.");
    return resumeData(request, publicUploadSession(session));
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const GET = withApiContract(GETHandler);
