import "server-only";
import { NextResponse } from "next/server";
import { apiData, apiProblem, apiRequestId, isApiUuid, readApiJson } from "./api-contract";
import { ResumeFoundationUnavailableError, ResumeRepositoryError } from "./resume-repository";
import { ResumeServiceError } from "./resume-service";

export const resumeRequestId = apiRequestId;

export function isResumeUuid(value: string): boolean {
  return isApiUuid(value);
}

export function resumeData<T>(request: Request, data: T, status = 200, extraMeta: Record<string, unknown> = {}): NextResponse {
  return apiData(request, data, status, extraMeta);
}

export function resumeProblem(
  request: Request,
  status: number,
  code: string,
  detail: string,
  retryable = false,
  fieldErrors?: Record<string, string>,
): NextResponse {
  return apiProblem(request, status, code, detail, retryable, fieldErrors);
}

export async function readResumeJson(request: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  try {
    return await readApiJson(request, maxBytes);
  } catch (error) {
    if (error instanceof Error && "status" in error && "code" in error) {
      const apiError = error as Error & { status: number; code: string };
      throw new ResumeServiceError(apiError.code === "PAYLOAD_TOO_LARGE" ? "UPLOAD_TOO_LARGE" : "DOCUMENT_SCHEMA_INVALID", apiError.message, apiError.status);
    }
    throw error;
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
