import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildFieldChanges } from "../src/lib/admin-user-management";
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
assert.ok(!detailPage.includes('name="password"'), "admin UI never handles plaintext passwords");

console.log("admin user management tests passed");
