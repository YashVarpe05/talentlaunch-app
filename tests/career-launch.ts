import assert from "node:assert/strict";

import { buildCareerPriorities, type CareerLaunchState } from "../src/lib/career-launch";

const empty: CareerLaunchState = {
  resume: { available: true, scoreAvailable: true, ready: false, version: null, score: null, reportId: null, updatedAt: null },
  linkedin: { available: true, ready: false, score: null },
  github: { available: true, connected: false, score: null },
};

assert.deepEqual(buildCareerPriorities(empty).map((item) => item.id), ["resume_upload", "linkedin_check", "github_connect"]);
assert.equal(buildCareerPriorities(empty)[1]?.title, "Establish your professional story");
assert.equal(buildCareerPriorities(empty)[2]?.title, "Show evidence of your skills");

const improving: CareerLaunchState = {
  resume: { available: true, scoreAvailable: true, ready: true, version: 2, score: 61, reportId: "report-1", updatedAt: "2026-07-11T00:00:00.000Z" },
  linkedin: { available: true, ready: true, score: 68 },
  github: { available: true, connected: true, score: 88 },
};
assert.deepEqual(buildCareerPriorities(improving).map((item) => item.id), ["resume_fix", "linkedin_fix"]);
assert.match(buildCareerPriorities(improving)[0]?.href ?? "", /report-1/);

const complete: CareerLaunchState = {
  resume: { available: true, scoreAvailable: true, ready: true, version: 1, score: 84, reportId: "report-2", updatedAt: null },
  linkedin: { available: true, ready: true, score: 81 },
  github: { available: true, connected: true, score: 79 },
};
assert.deepEqual(buildCareerPriorities(complete), []);

const partialOutage: CareerLaunchState = {
  resume: { available: false, scoreAvailable: false, ready: false, version: null, score: null, reportId: null, updatedAt: null },
  linkedin: { available: true, ready: false, score: null },
  github: { available: false, connected: false, score: null },
};
assert.deepEqual(buildCareerPriorities(partialOutage).map((item) => item.id), ["linkedin_check"]);

const scoreOutage: CareerLaunchState = {
  resume: { available: true, scoreAvailable: false, ready: true, version: 3, score: null, reportId: null, updatedAt: null },
  linkedin: { available: true, ready: true, score: 82 },
  github: { available: true, connected: true, score: 90 },
};
assert.deepEqual(buildCareerPriorities(scoreOutage), []);

console.log("career launch tests passed");
