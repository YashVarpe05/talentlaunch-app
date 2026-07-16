import type { ResumeTailoringPlan, ResumeTailoringPlanItem } from "./resume-tailoring-plan";

export const TAILORING_REVIEW_OUTCOMES = ["accepted", "edited", "rejected", "ignored"] as const;
export type TailoringReviewOutcome = (typeof TAILORING_REVIEW_OUTCOMES)[number];

export const TAILORING_REJECTION_REASONS = [
  "not_accurate",
  "does_not_fit",
  "too_long",
  "too_formal",
  "other",
] as const;
export type TailoringRejectionReason = (typeof TAILORING_REJECTION_REASONS)[number];

export type TailoringReviewDecision = {
  recommendationId: string;
  outcome: TailoringReviewOutcome;
  reasonCode: TailoringRejectionReason | null;
  draftRevision: number;
  resumeQualityScore: number | null;
  jobFitScore: number | null;
  recordedAt: string;
};

export type TailoringReviewEvent = {
  type: string;
  occurredAt: string;
  metadata: Record<string, unknown>;
};

export type TailoringReviewProgress = {
  total: number;
  reviewed: number;
  remaining: number;
  accepted: number;
  remainingPotentialGain: number;
  remainingMinutes: number;
  nextItem: ResumeTailoringPlanItem | null;
};

const RECOMMENDATION_ID = /^[a-z0-9:+#._-]{3,180}$/i;

export function isTailoringReviewOutcome(value: unknown): value is TailoringReviewOutcome {
  return typeof value === "string" && (TAILORING_REVIEW_OUTCOMES as readonly string[]).includes(value);
}

export function isTailoringRejectionReason(value: unknown): value is TailoringRejectionReason {
  return typeof value === "string" && (TAILORING_REJECTION_REASONS as readonly string[]).includes(value);
}

export function readTailoringReviewDecisions(
  events: TailoringReviewEvent[],
  planFingerprint: string,
  variantId: string,
): TailoringReviewDecision[] {
  const decisions = new Map<string, TailoringReviewDecision>();
  for (const event of events) {
    if (event.type !== "tailoring_review_decision") continue;
    const metadata = event.metadata;
    if (metadata.planFingerprint !== planFingerprint || metadata.variantId !== variantId) continue;
    const recommendationId = typeof metadata.recommendationId === "string" ? metadata.recommendationId : "";
    const outcome = metadata.outcome;
    if (!RECOMMENDATION_ID.test(recommendationId) || !isTailoringReviewOutcome(outcome) || decisions.has(recommendationId)) continue;
    const reasonCode = isTailoringRejectionReason(metadata.reasonCode) ? metadata.reasonCode : null;
    const draftRevision = Number(metadata.draftRevision);
    decisions.set(recommendationId, {
      recommendationId,
      outcome,
      reasonCode,
      draftRevision: Number.isInteger(draftRevision) && draftRevision >= 0 ? draftRevision : 0,
      resumeQualityScore: finiteScore(metadata.resumeQualityScore),
      jobFitScore: finiteScore(metadata.jobFitScore),
      recordedAt: Number.isFinite(Date.parse(event.occurredAt)) ? event.occurredAt : new Date(0).toISOString(),
    });
  }
  return [...decisions.values()];
}

export function summarizeTailoringReview(
  plan: ResumeTailoringPlan,
  decisions: TailoringReviewDecision[],
): TailoringReviewProgress {
  const decisionById = new Map(decisions.map((decision) => [decision.recommendationId, decision]));
  const unresolved = plan.items.filter((item) => !decisionById.has(item.recommendation.recommendationId));
  const reviewed = plan.items.length - unresolved.length;
  const accepted = plan.items.filter((item) => {
    const outcome = decisionById.get(item.recommendation.recommendationId)?.outcome;
    return outcome === "accepted" || outcome === "edited";
  }).length;
  const projected = unresolved.reduce((sum, item) => sum + item.recommendation.expectedMechanicalDelta.max, 0);
  return {
    total: plan.items.length,
    reviewed,
    remaining: unresolved.length,
    accepted,
    remainingPotentialGain: Math.min(plan.potentialGain, projected),
    remainingMinutes: unresolved.reduce((sum, item) => sum + item.time.minMinutes, 0),
    nextItem: unresolved[0] ?? null,
  };
}

function finiteScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : null;
}
