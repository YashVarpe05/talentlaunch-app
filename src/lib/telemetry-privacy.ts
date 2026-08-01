const REDACTED = "[Filtered]";
const SENSITIVE_KEY = /(?:authorization|cookie|secret|token|password|resume|job.?description|prompt|completion|content|body|email|phone|address|payment|card|razorpay)/i;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BEARER = /\b(?:bearer\s+|sk-|pk-)[A-Za-z0-9._-]{8,}\b/gi;
const URL_IN_TEXT = /\bhttps?:\/\/[^\s"'<>]+/gi;

type SentryEventPayload = {
  message?: string;
  user?: { id?: string | number };
  request?: { method?: string; url?: string };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  exception?: { values?: Array<{ value?: string }> };
  breadcrumbs?: Array<{ message?: string; data?: Record<string, unknown> }>;
};

type SentrySpanPayload = {
  data: Record<string, unknown>;
  description?: string;
};

type SentryTransactionPayload = SentryEventPayload & {
  spans?: SentrySpanPayload[];
};

function safeText(value: string): string {
  return value
    .replace(EMAIL, REDACTED)
    .replace(BEARER, REDACTED)
    .replace(URL_IN_TEXT, (url) => stripUrlDetails(url) ?? "")
    .slice(0, 1_000);
}

function isUrlField(key: string): boolean {
  const normalized = key.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  return normalized === "url"
    || normalized === "uri"
    || normalized === "href"
    || normalized === "url.full"
    || /(?:^|[._-])(?:url|uri|href|url_full)$/.test(normalized);
}

function isQueryField(key: string): boolean {
  const normalized = key.toLowerCase();
  return normalized === "query"
    || normalized.endsWith(".query")
    || normalized.endsWith("_query");
}

export function sanitizeTelemetry(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[Truncated]";
  if (typeof value === "string") return safeText(value);
  if (typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeTelemetry(item, depth + 1));

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 40)
      .map(([key, item]) => [
        key,
        SENSITIVE_KEY.test(key) || isQueryField(key)
          ? REDACTED
          : isUrlField(key) && typeof item === "string"
            ? stripUrlDetails(item)
            : sanitizeTelemetry(item, depth + 1),
      ]),
  );
}

export function stripUrlDetails(value: string | undefined): string | undefined {
  if (!value) return value;
  try {
    const url = new URL(value, "http://localhost");
    return url.origin === "http://localhost" ? url.pathname : `${url.origin}${url.pathname}`;
  } catch {
    return value.split(/[?#]/, 1)[0];
  }
}

export function telemetrySampleRate(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1 ? parsed : fallback;
}

export function sanitizeAnalyticsPath(pathname: string): string {
  return pathname
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,36}(?=\/|$)/gi, "/:id")
    .replace(/(\/dashboard\/admin\/users)\/[^/]+/i, "$1/:id");
}

function sanitizeSentryEventFields<T extends SentryEventPayload>(event: T): T {
  event.message = event.message ? safeText(event.message) : event.message;
  event.user = event.user?.id ? { id: event.user.id } : undefined;
  if (event.request) event.request = { method: event.request.method, url: stripUrlDetails(event.request.url) };
  event.extra = sanitizeTelemetry(event.extra) as typeof event.extra;
  event.contexts = sanitizeTelemetry(event.contexts) as typeof event.contexts;
  event.exception = event.exception
    ? {
        ...event.exception,
        values: event.exception.values?.map((value) => ({
          ...value,
          value: value.value ? safeText(value.value) : value.value,
        })),
      }
    : event.exception;
  event.breadcrumbs = event.breadcrumbs?.map((breadcrumb) => ({
    ...breadcrumb,
    message: breadcrumb.message ? safeText(breadcrumb.message) : undefined,
    data: sanitizeTelemetry(breadcrumb.data) as typeof breadcrumb.data,
  }));
  return event;
}

export function sanitizeSentrySpan<T extends SentrySpanPayload>(span: T): T {
  const data = Object.fromEntries(
    Object.entries(span.data).map(([key, value]) => [
      key,
      isQueryField(key)
        ? REDACTED
        : isUrlField(key) && typeof value === "string"
          ? stripUrlDetails(value)
          : sanitizeTelemetry(value),
    ]),
  );
  return {
    ...span,
    description: span.description ? safeText(span.description) : span.description,
    data,
  } as T;
}

export function sanitizeSentryEvent<T extends SentryEventPayload>(event: T): T {
  return sanitizeSentryEventFields(event);
}

export function sanitizeSentryTransaction<T extends SentryTransactionPayload>(event: T): T {
  const sanitized = sanitizeSentryEventFields(event);
  sanitized.spans = sanitized.spans?.map(sanitizeSentrySpan);
  return sanitized;
}
