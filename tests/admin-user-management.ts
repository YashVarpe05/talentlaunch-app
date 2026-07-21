import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildAdminUserDataSource, buildAdminUserPaymentSummary, buildFieldChanges } from "../src/lib/admin-user-management";
import { appUserAllowsFeature, type AppUser } from "../src/lib/users";
import { parseUserSettings } from "../src/lib/user-settings";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const migration = source("supabase/migrations/20260709200629_admin_user_management.sql");
const schema = source("supabase/schema.sql");
const management = source("src/lib/admin-user-management.ts");
const actions = source("src/app/dashboard/admin/users/[userId]/actions.ts");
const detailPage = source("src/app/dashboard/admin/users/[userId]/page.tsx");
const serverAuth = source("src/lib/server-auth.ts");
const users = source("src/lib/users.ts");
const admin = source("src/lib/admin.ts");

const changes = buildFieldChanges(
  { name: "Before", skills: ["React"], unchanged: null },
  { name: "After", skills: ["React", "Next.js"], unchanged: null },
);
assert.deepEqual(changes, {
  name: { previous: "Before", next: "After" },
  skills: { previous: ["React"], next: ["React", "Next.js"] },
});

assert.deepEqual(buildAdminUserPaymentSummary([
  { status: "paid", amount: 10_000, final_amount: 9_000, currency: "inr" },
  { status: "captured", amount: 5_000, currency: "INR" },
  { status: "paid", amount: 2_500, currency: "USD" },
  { status: "paid", amount: 9_999, currency: "INR", refund_id: "rfnd_1" },
  { status: "failed", amount: 4_000, currency: "INR" },
  { status: "cancelled", amount: 3_000, currency: "INR" },
  { status: "created", amount: 2_000, currency: "INR" },
]), {
  totalPayments: 7,
  successfulPayments: 3,
  pendingPayments: 1,
  failedPayments: 1,
  cancelledPayments: 1,
  refundedPayments: 1,
  revenueByCurrency: { INR: 14_000, USD: 2_500 },
});

const liveSource = buildAdminUserDataSource("resume", "Resume", [{
  data: [{ created_at: "2026-07-19T10:00:00.000Z" }],
  error: null,
  count: 3,
}], "Resume data loaded.");
assert.equal(liveSource.status, "live");
assert.equal(liveSource.recordCount, 3);
assert.equal(liveSource.latestRecordAt, "2026-07-19T10:00:00.000Z");
assert.equal(liveSource.issue, null);

const emptySource = buildAdminUserDataSource("applications", "Applications", [{
  data: [],
  error: null,
  count: 0,
}], "Application data loaded.");
assert.equal(emptySource.status, "live");
assert.equal(emptySource.recordCount, 0);
assert.equal(emptySource.latestRecordAt, null);

const partialSource = buildAdminUserDataSource("career", "Career", [
  { data: [{ generated_at: "2026-07-18T10:00:00.000Z" }], error: null, count: 2 },
  { data: null, error: { code: "PGRST205", message: "table was not found" }, count: null },
], "Career data loaded.");
assert.equal(partialSource.status, "partial");
assert.equal(partialSource.issue, "schema_missing");
assert.equal(partialSource.availableDatasets, 1);
assert.equal(partialSource.totalDatasets, 2);
assert.equal(partialSource.recordCount, 2);

const compatibilitySource = buildAdminUserDataSource("interviews", "Interviews", [{
  data: [],
  error: null,
  count: 0,
  compatibility: true,
}], "Interview data loaded.");
assert.equal(compatibilitySource.status, "partial");
assert.equal(compatibilitySource.issue, "schema_outdated");
assert.equal(compatibilitySource.recordCount, 0);

const unavailableSource = buildAdminUserDataSource("billing", "Billing", [{
  data: null,
  error: { code: "42501", message: "permission denied" },
  count: null,
}], "Billing data loaded.");
assert.equal(unavailableSource.status, "unavailable");
assert.equal(unavailableSource.issue, "permission_denied");
assert.equal(unavailableSource.recordCount, 0);

const paidUser: AppUser = {
  id: "user_1",
  email: "user@example.com",
  name: "User",
  current_plan: "resume_ats",
  account_status: "active",
  subscription_status: "active",
  plan_expires_at: null,
  feature_overrides: {},
};
assert.equal(appUserAllowsFeature(paidUser, "resume_optimize"), true);
assert.equal(appUserAllowsFeature({ ...paidUser, feature_overrides: { resume_optimize: false } }, "resume_optimize"), false);
assert.equal(appUserAllowsFeature({ ...paidUser, current_plan: "free", feature_overrides: { linkedin: true } }, "linkedin"), true);
assert.equal(appUserAllowsFeature({ ...paidUser, account_status: "suspended" }, "resume_optimize"), false);
assert.deepEqual(parseUserSettings({ timezone: "Asia/Kolkata", emailNotifications: true, weeklyDigest: false, productUpdates: true }), {
  timezone: "Asia/Kolkata",
  emailNotifications: true,
  weeklyDigest: false,
  productUpdates: true,
});
assert.throws(() => parseUserSettings({ timezone: "Not/A_Timezone" }), /valid IANA time zone/);

for (const column of [
  "account_status",
  "role",
  "feature_overrides",
  "social_links",
  "subscription_status",
  "github_scan",
  "linkedin_scan",
]) {
  assert.ok(migration.includes(`add column if not exists ${column}`), `${column} migration is idempotent`);
}
assert.ok(migration.includes("app_users_account_status_check"));
assert.ok(migration.includes('add column if not exists "current_role" text'), "reserved current_role identifier is quoted in the migration");
assert.ok(schema.includes('add column if not exists "current_role" text'), "reserved current_role identifier is quoted in the canonical schema");
assert.ok(migration.includes("app_users_role_check"));
assert.ok(migration.includes("enable row level security"));
assert.ok(migration.includes("from anon, authenticated"));
assert.ok(migration.includes("to service_role"));
assert.ok(migration.includes("notify pgrst, 'reload schema'"));

assert.ok(management.includes('client.sessions.getSessionList({ userId, limit: 25 })'));
assert.ok(management.includes("client.sessions.revokeSession"));
assert.ok(management.includes("client.users.banUser"));
assert.ok(management.includes("client.users.lockUser"));
assert.ok(management.includes("You cannot deactivate, suspend, or ban your own account"));
assert.ok(management.includes('select("id, github_username, profile_score, repo_count, audit_gaps, audited_at, created_at")'));
assert.ok(management.includes('getAiUserUsage(userId, "30d")'), "user detail loads per-user AI token usage");
assert.ok(management.includes("loadUserPayments(supabase, userId)"), "user detail reads the complete payment ledger");
assert.ok(management.includes("loadUserInterviewSessions(supabase, userId)"), "user detail falls back to the owned legacy interview schema");
assert.ok(management.includes("loadUserAuditLogs(supabase, userId)"), "user detail uses the canonical affected-user audit filter");
assert.ok(management.includes('.eq("affected_user_id", userId)'), "current audit records are scoped by affected user");
assert.ok(management.includes("revenueByCurrency"), "lifetime revenue is not mixed across currencies");
for (const table of ["portfolio_analyses", "portfolio_recommendations", "career_memory_snapshots", "career_goal_versions", "career_learning_versions", "resume_interview_sessions", "recruiter_share_requests", "candidate_sharing_grants", "application_intelligence_snapshots", "application_events", "application_follow_ups", "application_attachments"]) {
  assert.ok(management.includes(`from("${table}")`), `admin detail loads ${table}`);
}
assert.ok(!management.includes("access_token_encrypted\""), "admin detail never selects the GitHub OAuth token");
assert.ok(management.includes("changes"), "field mutations write previous/next audit changes");
assert.ok(actions.includes("getCurrentAdmin()"), "every user action is protected server-side");
assert.ok(actions.includes("isAdminUserManagementReady()"), "user writes wait for the new schema");
assert.ok(serverAuth.includes('.select("account_status")'), "shared API auth checks account status");
assert.ok(users.includes('.select("id, email, name, current_plan, is_admin")'), "paid plans survive the migration transition");
assert.ok(admin.includes('.select("is_admin")'), "database admins survive the migration transition");
assert.ok(detailPage.includes("Password resets stay in Clerk"));
assert.ok(detailPage.includes('id="ai-usage"') && detailPage.includes("Total tokens"), "user detail renders AI and API usage");
assert.ok(detailPage.includes("Portfolio analyses") && detailPage.includes("Career Memory snapshots") && detailPage.includes("Recruiter sharing grants"), "user detail renders cross-module records");
assert.ok(detailPage.includes("User preferences"), "user detail renders saved preferences");
assert.ok(detailPage.includes("Data provenance") && detailPage.includes("Lifetime revenue"), "user detail explains live sources and exact billing totals");
assert.ok(detailPage.includes("datasets checked") && detailPage.includes("Record count unavailable"), "user detail exposes source health without inventing counts");
assert.ok(detailPage.includes("Payment lifecycle totals") && detailPage.includes("Settled revenue"), "user detail renders every payment lifecycle total");
assert.ok(!detailPage.includes('name="password"'), "admin UI never handles plaintext passwords");

console.log("admin user management tests passed");
