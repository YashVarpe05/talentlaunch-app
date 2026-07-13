import assert from "node:assert/strict";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildResumeImprovementPlan, type ResumeBuilderEvidenceContext } from "../src/lib/resume-improvement-plan";
import type { IntelligenceRecommendation } from "../src/lib/resume-intelligence-types";

const document = buildCanonicalResumeDocument(`# Asha Rao

asha@example.com

## Experience

Frontend Engineer | Launch Labs
- Built a React dashboard for students.

## Projects

### Launch Tracker
- Built an application tracker with React.

## Skills

React, TypeScript
`, { originalName: "asha.md", source: "builder" }).document;

function recommendation(overrides: Partial<IntelligenceRecommendation> = {}): IntelligenceRecommendation {
  return {
    recommendationId: "recommendation-impact",
    version: "1.0.0",
    priority: 90,
    severity: "high",
    title: "Strengthen outcome evidence",
    action: "Add the truthful result or beneficiary.",
    categoryId: "impact_evidence",
    factorIds: ["impact.outcomes"],
    evidenceTarget: { canonicalPath: "/experience/0/bullets/0", itemId: "bullet-1", sourceLineIds: [], quote: "Built a React dashboard for students." },
    expectedMechanicalDelta: { min: 2, max: 5 },
    expectedUserValue: "Recruiters can understand the result.",
    confidence: 0.82,
    effort: "under_5_min",
    difficulty: "simple_edit",
    truthConstraints: ["Do not invent outcomes."],
    resolutionTest: "The bullet contains an outcome.",
    ...overrides,
  };
}

const evidenceContext: ResumeBuilderEvidenceContext = {
  profileVersionId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  claims: [{
    id: "evidence_12345678",
    kind: "experience",
    claim: "Frontend Engineer at Launch Labs",
    status: "supported",
    confidence: 72,
    explanation: "The imported LinkedIn profile supports this experience.",
    nextAction: null,
    sources: [{ source: "linkedin", status: "found", summary: "Matching role and employer found.", evidence: ["Frontend Engineer at Launch Labs"] }],
  }],
};

function main() {
  const needsFact = buildResumeImprovementPlan({ document, recommendations: [recommendation()], evidenceContext });
  assert.equal(needsFact.items[0].status, "needs_user_fact");
  assert.deepEqual(needsFact.items[0].evidenceClaimIds, ["evidence_12345678"]);
  assert.match(needsFact.items[0].question ?? "", /truthful result/i);

  const ready = buildResumeImprovementPlan({
    document,
    recommendations: [recommendation({ evidenceTarget: { canonicalPath: "/experience/0/bullets/0", itemId: "bullet-1", sourceLineIds: [], quote: "Built a React dashboard used by 400 students." } })],
    evidenceContext,
  });
  assert.equal(ready.items[0].status, "ready");

  const conflictContext = { ...evidenceContext, claims: evidenceContext.claims.map((claim) => ({ ...claim, status: "conflict" as const })) };
  const conflict = buildResumeImprovementPlan({ document, recommendations: [recommendation()], evidenceContext: conflictContext });
  assert.equal(conflict.items[0].status, "conflict");

  const evidenceWork = buildResumeImprovementPlan({
    document,
    recommendations: [recommendation({ difficulty: "new_work" })],
    evidenceContext,
  });
  assert.equal(evidenceWork.items[0].status, "needs_external_evidence");

  console.log("resume improvement plan tests passed");
}

main();
