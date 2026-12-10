import { after } from "next/server";
import { withApiContract } from "@/lib/api-contract";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { triggerCareerAgentInBackground } from "@/lib/career-agent/runner";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem, resumeRequestId } from "@/lib/resume-api";
import { completeResumeUploadSession } from "@/lib/resume-service";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request, context: { params: Promise<{ uploadSessionId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to complete this upload.");
  try {
    const { uploadSessionId } = await context.params;
    if (!isResumeUuid(uploadSessionId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The upload session ID is invalid.");
    const result = await completeResumeUploadSession({
      userId,
      sessionId: uploadSessionId,
      idempotencyKey: request.headers.get("idempotency-key"),
      requestId: resumeRequestId(request),
    });
    after(async () => { await refreshCareerMemoryInBackground(userId); await triggerCareerAgentInBackground(userId, "resume_upload", request); });
    return resumeData(request, {
      uploadSessionId,
      status: "completed",
      resumeId: result.resumeId,
      resumeVersionId: result.versionId,
      versionNumber: result.versionNumber,
      documentHash: result.documentHash,
    }, 201);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
