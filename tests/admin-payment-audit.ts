import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { auditColumnsFromMetadata, redactSensitive } from "../src/lib/admin-audit";
import {
  isScheduledReminderDue,
  scheduledReminderFor,
} from "../src/lib/admin-payment-operations";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const migration = source("supabase/migrations/20260709215130_payment_audit_enhancement.sql");
const accountDeletionMigration = source("supabase/migrations/20260723223523_linkedin_upload_manifest.sql");
const schema = source("supabase/schema.sql");
const adminAudit = source("src/lib/admin-audit.ts");
const paymentPage = source("src/app/dashboard/admin/payments/page.tsx");
const auditPage = source("src/app/dashboard/admin/audit/page.tsx");
const webhook = source("src/app/api/payments/webhook/route.ts");
const reminderRoute = source("src/app/api/admin/reminders/run/route.ts");
const domainEventsRoute = source("src/app/api/internal/jobs/domain-events/route.ts");
const jobFeedRoute = source("src/app/api/internal/jobs/job-feed/route.ts");
const vercelConfig = JSON.parse(source("vercel.json")) as {
  crons?: Array<{ path?: string; schedule?: string }>;
};

for (const sql of [migration, schema]) {
  for (const table of ["notification_templates", "subscription_reminder_rules", "notification_deliveries", "user_notifications", "admin_audit_settings"]) {
    assert.ok(sql.includes(`create table if not exists public.${table}`), `${table} is created idempotently`);
    assert.ok(sql.includes(`alter table public.${table} enable row level security`), `${table} enables RLS`);
    assert.ok(sql.includes(`revoke all on table public.${table} from anon, authenticated`), `${table} revokes browser roles`);
    assert.ok(sql.includes(`grant all on table public.${table} to service_role`), `${table} grants service-role access`);
  }
  assert.ok(sql.includes("create table if not exists public.admin_audit_archives"), "admin_audit_archives is created idempotently");
  assert.ok(sql.includes("alter table public.admin_audit_archives enable row level security"), "admin_audit_archives enables RLS");
  assert.ok(sql.includes("revoke all on table public.admin_audit_archives from anon, authenticated"), "admin_audit_archives revokes browser roles");
  assert.ok(sql.includes("payments_verification_status_check"), "payment verification status is constrained");
  assert.ok(sql.includes("'trial', 'past_due', 'suspended'"), "subscription operations share the complete status contract");
  assert.ok(sql.includes("'payment_completed', 'plan_activated', 'renewed'"), "subscription timeline event types are complete");
  assert.ok(sql.includes("admin_audit_logs_request_idx"), "request IDs are indexed");
  assert.ok(sql.includes("'payment-proofs', 'payment-proofs', false"), "payment proof storage is private");
  assert.ok(sql.includes("unique (rule_id, user_id, channel, scheduled_for)"), "reminders are idempotent");
}
assert.ok(
  accountDeletionMigration.includes(
    "revoke insert, update, delete '"
      + "\n      || 'on table public.admin_audit_archives from service_role",
  ),
  "archive writes are restricted to the atomic owner-running RPC",
);
assert.ok(
  schema.includes("grant select on table public.admin_audit_archives to service_role"),
  "fresh schema bootstrap leaves service role with read-only archive-table access",
);
assert.ok(
  schema.includes("create trigger admin_audit_archives_immutable"),
  "fresh schema bootstrap reapplies archive immutability after creating the table",
);

const archiveFunction = adminAudit.slice(
  adminAudit.indexOf("export async function archiveExpiredAuditLogs"),
  adminAudit.indexOf("export function redactSensitive"),
);
assert.match(archiveFunction, /\.rpc\("archive_expired_admin_audit_logs"/);
assert.match(archiveFunction, /p_limit: 1000/);
assert.match(archiveFunction, /settings\.retentionDays \* 86_400_000/);
assert.doesNotMatch(archiveFunction, /\.from\("admin_audit_logs"\)/);
assert.doesNotMatch(archiveFunction, /\.from\("admin_audit_archives"\)/);
assert.doesNotMatch(archiveFunction, /\.upsert\(/);
assert.doesNotMatch(archiveFunction, /\.delete\(/);

const columns = auditColumnsFromMetadata("admin_1", "user", "user_2", {
  module: "subscriptions",
  reason: "Extend access",
  changes: { plan: { previous: "free", next: "resume_ats" } },
  method: "manual",
});
assert.equal(columns.affectedUserId, "user_2");
assert.equal(columns.module, "subscriptions");
assert.deepEqual(columns.previousValue, { plan: "free" });
assert.deepEqual(columns.newValue, { plan: "resume_ats" });

assert.deepEqual(redactSensitive({ apiKey: "secret", nested: { token: "secret", safe: "visible" } }), {
  apiKey: "[REDACTED]",
  nested: { token: "[REDACTED]", safe: "visible" },
});

const scheduledAt = Date.parse("2026-07-24T09:00:00.000Z");
assert.equal(isScheduledReminderDue("2026-07-24T09:00:00.000Z", scheduledAt - 1), false);
assert.equal(isScheduledReminderDue("2026-07-24T09:00:00.000Z", scheduledAt), true);
assert.equal(isScheduledReminderDue("2026-07-24T09:00:00.000Z", scheduledAt + 1), true);
assert.equal(isScheduledReminderDue("2026-07-24T09:00:00.000Z", scheduledAt + 72 * 60 * 60 * 1_000), true);
assert.equal(isScheduledReminderDue("2026-07-24T09:00:00.000Z", scheduledAt + 72 * 60 * 60 * 1_000 + 1), false);
assert.equal(isScheduledReminderDue("not-a-date", scheduledAt), false);
assert.equal(
  scheduledReminderFor(
    Date.parse("2026-07-31T23:45:00.000+05:30"),
    7,
    "09:00:00",
  ),
  "2026-07-24T09:00:00.000Z",
);
assert.equal(
  scheduledReminderFor(Date.parse("2026-07-31T00:00:00.000Z"), -1, "17:30"),
  "2026-08-01T17:30:00.000Z",
);
assert.equal(scheduledReminderFor(Number.NaN, 7, "09:00"), null);
assert.equal(scheduledReminderFor(scheduledAt, 366, "09:00"), null);
assert.equal(scheduledReminderFor(scheduledAt, 7, "25:00"), null);

for (const [name, route] of [["reminders", reminderRoute], ["domain events", domainEventsRoute], ["job feed", jobFeedRoute]] as const) {
  assert.match(route, /export const GET = withApiContract\(scheduledHandler, \{ csrfProtection: false \}\)/, `${name} supports authenticated Vercel GET invocations`);
  assert.match(route, /export const POST = withApiContract\(scheduledHandler, \{ csrfProtection: false \}\)/, `${name} retains authenticated POST compatibility`);
  assert.match(route, /safeEqual\(/, `${name} compares the cron credential safely`);
}
assert.deepEqual(vercelConfig.crons, [
  { path: "/api/internal/jobs/domain-events", schedule: "17 0 * * *" },
  { path: "/api/admin/reminders/run", schedule: "17 23 * * *" },
  { path: "/api/internal/jobs/learning-catalog", schedule: "41 1 * * *" },
  { path: "/api/internal/jobs/job-feed", schedule: "47 1 * * *" },
]);

for (const marker of ["Total revenue", "Revenue this month", "Revenue by gateway", "Payment operation", "Manage subscription", "Run due reminders", "Invoice PDF", "Proof and verification"]) {
  assert.ok(paymentPage.includes(marker), `payment admin includes ${marker}`);
}
assert.ok(paymentPage.includes('<option value="suspended">Suspended</option>'), "subscriptions can be suspended from payments");
for (const marker of ["Affected user", "Previous value", "New value", "AI activity", "Retention and archive", "format) =>", "Success", "All severities"]) {
  assert.ok(auditPage.includes(marker), `audit admin includes ${marker}`);
}
assert.ok(webhook.includes("payment.webhook_rejected"), "rejected webhooks are audited");
assert.ok(webhook.includes("payment.webhook_processed"), "processed webhooks are audited");
assert.ok(!/recordAdminAudit[\s\S]{0,250}\braw\b/.test(webhook), "raw webhook bodies are not written to audit metadata");

console.log("admin payment and audit enhancement tests passed");
