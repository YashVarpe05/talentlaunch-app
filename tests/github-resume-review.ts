import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { GithubPublicScan } from "../src/lib/github-public-scan";
import {
  buildGithubResumeBuilderJourney,
  buildGithubResumeReviewCandidates,
  buildGithubResumeReviewState,
  githubResumeReviewDecisionId,
} from "../src/lib/github-resume-review";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildResumeBuilderEvidenceContext, buildResumeImprovementPlan } from "../src/lib/resume-improvement-plan";

const resumeVersionId = "22222222-2222-4222-8222-222222222222";
const document = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | github.com/yash

Summary
Full Stack Developer building reliable products.

Skills
TypeScript, Node.js, PostgreSQL

Projects
Launch Tracker
- Built a Node.js application tracker with PostgreSQL.
`, { source: "upload", importedAt: "2026-07-19T00:00:00.000Z" }).document;

const github = {
  username: "yash",
  profileUrl: "https://github.com/yash",
  name: "Yash Varpe",
  topLanguages: [{ name: "TypeScript", lang: "TypeScript", repos: 3, pct: 100 }],
  featuredRepos: [{
    name: "launch-tracker",
    url: "https://github.com/yash/launch-tracker",
    description: "Application tracking with Node.js and PostgreSQL",
    language: "TypeScript",
    stars: 0,
    forks: 0,
    updatedAt: null,
    pushedAt: "2026-07-18T00:00:00.000Z",
  }],
  pinnedRepos: [],
  lastScannedAt: "2026-07-19T01:00:00.000Z",
} as unknown as GithubPublicScan;

const profile = buildUnifiedCareerProfile({
  sourceFingerprint: "a".repeat(64),
  generatedAt: "2026-07-19T02:00:00.000Z",
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId,
  resumeVersionNumber: 2,
  document,
  github,
  linkedin: null,
  applications: [],
  generatedProjects: [{ id: "project-1", name: "Launch Tracker", url: "https://github.com/yash/launch-tracker", skills: ["TypeScript"], createdAt: "2026-07-18T00:00:00.000Z" }],
});
const evidenceContext = buildResumeBuilderEvidenceContext("33333333-3333-4333-8333-333333333333", profile);

const state = buildGithubResumeReviewState({ document, baseVersionId: resumeVersionId, evidenceContext });
assert.equal(state.sourceAvailable, true);
assert.equal(state.opportunities.length, 1);
assert.equal(state.opportunities[0]?.projectName, "Launch Tracker");
assert.equal(state.opportunities[0]?.targetLabel, "Project bullet");
assert.match(state.opportunities[0]?.evidence[0] ?? "", /Repository: launch-tracker/);
assert.match(state.opportunities[0]?.evidence[0] ?? "", /Language: TypeScript/);
assert.match(state.opportunities[0]?.evidence[0] ?? "", /Description: Application tracking/);

const candidate = buildGithubResumeReviewCandidates({ document, baseVersionId: resumeVersionId, evidenceContext })[0];
assert.ok(candidate);
assert.match(candidate.recommendation.evidenceTarget?.canonicalPath ?? "", /^\/projects\/0\/bullets\/0$/);
assert.deepEqual(candidate.recommendation.expectedMechanicalDelta, { min: 0, max: 0 }, "GitHub evidence must not invent a score gain");
assert.ok(candidate.recommendation.truthConstraints.some((constraint) => constraint.includes("Do not invent metrics")));

const plan = buildResumeImprovementPlan({ document, recommendations: [candidate.recommendation], evidenceContext });
assert.equal(plan.items[0]?.status, "ready", "verified GitHub project evidence should be reviewable without inventing a new fact");
assert.ok((plan.items[0]?.evidenceClaimIds.length ?? 0) > 0);

const decision = {
  recommendationId: candidate.recommendation.recommendationId,
  outcome: "accepted" as const,
  reasonCode: null,
  resumeQualityScore: 81,
};
const reviewedState = buildGithubResumeReviewState({ document, baseVersionId: resumeVersionId, evidenceContext, decisions: [decision] });
assert.deepEqual(reviewedState.opportunities, [], "reviewed evidence must not return to the current queue");
assert.equal(reviewedState.reviewed[0]?.decision.resumeQualityScore, 81);
const decisionId = githubResumeReviewDecisionId({
  baseVersionId: resumeVersionId,
  profileVersionId: evidenceContext.profileVersionId,
  recommendationId: candidate.recommendation.recommendationId,
});
assert.match(decisionId, /^github-review:[0-9a-f]{64}$/);
assert.notEqual(decisionId, githubResumeReviewDecisionId({
  baseVersionId: resumeVersionId,
  profileVersionId: "44444444-4444-4444-8444-444444444444",
  recommendationId: candidate.recommendation.recommendationId,
}), "a materially new evidence snapshot must create a new review scope");

const journey = buildGithubResumeBuilderJourney({
  document,
  baseVersionId: resumeVersionId,
  evidenceContext,
  recommendationId: candidate.recommendation.recommendationId,
  scoreBefore: null,
  targetRole: "Full Stack Developer",
});
assert.equal(journey?.source, "github");
assert.equal(journey?.baseVersionId, resumeVersionId);
assert.equal(journey?.recommendation.recommendationId, candidate.recommendation.recommendationId);

const stale = buildGithubResumeReviewState({
  document,
  baseVersionId: "44444444-4444-4444-8444-444444444444",
  evidenceContext,
});
assert.equal(stale.sourceAvailable, false);
assert.deepEqual(stale.opportunities, []);
assert.deepEqual(stale.reviewed, []);
assert.equal(buildGithubResumeBuilderJourney({
  document,
  baseVersionId: resumeVersionId,
  evidenceContext,
  recommendationId: "github:missing",
  scoreBefore: null,
  targetRole: null,
}), null);

const route = fs.readFileSync(path.join(process.cwd(), "src/app/api/github/resume-review/route.ts"), "utf8");
assert.match(route, /withApiContract\(GETHandler\)/);
assert.match(route, /withApiContract\(POSTHandler\)/);
assert.match(route, /getAuthUserId\(\)/);
assert.match(route, /refreshGithubResumeReviewState/);
assert.match(route, /enforceFixedWindowLimit\(userId, "github_scan"/);

const decisionRoute = fs.readFileSync(path.join(process.cwd(), "src/app/api/github/resume-review/decision/route.ts"), "utf8");
assert.match(decisionRoute, /recordGithubResumeReviewDecision/);
assert.match(decisionRoute, /isTailoringReviewOutcome/);
assert.match(decisionRoute, /expectedDraftRevision/);
assert.match(decisionRoute, /withApiContract\(POSTHandler\)/);

const reviewService = fs.readFileSync(path.join(process.cwd(), "src/lib/github-resume-review-service.ts"), "utf8");
assert.match(reviewService, /idempotencyScope: decisionId/, "concurrent decisions must share one stable idempotency scope");
assert.match(reviewService, /measureResumeQuality\(state\.draft\.markdown/, "accepted drafts must be measured after persistence");
assert.match(reviewService, /already has a recorded decision/, "a different repeated outcome must be rejected");

const builderPage = fs.readFileSync(path.join(process.cwd(), "src/app/dashboard/builder/page.tsx"), "utf8");
assert.match(builderPage, /githubRecommendationId/);
assert.match(builderPage, /loadGithubResumeBuilderJourney/);

const builderWorkspace = fs.readFileSync(path.join(process.cwd(), "src/components/resume/builder-workspace.tsx"), "utf8");
assert.match(builderWorkspace, /journeyContext\?\.source === "github"/);
assert.match(builderWorkspace, /From GitHub Evidence/);
assert.match(builderWorkspace, /Back to GitHub Evidence/);
assert.match(builderWorkspace, /activeJourneyContext\?\.source === "github"/, "GitHub handoffs must reuse the existing Builder review surface");
assert.match(builderWorkspace, /recordGithubDecision/);
assert.match(builderWorkspace, /\/api\/github\/resume-review\/decision/);
assert.match(builderWorkspace, /Review next evidence/);
assert.match(builderWorkspace, /journeyContext\?\.source === "github" && journeyContext\.recommendation\.recommendationId === current\.recommendationId/, "Builder re-analysis must preserve the active GitHub review until a decision is recorded");

const aiIntelligence = fs.readFileSync(path.join(process.cwd(), "src/lib/ai-intelligence.ts"), "utf8");
assert.match(aiIntelligence, /idempotencyScope/);
assert.match(aiIntelligence, /"scope", idempotencyScope/);

console.log("github-resume-review: ok");
