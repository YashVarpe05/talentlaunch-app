import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildApplicationIntelligence, calculateApplicationAnalytics, DEFAULT_APPLICATION_STAGES } from "../src/lib/application-intelligence";
import { summarizeAdminApplications } from "../src/lib/admin-application-analytics";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildJobProfile, confirmJobProfile } from "../src/lib/job-profile";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";

const document = buildCanonicalResumeDocument(`# Yash Varpe

## Summary
Full stack developer building reliable web products.

## Skills
TypeScript, React, Node.js, PostgreSQL

## Experience
### Software Engineer | Acme | Jan 2024 - Present
- Built TypeScript APIs and React interfaces used by 2,000 users.

## Projects
### Launch Tracker
- Built a PostgreSQL application tracker with automated tests.
`, { source: "upload" }).document;

const intelligence = buildApplicationIntelligence({
  application: { id: "00000000-0000-4000-8000-000000000001", company: "Example", roleTitle: "Platform Engineer", jdText: "Platform Engineer required to build TypeScript services with PostgreSQL, Docker, Kubernetes, automated testing, and three years of backend experience.", stageKey: "applied", applicationDate: "2026-07-01" },
  document, resumeVersionId: "resume-version", resumeVariantId: null, profileVersionId: "profile-version", portfolioAnalysisId: null,
  portfolio: null, github: null, linkedin: null, sourceFingerprint: "a".repeat(64), generatedAt: "2026-07-11T00:00:00.000Z",
});

assert.equal(intelligence.scores.length, 10);
assert.ok(intelligence.overallScore >= 0 && intelligence.overallScore <= 100);
assert.ok(intelligence.confidence >= 0 && intelligence.confidence <= 100);
assert.ok(intelligence.missingRequirements.includes("Docker"));
assert.ok(intelligence.risks.some((risk) => risk.key === "missing-required"));
assert.ok(intelligence.recommendations.every((item) => item.why && item.evidence.length && item.expectedImprovement && item.action));
assert.equal(intelligence.jobProfile.target.roleTitle, "Platform Engineer");
assert.equal(intelligence.jobProfileConfirmed, false);
assert.equal(intelligence.tailoringPlan.verification.valid, true, intelligence.tailoringPlan.verification.issues.join(" "));
assert.equal(intelligence.tailoringPlan.currentScore, intelligence.jobMatch.improvement.currentScore);
assert.equal(intelligence.tailoringPlan.potentialScore, intelligence.jobMatch.improvement.potentialScore);
assert.ok(intelligence.tailoringPlan.items.every((item) => item.recommendation.action && item.recommendation.expectedUserValue && item.risk.reason));
assert.ok(intelligence.followUps.some((item) => item.kind === "application_follow_up"));
assert.match(intelligence.disclaimer, /cannot predict/i);
assert.equal(DEFAULT_APPLICATION_STAGES.some((stage) => stage.key === "technical_interview"), true);

const confirmedProfile = buildJobProfile({
  jobDescription: "Platform Engineer required to build TypeScript services with PostgreSQL, Docker, Kubernetes, automated testing, and three years of backend experience.",
  hints: { company: "Example", roleTitle: "Platform Engineer" },
});
const confirmedIntelligence = buildApplicationIntelligence({
  application: {
    id: "00000000-0000-4000-8000-000000000001",
    company: "Example",
    roleTitle: "Platform Engineer",
    jdText: "Platform Engineer required to build TypeScript services with PostgreSQL, Docker, Kubernetes, automated testing, and three years of backend experience.",
    stageKey: "applied",
    applicationDate: "2026-07-01",
    metadata: { jobProfile: confirmJobProfile(confirmedProfile) },
  },
  document,
  resumeVersionId: "resume-version",
  resumeVariantId: null,
  profileVersionId: "profile-version",
  portfolioAnalysisId: null,
  portfolio: null,
  github: null,
  linkedin: null,
  sourceFingerprint: "b".repeat(64),
});
assert.equal(confirmedIntelligence.jobProfileConfirmed, true);

const careerProfile = buildUnifiedCareerProfile({
  sourceFingerprint: "c".repeat(64),
  generatedAt: "2026-07-11T00:00:00.000Z",
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 1,
  document,
  github: null,
  linkedin: null,
  applications: [],
  generatedProjects: [{ id: "project-1", name: "Container Lab", url: "https://github.com/example/container-lab", skills: ["Docker"], mock: false, commitSha: "abc123", createdAt: "2026-07-10T00:00:00.000Z" }],
});
const evidenceBackedIntelligence = buildApplicationIntelligence({
  application: { id: "00000000-0000-4000-8000-000000000002", company: "Example", roleTitle: "Platform Engineer", jdText: "Required: TypeScript, Docker, and AWS. Build reliable production APIs.", stageKey: "wishlist" },
  document,
  resumeVersionId: "resume-version",
  resumeVariantId: null,
  profileVersionId: "profile-version",
  portfolioAnalysisId: null,
  portfolio: null,
  github: null,
  linkedin: null,
  careerProfile,
  sourceFingerprint: "d".repeat(64),
});
const dockerClaim = careerProfile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Docker");
assert.equal(dockerClaim?.sources.find((source) => source.source === "resume")?.status, "not_found");
assert.ok(dockerClaim?.sources.find((source) => source.source === "project_library")?.evidence.some((item) => item.includes("Container Lab")));
assert.equal(evidenceBackedIntelligence.jobMatch.skills.find((skill) => skill.skill === "Docker")?.visibility, "hidden");
assert.ok(evidenceBackedIntelligence.risks.some((risk) => risk.key === "hidden-required" && risk.evidence.includes("Docker")));
assert.ok(evidenceBackedIntelligence.recommendations.some((item) => item.title === "Surface verified evidence in the Resume" && item.evidence.includes("Docker")));
assert.ok(evidenceBackedIntelligence.risks.some((risk) => risk.key === "missing-required" && risk.evidence.includes("AWS")));
const dockerPlan = evidenceBackedIntelligence.tailoringPlan.items.find((item) => item.recommendation.factorIds.includes("job_skill_hidden:docker"));
const awsPlan = evidenceBackedIntelligence.tailoringPlan.items.find((item) => item.recommendation.factorIds.includes("job_skill_gap:aws"));
assert.ok(dockerPlan?.supportingEvidence.some((item) => item.detail.includes("Container Lab")));
assert.equal(dockerPlan?.risk.level, "medium");
assert.equal(awsPlan?.review.status, "needs_external_evidence");
assert.equal(evidenceBackedIntelligence.tailoringPlan.verification.valid, true);

const applications = [
  { company: "Example", role_title: "Platform Engineer", status: "applied", stage_key: "technical_interview", created_at: "2026-07-01T00:00:00.000Z", application_date: "2026-07-01", match_score: 72, ats_score: 74, resume_variant_id: "variant-1", resume_variant_name: "Platform Resume" },
  { company: "Example", role_title: "Backend Engineer", status: "offer", stage_key: "offer", created_at: "2026-07-08T00:00:00.000Z", application_date: "2026-07-08", match_score: 84, ats_score: 80, resume_variant_id: "variant-1", resume_variant_name: "Platform Resume" },
];
const analytics = calculateApplicationAnalytics(applications, 1);
assert.equal(analytics.total, 2);
assert.equal(analytics.interviews, 1);
assert.equal(analytics.offers, 1);
assert.equal(analytics.averageMatchScore, 78);
assert.equal(analytics.bestResumeVariant?.id, "variant-1");

const admin = summarizeAdminApplications(applications.map((item, index) => ({ user_id: `user-${index}`, company: item.company, role_title: item.role_title, status: item.status, stage_key: item.stage_key, match_score: item.match_score, resume_variant_id: item.resume_variant_id, intelligence: intelligence as unknown as Record<string, unknown> })), new Map([["variant-1", "Platform Resume"]]));
assert.equal(admin.total, 2);
assert.equal(admin.users, 2);
assert.equal(admin.offerRate, 50);
assert.equal(admin.topCompanies[0]?.label, "Example");

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711210000_application_intelligence_platform.sql"), "utf8");
for (const table of ["application_stages", "application_intelligence_snapshots", "application_events", "application_follow_ups", "application_companies", "application_attachments"]) assert.match(migration, new RegExp(`create table if not exists public\\.${table}`, "i"));
assert.match(migration, /save_application_intelligence[\s\S]+pg_advisory_xact_lock/i);
assert.match(migration, /deliver_application_follow_up_notifications[\s\S]+for update skip locked/i);
assert.match(migration, /enable row level security/g);
assert.match(migration, /revoke all on table[\s\S]+anon, authenticated/i);

const defaultStageMigration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20260731194751_seed_default_application_stages.sql"),
  "utf8",
);
assert.match(defaultStageMigration, /create or replace function public\.seed_default_application_stages\(\)/i);
assert.match(defaultStageMigration, /security invoker[\s\S]+set search_path = ''/i);
assert.match(defaultStageMigration, /after insert on public\.app_users[\s\S]+for each row/i);
assert.match(defaultStageMigration, /on conflict \(user_id, stage_key\) do nothing/gi);
assert.equal((defaultStageMigration.match(/\('(?:wishlist|preparing|resume_tailored|applied|application_viewed|assessment|recruiter_call|technical_interview|manager_interview|hr_interview|offer|accepted|rejected|archived)'/g) ?? []).length, 28);
assert.match(defaultStageMigration, /revoke all on function public\.seed_default_application_stages\(\) from public, anon, authenticated/i);
assert.match(defaultStageMigration, /grant execute on function public\.seed_default_application_stages\(\) to service_role/i);

console.log("application intelligence tests passed");
