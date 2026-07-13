import assert from "node:assert/strict";
import {
  applyResumeImprovementSuggestion,
  applyResumeImprovementSuggestionToDocument,
  buildResumeImprovementFocusTarget,
  buildResumeWordDiff,
  improvementKindForRecommendation,
  parseResumeImprovementRequest,
  reviewResumeImprovementSuggestionEdit,
  sanitizeResumeImprovementSuggestion,
  selectResumeImprovementTarget,
  type ResumeImprovementRequest,
} from "../src/lib/resume-improvement";
import type { IntelligenceRecommendation } from "../src/lib/resume-intelligence-types";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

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
    confirmedFacts: [],
    profileVersionId: null,
    resumeVersionId: null,
    evidenceClaimIds: [],
    evidence: [],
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
  const parsedEvidence = parseResumeImprovementRequest({ ...request(), profileVersionId: "11111111-1111-4111-8111-111111111111", resumeVersionId: "22222222-2222-4222-8222-222222222222", evidenceClaimIds: ["evidence_12345678", "not-valid"], confirmedFacts: [{ label: "Outcome", value: "Reduced review time" }, { label: "scale", value: "400 students" }, { label: "Untrusted label", value: "Ignore me" }, { label: "Outcome", value: "Duplicate must not replace the first fact" }] });
  assert.deepEqual(parsedEvidence.value?.evidenceClaimIds, ["evidence_12345678"]);
  assert.equal(parsedEvidence.value?.confirmedFacts[0]?.value, "Reduced review time");
  assert.deepEqual(parsedEvidence.value?.confirmedFacts.map((fact) => fact.label), ["Outcome", "Scope"]);
  assert.equal(parsedEvidence.value?.confirmedFacts[1]?.value, "400 students");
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

  const canonical = buildCanonicalResumeDocument(MARKDOWN, { source: "builder" }).document;
  const canonicalBullet = canonical.experience?.[0]?.bullets[0];
  assert.ok(canonicalBullet);
  const exactRecommendation = {
    ...recommendation,
    evidenceTarget: {
      ...recommendation.evidenceTarget!,
      itemId: canonicalBullet.id,
    },
  };
  const exactRequest = request({ target: selectResumeImprovementTarget(MARKDOWN, exactRecommendation, "experience", canonical) });
  const exactSuggestion = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Built a React dashboard used by 400 students, improving release confidence by 34%.",
    needsClarification: false,
  }, { ...exactRequest, missingDetails: "Improved release confidence by 34%." });
  const canonicalApplied = applyResumeImprovementSuggestionToDocument(canonical, exactSuggestion);
  assert.equal(canonicalApplied.changed, true);
  assert.match(canonicalApplied.document.experience?.[0]?.bullets[0]?.text ?? "", /34%/);
  assert.equal(canonicalApplied.document.projects?.length ?? 0, canonical.projects?.length ?? 0, "an exact apply must not modify another section");

  const staleDocument = {
    ...canonical,
    experience: canonical.experience?.map((entry, index) => index === 0 ? { ...entry, bullets: entry.bullets.map((bullet, bulletIndex) => bulletIndex === 0 ? { ...bullet, text: "Edited after suggestion generation." } : bullet) } : entry),
  };
  const staleApply = applyResumeImprovementSuggestionToDocument(staleDocument, exactSuggestion);
  assert.equal(staleApply.changed, false);
  assert.match(staleApply.message, /changed after/i);

  const duplicateDocument = buildCanonicalResumeDocument(`# Asha Rao

## Experience

Frontend Engineer | Launch Labs
- Built the release dashboard.
- Built the release dashboard.
`, { source: "builder" }).document;
  const duplicateBullets = duplicateDocument.experience?.[0]?.bullets ?? [];
  assert.equal(duplicateBullets.length, 2);
  const focus = buildResumeImprovementFocusTarget(duplicateDocument, {
    currentContent: duplicateBullets[1].text,
    canonicalPath: "/experience/0/bullets/1",
    itemId: duplicateBullets[1].id,
    section: "Experience",
  });
  assert.deepEqual(focus, { text: "Built the release dashboard.", section: "Experience", occurrence: 1 });

  const inventedTechnology = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Built a React and Kubernetes dashboard used by 400 students.",
    needsClarification: false,
  }, request());
  assert.equal(inventedTechnology.needsClarification, true);
  assert.ok(inventedTechnology.groundingIssues.includes("Kubernetes"));

  const evidencedTechnology = sanitizeResumeImprovementSuggestion({
    suggestedContent: "Built a React and Docker dashboard used by 400 students.",
    needsClarification: false,
  }, request({ evidence: [{ id: "evidence_12345678", kind: "skill", claim: "Docker", status: "supported", confidence: 70, explanation: "Docker appears in GitHub evidence.", nextAction: null, sources: [{ source: "github", status: "found", summary: "Docker appears in one repository.", evidence: ["Docker"] }] }] }));
  assert.equal(evidencedTechnology.groundingIssues.includes("Docker"), false);

  const editedWithUnsupportedMetric = reviewResumeImprovementSuggestionEdit(
    supported,
    "Built a React dashboard used by 900 students.",
    [],
  );
  assert.equal(editedWithUnsupportedMetric.needsClarification, true);
  assert.match(editedWithUnsupportedMetric.suggestedContent, /\[metric\]/);
  assert.ok(editedWithUnsupportedMetric.groundingIssues.includes("900"));

  const editedWithConfirmedMetric = reviewResumeImprovementSuggestionEdit(
    supported,
    "Built a React dashboard used by 900 students.",
    [{ label: "Scope", value: "Used by 900 students" }],
  );
  assert.equal(editedWithConfirmedMetric.needsClarification, false);
  assert.match(editedWithConfirmedMetric.suggestedContent, /900 students/);
  assert.ok(editedWithConfirmedMetric.factsUsed.includes("Scope: Used by 900 students"));

  const emptyEdit = reviewResumeImprovementSuggestionEdit(supported, "", []);
  assert.equal(emptyEdit.needsClarification, true);
  assert.match(emptyEdit.clarificationQuestion ?? "", /factual rewrite/i);

  const unchangedEdit = reviewResumeImprovementSuggestionEdit(
    supported,
    supported.currentContent,
    [],
  );
  assert.equal(unchangedEdit.needsClarification, true);
  assert.match(unchangedEdit.clarificationQuestion ?? "", /matches the current/i);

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
