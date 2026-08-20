import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { GithubPublicScan } from "../src/lib/github-public-scan";
import { buildCareerEvidenceGraph, careerEvidenceRecordClaimId } from "../src/lib/career-evidence";
import { buildCareerSkillEvidenceClaims } from "../src/lib/career-skill-evidence";
import type { PortfolioIntelligence } from "../src/lib/portfolio-intelligence";
import { buildLinkedInIntelligence } from "../src/lib/linkedin-intelligence";
import { buildUnifiedCareerProfile, isCurrentUnifiedCareerProfile, type UnifiedCareerProfile } from "../src/lib/profile-sync";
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
const resumeExperience = document.experience?.[0];
const resumeProject = document.projects?.[0];
assert.ok(resumeExperience);
assert.ok(resumeProject);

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
assert.equal(profile.schemaVersion, "1.4");
assert.equal(isCurrentUnifiedCareerProfile(profile), true);
assert.equal(
  isCurrentUnifiedCareerProfile({ ...profile, schemaVersion: "1.3" }),
  false,
  "stale profiles created under older evidence rules must not feed current downstream analysis",
);
assert.equal(profile.baseResume.versionNumber, 2);
const typeScriptSkill = profile.skills.find((skill) => skill.name === "TypeScript");
const reactSkill = profile.skills.find((skill) => skill.name === "React");
const graphQlSkill = profile.skills.find((skill) => skill.name === "GraphQL");
const goSkill = profile.skills.find((skill) => skill.name === "Go");
assert.equal(typeScriptSkill?.status, "partially_verified", "one repository referenced by GitHub and Project Library is one inspectable artifact");
assert.equal(reactSkill?.status, "unverified", "Resume and LinkedIn listings cannot verify a skill without inspectable evidence");
assert.equal(graphQlSkill?.status, "unverified", "a LinkedIn-only listing cannot verify a skill");
assert.equal(goSkill?.status, "partially_verified", "one inspectable source should support, but not verify, a skill");
assert.equal(profile.projects.find((project) => project.name === "Launch Tracker")?.status, "partially_verified", "one repository repeated by GitHub and Project Library must not verify a project");
assertNonSkillProjectionMatchesGraph(profile);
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
const reactEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "React");
assert.equal(reactEvidence?.status, "needs_evidence", "Resume and LinkedIn agreement still requires inspectable evidence");
const goEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Go");
assert.equal(goEvidence?.status, "supported", "inspectable GitHub evidence must still support a skill");
const typeScriptEvidence = profile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "TypeScript");
assert.equal(typeScriptEvidence?.status, "supported");
assert.equal(profile.evidenceGraph.schemaVersion, "1.0");
assert.equal(typeScriptSkill?.confidence, (typeScriptEvidence?.confidence ?? 0) / 100, "UnifiedSkill confidence must come from the Evidence Graph");
assert.equal(reactSkill?.confidence, (reactEvidence?.confidence ?? 0) / 100, "consistency-only skill confidence must come from the Evidence Graph");
assert.equal(graphQlSkill?.confidence, (graphQlEvidence?.confidence ?? 0) / 100, "unsupported skill confidence must come from the Evidence Graph");
assert.equal(goSkill?.confidence, (goEvidence?.confidence ?? 0) / 100, "supported skill confidence must come from the Evidence Graph");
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

const consistentLinkedIn = { ...linkedin, comparison: linkedin.comparison.filter((issue) => issue.kind !== "date_mismatch") };
const authoredConsistencyOnly = buildUnifiedCareerProfile({
  sourceFingerprint: "d".repeat(64), generatedAt: "2026-07-11T03:00:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github: null, linkedin: consistentLinkedIn, applications: [], generatedProjects: [], portfolio: null,
});
const authoredExperienceClaim = authoredConsistencyOnly.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("experience", resumeExperience.id));
const authoredProjectClaim = authoredConsistencyOnly.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", resumeProject.id));
assert.equal(authoredExperienceClaim?.sources.find((source) => source.source === "linkedin")?.status, "found");
assert.equal(authoredExperienceClaim?.status, "supported", "authored Resume and LinkedIn agreement is consistency, not verification");
assert.equal(authoredConsistencyOnly.experiences[0]?.status, "partially_verified");
assert.equal(authoredProjectClaim?.sources.find((source) => source.source === "linkedin")?.status, "found");
assert.equal(authoredProjectClaim?.status, "needs_evidence", "LinkedIn must not count as independent project proof");
assert.equal(authoredConsistencyOnly.projects[0]?.status, "unverified");
assert.equal(authoredConsistencyOnly.verification.verifiedExperiences, 0);
assert.equal(authoredConsistencyOnly.verification.verifiedProjects, 0);
assertNonSkillProjectionMatchesGraph(authoredConsistencyOnly);

const oneInspectableProject = buildUnifiedCareerProfile({
  sourceFingerprint: "e".repeat(64), generatedAt: "2026-07-11T03:30:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github, linkedin: consistentLinkedIn, applications: [], generatedProjects: [], portfolio: null,
});
const oneInspectableProjectClaim = oneInspectableProject.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", resumeProject.id));
assert.equal(oneInspectableProjectClaim?.sources.find((source) => source.source === "github")?.status, "found");
assert.equal(oneInspectableProjectClaim?.sources.find((source) => source.source === "linkedin")?.status, "found");
assert.equal(oneInspectableProjectClaim?.status, "supported", "LinkedIn cannot turn one inspectable project source into verified evidence");
assert.equal(oneInspectableProject.projects[0]?.status, "partially_verified");
assertNonSkillProjectionMatchesGraph(oneInspectableProject);

const normalizedDuplicateProject = buildUnifiedCareerProfile({
  sourceFingerprint: "1".repeat(64), generatedAt: "2026-07-11T03:35:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github, linkedin: consistentLinkedIn, applications: [], portfolio: null,
  generatedProjects: [
    { id: "project-duplicate-1", name: "Launch Tracker", url: "https://WWW.GITHUB.com/Avery-Morgan-Example/Launch-Tracker.git/?ref=talentlaunch", skills: [], mock: false, commitSha: "abc123", createdAt: "2026-07-11T03:31:00.000Z" },
    { id: "project-duplicate-2", name: "Launch Tracker", url: "https://github.com/avery-morgan-example/launch-tracker", skills: [], mock: false, commitSha: "def456", createdAt: "2026-07-11T03:32:00.000Z" },
    { id: "project-mock", name: "Launch Tracker", url: "https://example.dev/mock-launch-tracker", skills: [], mock: true, commitSha: null, createdAt: "2026-07-11T03:33:00.000Z" },
    { id: "project-null", name: "Launch Tracker", url: null, skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:34:00.000Z" },
    { id: "project-invalid", name: "Launch Tracker", url: "not a URL", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:35:00.000Z" },
  ],
});
const normalizedDuplicateClaim = normalizedDuplicateProject.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", resumeProject.id));
assert.equal(normalizedDuplicateClaim?.sources.find((source) => source.source === "project_library")?.count, 1, "normalized duplicate project URLs must collapse to one inspectable artifact");
assert.equal(normalizedDuplicateClaim?.status, "supported", "duplicate source rows for one repository must not verify a project");
assert.equal(normalizedDuplicateProject.projects[0]?.status, "partially_verified");
assertNonSkillProjectionMatchesGraph(normalizedDuplicateProject);

const uninspectableProjectRows = buildUnifiedCareerProfile({
  sourceFingerprint: "2".repeat(64), generatedAt: "2026-07-11T03:40:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github: null, linkedin: consistentLinkedIn, applications: [], portfolio: null,
  generatedProjects: [
    { id: "project-mock-only", name: "Launch Tracker", url: "https://example.dev/mock-launch-tracker", skills: [], mock: true, commitSha: null, createdAt: "2026-07-11T03:36:00.000Z" },
    { id: "project-null-only", name: "Launch Tracker", url: null, skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:37:00.000Z" },
    { id: "project-invalid-only", name: "Launch Tracker", url: "javascript:alert(1)", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:38:00.000Z" },
    { id: "project-local-only", name: "Launch Tracker", url: "https://localhost:3000/launch-tracker", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:38:30.000Z" },
    { id: "project-placeholder-only", name: "Launch Tracker", url: "https://example.invalid/launch-tracker", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:38:40.000Z" },
    { id: "project-github-root", name: "Launch Tracker", url: "https://github.com/", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:38:50.000Z" },
    { id: "project-github-profile", name: "Launch Tracker", url: "https://github.com/avery-morgan-example", skills: [], mock: false, commitSha: null, createdAt: "2026-07-11T03:39:00.000Z" },
  ],
});
const uninspectableProjectClaim = uninspectableProjectRows.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", resumeProject.id));
assert.equal(uninspectableProjectClaim?.sources.find((source) => source.source === "project_library")?.status, "unavailable");
assert.equal(uninspectableProjectClaim?.status, "needs_evidence", "mock, null, local, placeholder, and non-repository URLs must not count as project proof");
assert.equal(uninspectableProjectRows.projects[0]?.status, "unverified");
assertNonSkillProjectionMatchesGraph(uninspectableProjectRows);

const independentProjectArtifacts = buildUnifiedCareerProfile({
  sourceFingerprint: "3".repeat(64), generatedAt: "2026-07-11T03:45:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document, github, linkedin: consistentLinkedIn, applications: [], portfolio: null,
  generatedProjects: [{ id: "project-independent", name: "Launch Tracker", url: "https://github.com/avery-morgan-example/launch-tracker-mirror", skills: [], mock: false, commitSha: "987fed", createdAt: "2026-07-11T03:44:00.000Z" }],
});
const independentProjectClaim = independentProjectArtifacts.evidenceGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", resumeProject.id));
assert.equal(independentProjectClaim?.status, "verified", "two distinct inspectable artifact identities should verify a project");
assert.equal(independentProjectArtifacts.projects[0]?.status, "verified");
assertNonSkillProjectionMatchesGraph(independentProjectArtifacts);

const provenanceDocument = structuredClone(document);
const provenanceProject = provenanceDocument.projects?.[0];
assert.ok(provenanceProject);
provenanceProject.technologies = ["Kotlin", "SharedTech", "MockOnlyTech"];
const provenanceProfile = buildUnifiedCareerProfile({
  sourceFingerprint: "f".repeat(64), generatedAt: "2026-07-11T04:00:00.000Z", resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 2,
  document: provenanceDocument, github: null, linkedin: null, applications: [], portfolio: null,
  generatedProjects: [
    { id: "project-2", name: "Separate Generator", url: "https://github.com/avery-morgan-example/separate-generator", skills: ["Rust", "SharedTech"], mock: false, commitSha: "abc123", createdAt: "2026-07-11T03:45:00.000Z" },
    { id: "project-mock", name: "Simulated Generator", url: "https://github.com/avery-morgan-example/simulated-generator", skills: ["MockOnlyTech"], mock: true, commitSha: null, createdAt: "2026-07-11T03:40:00.000Z" },
  ],
});
const kotlin = provenanceProfile.skills.find((skill) => skill.name === "Kotlin");
const rust = provenanceProfile.skills.find((skill) => skill.name === "Rust");
const sharedTech = provenanceProfile.skills.find((skill) => skill.name === "SharedTech");
assert.deepEqual(kotlin?.sources, ["resume"], "Resume project technologies must retain Resume provenance");
assert.ok(kotlin?.evidence.every((item) => item.source === "resume"));
assert.deepEqual(rust?.sources, ["project_library"], "generated-project skills must retain Project Library provenance");
assert.ok(rust?.evidence.every((item) => item.source === "project_library"));
assert.deepEqual([...(sharedTech?.sources ?? [])].sort(), ["project_library", "resume"]);
assert.ok(sharedTech?.evidence.some((item) => item.source === "resume"));
assert.ok(sharedTech?.evidence.some((item) => item.source === "project_library"));
const kotlinClaim = provenanceProfile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "Kotlin");
assert.equal(kotlinClaim?.sources.find((source) => source.source === "resume")?.status, "found");
assert.equal(kotlinClaim?.sources.find((source) => source.source === "project_library")?.status, "not_found");
const mockOnlyClaim = provenanceProfile.evidenceGraph.claims.find((claim) => claim.kind === "skill" && claim.claim === "MockOnlyTech");
assert.equal(mockOnlyClaim?.sources.find((source) => source.source === "project_library")?.status, "unavailable", "simulated projects cannot become inspectable evidence");
assert.equal(mockOnlyClaim?.status, "needs_evidence");
assert.deepEqual(
  provenanceProfile.skills.find((skill) => skill.name === "MockOnlyTech")?.sources,
  ["resume"],
  "Unified profile projections must not relabel mock project skills as Project Library evidence",
);

const boundaryDocument = buildCanonicalResumeDocument(`
Avery Morgan
avery.morgan@example.com

Skills
JavaScript, React

Experience
Developer | Example Labs | Jan 2025 - Jun 2025
- Built responsive product interfaces for global users.
`, { source: "upload", importedAt: "2026-07-11T00:00:00.000Z" }).document;
const boundaryClaims = buildCareerSkillEvidenceClaims({
  document: boundaryDocument,
  github: null,
  linkedinSkills: ["R", "Go", "Java"],
});
for (const skill of ["R", "Go", "Java"]) {
  assert.equal(
    boundaryClaims.find((claim) => claim.claim === skill)?.sources.find((source) => source.source === "resume")?.status,
    "not_found",
    `${skill} must not match inside an unrelated Resume word or longer skill name`,
  );
}

const shortNameDocument = buildCanonicalResumeDocument(`
Avery Morgan

Projects
AI
- Explored a small language-model prototype.
`, { source: "upload", importedAt: "2026-07-11T04:00:00.000Z" }).document;
const shortProject = shortNameDocument.projects?.[0];
assert.ok(shortProject);
const unrelatedRepo = github.featuredRepos[0]!;
const shortNameGraph = buildCareerEvidenceGraph({
  document: shortNameDocument,
  github: {
    ...github,
    featuredRepos: [
      { ...unrelatedRepo, name: "email-service", url: "https://github.com/avery-morgan-example/email-service" },
      { ...unrelatedRepo, name: "train-scheduler", url: "https://github.com/avery-morgan-example/train-scheduler" },
    ],
    pinnedRepos: [],
  },
  linkedin: null,
  applications: [],
  generatedProjects: [
    { id: "email-service", name: "Email Service", url: "https://github.com/avery-morgan-example/email-service", skills: [], mock: false },
    { id: "train-scheduler", name: "Train Scheduler", url: "https://github.com/avery-morgan-example/train-scheduler", skills: [], mock: false },
  ],
  portfolio: null,
});
const shortNameClaim = shortNameGraph.claims.find((claim) => claim.id === careerEvidenceRecordClaimId("project", shortProject.id));
assert.equal(shortNameClaim?.status, "needs_evidence", "a short project name must not match substrings inside unrelated repository names");
assert.equal(shortNameClaim?.sources.find((source) => source.source === "github")?.status, "not_found");
assert.equal(shortNameClaim?.sources.find((source) => source.source === "project_library")?.status, "not_found");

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
assert.match(service, /select\("id, repo_name, repo_url, skills, mock, commit_sha, created_at"\)/, "profile sync must load generated-project inspectability fields");
assert.match(service, /mock:\s*row\.mock === true/, "profile sync must preserve simulated-project provenance");
assert.match(service, /commitSha:\s*typeof row\.commit_sha === "string"/, "profile sync must preserve generated-project commit provenance");
assert.match(service, /profileSchemaVersion:\s*UNIFIED_PROFILE_SCHEMA_VERSION/, "schema upgrades must invalidate stale profile fingerprints");
assert.match(service, /evidenceSchemaVersion:\s*CAREER_EVIDENCE_SCHEMA_VERSION/, "evidence upgrades must invalidate stale profile fingerprints");

function assertNonSkillProjectionMatchesGraph(unifiedProfile: UnifiedCareerProfile): void {
  const projectedStatus = {
    verified: "verified",
    supported: "partially_verified",
    needs_evidence: "unverified",
    conflict: "conflict",
  } as const;
  for (const experience of unifiedProfile.experiences) {
    const claim = unifiedProfile.evidenceGraph.claims.find((candidate) => candidate.id === careerEvidenceRecordClaimId("experience", experience.id));
    assert.ok(claim, `missing canonical evidence claim for experience ${experience.id}`);
    assert.equal(experience.status, projectedStatus[claim.status]);
    assert.equal(experience.confidence, claim.confidence / 100);
  }
  for (const project of unifiedProfile.projects) {
    const claim = unifiedProfile.evidenceGraph.claims.find((candidate) => candidate.id === careerEvidenceRecordClaimId("project", project.id));
    assert.ok(claim, `missing canonical evidence claim for project ${project.id}`);
    assert.equal(project.status, projectedStatus[claim.status]);
    assert.equal(project.confidence, claim.confidence / 100);
  }
  assert.equal(unifiedProfile.verification.verifiedExperiences, unifiedProfile.evidenceGraph.claims.filter((claim) => claim.kind === "experience" && claim.status === "verified").length);
  assert.equal(unifiedProfile.verification.verifiedProjects, unifiedProfile.evidenceGraph.claims.filter((claim) => claim.kind === "project" && claim.status === "verified").length);
}

console.log("profile-sync: ok");
