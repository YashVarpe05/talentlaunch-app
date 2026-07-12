import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildAnalytics, buildInsights, type EnterpriseStudent } from "../src/lib/enterprise-workspace";
import { recruiterRoleAllows } from "../src/lib/recruiter-contract";

assert.equal(recruiterRoleAllows("placement_officer", "students:manage"), true);
assert.equal(recruiterRoleAllows("faculty", "students:read"), true);
assert.equal(recruiterRoleAllows("faculty", "students:manage"), false);
assert.equal(recruiterRoleAllows("student", "analytics:read"), false);
assert.equal(recruiterRoleAllows("workspace_admin", "backups:manage"), true);

const students: EnterpriseStudent[] = [
  { memberId: "m1", userId: "u1", name: "A", email: "a@example.com", department: "Engineering", branch: "CSE", graduationYear: 2027, cohort: "2027", resumeScore: 80, githubScore: 70, linkedinScore: 60, portfolioScore: 75, interviewScore: 80, readinessScore: 73, applications: 4, interviews: 2, offers: 1, placed: true, skills: ["React", "TypeScript"] },
  { memberId: "m2", userId: "u2", name: "B", email: "b@example.com", department: "Engineering", branch: "CSE", graduationYear: 2027, cohort: "2027", resumeScore: null, githubScore: null, linkedinScore: null, portfolioScore: null, interviewScore: null, readinessScore: 0, applications: 1, interviews: 0, offers: 0, placed: false, skills: ["React"] },
];
const analytics = buildAnalytics(students, [
  { id: "m1", userId: "u1", name: "A", email: null, role: "student", status: "active", departmentId: null, branchId: null, graduationYear: 2027, cohort: "2027" },
  { id: "m2", userId: "u2", name: "B", email: null, role: "student", status: "active", departmentId: null, branchId: null, graduationYear: 2027, cohort: "2027" },
], [{ status: "open" }], [{ id: "d1" }], [{ status: "registered" }, { status: "placed" }]);
assert.equal(analytics.students, 2);
assert.equal(analytics.resumeCompletion, 50);
assert.equal(analytics.averageResumeScore, 80);
assert.equal(analytics.hires, 1);
assert.equal(analytics.branchAnalytics[0]?.label, "CSE");
assert.equal(analytics.skillDistribution[0]?.label, "react");
assert.ok(buildInsights(analytics).some((item) => item.id === "resume_completion"));

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260712050000_enterprise_workspaces.sql"), "utf8");
for (const table of ["enterprise_branches", "enterprise_custom_roles", "enterprise_teams", "enterprise_team_members", "enterprise_invitations", "enterprise_placement_drives", "enterprise_drive_participants", "enterprise_announcements", "enterprise_api_keys", "enterprise_backups", "enterprise_audit_logs"]) {
  assert.match(migration, new RegExp(`create table if not exists public\\.${table}`, "i"), `${table} exists`);
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`, "i"), `${table} enables RLS`);
}
assert.match(migration, /revoke all on table[\s\S]+from public, anon, authenticated/i);
assert.match(migration, /grant select, insert[\s\S]+to service_role/i);
assert.match(migration, /recruiter_members_branch_workspace_fkey[\s\S]+\(branch_id, workspace_id\)/i);
assert.match(migration, /enterprise_team_members_member_workspace_fkey[\s\S]+\(member_id, workspace_id\)/i);
assert.match(migration, /enterprise_drive_participants_member_workspace_fkey[\s\S]+\(member_id, workspace_id\)/i);
assert.match(migration, /create_enterprise_workspace[\s\S]+security invoker[\s\S]+accept_enterprise_invitation/i);
assert.match(migration, /account_status = 'active' and email_verified is true/i, "invitation acceptance requires a verified email");

const service = fs.readFileSync(path.join(process.cwd(), "src/lib/enterprise-workspace.ts"), "utf8");
for (const permission of ["members:manage", "students:manage", "drives:manage", "settings:manage", "exports:read", "backups:manage"]) assert.ok(service.includes(`"${permission}"`), `${permission} is enforced`);
assert.match(service, /\.eq\("workspace_id", access\.workspaceId\)/, "mutations bind writes to the authorized workspace");
assert.match(service, /createHash\("sha256"\)\.update\(secret\)/, "workspace API keys are hashed");
assert.ok(!/workspaceSnapshot[\s\S]{0,3000}candidate_sharing_grants/.test(service), "workspace export excludes candidate consent records");
assert.ok(!/workspaceSnapshot[\s\S]{0,3000}key_hash/.test(service), "workspace export excludes API key hashes");

const apiRoutes = fs.readdirSync(path.join(process.cwd(), "src/app/api/v1/enterprise"), { recursive: true }).filter((name) => String(name).endsWith("route.ts"));
assert.ok(apiRoutes.length >= 9);
for (const route of apiRoutes) assert.match(fs.readFileSync(path.join(process.cwd(), "src/app/api/v1/enterprise", String(route)), "utf8"), /withApiContract/, `${route} uses the API contract`);

console.log("enterprise workspace tests passed");
