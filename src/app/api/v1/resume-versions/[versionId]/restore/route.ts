import { withApiContract } from "@/lib/api-contract";
import { restoreResumeVersion } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem, resumeRequestId } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ versionId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to restore this resume version.");
  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    return resumeProblem(request, 400, "IDEMPOTENCY_KEY_REQUIRED", "Provide an Idempotency-Key containing 8 to 128 safe characters.");
  }
  try {
    const { versionId } = await context.params;
    if (!isResumeUuid(versionId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The resume version ID is invalid.");
    const restored = await restoreResumeVersion(userId, userId, versionId, resumeRequestId(request), idempotencyKey);
    return resumeData(request, restored, 201);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
