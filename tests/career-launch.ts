import assert from "node:assert/strict";

import { buildCareerPriorities, type CareerLaunchState } from "../src/lib/career-launch";

const empty: CareerLaunchState = {
  resume: { ready: false, version: null, score: null, reportId: null, updatedAt: null },
  linkedin: { ready: false, score: null },
  github: { connected: false, score: null },
};

assert.deepEqual(buildCareerPriorities(empty).map((item) => item.id), ["resume_upload", "linkedin_check", "github_connect"]);

const improving: CareerLaunchState = {
  resume: { ready: true, version: 2, score: 61, reportId: "report-1", updatedAt: "2026-07-11T00:00:00.000Z" },
  linkedin: { ready: true, score: 68 },
  github: { connected: true, score: 88 },
};
assert.deepEqual(buildCareerPriorities(improving).map((item) => item.id), ["resume_fix", "linkedin_fix"]);
assert.match(buildCareerPriorities(improving)[0]?.href ?? "", /report-1/);

const complete: CareerLaunchState = {
  resume: { ready: true, version: 1, score: 84, reportId: "report-2", updatedAt: null },
  linkedin: { ready: true, score: 81 },
  github: { connected: true, score: 79 },
};
assert.deepEqual(buildCareerPriorities(complete), []);

console.log("career launch tests passed");
