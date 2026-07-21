import "server-only";

import {
  isTailoringRejectionReason,
  isTailoringReviewOutcome,
  type TailoringRejectionReason,
  type TailoringReviewOutcome,
} from "./application-tailoring-review-contract";
import { recordAiFeedback } from "./ai-intelligence";
import { getIntegration } from "./github-store";
import {
  buildGithubResumeBuilderJourney,
  buildGithubResumeReviewCandidates,
  buildGithubResumeReviewState,
  githubResumeReviewDecisionId,
  type GithubResumeReviewCandidate,
  type GithubResumeReviewState,
} from "./github-resume-review";
import { getProfileSyncState } from "./profile-sync-service";
import { analyzeResumeBuilderDocument } from "./resume-builder-analysis";
import type { GithubResumeReviewDecision, ResumeBuilderJourneyContext, ResumeBuilderState } from "./resume-builder-contract";
import { getResumeBuilderState } from "./resume-builder-repository";
import { refreshResumeBuilderGithubSource } from "./resume-builder-sources";
import type { ResumeBuilderEvidenceContext } from "./resume-improvement-plan";
import { parseResumeTextDocument } from "./resume-parser";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

type UserIdentity = { name: string | null; email: string | null } | null;

const FEATURE = "github_resume_review";
const RECOMMENDATION_ID = /^[a-z0-9:+#._-]{3,180}$/i;

export class GithubResumeReviewError extends Error {
  constructor(
    public readonly code: "DOCUMENT_SCHEMA_INVALID" | "REVIEW_STALE" | "RECOMMENDATION_NOT_FOUND" | "DRAFT_CONFLICT" | "DEPENDENCY_UNAVAILABLE",
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GithubResumeReviewError";
  }
}

export async function getGithubResumeReviewState(userId: string): Promise<GithubResumeReviewState> {
  const state = await getResumeBuilderState(userId);
  return reviewState(userId, state);
}

export async function refreshGithubResumeReviewState(
  userId: string,
  user: UserIdentity,
): Promise<GithubResumeReviewState> {
  const integration = await getIntegration(userId);
  await refreshResumeBuilderGithubSource(userId, user, integration?.username);
  await getProfileSyncState(userId);
  return getGithubResumeReviewState(userId);
}

export async function loadGithubResumeBuilderJourney(input: {
  userId: string;
  recommendationId: string;
}): Promise<ResumeBuilderJourneyContext | null> {
  const state = await getResumeBuilderState(input.userId);
  const evidenceContext = currentEvidenceContext(state);
  if (!evidenceContext) return null;
  const candidates = buildGithubResumeReviewCandidates({
    document: state.draft?.document ?? state.baseDocument,
    baseVersionId: state.baseVersionId,
    evidenceContext,
  });
  const candidate = candidates.find((item) => item.recommendation.recommendationId === input.recommendationId);
  if (!candidate) return null;
  const decisions = await listGithubResumeReviewDecisions(input.userId, state.baseVersionId, evidenceContext, candidates);
  const decision = decisions.find((item) => item.recommendationId === input.recommendationId) ?? null;
  const journey = buildGithubResumeBuilderJourney({
    document: state.draft?.document ?? state.baseDocument,
    baseVersionId: state.baseVersionId,
    evidenceContext,
    recommendationId: input.recommendationId,
    scoreBefore: decision?.resumeQualityScore ?? measureResumeQuality(state.draft?.markdown ?? state.baseMarkdown, state.targetRole),
    targetRole: state.draft?.targetRole ?? state.targetRole,
  });
  return journey ? {
    ...journey,
    github: {
      profileVersionId: evidenceContext.profileVersionId,
      decision,
    },
  } : null;
}

export async function recordGithubResumeReviewDecision(input: {
  userId: string;
  baseVersionId: string;
  profileVersionId: string;
  recommendationId: string;
  suggestionId?: string | null;
  outcome: TailoringReviewOutcome;
  reasonCode?: TailoringRejectionReason | null;
  expectedDraftRevision: number;
}): Promise<GithubResumeReviewDecision> {
  if (!RECOMMENDATION_ID.test(input.recommendationId) || !isTailoringReviewOutcome(input.outcome)) {
    throw new GithubResumeReviewError("DOCUMENT_SCHEMA_INVALID", "The GitHub evidence review decision is invalid.", 422);
  }
  if (input.outcome === "rejected" && !isTailoringRejectionReason(input.reasonCode)) {
    throw new GithubResumeReviewError("DOCUMENT_SCHEMA_INVALID", "Choose why this suggestion does not fit before rejecting it.", 422);
  }

  const state = await getResumeBuilderState(input.userId);
  const evidenceContext = currentEvidenceContext(state);
  if (
    state.baseVersionId !== input.baseVersionId
    || evidenceContext?.profileVersionId !== input.profileVersionId
  ) {
    throw new GithubResumeReviewError("REVIEW_STALE", "The Base Resume or GitHub evidence changed. Reopen the latest evidence review.", 409);
  }
  const candidates = buildGithubResumeReviewCandidates({
    document: state.draft?.document ?? state.baseDocument,
    baseVersionId: state.baseVersionId,
    evidenceContext,
  });
  const candidate = candidates.find((item) => item.recommendation.recommendationId === input.recommendationId);
  if (!candidate) throw new GithubResumeReviewError("RECOMMENDATION_NOT_FOUND", "This GitHub evidence recommendation is no longer available.", 404);

  const existing = (await listGithubResumeReviewDecisions(input.userId, state.baseVersionId, evidenceContext, candidates))
    .find((decision) => decision.recommendationId === input.recommendationId);
  const reasonCode = input.outcome === "rejected" && isTailoringRejectionReason(input.reasonCode) ? input.reasonCode : null;
  if (existing) {
    if (existing.outcome === input.outcome && existing.reasonCode === reasonCode) return existing;
    throw new GithubResumeReviewError("DRAFT_CONFLICT", "This GitHub evidence recommendation already has a recorded decision.", 409);
  }
  if (!Number.isInteger(input.expectedDraftRevision) || input.expectedDraftRevision < 0 || state.revision !== input.expectedDraftRevision) {
    throw new GithubResumeReviewError("DRAFT_CONFLICT", "The Resume Draft changed before this decision was recorded. Reload the review and try again.", 409);
  }

  let resumeQualityScore: number | null = null;
  if (input.outcome === "accepted" || input.outcome === "edited") {
    if (!state.draft || state.draft.baseVersionId !== state.baseVersionId) {
      throw new GithubResumeReviewError("DRAFT_CONFLICT", "Save the reviewed change to the working draft before accepting it.", 409);
    }
    resumeQualityScore = measureResumeQuality(state.draft.markdown, state.draft.targetRole ?? state.targetRole);
    if (resumeQualityScore == null) {
      throw new GithubResumeReviewError("DRAFT_CONFLICT", "The saved Resume Draft could not be measured safely.", 422);
    }
  }

  const decisionId = githubResumeReviewDecisionId({
    baseVersionId: state.baseVersionId,
    profileVersionId: evidenceContext.profileVersionId,
    recommendationId: input.recommendationId,
  });
  const recorded = await recordAiFeedback({
    userId: input.userId,
    feature: FEATURE,
    promptId: "resume.improvement",
    suggestionId: decisionId,
    outcome: input.outcome,
    reasonCode,
    idempotencyScope: decisionId,
    metadata: {
      baseVersionId: state.baseVersionId,
      profileVersionId: evidenceContext.profileVersionId,
      recommendationId: input.recommendationId,
      generatedSuggestionId: cleanSuggestionId(input.suggestionId),
      draftRevision: state.revision,
      resumeQualityScore,
      projectName: candidate.opportunity.projectName,
    },
  });
  if (!recorded) throw new GithubResumeReviewError("DEPENDENCY_UNAVAILABLE", "The GitHub evidence decision could not be recorded.", 503);

  const stored = (await listGithubResumeReviewDecisions(input.userId, state.baseVersionId, evidenceContext, candidates))
    .find((decision) => decision.recommendationId === input.recommendationId);
  if (!stored) throw new GithubResumeReviewError("DEPENDENCY_UNAVAILABLE", "The GitHub evidence decision could not be confirmed.", 503);
  if (stored.outcome !== input.outcome || stored.reasonCode !== reasonCode) {
    throw new GithubResumeReviewError("DRAFT_CONFLICT", "This GitHub evidence recommendation already has a recorded decision.", 409);
  }
  return stored;
}

async function reviewState(userId: string, state: ResumeBuilderState): Promise<GithubResumeReviewState> {
  const evidenceContext = currentEvidenceContext(state);
  const document = state.draft?.document ?? state.baseDocument;
  const candidates = buildGithubResumeReviewCandidates({ document, baseVersionId: state.baseVersionId, evidenceContext });
  const decisions = evidenceContext
    ? await listGithubResumeReviewDecisions(userId, state.baseVersionId, evidenceContext, candidates)
    : [];
  return buildGithubResumeReviewState({ document, baseVersionId: state.baseVersionId, evidenceContext, decisions });
}

async function listGithubResumeReviewDecisions(
  userId: string,
  baseVersionId: string,
  evidenceContext: ResumeBuilderEvidenceContext,
  candidates: GithubResumeReviewCandidate[],
): Promise<GithubResumeReviewDecision[]> {
  if (!candidates.length) return [];
  const candidateByDecisionId = new Map(candidates.map((candidate) => [
    githubResumeReviewDecisionId({
      baseVersionId,
      profileVersionId: evidenceContext.profileVersionId,
      recommendationId: candidate.recommendation.recommendationId,
    }),
    candidate,
  ]));
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new GithubResumeReviewError("DEPENDENCY_UNAVAILABLE", "GitHub evidence review storage is unavailable.", 503);
  const result = await supabase
    .from("ai_feedback_events")
    .select("suggestion_id, outcome, reason_code, metadata, created_at")
    .eq("user_id", userId)
    .eq("feature", FEATURE)
    .in("suggestion_id", [...candidateByDecisionId.keys()])
    .order("created_at", { ascending: false });
  if (result.error) {
    const message = isMissingSchemaError(result.error)
      ? "Apply the AI intelligence migration before recording GitHub evidence decisions."
      : "GitHub evidence review decisions could not be loaded.";
    throw new GithubResumeReviewError("DEPENDENCY_UNAVAILABLE", message, 503);
  }

  const decisions = new Map<string, GithubResumeReviewDecision>();
  for (const row of result.data ?? []) {
    const decisionId = typeof row.suggestion_id === "string" ? row.suggestion_id : "";
    const candidate = candidateByDecisionId.get(decisionId);
    const metadata = asRecord(row.metadata);
    const outcome = row.outcome;
    if (!candidate
      || !isTailoringReviewOutcome(outcome)
      || metadata.baseVersionId !== baseVersionId
      || metadata.profileVersionId !== evidenceContext.profileVersionId
      || metadata.recommendationId !== candidate.recommendation.recommendationId
      || decisions.has(candidate.recommendation.recommendationId)) continue;
    decisions.set(candidate.recommendation.recommendationId, {
      recommendationId: candidate.recommendation.recommendationId,
      outcome,
      reasonCode: isTailoringRejectionReason(row.reason_code) ? row.reason_code : null,
      resumeQualityScore: finiteScore(metadata.resumeQualityScore),
    });
  }
  return [...decisions.values()];
}

function currentEvidenceContext(state: ResumeBuilderState): ResumeBuilderEvidenceContext | null {
  return state.evidenceContext?.resumeVersionId === state.baseVersionId ? state.evidenceContext : null;
}

function measureResumeQuality(markdown: string, targetRole: string | null): number | null {
  const parsed = parseResumeTextDocument(markdown, { source: "builder" });
  if (parsed.validation.status === "failed") return null;
  return analyzeResumeBuilderDocument({ parserResult: parsed, targetRole, jobDescription: null }).intelligence.overallScore.value;
}

function finiteScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function cleanSuggestionId(value: string | null | undefined): string | null {
  const cleaned = value?.replace(/\s+/g, " ").trim() ?? "";
  return cleaned ? cleaned.slice(0, 160) : null;
}
