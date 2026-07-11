import { withApiContract } from "@/lib/api-contract";
import { createResumeUploadSession } from "@/lib/resume-service";
import { handleResumeApiError, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { ensureAppUser } from "@/lib/users";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to upload a resume.");
  const limited = await enforceFixedWindowLimit(userId, "resume_upload", 20, 60 * 60);
  if (limited) return limited;
  await ensureAppUser();
  try {
    const body = await readResumeJson(request);
    const intent = body.intent === "create_base" || body.intent === "update_base" ? body.intent : null;
    if (!intent) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "intent must be create_base or update_base.", false, { intent: "Choose create_base or update_base." });
    const created = await createResumeUploadSession({
      userId,
      originalName: typeof body.originalName === "string" ? body.originalName : "",
      declaredMime: typeof body.declaredMime === "string" ? body.declaredMime : "",
      byteSize: typeof body.byteSize === "number" ? body.byteSize : Number.NaN,
      expectedHash: typeof body.sha256 === "string" ? body.sha256 : null,
      intent,
    });
    return resumeData(request, {
      uploadSession: {
        id: created.session.id,
        status: created.session.status,
        intent: created.session.intent,
        expiresAt: created.session.expiresAt,
        constraints: { maxBytes: 5 * 1024 * 1024, acceptedTypes: ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"] },
      },
      uploadTarget: created.upload,
    }, 201);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
