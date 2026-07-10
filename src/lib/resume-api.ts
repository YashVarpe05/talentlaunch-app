import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ResumeFoundationUnavailableError, ResumeRepositoryError } from "./resume-repository";
import { ResumeServiceError } from "./resume-service";

const requestIds = new WeakMap<Request, string>();

export function resumeRequestId(request: Request): string {
  const existing = requestIds.get(request);
  if (existing) return existing;
  const supplied = request.headers.get("x-request-id")?.trim();
  const requestId = supplied && /^[A-Za-z0-9._:-]{8,128}$/.test(supplied) ? supplied : randomUUID();
  requestIds.set(request, requestId);
  return requestId;
}

export function isResumeUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function resumeData<T>(request: Request, data: T, status = 200, extraMeta: Record<string, unknown> = {}): NextResponse {
  const response = NextResponse.json(
    { data, meta: { requestId: resumeRequestId(request), schemaVersion: "1.0", ...extraMeta } },
    { status },
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function resumeProblem(
  request: Request,
  status: number,
  code: string,
  detail: string,
  retryable = false,
  fieldErrors?: Record<string, string>,
): NextResponse {
  const requestId = resumeRequestId(request);
  const response = NextResponse.json(
    {
      type: `https://talentlaunch.dev/problems/${code.toLowerCase().replace(/_/g, "-")}`,
      title: status >= 500 ? "Resume service unavailable" : "Resume request could not be completed",
      status,
      detail,
      instance: new URL(request.url).pathname,
      code,
      error: detail,
      requestId,
      retryable,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
    { status },
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function readResumeJson(request: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new ResumeServiceError("UPLOAD_TOO_LARGE", "The request body is too large.", 413);
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw new ResumeServiceError("UPLOAD_TOO_LARGE", "The request body is too large.", 413);
  try {
    const value = JSON.parse(text || "{}") as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("object required");
    return value as Record<string, unknown>;
  } catch {
    throw new ResumeServiceError("DOCUMENT_SCHEMA_INVALID", "The request body must be a JSON object.", 400);
  }
}

export function handleResumeApiError(request: Request, error: unknown): NextResponse {
  if (error instanceof ResumeServiceError) {
    return resumeProblem(request, error.status, error.code, error.message, error.retryable);
  }
  if (error instanceof ResumeFoundationUnavailableError) {
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Resume Foundation is not available. Apply the latest database migration.", true);
  }
  if (error instanceof ResumeRepositoryError) {
    const status = error.code === "RESUME_NOT_FOUND" ? 404 : error.code.includes("CONFLICT") ? 409 : 503;
    return resumeProblem(request, status, error.code, error.message, status >= 500);
  }
  console.error("[resume-api] unhandled failure:", error instanceof Error ? error.message : "unknown error");
  return resumeProblem(request, 500, "DEPENDENCY_UNAVAILABLE", "The resume request could not be completed.", true);
}
