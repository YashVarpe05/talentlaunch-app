import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Application } from "../src/lib/applications";
import { buildCareerMemory, validateCareerGraph } from "../src/lib/career-memory";
import type { GithubPublicScan } from "../src/lib/github-public-scan";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const generatedAt = "2026-07-11T12:00:00.000Z";
const document = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | +91 99999 99999 | github.com/yash

Summary
Full Stack Developer building reliable products.

Skills
TypeScript, React, PostgreSQL, Docker

Experience
Software Engineer | Example Labs | Jan 2025 - Present
- Built a React analytics platform with TypeScript.

Projects
Launch Tracker
- Built a PostgreSQL application tracker.
`, { source: "upload", importedAt: generatedAt }).document;

const github = {
  username: "yash", profileUrl: "https://github.com/yash", name: "Yash Varpe", bio: null, company: null, location: null, blog: null, followers: 2, following: 1, repoCount: 3,
  topLanguages: [{ name: "TypeScript", lang: "TypeScript", repos: 3, pct: 100 }],
  pinnedRepos: [], featuredRepos: [{ name: "launch-tracker", url: "https://github.com/yash/launch-tracker", description: "Application tracker", language: "TypeScript", stars: 1, forks: 0, updatedAt: generatedAt, pushedAt: generatedAt }],
  contributionStats: { publicEvents: 5, pushesLast90Days: 4, activeReposLast90Days: 1, totalCommitsLastYear: 20, activeMonths: 6, lastEventAt: generatedAt },
  lastScannedAt: generatedAt, rateLimit: { limit: 5000, remaining: 4999, resetAt: generatedAt, authenticated: true }, sourceNote: "Public GitHub data", personalizedSummary: "Profile summary",
} satisfies GithubPublicScan;

const profile = buildUnifiedCareerProfile({
  sourceFingerprint: "a".repeat(64), generatedAt, resumeId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", resumeVersionNumber: 1,
  document, github, linkedin: null, applications: [], generatedProjects: [{ id: "33333333-3333-4333-8333-333333333333", name: "Launch Tracker", url: "https://github.com/yash/launch-tracker", skills: ["TypeScript"], createdAt: generatedAt }],
});

const application = {
  id: "44444444-4444-4444-8444-444444444444", company: "Acme", role_title: "Platform Engineer", jd_text: "TypeScript, Docker, and Kubernetes", status: "applied", notes: null, kit: null, interview_prep: null,
  department: null, location: null, employment_type: null, salary_min: null, salary_max: null, salary_currency: null, salary_period: null, recruiter_name: null, recruiter_email: null, recruiter_phone: null, recruiter_url: null,
  resume_version_id: null, resume_variant_id: null, portfolio_analysis_id: null, github_snapshot: null, linkedin_snapshot: null, application_date: "2026-07-10", application_source: null, stage_key: "applied", priority: "normal", deadline: null, offer_expires_at: null, metadata: {}, tailoring_report: null, intelligence: null, intelligence_version: null, match_score: 68, ats_score: 70, created_at: generatedAt, updated_at: generatedAt,
} satisfies Application;

const input = {
  userId: "user_test", generatedAt, sourceFingerprint: "b".repeat(64), profileVersionId: "55555555-5555-4555-8555-555555555555", profile, document, github,
  applications: [application], applicationEvents: [{ id: "event-1", applicationId: application.id, type: "stage_changed", title: "Applied", summary: null, occurredAt: generatedAt, metadata: {} }],
  resumeVersions: [{ id: profile.baseResume.versionId, version: 1, createdAt: generatedAt, reason: "initial_upload" }], portfolioVersions: [], linkedinVersions: [],
  generatedProjects: [{ id: "33333333-3333-4333-8333-333333333333", name: "Launch Tracker", url: "https://github.com/yash/launch-tracker", skills: ["TypeScript"], createdAt: generatedAt }],
  interviews: [{ id: "interview-1", applicationId: application.id, role: "Platform Engineer", interviewType: "technical", score: 76, completedAt: generatedAt, createdAt: generatedAt }],
  goals: [{ id: "goal-1", version: 1, targetRole: "Platform Engineer", targetCompany: "Acme", targetIndustry: "SaaS", expectedSalary: null, preferredTechnologies: ["Kubernetes"], learningGoals: ["Kubernetes"], progress: 20, status: "active" as const, createdAt: generatedAt }],
  learning: [{ id: "learning-1", skill: "Kubernetes", activity: "Build a deployment project", status: "in_progress" as const, progress: 25, evidenceUrl: null, occurredAt: generatedAt }],
  recommendations: [{ sourceType: "profile_sync", sourceKey: "sync_12345678", status: "accepted" as const, effectiveness: 80, lastDecisionAt: generatedAt }], previous: null,
};

const before = JSON.stringify({ profile, document });
const memory = buildCareerMemory(input);
assert.equal(JSON.stringify({ profile, document }), before, "Career Memory must not mutate source records");
assert.equal(validateCareerGraph(memory.graph).valid, true);
assert.ok(memory.graph.nodes.some((node) => node.type === "skill" && node.label === "TypeScript"));
assert.ok(memory.graph.nodes.some((node) => node.type === "application" && node.label.includes("Acme")));
assert.ok(memory.graph.edges.some((edge) => edge.type === "APPLIED_TO"));
assert.ok(memory.graph.edges.some((edge) => edge.type === "INTERVIEW_FOR"));
assert.ok(memory.timeline.some((event) => event.source === "resume"));
assert.ok(memory.timeline.some((event) => event.source === "github"));
assert.ok(memory.timeline.some((event) => event.source === "interviews"));
assert.ok(memory.skillEvolution.find((skill) => skill.skill === "TypeScript")?.sources.includes("github"));
assert.ok(memory.projectEvolution.some((project) => project.project === "Launch Tracker"));
assert.equal(memory.privacy.automaticOverwrite, false);
assert.doesNotMatch(memory.aiContext.text, /yash@example\.com|99999 99999/, "encrypted AI context projection must exclude contact details");
assert.ok(memory.aiContext.tokenEstimate > 0 && memory.aiContext.text.length <= 8_000);

const next = buildCareerMemory({ ...input, generatedAt: "2026-07-12T12:00:00.000Z", sourceFingerprint: "c".repeat(64), previous: memory });
assert.equal(next.skillEvolution.find((skill) => skill.skill === "TypeScript")?.history.length, 2);
assert.equal(next.projectEvolution.find((project) => project.project === "Launch Tracker")?.history.length, 2);

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711230000_career_memory_knowledge_graph.sql"), "utf8");
for (const table of ["career_memory_snapshots", "career_graph_nodes", "career_graph_edges", "career_memory_timeline", "career_goal_versions", "career_learning_versions", "career_recommendation_memory", "career_ai_contexts", "career_memory_audit_log"]) assert.match(migration, new RegExp(`create table if not exists public\\.${table}`, "i"));
assert.match(migration, /save_career_memory[\s\S]+pg_advisory_xact_lock[\s\S]+career_graph_nodes[\s\S]+career_graph_edges[\s\S]+career_ai_contexts/i, "snapshot, graph, and encrypted context must persist in one transaction");
assert.match(migration, /encrypted_context text not null/i);
assert.match(migration, /enable row level security/g);
assert.match(migration, /revoke all on table[\s\S]+public, anon, authenticated/i);
assert.match(migration, /delete_career_memory/i);

const repository = fs.readFileSync(path.join(process.cwd(), "src/lib/career-memory-repository.ts"), "utf8");
assert.match(repository, /encryptConfigSecret\(memory\.aiContext\.text\)/);
assert.match(repository, /sections: \{\}, text: ""/, "plaintext AI context must not be stored in memory JSON");
const orchestrator = fs.readFileSync(path.join(process.cwd(), "src/lib/ai-orchestrator.ts"), "utf8");
assert.match(orchestrator, /getCareerAiContextForUser/);
assert.match(orchestrator, /memory\.fingerprint\.slice/);

console.log("career-memory: ok");
