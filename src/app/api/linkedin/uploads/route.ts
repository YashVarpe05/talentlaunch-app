import {
  apiData,
  apiLogError,
  apiProblem,
  readApiJson,
  withApiContract,
} from "@/lib/api-contract";
import {
  createLinkedInSignedUploadTargets,
  LinkedInUploadStorageError,
  LinkedInUploadValidationError,
  purgeExpiredLinkedInUploads,
  removeLinkedInUploads,
} from "@/lib/linkedin-upload-storage";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { requireFeature } from "@/lib/users";
import { after } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 8 * 1024;
const UPLOAD_REQUESTS_PER_HOUR = 6;
const CLEANUP_REQUESTS_PER_HOUR = 8;
const OPPORTUNISTIC_PURGE_INTERVAL_MS = 15 * 60 * 1_000;

let lastPurgeScheduledAt = 0;

function hasOnlyUploads(body: Record<string, unknown>): boolean {
  const keys = Object.keys(body);
  return keys.length === 1 && keys[0] === "uploads";
}

function uploadProblem(request: Request, error: unknown): Response {
  if (error instanceof LinkedInUploadValidationError) {
    return apiProblem(request, error.status, error.code, error.message);
  }
  if (error instanceof LinkedInUploadStorageError) {
    return apiProblem(request, error.status, error.code, error.message, error.status >= 500);
  }
  throw error;
}

function scheduleExpiredUploadPurge(request: Request): void {
  const now = Date.now();
  if (now - lastPurgeScheduledAt < OPPORTUNISTIC_PURGE_INTERVAL_MS) return;
  lastPurgeScheduledAt = now;
  after(async () => {
    try {
      await purgeExpiredLinkedInUploads();
    } catch (error) {
      lastPurgeScheduledAt = 0;
      apiLogError(request, "linkedin.uploads_purge_failed", error);
    }
  });
}

async function authorize(
  request: Request,
  rateLimit: { feature: "linkedin_upload" | "linkedin_upload_cleanup"; limit: number } | null,
) {
  const gate = await requireFeature("linkedin", request);
  if (gate.response || !rateLimit) return gate;
  const limited = await enforceFixedWindowLimit(
    gate.user.id,
    rateLimit.feature,
    rateLimit.limit,
    60 * 60,
  );
  return limited ? { response: limited } : gate;
}

async function POSTHandler(request: Request) {
  const gate = await authorize(request, { feature: "linkedin_upload", limit: UPLOAD_REQUESTS_PER_HOUR });
  if (gate.response) return gate.response;
  try {
    const body = await readApiJson(request, MAX_REQUEST_BYTES);
    if (!hasOnlyUploads(body)) {
      return apiProblem(
        request,
        400,
        "INVALID_UPLOAD_REQUEST",
        "The request body must contain only uploads.",
      );
    }
    const uploadTargets = await createLinkedInSignedUploadTargets(gate.user.id, body.uploads);
    scheduleExpiredUploadPurge(request);
    return apiData(request, { uploadTargets }, 201);
  } catch (error) {
    return uploadProblem(request, error);
  }
}

export const POST = withApiContract(POSTHandler);

async function DELETEHandler(request: Request) {
  const gate = await authorize(request, { feature: "linkedin_upload_cleanup", limit: CLEANUP_REQUESTS_PER_HOUR });
  if (gate.response) return gate.response;
  try {
    const body = await readApiJson(request, MAX_REQUEST_BYTES);
    if (!hasOnlyUploads(body)) {
      return apiProblem(
        request,
        400,
        "INVALID_UPLOAD_REQUEST",
        "The request body must contain only uploads.",
      );
    }
    const uploads = Array.isArray(body.uploads) ? body.uploads : [];
    await removeLinkedInUploads(gate.user.id, uploads);
    return apiData(request, { removed: true, count: uploads.length });
  } catch (error) {
    return uploadProblem(request, error);
  }
}

export const DELETE = withApiContract(DELETEHandler);
