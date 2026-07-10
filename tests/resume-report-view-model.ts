import assert from "node:assert/strict";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";
import {
  buildResumeReportSnapshot,
  compareResumeIntelligence,
  getResumeKeywordAnalysis,
} from "../src/lib/resume-report-view-model";

const RESUME = `Asha Rao
91 9876543210 | asha@example.com | github.com/asharao

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript and React dashboard used by 400 students.
- Automated Playwright regression tests for weekly releases.

Projects
Application Tracker
- Designed a PostgreSQL API and deployed it with Docker.

Skills
TypeScript, React, PostgreSQL, Playwright, Docker

Education
B.Tech Computer Science | Example University | 2022 - 2026`;

function main() {
  const parser = parseResumeTextDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000031",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  const snapshot = buildResumeReportSnapshot(parser);
  assert.equal(snapshot.schemaVersion, "1.0.0");
  assert.equal(snapshot.candidateName, "Asha Rao");
  assert.ok(snapshot.skills.some((skill) => skill.name.toLowerCase() === "typescript"));
  assert.ok(snapshot.experience.length >= 1);
  assert.ok(snapshot.projects.some((project) => project.name.includes("Application Tracker")));
  assert.ok(snapshot.education.some((entry) => entry.credential?.includes("B.Tech")));
  assert.ok(snapshot.timeline.some((item) => item.type === "experience" && item.isCurrent));

  const baseAnalysis = runResumeIntelligence({
    parserResult: parser,
    targetRole: null,
    jobDescription: null,
    now: new Date("2026-07-10T00:00:00.000Z"),
  });
  assert.equal(typeof baseAnalysis.overallScore.value, "number");
  assert.equal(baseAnalysis.keywordScore, null);

  const first = runResumeIntelligence({
    parserResult: parser,
    targetRole: "Full Stack Developer",
    jobDescription: "Build React TypeScript Node.js PostgreSQL services with Docker and Kubernetes.",
    now: new Date("2026-07-10T00:00:00.000Z"),
  });
  const keyword = getResumeKeywordAnalysis(first);
  assert.ok(keyword.required.length > 0);
  assert.ok(keyword.matched.some((term) => term.toLowerCase() === "react"));
  assert.ok(keyword.missing.some((term) => term.toLowerCase() === "kubernetes"));

  const weakerResume = RESUME
    .replace("- Automated Playwright regression tests for weekly releases.\n", "")
    .replace(/\nProjects[\s\S]*?\nSkills/, "\nSkills");
  const weakerParser = parseResumeTextDocument(weakerResume, {
    documentId: "00000000-0000-4000-8000-000000000032",
    importedAt: "2026-07-09T00:00:00.000Z",
  });
  const previous = runResumeIntelligence({
    parserResult: weakerParser,
    targetRole: "Full Stack Developer",
    now: new Date("2026-07-09T00:00:00.000Z"),
  });
  const comparison = compareResumeIntelligence(first, previous);
  assert.equal(comparison.categories.length, first.categoryScores.length);
  assert.equal(comparison.overallDelta, Math.round((first.overallScore.value ?? 0) - (previous.overallScore.value ?? 0)));
  assert.ok(comparison.categories.some((category) => category.categoryId === "ats_interoperability"));

  console.log("resume report view-model tests passed");
}

main();
