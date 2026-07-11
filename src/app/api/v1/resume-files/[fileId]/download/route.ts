import { withApiContract } from "@/lib/api-contract";
import { getOwnedResumeFile } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { signResumeUrl } from "@/lib/resume-storage";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ fileId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to download this resume file.");
  try {
    const { fileId } = await context.params;
    if (!isResumeUuid(fileId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The resume file ID is invalid.");
    const file = await getOwnedResumeFile(userId, fileId);
    if (!file) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "The resume file was not found.");
    const signedUrl = await signResumeUrl(file.objectPath, 300, file.originalName ?? "resume");
    if (!signedUrl) return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "A private download link could not be created.", true);
    return resumeData(request, { signedUrl, expiresIn: 300, filename: file.originalName });
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
