import assert from "node:assert/strict";
import {
  buildGithubProjectVerification,
  type GithubRepositoryInspection,
} from "../src/lib/github-project-verification-contract";

const project = {
  repoUrl: "https://github.com/evidence-builder/launch-tracker",
  skills: ["TypeScript", "PostgreSQL"],
};
const inspection: GithubRepositoryInspection = {
  repoUrl: project.repoUrl,
  isPublic: true,
  hasReadme: true,
  expectedFileCount: 4,
  missingFiles: [],
  language: "TypeScript",
  pushedAt: "2026-07-19T00:00:00.000Z",
  treeTruncated: false,
};

const verified = buildGithubProjectVerification({
  skills: project.skills,
  mode: "github",
  inspection,
  syncStatus: "complete",
  recommendationId: "github:project:launch-tracker",
});
assert.equal(verified.status, "verified");
assert.ok(verified.checks.every((check) => check.status === "pass"));
assert.equal(verified.recommendationId, "github:project:launch-tracker");
assert.match(verified.checks.find((check) => check.id === "files")?.detail ?? "", /4 of 4 expected files/);
assert.doesNotMatch(JSON.stringify(verified), /estimated.*(?:score|gain)|score.*gain/i, "verification must not invent a score promise");

const attention = buildGithubProjectVerification({
  skills: project.skills,
  mode: "github",
  inspection: { ...inspection, hasReadme: false, missingFiles: ["README.md"] },
  syncStatus: "complete",
});
assert.equal(attention.status, "attention");
assert.equal(attention.checks.find((check) => check.id === "readme")?.status, "attention");

const pending = buildGithubProjectVerification({ skills: project.skills, mode: "github", inspection: null, syncStatus: "pending" });
assert.equal(pending.status, "pending");
assert.ok(pending.checks.every((check) => check.status === "pending"));

const resumeRequired = buildGithubProjectVerification({
  skills: project.skills,
  mode: "github",
  inspection,
  syncStatus: "resume_required",
});
assert.equal(resumeRequired.syncStatus, "resume_required");

const preview = buildGithubProjectVerification({ skills: project.skills, mode: "preview", inspection, syncStatus: "complete" });
assert.equal(preview.status, "verified");
assert.equal(preview.mode, "preview");
assert.match(preview.checks[0]?.detail ?? "", /Simulated/);

console.log("github-project-verification: ok");
