import { withApiContract } from "@/lib/api-contract";
import { getResumeVersion } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view this resume version.");
  try {
    const { versionId } = await context.params;
    if (!isResumeUuid(versionId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The resume version ID is invalid.");
    const version = await getResumeVersion(userId, versionId);
    if (!version) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "The resume version was not found.");
    return resumeData(request, version);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const GET = withApiContract(GETHandler);
