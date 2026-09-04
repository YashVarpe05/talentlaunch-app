import assert from "node:assert/strict";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";
import {
  buildResumeReportSnapshot,
  compareResumeIntelligence,
  getResumeKeywordAnalysis,
} from "../src/lib/resume-report-view-model";
import {
  formatFindingCount,
  getCategoryFindingCount,
  getCheckFindingCount,
  getReportFindingCount,
} from "../src/lib/resume-report-presentation";
import type { CategoryReport, CheckResult, ResumeReport } from "../src/lib/resume-checker";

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

  const findingCheck: CheckResult = {
    id: "finding-count",
    category: "content",
    title: "Finding count",
    status: "fail",
    engine: "rule",
    summary: "Two findings need attention.",
    findingCount: 2,
    evidence: [{ text: "One sampled finding" }],
    items: [
      { title: "Confirmed strength", status: "pass" },
      { title: "First finding", status: "fail" },
    ],
    faqs: [],
    weight: 1,
  };
  const passingCheck: CheckResult = { ...findingCheck, id: "passing-count", status: "pass" };
  const sampledCheck: CheckResult = {
    ...findingCheck,
    id: "sampled-count",
    summary: "12 bullets need measurable results.",
    findingCount: 12,
    evidence: [{ text: "First sampled bullet" }, { text: "Second sampled bullet" }],
  };
  const legacyEvidenceCheck: CheckResult = {
    ...findingCheck,
    id: "legacy-evidence-count",
    findingCount: undefined,
    evidence: [{ text: "Context one" }, { text: "Context two" }],
    items: undefined,
  };
  const legacyItemsCheck: CheckResult = {
    ...findingCheck,
    id: "legacy-item-count",
    findingCount: undefined,
    evidence: [{ text: "Shared context" }],
    items: [
      { title: "First issue", status: "fail" },
      { title: "Second issue", status: "warning" },
      { title: "Confirmed strength", status: "pass" },
      { title: "Neutral legacy context" },
    ],
  };
  const findingCategory: CategoryReport = {
    id: "content",
    name: "Content",
    score: 60,
    contributesToScore: true,
    issues: 1,
    checks: [findingCheck, passingCheck],
    confidence: "high",
    rationale: "Presentation-count fixture.",
  };
  const findingReport = {
    categories: [findingCategory],
  } as ResumeReport;
  assert.equal(getCheckFindingCount(findingCheck), 2, "the explicit full count must win over sampled evidence and items");
  assert.equal(getCheckFindingCount(sampledCheck), 12, "sampled evidence must preserve the full finding cardinality");
  assert.equal(getCheckFindingCount(legacyEvidenceCheck), 1, "legacy evidence is context, not an implicit issue count");
  assert.equal(getCheckFindingCount(legacyItemsCheck), 2, "legacy item statuses should provide a safe finding-count fallback");
  assert.equal(getCheckFindingCount(passingCheck), 0, "passing checks must not contribute issue findings");
  assert.equal(getCategoryFindingCount(findingCategory), 2);
  assert.equal(getReportFindingCount(findingReport), 2);
  assert.equal(formatFindingCount(0), "No issues");
  assert.equal(formatFindingCount(2), "2 issues");

  console.log("resume report view-model tests passed");
}

main();
