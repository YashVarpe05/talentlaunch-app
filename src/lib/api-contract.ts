import "server-only";

import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

export const API_SCHEMA_VERSION = "1.0";

type ApiContext = { requestId: string; startedAt: number };

type ApiContractOptions = {
  csrfProtection?: boolean;
};

const requestContexts = new WeakMap<Request, ApiContext>();
const REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

function context(request: Request): ApiContext {
  const current = requestContexts.get(request);
  if (current) return current;
  const supplied = request.headers.get("x-request-id")?.trim() ?? "";
  const value = { requestId: REQUEST_ID.test(supplied) ? supplied : randomUUID(), startedAt: performance.now() };
  requestContexts.set(request, value);
  return value;
}

function timestamp(): string {
  return new Date().toISOString();
}

function defaultCode(status: number): string {
  if (status === 400 || status === 422) return "VALIDATION_FAILED";
  if (status === 401) return "AUTHENTICATION_REQUIRED";
  if (status === 402) return "PAYMENT_REQUIRED";
  if (status === 403) return "AUTHORIZATION_DENIED";
  if (status === 404) return "RESOURCE_NOT_FOUND";
  if (status === 409) return "CONFLICT";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 415) return "UNSUPPORTED_MEDIA_TYPE";
  if (status === 429) return "RATE_LIMITED";
  if (status >= 500) return "DEPENDENCY_UNAVAILABLE";
  return "REQUEST_FAILED";
}

function problemTitle(status: number): string {
  if (status === 400) return "Invalid request";
  if (status === 401) return "Authentication required";
  if (status === 402) return "Payment required";
  if (status === 403) return "Access denied";
  if (status === 404) return "Resource not found";
  if (status === 409) return "Request conflict";
  if (status === 413) return "Payload too large";
  if (status === 415) return "Unsupported media type";
  if (status === 422) return "Validation failed";
  if (status === 429) return "Rate limit exceeded";
  return status >= 500 ? "Service unavailable" : "Request could not be completed";
}

function responseHeaders(request: Request, headers?: HeadersInit): Headers {
  const values = new Headers(headers);
  values.set("x-request-id", apiRequestId(request));
  values.set("x-response-timestamp", timestamp());
  return values;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function expectedOrigins(request: Request): Set<string> {
  const url = new URL(request.url);
  return new Set([url.origin]);
}

function enforceSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new ApiError(403, "CROSS_SITE_REQUEST_BLOCKED", "Cross-site mutation requests are not allowed.");
  }

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    let normalized: string;
    try {
      normalized = new URL(origin).origin;
    } catch {
      throw new ApiError(403, "CROSS_SITE_REQUEST_BLOCKED", "The request origin is invalid.");
    }
    if (!expectedOrigins(request).has(normalized)) {
      throw new ApiError(403, "CROSS_SITE_REQUEST_BLOCKED", "The request origin is not allowed.");
    }
    return;
  }

  // Bearer-authenticated and cookie-free server requests are not vulnerable to
  // browser CSRF. Cookie-authenticated browser mutations must send Origin.
  if (request.headers.has("authorization") || !request.headers.has("cookie")) return;
  throw new ApiError(403, "CROSS_SITE_REQUEST_BLOCKED", "An Origin header is required for this request.");
}

export function apiRequestId(request: Request): string {
  return context(request).requestId;
}

export function apiLogError(request: Request, event: string, error: unknown): void {
  if (process.env.NODE_ENV === "test" || isLocalPlaywrightRuntime()) return;
  Sentry.captureException(error, {
    tags: {
      event,
      request_id: apiRequestId(request),
      method: request.method,
      path: new URL(request.url).pathname,
    },
  });
  console.error(JSON.stringify({
    event,
    requestId: apiRequestId(request),
    method: request.method,
    path: new URL(request.url).pathname,
    error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 500) } : { name: "UnknownError" },
    timestamp: timestamp(),
  }));
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function apiData<T>(
  request: Request,
  data: T,
  status = 200,
  extraMeta: Record<string, unknown> = {},
): NextResponse {
  const compatibilityFields = isRecord(data) ? data : {};
  return NextResponse.json(
    {
      ...compatibilityFields,
      data,
      meta: { ...extraMeta, requestId: apiRequestId(request), timestamp: timestamp(), schemaVersion: API_SCHEMA_VERSION },
    },
    { status, headers: responseHeaders(request, { "Cache-Control": "private, no-store" }) },
  );
}

export function apiProblem(
  request: Request,
  status: number,
  code: string,
  detail: string,
  retryable = false,
  fieldErrors?: Record<string, string>,
  headers?: HeadersInit,
): NextResponse {
  const requestId = apiRequestId(request);
  return NextResponse.json(
    {
      type: `https://talentlaunch.dev/problems/${code.toLowerCase().replace(/_/g, "-")}`,
      title: problemTitle(status),
      status,
      detail,
      instance: new URL(request.url).pathname,
      code,
      error: detail,
      requestId,
      timestamp: timestamp(),
      retryable,
      ...(fieldErrors ? { fieldErrors } : {}),
    },
    {
      status,
      headers: (() => {
        const values = responseHeaders(request, headers);
        values.set("Cache-Control", "private, no-store");
        values.set("Content-Type", "application/problem+json");
        values.delete("Content-Length");
        return values;
      })(),
    },
  );
}

export async function readApiJson(request: Request, maxBytes = 16_384): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType && !contentType.includes("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
  try {
    const value = JSON.parse(text || "{}") as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("object required");
    return value as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "VALIDATION_FAILED", "The request body must be a JSON object.");
  }
}

export function parseApiPagination(request: Request, defaults: { limit?: number; maxLimit?: number } = {}) {
  const url = new URL(request.url);
  const fallback = defaults.limit ?? 20;
  const maximum = defaults.maxLimit ?? 100;
  const raw = url.searchParams.get("limit");
  const limit = raw === null ? fallback : Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > maximum) {
    throw new ApiError(400, "VALIDATION_FAILED", `limit must be an integer between 1 and ${maximum}.`, false, { limit: "Invalid pagination limit." });
  }
  const cursor = url.searchParams.get("cursor")?.trim() || null;
  if (cursor && cursor.length > 512) throw new ApiError(400, "VALIDATION_FAILED", "cursor is invalid.", false, { cursor: "Invalid pagination cursor." });
  return { limit, cursor };
}

export function decodeApiOffsetCursor(cursor: string | null): number {
  if (!cursor) return 0;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    if (!/^\d{1,9}$/.test(decoded)) throw new Error("invalid cursor");
    return Number(decoded);
  } catch {
    throw new ApiError(400, "VALIDATION_FAILED", "cursor is invalid.", false, { cursor: "Invalid pagination cursor." });
  }
}

export function encodeApiOffsetCursor(offset: number): string {
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("offset must be a non-negative integer");
  return Buffer.from(String(offset), "utf8").toString("base64url");
}

export function isApiUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

async function normalizeJsonResponse(request: Request, response: Response): Promise<Response> {
  const body = await response.clone().json().catch(() => null) as unknown;
  if (response.status >= 400) {
    const source = isRecord(body) ? body : {};
    const embeddedStatus = Number(source.status);
    const status = Number.isInteger(embeddedStatus) && embeddedStatus === response.status
      ? embeddedStatus
      : response.status;
    const detail = typeof source.detail === "string"
      ? source.detail
      : typeof source.error === "string"
        ? source.error
        : typeof source.message === "string"
          ? source.message
          : "The request could not be completed.";
    return apiProblem(
      request,
      status,
      typeof source.code === "string" ? source.code : defaultCode(status),
      detail,
      source.retryable === true || status >= 500,
      isRecord(source.fieldErrors) ? source.fieldErrors as Record<string, string> : undefined,
      response.headers,
    );
  }

  const source = isRecord(body) ? body : null;
  const existingData = source && "data" in source && isRecord(source.meta) ? source.data : body;
  const existingMeta = source && isRecord(source.meta) ? source.meta : {};
  const compatibilityFields = source
    ? Object.fromEntries(Object.entries(source).filter(([key]) => key !== "data" && key !== "meta"))
    : {};
  const canonical = {
    ...compatibilityFields,
    data: existingData,
    meta: {
      ...existingMeta,
      requestId: apiRequestId(request),
      timestamp: timestamp(),
      schemaVersion: API_SCHEMA_VERSION,
    },
  };
  const headers = responseHeaders(request, response.headers);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, no-store");
  return NextResponse.json(canonical, { status: response.status, headers });
}

function logRequest(request: Request, response: Response, startedAt: number): void {
  if (process.env.NODE_ENV === "test" || isLocalPlaywrightRuntime()) return;
  const event = {
    event: "api_request",
    requestId: apiRequestId(request),
    method: request.method,
    path: new URL(request.url).pathname,
    status: response.status,
    durationMs: Math.max(0, Math.round((performance.now() - startedAt) * 10) / 10),
    timestamp: timestamp(),
  };
  const output = JSON.stringify(event);
  if (response.status >= 500) console.error(output);
  else if (response.status >= 400) console.warn(output);
  else console.info(output);
}

async function finalizeResponse(request: Request, response: Response): Promise<Response> {
  const startedAt = context(request).startedAt;
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  const isDownload = response.headers.has("content-disposition");
  let finalized = response;
  if (!isDownload && (contentType.includes("application/json") || contentType.includes("application/problem+json"))) {
    finalized = await normalizeJsonResponse(request, response);
  } else {
    const headers = responseHeaders(request, response.headers);
    finalized = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  finalized.headers.set("Server-Timing", `app;dur=${Math.max(0, performance.now() - startedAt).toFixed(1)}`);
  logRequest(request, finalized, startedAt);
  return finalized;
}

export function withApiContract<TRequest extends Request, TArgs extends unknown[]>(
  handler: (request: TRequest, ...args: TArgs) => Response | Promise<Response>,
  options: ApiContractOptions = {},
): (request: TRequest, ...args: TArgs) => Promise<Response> {
  return async (request: TRequest, ...args: TArgs) => {
    context(request);
    try {
      if (options.csrfProtection !== false) enforceSameOrigin(request);
      return await finalizeResponse(request, await handler(request, ...args));
    } catch (error) {
      if (!(error instanceof ApiError)) apiLogError(request, "api.unhandled_error", error);
      const response = error instanceof ApiError
        ? apiProblem(request, error.status, error.code, error.message, error.retryable, error.fieldErrors)
        : apiProblem(request, 500, "INTERNAL_ERROR", "The request could not be completed.", true);
      return finalizeResponse(request, response);
    }
  };
}
