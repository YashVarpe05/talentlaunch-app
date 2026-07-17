import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isTailoringRejectionReason,
  readTailoringReviewDecisions,
  summarizeTailoringReview,
  type TailoringReviewEvent,
} from "../src/lib/application-tailoring-review-contract";
import type { ResumeTailoringPlan, ResumeTailoringPlanItem } from "../src/lib/resume-tailoring-plan";

const fingerprint = "a".repeat(64);
const variantId = "11111111-1111-4111-8111-111111111111";
const events: TailoringReviewEvent[] = [
  decisionEvent("tailoring:summary", "accepted", 4, "2026-07-17T10:04:00.000Z", { jobFitScore: 82 }),
  decisionEvent("tailoring:summary", "rejected", 3, "2026-07-17T10:03:00.000Z", { reasonCode: "too_formal" }),
  decisionEvent("tailoring:project", "rejected", 4, "2026-07-17T10:02:00.000Z", { reasonCode: "not_accurate" }),
  { type: "tailoring_review_decision", occurredAt: "2026-07-17T10:01:00.000Z", metadata: { planFingerprint: "b".repeat(64), variantId, recommendationId: "tailoring:ignored", outcome: "accepted" } },
];

const decisions = readTailoringReviewDecisions(events, fingerprint, variantId);
assert.equal(decisions.length, 2);
assert.equal(decisions.find((decision) => decision.recommendationId === "tailoring:summary")?.outcome, "accepted", "the newest durable decision must win");
assert.equal(decisions.find((decision) => decision.recommendationId === "tailoring:project")?.reasonCode, "not_accurate");
assert.equal(decisions.some((decision) => decision.recommendationId === "tailoring:ignored"), false, "another plan fingerprint must not affect progress");

const plan = fixturePlan();
const progress = summarizeTailoringReview(plan, decisions);
assert.equal(progress.total, 3);
assert.equal(progress.reviewed, 2);
assert.equal(progress.remaining, 1);
assert.equal(progress.accepted, 1);
assert.equal(progress.remainingPotentialGain, 4, "remaining gain must include only unresolved work and stay plan-bounded");
assert.equal(progress.remainingMinutes, 3);
assert.equal(progress.nextItem?.recommendation.recommendationId, "tailoring:experience");
assert.equal(isTailoringRejectionReason("too_long"), true);
assert.equal(isTailoringRejectionReason("made_up_reason"), false);

const root = process.cwd();
const service = read("src/lib/application-tailoring-review.ts");
const startRoute = read("src/app/api/applications/[id]/tailoring-review/start/route.ts");
const decisionRoute = read("src/app/api/applications/[id]/tailoring-review/decision/route.ts");
const builderPage = read("src/app/dashboard/builder/page.tsx");
const builder = read("src/components/resume/builder-workspace.tsx");
const studio = read("src/components/resume/resume-improvement-studio.tsx");
const planUi = read("src/components/applications/application-tailoring-plan.tsx");
const evidenceUi = read("src/components/applications/job-evidence-match.tsx");
const intakeUi = read("src/components/applications/job-intake-form.tsx");
const applicationBoard = read("src/components/applications/application-board.tsx");
const applicationsLoading = read("src/app/dashboard/applications/loading.tsx");
const applicationsPage = read("src/app/dashboard/applications/page.tsx");

assert.match(startRoute, /getAuthUserId/);
assert.match(startRoute, /enforceFixedWindowLimit/);
assert.match(decisionRoute, /expectedDraftRevision/);
assert.match(service, /getApplication\(input\.userId, input\.applicationId\)/, "application access must remain ownership-scoped");
assert.match(service, /reviewDraft: true/);
assert.match(service, /state\.baseMarkdown/);
assert.match(service, /restoreResumeVariantToDraft/);
assert.match(service, /currentDraft\.markdown\.trim\(\) !== state\.baseMarkdown\.trim\(\)/, "unrelated Builder work must not be overwritten");
assert.match(service, /analyzeResumeBuilderDocument/);
assert.match(service, /tailoring_review_decision/);
assert.match(service, /recordAiFeedback/);
assert.match(builderPage, /loadApplicationTailoringJourney/);
assert.match(builder, /summarizeTailoringReview/);
assert.match(builder, /queueDraftSaveRef\.current\(\)/, "accepted changes must settle before the decision is recorded");
assert.match(builder, /currentMeasuredScore/);
assert.match(builder, /Career progress/);
assert.match(builder, /Application draft review complete/);
assert.match(builder, /your Base Resume remains unchanged/i);
assert.match(studio, /TAILORING_REJECTION_REASONS/);
assert.match(studio, /Apply my edit/);
assert.match(studio, /Retry confirmation/, "a failed decision write must not apply the same text twice");
assert.match(planUi, /Review changes/);
assert.match(planUi, /statusStyles/, "tailoring recommendations must expose their review state at scan speed");
assert.match(evidenceUi, /Role requirements vs your evidence/, "job comparison must name both sides of the evidence decision");
assert.match(evidenceUi, /priorityStyles/, "required, preferred, and optional requirements need distinct visual priority");
assert.match(intakeUi, /tone="required"/, "job understanding must visually lead with required signals");
assert.match(applicationBoard, /id="selected-job-description"/, "the confirmed long-form JD needs a dedicated readable region");
assert.match(applicationsPage, /<PageHeader/, "Applications must use the shared page hierarchy");
assert.match(applicationsPage, /<Alert tone="warning"/, "development notices must use the shared feedback system");
assert.match(applicationBoard, /<StatCard/, "application analytics must use the shared stat treatment");
assert.match(applicationBoard, /Track your first opportunity/, "the pipeline needs a useful first-run state");
assert.match(applicationBoard, /No applications match these filters/, "filtered results need a distinct recovery state");
assert.match(applicationBoard, /sm:max-h-\[34rem\]/, "large stages need bounded independent scrolling");
assert.match(applicationBoard, /aria-label=\{`Move \$\{app\.company\} forward`\}/, "pipeline move controls need descriptive keyboard labels");
assert.match(applicationBoard, /sm:grid-flow-col/, "the pipeline must reflow vertically before the desktop board breakpoint");
assert.match(applicationsLoading, /Loading Applications and Job Tailoring/, "the route needs a meaningful loading state");
assert.doesNotMatch(service, /base_resumes/, "JT-4 must never update the Base Resume");

console.log("application tailoring review tests passed");

function read(relative: string): string {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

function decisionEvent(
  recommendationId: string,
  outcome: "accepted" | "edited" | "rejected" | "ignored",
  draftRevision: number,
  occurredAt: string,
  extra: Record<string, unknown> = {},
): TailoringReviewEvent {
  return {
    type: "tailoring_review_decision",
    occurredAt,
    metadata: { planFingerprint: fingerprint, variantId, recommendationId, outcome, draftRevision, ...extra },
  };
}

function fixturePlan(): ResumeTailoringPlan {
  const items = [
    item("tailoring:summary", 5, 3),
    item("tailoring:project", 6, 10),
    item("tailoring:experience", 4, 3),
  ];
  return {
    schemaVersion: "1.0",
    currentScore: 70,
    potentialScore: 80,
    potentialGain: 10,
    items,
    sectionOpportunities: [],
    effortBuckets: { quickWins: [], focusedWork: [], majorWork: [] },
    verification: { valid: true, issues: [] },
  };
}

function item(recommendationId: string, maxGain: number, minMinutes: number): ResumeTailoringPlanItem {
  return {
    recommendation: {
      recommendationId,
      version: "1.0.0",
      priority: 80,
      severity: "high",
      title: recommendationId,
      action: "Review the exact Resume evidence.",
      categoryId: "job_match_keywords",
      factorIds: [recommendationId],
      evidenceTarget: null,
      expectedMechanicalDelta: { min: 1, max: maxGain },
      expectedUserValue: "Improve visible role evidence.",
      confidence: 0.8,
      effort: minMinutes <= 5 ? "under_5_min" : "5_to_20_min",
      difficulty: "simple_edit",
      truthConstraints: ["Use only verified facts."],
      resolutionTest: "Re-run job fit.",
    },
    review: { recommendationId, status: "ready", rank: 1, evidenceClaimIds: [], evidence: [], question: null },
    requirement: null,
    section: "other",
    currentText: null,
    supportingEvidence: [],
    time: { label: `${minMinutes} minutes`, minMinutes, maxMinutes: minMinutes },
    risk: { level: "low", reason: "Evidence is available." },
    returnOnEffort: 50,
  };
}
