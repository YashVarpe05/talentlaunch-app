import assert from "node:assert/strict";
import {
  sanitizeAnalyticsPath,
  sanitizeSentryEvent,
  sanitizeTelemetry,
  telemetrySampleRate,
} from "../src/lib/telemetry-privacy";

const event = sanitizeSentryEvent({
  type: undefined,
  message: "Failure for person@example.com with bearer secret-token-value",
  user: { id: "user_123", email: "person@example.com", ip_address: "127.0.0.1" },
  request: { method: "POST", url: "https://talentlaunch.test/api/resume/check?email=person@example.com", data: "resume text" },
  extra: { resumeText: "private resume", operation: "parse" },
});

assert.deepEqual(event.user, { id: "user_123" });
assert.deepEqual(event.request, { method: "POST", url: "https://talentlaunch.test/api/resume/check" });
assert.equal(event.extra?.resumeText, "[Filtered]");
assert.equal(event.extra?.operation, "parse");
assert.doesNotMatch(event.message ?? "", /person@example\.com|secret-token-value/);
assert.equal((sanitizeTelemetry({ jobDescription: "private", count: 2 }) as Record<string, unknown>).jobDescription, "[Filtered]");
assert.equal(telemetrySampleRate("2", 0.1), 0.1);
assert.equal(telemetrySampleRate("0.25", 0.1), 0.25);
assert.equal(sanitizeAnalyticsPath("/dashboard/admin/users/user_2abc"), "/dashboard/admin/users/:id");
assert.equal(
  sanitizeAnalyticsPath("/api/applications/123e4567-e89b-12d3-a456-426614174000"),
  "/api/applications/:id",
);

console.log("telemetry privacy tests passed");
