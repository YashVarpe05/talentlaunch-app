import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseCandidateShareScopes, recruiterRoleAllows } from "../src/lib/recruiter-contract";
import { buildRecruiterCandidateMatch, extractRecruiterJobRequirements } from "../src/lib/recruiter-intelligence";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";

const resumeText = `
Alex Candidate
alex@example.com

Summary
Backend engineer building reliable services.

Skills
TypeScript, PostgreSQL, Docker

Experience
Backend Engineer | Example Labs | Jan 2024 - Present
- Reduced API latency by 35 percent through query tuning.

Projects
Service Monitor
- Built an observability service with TypeScript and PostgreSQL.
`;
const generatedAt = "2026-07-12T01:00:00.000Z";
const document = buildCanonicalResumeDocument(resumeText, { source: "upload", importedAt: generatedAt }).document;
const profile = buildUnifiedCareerProfile({
  sourceFingerprint: "a".repeat(64), generatedAt,
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 1, document, github: null, linkedin: null, applications: [], generatedProjects: [],
});
profile.skills.push({ name: "SecretLang", sources: ["github"], evidence: [{ source: "github", label: "Private repository", value: "SecretLang" }], status: "verified", confidence: 0.92 });
profile.projects.push({ id: "private-project", name: "Secret Portfolio Project", technologies: ["SecretLang"], status: "verified", confidence: 0.92, evidence: [{ source: "portfolio", label: "Private portfolio", value: "Secret Portfolio Project" }] });
profile.sourceFreshness.github = generatedAt;
profile.sourceFreshness.linkedin = generatedAt;
profile.portfolio = { connected: true, analyzed: true, url: "https://private.example", overallScore: 90, performance: 90, accessibility: 90, seo: 90, verifiedProjects: 1 };

assert.equal(recruiterRoleAllows("viewer", "jobs:read"), true);
assert.equal(recruiterRoleAllows("viewer", "jobs:write"), false);
assert.equal(recruiterRoleAllows("interviewer", "reviews:write"), true);
assert.equal(recruiterRoleAllows("interviewer", "members:manage"), false);
assert.deepEqual(parseCandidateShareScopes({ resume: true, github: "true", unexpected: true }), { resume: true, github: false, portfolio: false, linkedin: false, interviews: false, applications: false });

const requirements = extractRecruiterJobRequirements("Build TypeScript and PostgreSQL services. At least 4 years of experience. Collaborate with product teams and deliver reliable APIs.", []);
assert.equal(requirements.experienceYears, 4);
assert.ok(requirements.skills.includes("TypeScript"));
assert.ok(requirements.responsibilities.length > 0);

const privateMatch = buildRecruiterCandidateMatch({
  job: { id: "job-1", title: "Backend Engineer", company: "Acme", description: "Build TypeScript, PostgreSQL, and Docker services.", skills: ["TypeScript", "PostgreSQL", "Docker"], experienceMin: 2 },
  document, resumeText, profile, profileVersionId: "profile-1",
  scopes: { resume: true, github: false, portfolio: false, linkedin: false, interviews: false, applications: false },
  interviewReadiness: 91,
  applicationRoles: ["Backend Engineer SecretTeam"],
});
const serializedPrivateMatch = JSON.stringify(privateMatch);
assert.ok(!serializedPrivateMatch.includes("SecretLang"));
assert.ok(!serializedPrivateMatch.includes("Secret Portfolio Project"));
assert.ok(!serializedPrivateMatch.includes("SecretTeam"));
for (const id of ["github", "portfolio", "linkedin", "interview", "culture_indicators", "applications"] as const) {
  const score = privateMatch.scores.find((item) => item.id === id)!;
  assert.equal(score.available, false);
  assert.equal(score.score, 0);
  assert.equal(score.confidence, 0);
  assert.deepEqual(score.evidence, []);
}
assert.ok(privateMatch.scores.every((item) => item.why && item.limitations.length > 0 && item.score >= 0 && item.score <= 100));
assert.match(privateMatch.disclaimer, /must not automatically reject or advance/i);
assert.equal(privateMatch.scores.find((item) => item.id === "culture_indicators")?.label, "Work indicators");

const sharedMatch = buildRecruiterCandidateMatch({ ...{
  job: { id: "job-1", title: "Backend Engineer", company: "Acme", description: "Build SecretLang services.", skills: ["SecretLang"], experienceMin: null },
  document, resumeText, profile, profileVersionId: "profile-1", interviewReadiness: null, applicationRoles: [],
}, scopes: { resume: false, github: true, portfolio: false, linkedin: false, interviews: false, applications: false } });
assert.equal(sharedMatch.scores.find((item) => item.id === "github")?.available, true);
assert.ok(JSON.stringify(sharedMatch).includes("SecretLang"));

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260712010000_recruiter_workspace.sql"), "utf8");
for (const table of ["recruiter_organizations", "recruiter_workspaces", "recruiter_departments", "recruiter_members", "recruiter_jobs", "recruiter_share_requests", "candidate_sharing_grants", "recruiter_candidates", "recruiter_comments", "recruiter_interview_reviews", "recruiter_decision_logs", "recruiter_access_audit"]) {
  assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
}
assert.match(migration, /revoke all on table[\s\S]+from public, anon, authenticated/i);
assert.match(migration, /grant select, insert[\s\S]+to service_role/i);
assert.match(migration, /update public\.recruiter_candidates set match_snapshot = null[\s\S]+stage = case/i);
assert.match(migration, /RECRUITER_LEDGER_IMMUTABLE/);
assert.match(migration, /set search_path = ''/);
assert.doesNotMatch(migration, /actor_user_id text not null references public\.app_users\(id\) on delete restrict/i);

const routeRoot = path.join(process.cwd(), "src/app/api/v1/recruiter");
for (const route of walk(routeRoot).filter((file) => file.endsWith("route.ts"))) {
  assert.match(fs.readFileSync(route, "utf8"), /recruiterApiUser\(request\)/, `${route} must authenticate on the server`);
}
const analytics = fs.readFileSync(path.join(process.cwd(), "src/lib/admin-recruiter-analytics.ts"), "utf8");
assert.match(analytics, /count: "exact", head: true/);
assert.doesNotMatch(analytics, /mock|placeholder/i);
const workspaceService = fs.readFileSync(path.join(process.cwd(), "src/lib/recruiter-workspace.ts"), "utf8");
assert.match(workspaceService, /hiring_manager_member_id/);
assert.match(workspaceService, /candidate\.tags_changed/);
assert.match(workspaceService, /type: "recruiter_mention"/);
assert.match(workspaceService, /scopes\.resume\s*\?\s*listResumeVariants/);

console.log("Recruiter workspace tests passed.");

function walk(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(directory, entry.name)) : path.join(directory, entry.name));
}
