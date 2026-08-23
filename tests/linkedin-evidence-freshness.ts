import assert from "node:assert/strict";
import {
  buildLinkedInEvidenceSnapshot,
  LINKEDIN_EVIDENCE_SOURCES,
  normalizeLinkedInEvidenceSnapshot,
  resolveLinkedInEvidenceFreshness,
} from "../src/lib/linkedin-evidence-freshness";
import { areLinkedInAnalysisScoresComparable } from "../src/lib/linkedin-evidence-contract";
import type { LinkedInEvidenceSnapshotInput } from "../src/lib/linkedin-evidence-freshness";

const github: NonNullable<LinkedInEvidenceSnapshotInput["github"]> = {
  username: "yashvarpe",
  profileUrl: "https://github.com/yashvarpe",
  name: "Yash Varpe",
  bio: null,
  company: null,
  location: null,
  blog: null,
  followers: 10,
  following: 5,
  repoCount: 2,
  topLanguages: [
    { name: "TypeScript", lang: "TypeScript", repos: 2, pct: 80 },
    { name: "CSS", lang: "CSS", repos: 1, pct: 20 },
  ],
  pinnedRepos: [{
    name: "portfolio",
    url: "https://github.com/yashvarpe/portfolio",
    description: "Portfolio built with Next.js",
    language: "TypeScript",
    stars: 1,
    forks: 0,
    updatedAt: "2026-08-01T00:00:00.000Z",
    pushedAt: "2026-08-01T00:00:00.000Z",
  }],
  featuredRepos: [{
    name: "talentlaunch",
    url: "https://github.com/yashvarpe/talentlaunch",
    description: "Career evidence product",
    language: "TypeScript",
    stars: 2,
    forks: 0,
    updatedAt: "2026-08-02T00:00:00.000Z",
    pushedAt: "2026-08-02T00:00:00.000Z",
  }],
  contributionStats: {
    publicEvents: 10,
    pushesLast90Days: 5,
    activeReposLast90Days: 2,
    totalCommitsLastYear: 50,
    activeMonths: 6,
    lastEventAt: "2026-08-02T00:00:00.000Z",
  },
  lastScannedAt: "2026-08-03T00:00:00.000Z",
  rateLimit: { limit: 60, remaining: 42, resetAt: null, authenticated: false },
  sourceNote: "Public GitHub evidence",
  personalizedSummary: "Two visible projects",
};

const baseInput: LinkedInEvidenceSnapshotInput = {
  userScope: "user-123",
  resume: {
    document: { schemaVersion: "1.0", basics: { name: "Yash Varpe" }, skills: ["TypeScript"] },
    resumeText: "Yash Varpe TypeScript developer",
    versionId: "resume-version-1",
  },
  github,
  projects: [{
    id: "project-1",
    name: "TalentLaunch",
    url: "https://github.com/yashvarpe/talentlaunch",
    skills: ["TypeScript", "Next.js"],
    mock: false,
    commitSha: "abc123",
    createdAt: "2026-08-01T00:00:00.000Z",
  }],
  portfolio: { sourceFingerprint: "portfolio-source-v1" },
  applications: [{
    id: "application-1",
    company: "Example",
    role_title: "Frontend Developer",
    jd_text: "Build React and TypeScript products.",
    updated_at: "2026-08-01T00:00:00.000Z",
  }],
};

const baseline = buildLinkedInEvidenceSnapshot(baseInput);
assert.match(baseline.fingerprint, /^[a-f0-9]{64}$/);
for (const source of LINKEDIN_EVIDENCE_SOURCES) {
  assert.match(baseline.sources[source] ?? "", /^[a-f0-9]{64}$/);
}

const reordered = buildLinkedInEvidenceSnapshot({
  ...baseInput,
  github: {
    ...github,
    topLanguages: [...github.topLanguages].reverse(),
  },
  projects: [{
    ...baseInput.projects[0],
    skills: [...baseInput.projects[0].skills].reverse(),
    createdAt: "2026-08-04T00:00:00.000Z",
  }],
  applications: [{
    ...baseInput.applications[0],
    updated_at: "2026-08-04T00:00:00.000Z",
  }],
});
assert.equal(reordered.fingerprint, baseline.fingerprint, "ordering and non-consumed timestamps must not create false staleness");

const volatileGithub = buildLinkedInEvidenceSnapshot({
  ...baseInput,
  github: {
    ...github,
    lastScannedAt: "2026-08-04T00:00:00.000Z",
    rateLimit: { ...github.rateLimit, remaining: 1 },
  },
});
assert.equal(volatileGithub.sources.github, baseline.sources.github, "rate-limit and scan timestamps are not recommendation evidence");

const movedGithubRepo = buildLinkedInEvidenceSnapshot({
  ...baseInput,
  github: {
    ...github,
    featuredRepos: [],
    pinnedRepos: [...github.pinnedRepos, ...github.featuredRepos],
  },
});
assert.notEqual(movedGithubRepo.sources.github, baseline.sources.github, "featured and pinned repositories must retain distinct lineage");

const sourceMutations: Array<[string, LinkedInEvidenceSnapshotInput, string]> = [
  ["Resume", { ...baseInput, resume: { ...baseInput.resume!, versionId: "resume-version-2" } }, "base_resume"],
  ["GitHub", { ...baseInput, github: { ...github, featuredRepos: [{ ...github.featuredRepos[0], description: "Changed proof" }] } }, "github"],
  ["Project Library", { ...baseInput, projects: [{ ...baseInput.projects[0], commitSha: "def456" }] }, "project_library"],
  ["Portfolio", { ...baseInput, portfolio: { sourceFingerprint: "portfolio-source-v2" } }, "portfolio"],
  ["Applications", { ...baseInput, applications: [{ ...baseInput.applications[0], jd_text: "Build Rust services." }] }, "applications"],
];
for (const [label, input, expectedSource] of sourceMutations) {
  const current = buildLinkedInEvidenceSnapshot(input);
  const freshness = resolveLinkedInEvidenceFreshness({
    storedSnapshot: baseline,
    currentSnapshot: current,
    analysisId: "analysis-current",
    latestAnalysisId: "analysis-current",
  });
  assert.equal(freshness.status, "source_changed", `${label} changes must stale the report`);
  assert.deepEqual(freshness.changedSources, [expectedSource]);
  assert.equal(freshness.actionable, false);
}

const current = resolveLinkedInEvidenceFreshness({
  storedSnapshot: baseline,
  currentSnapshot: baseline,
  analysisId: "analysis-current",
  latestAnalysisId: "analysis-current",
});
assert.deepEqual(current, {
  status: "current",
  changedSources: [],
  actionable: true,
  reason: "current",
});

const historical = resolveLinkedInEvidenceFreshness({
  storedSnapshot: baseline,
  currentSnapshot: baseline,
  analysisId: "analysis-old",
  latestAnalysisId: "analysis-current",
});
assert.equal(historical.status, "historical");
assert.equal(historical.actionable, false);

const legacy = resolveLinkedInEvidenceFreshness({
  storedSnapshot: undefined,
  currentSnapshot: baseline,
  analysisId: "analysis-current",
  latestAnalysisId: "analysis-current",
});
assert.equal(legacy.status, "unknown");
assert.equal(legacy.reason, "snapshot_missing");

const unavailableLatest = resolveLinkedInEvidenceFreshness({
  storedSnapshot: baseline,
  currentSnapshot: baseline,
  analysisId: "analysis-current",
  latestAnalysisId: null,
});
assert.equal(unavailableLatest.status, "unknown");
assert.equal(unavailableLatest.reason, "freshness_check_unavailable");
assert.equal(unavailableLatest.actionable, false);

assert.equal(areLinkedInAnalysisScoresComparable(
  { source: "manual", evidenceSnapshot: baseline },
  { source: "data_export", evidenceSnapshot: baseline },
), true, "measured imports with the same connected evidence are comparable");
assert.equal(areLinkedInAnalysisScoresComparable(
  { source: "manual", evidenceSnapshot: baseline },
  { source: "manual", evidenceSnapshot: buildLinkedInEvidenceSnapshot(sourceMutations[0][1]) },
), false, "connected evidence changes make score deltas misleading");
assert.equal(areLinkedInAnalysisScoresComparable(
  { source: "base_resume_draft", evidenceSnapshot: baseline },
  { source: "manual", evidenceSnapshot: baseline },
), false, "Resume-derived planning drafts are not measured imports");
assert.equal(areLinkedInAnalysisScoresComparable(
  { source: "manual", evidenceSnapshot: baseline },
  { source: "manual", evidenceSnapshot: undefined },
), false, "legacy reports without valid lineage are not comparable");

const malformed = { ...baseline, fingerprint: "not-a-digest", unexpected: "raw profile content" };
assert.equal(normalizeLinkedInEvidenceSnapshot(malformed), null);
assert.equal(areLinkedInAnalysisScoresComparable(
  { source: "manual", evidenceSnapshot: baseline },
  { source: "manual", evidenceSnapshot: malformed },
), false, "malformed source snapshots are not comparable");

const serialized = JSON.stringify(baseline);
for (const sensitive of [
  "Yash Varpe",
  "Build React and TypeScript products",
  "Career evidence product",
  "resume-version-1",
  "portfolio-source-v1",
]) {
  assert.doesNotMatch(serialized, new RegExp(sensitive.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
}

console.log("linkedin evidence freshness tests passed");
