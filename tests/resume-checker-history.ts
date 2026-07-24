import assert from "node:assert/strict";
import {
  mergeCheckerAnalysisHistoryMetadata,
  readCheckerAnalysisHistoryContext,
} from "../src/lib/resume-checker-history";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const resumeDocument = buildCanonicalResumeDocument(`# Avery Morgan

## Summary
Frontend engineer building accessible React and TypeScript products.

## Experience
- Improved report completion by 34% through clearer evidence and faster feedback.
`, { source: "builder" }).document;

const jobDescription = "Build accessible React and TypeScript product experiences for a growing platform team.";
const metadata = mergeCheckerAnalysisHistoryMetadata(
  {
    builderSettings: { templateId: "standard" },
    baseResume: { id: "base-1" },
  },
  {
    resumeDocument,
    targetRole: "Frontend Engineer",
    jobDescription,
  },
);
const restored = readCheckerAnalysisHistoryContext(metadata);

assert.deepEqual(restored.resumeDocument, resumeDocument, "reanalysis must preserve the current canonical Resume in checker history");
assert.equal(restored.targetRole, "Frontend Engineer", "reanalysis target role must round-trip through checker history");
assert.equal(restored.jobDescription, jobDescription, "reanalysis job description must round-trip through checker history");
assert.deepEqual(metadata.builderSettings, { templateId: "standard" }, "reanalysis must preserve unrelated checker metadata");
assert.deepEqual(metadata.baseResume, { id: "base-1" }, "reanalysis must preserve Base Resume lineage metadata");

const cleared = readCheckerAnalysisHistoryContext(
  mergeCheckerAnalysisHistoryMetadata(metadata, {
    resumeDocument,
    targetRole: null,
    jobDescription: null,
  }),
);
assert.equal(cleared.targetRole, null, "clearing the target role must not restore stale history context");
assert.equal(cleared.jobDescription, null, "clearing the job description must not restore stale history context");

console.log("resume checker history tests passed");
