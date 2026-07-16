import "server-only";

import {
  isTailoringRejectionReason,
  isTailoringReviewOutcome,
  readTailoringReviewDecisions,
  summarizeTailoringReview,
  type TailoringRejectionReason,
  type TailoringReviewDecision,
  type TailoringReviewOutcome,
} from "./application-tailoring-review-contract";
import { recordAiFeedback } from "./ai-intelligence";
import { getApplication, listApplicationEvents, recordApplicationEvent } from "./applications";
import { analyzeResumeBuilderDocument } from "./resume-builder-analysis";
import type { ResumeBuilderJourneyContext } from "./resume-builder-contract";
import {
  createResumeVariant,
  getResumeBuilderState,
  getResumeVariant,
  markResumeVariantAsDraft,
  restoreResumeVariantToDraft,
} from "./resume-builder-repository";
import { parseResumeTextDocument } from "./resume-parser";
import { sha256Hex, stableResumeJson } from "./resume-hash";

const RECOMMENDATION_ID = /^[a-z0-9:+#._-]{3,180}$/i;
const FINGERPRINT = /^[0-9a-f]{64}$/;

export class ApplicationTailoringReviewError extends Error {
  constructor(
    public readonly code: "APPLICATION_NOT_FOUND" | "TAILORING_PLAN_REQUIRED" | "TAILORING_PLAN_STALE" | "RECOMMENDATION_NOT_FOUND" | "DRAFT_CONFLICT" | "DEPENDENCY_UNAVAILABLE",
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApplicationTailoringReviewError";
  }
}

export async function startApplicationTailoringReview(input: {
  userId: string;
  applicationId: string;
  recommendationId?: string | null;
}): Promise<{ href: string; variantId: string; recommendationId: string; draftRevision: number }> {
  const application = await getApplication(input.userId, input.applicationId);
  if (!application) throw new ApplicationTailoringReviewError("APPLICATION_NOT_FOUND", "Application not found.", 404);
  const intelligence = application.intelligence;
  const plan = intelligence?.tailoringPlan;
  if (!intelligence || !plan || !plan.verification.valid || !plan.items.length) {
    throw new ApplicationTailoringReviewError("TAILORING_PLAN_REQUIRED", "Generate a verified tailoring plan before reviewing changes.", 409);
  }
  const state = await getResumeBuilderState(input.userId);
  if (intelligence.sourceVersions.resumeVersionId !== state.baseVersionId) {
    throw new ApplicationTailoringReviewError("TAILORING_PLAN_STALE", "The Base Resume changed. Refresh the application analysis before reviewing changes.", 409);
  }

  const events = await listApplicationEvents(input.userId, application.id, 250);
  const currentVariantId = application.resume_variant_id;
  const existingDecisions = currentVariantId
    ? readTailoringReviewDecisions(events, intelligence.sourceFingerprint, currentVariantId)
    : [];
  const progress = summarizeTailoringReview(plan, existingDecisions);
  const requested = input.recommendationId
    ? plan.items.find((item) => item.recommendation.recommendationId === input.recommendationId) ?? null
    : null;
  if (input.recommendationId && !requested) {
    throw new ApplicationTailoringReviewError("RECOMMENDATION_NOT_FOUND", "The selected tailoring recommendation is unavailable.", 404);
  }
  const selected = requested && !existingDecisions.some((decision) => decision.recommendationId === requested.recommendation.recommendationId)
    ? requested
    : progress.nextItem ?? plan.items[0];

  let variantId = currentVariantId;
  if (variantId) {
    const variant = await getResumeVariant(input.userId, variantId).catch(() => null);
    if (!variant || variant.applicationId !== application.id) {
      throw new ApplicationTailoringReviewError("DRAFT_CONFLICT", "The application Resume Variant is unavailable. Refresh the application before continuing.", 409);
    }
  }

  const currentDraft = state.draft;
  const draftHasIndependentWork = Boolean(
    currentDraft
    && currentDraft.activeVariantId !== variantId
    && (
      currentDraft.markdown.trim() !== state.baseMarkdown.trim()
      || Object.keys(currentDraft.hiddenSections).length > 0
      || stableResumeJson(currentDraft.settings) !== stableResumeJson(state.baseDocument.presentation)
    ),
  );
  if (draftHasIndependentWork) {
    throw new ApplicationTailoringReviewError(
      "DRAFT_CONFLICT",
      "The current Resume Draft has separate changes. Create a version or variant from that work before opening this tailoring review.",
      409,
    );
  }

  if (!variantId) {
    const created = await createResumeVariant({
      userId: input.userId,
      name: `${application.company} ${application.role_title} Review Draft`.replace(/\s+/g, " ").trim().slice(0, 100),
      type: "company",
      targetRole: application.role_title,
      company: application.company,
      applicationId: application.id,
      markdown: state.baseMarkdown,
      settings: state.baseDocument.presentation,
      hiddenSections: {},
      reviewDraft: true,
    });
    variantId = created.id;
  } else {
    await markResumeVariantAsDraft(input.userId, variantId);
  }

  const draft = currentDraft?.activeVariantId === variantId
    ? currentDraft
    : await restoreResumeVariantToDraft(input.userId, variantId, { expectedRevision: state.revision });
  const started = await recordApplicationEvent(input.userId, application.id, {
    type: "tailoring_review_started",
    title: "Tailoring review started",
    summary: `${application.role_title} at ${application.company}`,
    metadata: {
      planFingerprint: intelligence.sourceFingerprint,
      variantId,
      recommendationId: selected.recommendation.recommendationId,
      draftRevision: draft.revision,
      totalRecommendations: plan.items.length,
      currentScore: plan.currentScore,
      potentialScore: plan.potentialScore,
    },
    idempotencyKey: reviewEventKey("started", application.id, intelligence.sourceFingerprint, variantId),
  });
  if (!started) {
    throw new ApplicationTailoringReviewError("DEPENDENCY_UNAVAILABLE", "The tailoring review timeline could not be started.", 503);
  }

  const query = new URLSearchParams({
    applicationId: application.id,
    variantId,
    recommendationId: selected.recommendation.recommendationId,
    planFingerprint: intelligence.sourceFingerprint,
  });
  return {
    href: `/dashboard/builder?${query.toString()}`,
    variantId,
    recommendationId: selected.recommendation.recommendationId,
    draftRevision: draft.revision,
  };
}

export async function loadApplicationTailoringJourney(input: {
  userId: string;
  applicationId: string;
  variantId: string;
  planFingerprint: string;
  recommendationId?: string | null;
  currentBaseVersionId: string;
}): Promise<ResumeBuilderJourneyContext | null> {
  if (!FINGERPRINT.test(input.planFingerprint)) return null;
  const application = await getApplication(input.userId, input.applicationId);
  const intelligence = application?.intelligence;
  const plan = intelligence?.tailoringPlan;
  if (!application || !intelligence || !plan || !plan.verification.valid) return null;
  if (
    application.resume_variant_id !== input.variantId
    || intelligence.sourceFingerprint !== input.planFingerprint
    || intelligence.sourceVersions.resumeVersionId !== input.currentBaseVersionId
  ) return null;
  const variant = await getResumeVariant(input.userId, input.variantId).catch(() => null);
  if (!variant || variant.applicationId !== application.id || variant.baseVersionId !== input.currentBaseVersionId) return null;
  const events = await listApplicationEvents(input.userId, application.id, 250);
  const decisions = readTailoringReviewDecisions(events, input.planFingerprint, input.variantId);
  const progress = summarizeTailoringReview(plan, decisions);
  const requested = input.recommendationId
    ? plan.items.find((item) => item.recommendation.recommendationId === input.recommendationId) ?? null
    : null;
  const selected = requested && !decisions.some((decision) => decision.recommendationId === requested.recommendation.recommendationId)
    ? requested
    : progress.nextItem ?? plan.items[0] ?? null;
  if (!selected) return null;
  return {
    source: "job_tailoring",
    baseVersionId: intelligence.sourceVersions.resumeVersionId,
    scoreBefore: plan.currentScore,
    targetRole: application.role_title,
    recommendation: selected.recommendation,
    tailoring: {
      applicationId: application.id,
      variantId: input.variantId,
      company: application.company,
      roleTitle: application.role_title,
      planFingerprint: input.planFingerprint,
      plan,
      decisions,
    },
  };
}

export async function recordApplicationTailoringDecision(input: {
  userId: string;
  applicationId: string;
  variantId: string;
  planFingerprint: string;
  recommendationId: string;
  suggestionId?: string | null;
  outcome: TailoringReviewOutcome;
  reasonCode?: TailoringRejectionReason | null;
  expectedDraftRevision: number;
}): Promise<TailoringReviewDecision> {
  if (!FINGERPRINT.test(input.planFingerprint) || !RECOMMENDATION_ID.test(input.recommendationId) || !isTailoringReviewOutcome(input.outcome)) {
    throw new ApplicationTailoringReviewError("RECOMMENDATION_NOT_FOUND", "The tailoring review decision is invalid.", 400);
  }
  if (input.outcome === "rejected" && !isTailoringRejectionReason(input.reasonCode)) {
    throw new ApplicationTailoringReviewError("RECOMMENDATION_NOT_FOUND", "Choose why this suggestion does not fit before rejecting it.", 422);
  }
  const application = await getApplication(input.userId, input.applicationId);
  const intelligence = application?.intelligence;
  const plan = intelligence?.tailoringPlan;
  if (!application || !intelligence || !plan) throw new ApplicationTailoringReviewError("APPLICATION_NOT_FOUND", "Application not found.", 404);
  if (application.resume_variant_id !== input.variantId || intelligence.sourceFingerprint !== input.planFingerprint) {
    throw new ApplicationTailoringReviewError("TAILORING_PLAN_STALE", "The application or tailoring plan changed. Reopen the latest review.", 409);
  }
  const item = plan.items.find((candidate) => candidate.recommendation.recommendationId === input.recommendationId);
  if (!item) throw new ApplicationTailoringReviewError("RECOMMENDATION_NOT_FOUND", "The tailoring recommendation is unavailable.", 404);
  if ((input.outcome === "accepted" || input.outcome === "edited") && !["ready", "needs_user_fact"].includes(item.review.status)) {
    throw new ApplicationTailoringReviewError("TAILORING_PLAN_STALE", "This recommendation needs verified evidence or conflict resolution before it can change the Resume.", 422);
  }

  const events = await listApplicationEvents(input.userId, application.id, 250);
  const existing = readTailoringReviewDecisions(events, input.planFingerprint, input.variantId)
    .find((decision) => decision.recommendationId === input.recommendationId);
  if (existing) {
    if (existing.outcome === input.outcome && existing.reasonCode === (input.reasonCode ?? null)) return existing;
    throw new ApplicationTailoringReviewError("DRAFT_CONFLICT", "This recommendation already has a recorded decision.", 409);
  }

  const state = await getResumeBuilderState(input.userId);
  const draft = state.draft;
  if (!draft || draft.activeVariantId !== input.variantId || draft.revision !== input.expectedDraftRevision) {
    throw new ApplicationTailoringReviewError("DRAFT_CONFLICT", "The application draft changed before this decision was recorded. Reload the review and try again.", 409);
  }
  if (draft.baseVersionId !== intelligence.sourceVersions.resumeVersionId) {
    throw new ApplicationTailoringReviewError("TAILORING_PLAN_STALE", "The Base Resume changed. Refresh the tailoring plan before continuing.", 409);
  }

  const previousRevision = latestReviewRevision(events, input.planFingerprint, input.variantId);
  if ((input.outcome === "accepted" || input.outcome === "edited") && draft.revision <= previousRevision) {
    throw new ApplicationTailoringReviewError("DRAFT_CONFLICT", "Save the reviewed change before accepting this recommendation.", 409);
  }

  let resumeQualityScore: number | null = null;
  let jobFitScore: number | null = null;
  if (input.outcome === "accepted" || input.outcome === "edited") {
    const parsed = parseResumeTextDocument(draft.markdown, { source: "builder" });
    if (parsed.validation.status === "failed") {
      throw new ApplicationTailoringReviewError("DRAFT_CONFLICT", "The saved draft could not be analyzed safely.", 422);
    }
    const measured = analyzeResumeBuilderDocument({
      parserResult: parsed,
      targetRole: application.role_title,
      jobDescription: application.jd_text,
    });
    resumeQualityScore = measured.intelligence.overallScore.value;
    jobFitScore = measured.jobMatch?.score ?? null;
  }

  const reasonCode = input.outcome === "rejected" && isTailoringRejectionReason(input.reasonCode) ? input.reasonCode : null;
  const occurredAt = new Date().toISOString();
  const metadata = {
    planFingerprint: input.planFingerprint,
    variantId: input.variantId,
    recommendationId: input.recommendationId,
    suggestionId: cleanSuggestionId(input.suggestionId),
    outcome: input.outcome,
    reasonCode,
    draftRevision: draft.revision,
    resumeQualityScore,
    jobFitScore,
  };
  const event = await recordApplicationEvent(input.userId, application.id, {
    type: "tailoring_review_decision",
    title: decisionTitle(input.outcome),
    summary: item.recommendation.title,
    occurredAt,
    metadata,
    idempotencyKey: reviewEventKey("decision", application.id, input.planFingerprint, input.variantId, input.recommendationId, input.outcome, String(draft.revision)),
  });
  if (!event) throw new ApplicationTailoringReviewError("DEPENDENCY_UNAVAILABLE", "The tailoring decision could not be recorded.", 503);

  await recordAiFeedback({
    userId: input.userId,
    feature: "resume_tailoring",
    promptId: "resume.improvement",
    suggestionId: cleanSuggestionId(input.suggestionId),
    outcome: input.outcome,
    reasonCode,
    metadata: { applicationId: application.id, variantId: input.variantId, recommendationId: input.recommendationId, planFingerprint: input.planFingerprint },
  }).catch(() => false);

  return {
    recommendationId: input.recommendationId,
    outcome: input.outcome,
    reasonCode,
    draftRevision: draft.revision,
    resumeQualityScore,
    jobFitScore,
    recordedAt: event.occurredAt,
  };
}

function latestReviewRevision(events: Awaited<ReturnType<typeof listApplicationEvents>>, planFingerprint: string, variantId: string): number {
  return events.reduce((latest, event) => {
    if (!["tailoring_review_started", "tailoring_review_decision"].includes(event.type)) return latest;
    if (event.metadata.planFingerprint !== planFingerprint || event.metadata.variantId !== variantId) return latest;
    const revision = Number(event.metadata.draftRevision);
    return Number.isInteger(revision) && revision >= 0 ? Math.max(latest, revision) : latest;
  }, -1);
}

function reviewEventKey(kind: string, ...parts: string[]): string {
  return `tailoring:${kind}:${sha256Hex(stableResumeJson(parts))}`;
}

function cleanSuggestionId(value: string | null | undefined): string | null {
  const cleaned = value?.replace(/\s+/g, " ").trim() ?? "";
  return cleaned && cleaned.length <= 160 ? cleaned : null;
}

function decisionTitle(outcome: TailoringReviewOutcome): string {
  if (outcome === "accepted") return "Tailoring suggestion accepted";
  if (outcome === "edited") return "Tailoring suggestion edited and accepted";
  if (outcome === "rejected") return "Tailoring suggestion rejected";
  return "Tailoring suggestion skipped";
}
