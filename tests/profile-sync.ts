import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { GithubPublicScan } from "../src/lib/github-public-scan";
import { buildCareerEvidenceGraph } from "../src/lib/career-evidence";
import type { PortfolioIntelligence } from "../src/lib/portfolio-intelligence";
import { buildLinkedInIntelligence } from "../src/lib/linkedin-intelligence";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";
import { buildProfileSyncReportChecks } from "../src/lib/profile-sync-report";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const document = buildCanonicalResumeDocument(`
Avery Morgan
avery.morgan@example.com | linkedin.com/in/avery-morgan-example | github.com/avery-morgan-example

Summary
Full Stack Developer building reliable products.

Skills
TypeScript, React, Node.js, PostgreSQL, Docker

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Jun 2025
- Built a React analytics dashboard with TypeScript.

Projects
Launch Tracker
- Built a Node.js application tracker with PostgreSQL.

Education
Bachelor of Engineering | Example University | 2021 - 2025
`, { source: "upload", importedAt: "2026-07-11T00:00:00.000Z" }).document;

const linkedin = buildLinkedInIntelligence({
  profileText: `Avery Morgan\nFull Stack Developer\nExperience\nSoftware Engineer Intern at Example Labs\nSkills\nTypeScript\nReact\nNode.js\nGraphQL\nProjects\nLaunch Tracker`,
  profileUrl: "https://linkedin.com/in/avery-morgan-example",
  source: "manual",
  resumeDocument: document,
  now: new Date("2026-07-11T01:00:00.000Z"),
});

const github = {
  username: "avery-morgan-example",
  profileUrl: "https://github.com/avery-morgan-example",
  name: "Different Person",
  topLanguages: [
    { name: "TypeScript", lang: "TypeScript", repos: 3, pct: 75 },
    { name: "Go", lang: "Go", repos: 1, pct: 25 },
  ],
  featuredRepos: [{ name: "launch-tracker", url: "https://github.com/avery-morgan-example/launch-tracker", description: "Application tracking with Node.js and PostgreSQL", language: "TypeScript", stars: 0, forks: 0, updatedAt: null, pushedAt: "2026-07-10T00:00:00.000Z" }],
  pinnedRepos: [],
  lastScannedAt: "2026-07-11T01:30:00.000Z",
} as unknown as GithubPublicScan;

const before = JSON.stringify(document);
const profile = buildUnifiedCareerProfile({
  sourceFingerprint: "a".repeat(64),
  generatedAt: "2026-07-11T02:00:00.000Z",
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 2,
  document,
  github,
  linkedin,
  applications: [{ id: "app-1", company: "Acme", role_title: "Full Stack Developer", jd_text: "TypeScript and Docker experience preferred.", status: "applied", created_at: "2026-07-10T00:00:00.000Z" }],
  generatedProjects: [{ id: "project-1", name: "Launch Tracker", url: "https://github.com/avery-morgan-example/launch-tracker", skills: ["TypeScript"], createdAt: "2026-07-10T00:00:00.000Z" }],
});

assert.equal(JSON.stringify(document), before, "profile sync must never mutate canonical Resume JSON");
assert.equal(profile.syncPolicy, "explicit_approval_required");
assert.equal(profile.schemaVersion, "1.3");
assert.equal(profile.baseResume.versionNumber, 2);
assert.equal(profile.skills.find((skill) => skill.name === "TypeScript")?.status, "verified");
assert.equal(profile.projects.find((project) => project.name === "Launch Tracker")?.status, "verified");
assert.ok(profile.conflicts.some((conflict) => conflict.field === "identity.name"));
assert.ok(profile.completeness.missing.includes("portfolio"));
assert.ok(profile.suggestions.length > 0);
assert.ok(profile.suggestions.every((suggestion) => suggestion.whatChanged && suggestion.why && suggestion.evidence.length && suggestion.confidence > 0 && suggestion.expectedImprovement && suggestion.status === "pending"));
assert.ok(
  !profile.suggestions.some((suggestion) => suggestion.targetSource === "resume" && suggestion.whatChanged.includes("GraphQL")),
  "a LinkedIn-only skill listing must not create a Resume add suggestion",
);
assert.ok(
  profile.suggestions.some((suggestion) => suggestion.targetSource === "resume" && suggestion.whatChanged.includes("Go")),
  "inspectable GitHub evidence should remain eligible for a Resume add suggestion",
);
const graphQlEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "GraphQL");
assert.equal(graphQlEvidence?.sources.find((source) => source.source === "linkedin")?.status, "found");
assert.equal(graphQlEvidence?.status, "needs_evidence", "a LinkedIn listing is consistency evidence, not independent proof");
const goEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Go");
assert.equal(goEvidence?.status, "supported", "inspectable GitHub evidence must still support a skill");
const typeScriptEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "TypeScript");
assert.equal(typeScriptEvidence?.status, "verified");
assert.equal(typeScriptEvidence?.sources.find((source) => source.source === "github")?.count, 3);
assert.equal(typeScriptEvidence?.sources.find((source) => source.source === "project_library")?.status, "found");
assert.equal(typeScriptEvidence?.sources.find((source) => source.source === "linkedin")?.status, "found");
assert.match(typeScriptEvidence?.sources.find((source) => source.source === "github")?.evidence[0] ?? "", /Repository: launch-tracker/);
assert.match(typeScriptEvidence?.sources.find((source) => source.source === "github")?.evidence[0] ?? "", /Description: Application tracking/);
const dockerEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Docker");
assert.equal(dockerEvidence?.status, "needs_evidence");
assert.equal(dockerEvidence?.sources.find((source) => source.source === "applications")?.status, "found", "application demand is context, not independent proof");
assert.equal(dockerEvidence?.sources.find((source) => source.source === "github")?.status, "not_found");
assert.equal(dockerEvidence?.sources.find((source) => source.source === "portfolio")?.status, "not_connected");
assert.ok(dockerEvidence?.nextAction?.includes("Docker"));
const linkedPortfolioDocument = structuredClone(document);
(linkedPortfolioDocument.basics.links ??= []).push({ id: "portfolio-1", type: "portfolio", url: "https://example.dev", label: "Portfolio", verificationStatus: "user_confirmed", sourceRefs: [] });
const linkedPortfolioEvidence = buildCareerEvidenceGraph({ document: linkedPortfolioDocument, github: null, linkedin: null, applications: [], generatedProjects: [] });
assert.equal(linkedPortfolioEvidence.claims.find((claim) => claim.kind === "skill" && claim.claim === "Docker")?.sources.find((source) => source.source === "portfolio")?.status, "unavailable", "a portfolio URL alone must not verify a claim");
const reportChecks = buildProfileSyncReportChecks(profile);
assert.ok(reportChecks.find((check) => check.id === "unified_profile_consistency")?.summary.includes("complete"));
assert.ok(reportChecks.find((check) => check.id === "career_evidence_coverage")?.summary.includes("unsupported"));
const analyzedPortfolio = {
  url: "https://example.dev/",
  generatedAt: "2026-07-11T01:45:00.000Z",
  sourceFingerprint: "b".repeat(64),
  overallScore: 78,
  scores: [{ id: "performance", score: 80 }, { id: "accessibility", score: 82 }, { id: "seo", score: 76 }],
  evidence: { skills: ["Docker"], projects: [], searchableText: "Docker deployment case study" },
  verification: { verifiedProjects: [] },
} as unknown as PortfolioIntelligence;
const profileWithPortfolio = buildUnifiedCareerProfile({
  sourceFingerprint: "c".repeat(64), generatedAt: "2026-07-11T02:30:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github, linkedin, portfolio: analyzedPortfolio,
  applications: [{ id: "app-1", company: "Acme", role_title: "Full Stack Developer", jd_text: "Docker experience preferred.", status: "applied", created_at: "2026-07-10T00:00:00.000Z" }], generatedProjects: [],
});
assert.equal(profileWithPortfolio.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Docker")?.sources.find((source) => source.source === "portfolio")?.status, "found");
assert.equal(profileWithPortfolio.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Docker")?.status, "supported");
assert.ok(buildProfileSyncReportChecks(profileWithPortfolio).some((check) => check.id === "portfolio_health"));

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711114239_profile_sync_engine.sql"), "utf8");
assert.match(migration, /unique \(user_id, source_fingerprint\)/i);
assert.match(migration, /pg_advisory_xact_lock/i);
assert.match(migration, /explicit, auditable sync decisions/i);
assert.match(migration, /enable row level security/g);
assert.match(migration, /revoke all on table public\.profile_sync_suggestions from public, anon, authenticated/i);
assert.match(migration, /grant execute on function public\.save_unified_career_profile[\s\S]+to service_role/i);
assert.match(migration, /review_profile_sync_suggestion[\s\S]+for update[\s\S]+profile_sync_audit_log/i, "approval and audit must be atomic");

const atomicReviewMigration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711123828_profile_sync_atomic_review.sql"), "utf8");
assert.match(atomicReviewMigration, /create or replace function public\.review_profile_sync_suggestion/i);
assert.match(atomicReviewMigration, /security invoker[\s\S]+set search_path = ''/i);
assert.match(atomicReviewMigration, /revoke all on function public\.review_profile_sync_suggestion[\s\S]+from public, anon, authenticated/i);
assert.match(atomicReviewMigration, /for update[\s\S]+profile_sync_audit_log/i);

const service = fs.readFileSync(path.join(process.cwd(), "src/lib/profile-sync-service.ts"), "utf8");
assert.doesNotMatch(service, /from\("(?:app_users|base_resumes|resume_versions|linkedin_audits|generated_projects|applications)"\)\.update/, "sync service must not overwrite source records");
assert.match(service, /profileSchemaVersion:\s*UNIFIED_PROFILE_SCHEMA_VERSION/, "schema upgrades must invalidate stale profile fingerprints");
assert.match(service, /evidenceSchemaVersion:\s*CAREER_EVIDENCE_SCHEMA_VERSION/, "evidence upgrades must invalidate stale profile fingerprints");

console.log("profile-sync: ok");
