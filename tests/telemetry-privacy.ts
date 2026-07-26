import assert from "node:assert/strict";
import {
  sanitizeAnalyticsPath,
  sanitizeSentryEvent,
  sanitizeSentrySpan,
  sanitizeSentryTransaction,
  sanitizeTelemetry,
  telemetrySampleRate,
} from "../src/lib/telemetry-privacy";

const event = sanitizeSentryEvent({
  type: undefined,
  message: "Failure for person@example.com with bearer secret-token-value",
  user: { id: "user_123", email: "person@example.com", ip_address: "127.0.0.1" },
  request: { method: "POST", url: "https://talentlaunch.test/api/resume/check?email=person@example.com", data: "resume text" },
  extra: { resumeText: "private resume", operation: "parse" },
  breadcrumbs: [{
    category: "fetch",
    data: {
      method: "PUT",
      url: "https://project.supabase.co/storage/v1/object/upload/sign/private/path?token=secret-upload-token",
    },
  }],
});

assert.deepEqual(event.user, { id: "user_123" });
assert.deepEqual(event.request, { method: "POST", url: "https://talentlaunch.test/api/resume/check" });
assert.equal(event.extra?.resumeText, "[Filtered]");
assert.equal(event.extra?.operation, "parse");
assert.equal(
  event.breadcrumbs?.[0]?.data?.url,
  "https://project.supabase.co/storage/v1/object/upload/sign/private/path",
);
assert.doesNotMatch(event.message ?? "", /person@example\.com|secret-token-value/);
assert.equal((sanitizeTelemetry({ jobDescription: "private", count: 2 }) as Record<string, unknown>).jobDescription, "[Filtered]");
assert.equal(telemetrySampleRate("2", 0.1), 0.1);
assert.equal(telemetrySampleRate("0.25", 0.1), 0.25);
assert.equal(sanitizeAnalyticsPath("/dashboard/admin/users/user_2abc"), "/dashboard/admin/users/:id");
assert.equal(
  sanitizeAnalyticsPath("/api/applications/123e4567-e89b-12d3-a456-426614174000"),
  "/api/applications/:id",
);

const span = sanitizeSentrySpan({
  data: {
    "http.url": "https://project.supabase.co/storage/v1/object/upload/sign/private/path?token=secret-upload-token",
    "url.full": "https://project.supabase.co/storage/v1/object/upload/sign/private/path?token=secret-upload-token",
    "url.query": "token=secret-upload-token",
  },
  description: "PUT https://project.supabase.co/storage/v1/object/upload/sign/private/path?token=secret-upload-token",
  span_id: "1234567890abcdef",
  trace_id: "1234567890abcdef1234567890abcdef",
  start_timestamp: 1,
});
assert.equal(span.data["http.url"], "https://project.supabase.co/storage/v1/object/upload/sign/private/path");
assert.equal(span.data["url.full"], "https://project.supabase.co/storage/v1/object/upload/sign/private/path");
assert.equal(span.data["url.query"], "[Filtered]");
assert.doesNotMatch(span.description ?? "", /secret-upload-token/);

const transaction = sanitizeSentryTransaction({
  type: "transaction",
  transaction: "/dashboard/linkedin",
  spans: [{
    data: {
      "url.full": "https://project.supabase.co/storage/v1/object/upload/sign/private/path?token=secret-upload-token",
    },
    span_id: "abcdef1234567890",
    trace_id: "abcdef1234567890abcdef1234567890",
    start_timestamp: 1,
  }],
});
assert.equal(
  transaction.spans?.[0]?.data["url.full"],
  "https://project.supabase.co/storage/v1/object/upload/sign/private/path",
);

console.log("telemetry privacy tests passed");
