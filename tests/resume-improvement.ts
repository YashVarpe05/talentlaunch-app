import assert from "node:assert/strict";
import {
  applyResumeImprovementSuggestion,
  buildResumeWordDiff,
  improvementKindForRecommendation,
  parseResumeImprovementRequest,
  sanitizeResumeImprovementSuggestion,
  selectResumeImprovementTarget,
  type ResumeImprovementRequest,
} from "../src/lib/resume-improvement";
import type { IntelligenceRecommendation } from "../src/lib/resume-intelligence-types";

const MARKDOWN = `# Asha Rao

asha@example.com

## Professional Summary

Frontend engineer building reliable web products.

## Experience

- Built a React dashboard used by 400 students.

## Skills

React, TypeScript, PostgreSQL
`;

const recommendation: IntelligenceRecommendation = {
  recommendationId: "recommendation-1",
  version: "1.0.0",
  priority: 90,
  severity: "high",
  title: "Strengthen outcome evidence",
  action: "Make the result and beneficiary explicit.",
  categoryId: "impact_evidence",
  factorIds: ["impact.outcomes"],
  evidenceTarget: {
    canonicalPath: "/experience/0/bullets/0",
    itemId: "bullet-1",
    sourceLineIds: ["line-1"],
    quote: "Built a React dashboard used by 400 students.",
  },
  expectedMechanicalDelta: { min: 2, max: 5 },
  expectedUserValue: "Recruiters can verify the scale of the work.",
  confidence: 0.82,
  effort: "under_5_min",
  difficulty: "simple_edit",
  truthConstraints: ["Do not invent facts."],
  resolutionTest: "The bullet includes an outcome.",
};

function request(overrides: Partial<ResumeImprovementRequest> = {}): ResumeImprovementRequest {
  const target = selectResumeImprovementTarget(MARKDOWN, recommendation);
  return {
    kind: "experience",
    technique: "direct",
    summaryStyle: "professional",
    target,
    recommendation: {
      id: recommendation.recommendationId,
      title: recommendation.title,
      problem: recommendation.title,
      whyItMatters: recommendation.expectedUserValue,
      action: recommendation.action,
      categoryId: recommendation.categoryId,
      confidence: recommendation.confidence,
      expectedScoreIncrease: recommendation.expectedMechanicalDelta,
    },
    resumeContext: MARKDOWN,
    targetRole: "Frontend Engineer",
    jobDescription: "Build React and TypeScript interfaces.",
    missingDetails: null,
    ...overrides,
  };
}

function main() {
  assert.equal(improvementKindForRecommendation(recommendation), "experience");
  const target = selectResumeImprovementTarget(MARKDOWN, recommendation);
  assert.equal(target.operation, "replace");
  assert.equal(target.currentContent, "Built a React dashboard used by 400 students.");

  const parsed = parseResumeImprovementRequest(request());
  assert.ok(parsed.value);
  assert.equal(parseResumeImprovementRequest({}).error, "Improvement target and recommendation are required.");

  const grounded = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Built a React dashboard used by 900 students.",
    expectedImprovement: "Clearer scale",
    confidenceAfterEstimate: 0.9,
    needsClarification: false,
  }, request());
  assert.equal(grounded.needsClarification, true);
  assert.match(grounded.suggestedContent, /\[metric\]/);
  assert.equal(grounded.confidence.afterEstimate, recommendation.confidence);

  const supported = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Built a React dashboard used by 400 students, improving release confidence by 34%.",
    expectedImprovement: "Adds a supported outcome",
    confidenceAfterEstimate: 0.91,
    needsClarification: false,
    suggestedKeywords: ["React", "Kubernetes"],
    alternatives: [{ style: "technical", content: "Frontend engineer building React products for 400 students." }],
  }, request({ missingDetails: "Improved release confidence by 34%." }));
  assert.equal(supported.needsClarification, false);
  assert.deepEqual(supported.suggestedKeywords, ["React"]);
  assert.equal(supported.alternatives.length, 1);
  const applied = applyResumeImprovementSuggestion(MARKDOWN, supported);
  assert.equal(applied.changed, true);
  assert.match(applied.markdown, /34%/);
  assert.equal((applied.markdown.match(/34%/g) ?? []).length, 1);

  const summaryRecommendation = { ...recommendation, categoryId: "content_writing", evidenceTarget: null };
  const noSummary = MARKDOWN.replace(/## Professional Summary[\s\S]*?(?=## Experience)/, "");
  const summaryTarget = selectResumeImprovementTarget(noSummary, summaryRecommendation, "summary");
  assert.equal(summaryTarget.operation, "insert_summary");
  const summary = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Frontend engineer building reliable React products.",
    needsClarification: false,
  }, request({ kind: "summary", target: summaryTarget }));
  const inserted = applyResumeImprovementSuggestion(noSummary, summary);
  assert.equal(inserted.changed, true);
  assert.match(inserted.markdown, /## Professional Summary/);

  const diff = buildResumeWordDiff("Built a dashboard.", "Built a reliable dashboard.");
  assert.ok(diff.some((chunk) => chunk.type === "add" && chunk.text.includes("reliable")));
  assert.ok(diff.some((chunk) => chunk.type === "equal"));

  console.log("resume improvement tests passed");
}

main();
