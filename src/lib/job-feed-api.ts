import "server-only";

import type { NextResponse } from "next/server";

import { apiLogError, apiProblem, isApiUuid } from "./api-contract";
import { JobFeedUnavailableError } from "./job-ingestion";
import { JobSaveInProgressError } from "./job-recommendations";

export function jobFeedFailure(request: Request, error: unknown): NextResponse {
  if (error instanceof JobSaveInProgressError) return apiProblem(request, 409, "JOB_SAVE_IN_PROGRESS", error.message, true);
  if (error instanceof JobFeedUnavailableError) return apiProblem(request, 503, "JOB_FEED_UNAVAILABLE", error.message, true);
  apiLogError(request, "job_feed_failed", error);
  return apiProblem(request, 500, "JOB_FEED_FAILED", "The job feed request failed.", true);
}

export function invalidPostingId(request: Request, id: string): NextResponse | null {
  return isApiUuid(id) ? null : apiProblem(request, 404, "JOB_NOT_FOUND", "That job is no longer available.");
}
