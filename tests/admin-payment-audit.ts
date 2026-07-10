import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { auditColumnsFromMetadata, redactSensitive } from "../src/lib/admin-audit";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const migration = source("supabase/migrations/20260709215130_payment_audit_enhancement.sql");
const schema = source("supabase/schema.sql");
const paymentPage = source("src/app/dashboard/admin/payments/page.tsx");
const auditPage = source("src/app/dashboard/admin/audit/page.tsx");
const webhook = source("src/app/api/payments/webhook/route.ts");

for (const sql of [migration, schema]) {
  for (const table of ["notification_templates", "subscription_reminder_rules", "notification_deliveries", "user_notifications", "admin_audit_settings", "admin_audit_archives"]) {
    assert.ok(sql.includes(`create table if not exists public.${table}`), `${table} is created idempotently`);
    assert.ok(sql.includes(`alter table public.${table} enable row level security`), `${table} enables RLS`);
    assert.ok(sql.includes(`revoke all on table public.${table} from anon, authenticated`), `${table} revokes browser roles`);
    assert.ok(sql.includes(`grant all on table public.${table} to service_role`), `${table} grants service-role access`);
  }
  assert.ok(sql.includes("payments_verification_status_check"), "payment verification status is constrained");
  assert.ok(sql.includes("'trial', 'past_due', 'suspended'"), "subscription operations share the complete status contract");
  assert.ok(sql.includes("'payment_completed', 'plan_activated', 'renewed'"), "subscription timeline event types are complete");
  assert.ok(sql.includes("admin_audit_logs_request_idx"), "request IDs are indexed");
  assert.ok(sql.includes("'payment-proofs', 'payment-proofs', false"), "payment proof storage is private");
  assert.ok(sql.includes("unique (rule_id, user_id, channel, scheduled_for)"), "reminders are idempotent");
}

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
