import "server-only";

import { randomUUID } from "node:crypto";
import type { LinkedInResult } from "./ai";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  LINKEDIN_INTELLIGENCE_SCHEMA_VERSION,
  normalizeLinkedInEvidenceMetrics,
  normalizeLinkedInIntelligenceProjection,
  type LinkedInIntelligence,
  type LinkedInIntelligenceProjection,
  type LinkedInImportSource,
} from "./linkedin-intelligence";
import {
  LINKEDIN_COACH_STEP_DECISIONS,
  normalizeLinkedInCoachStepSelection,
  type LinkedInCoachStepDecision,
  type LinkedInCoachStepProgress,
  type LinkedInCoachStepSelection,
} from "./linkedin-coach-progress";
import {
  normalizeLinkedInEvidenceSnapshot,
  type LinkedInEvidenceFreshness,
  type LinkedInEvidenceSnapshot,
} from "./linkedin-evidence-freshness";

export const LINKEDIN_RECOMMENDATION_STATUSES = ["pending", "applied", "needs_clarification", "dismissed"] as const;
export type LinkedInRecommendationStatus = (typeof LINKEDIN_RECOMMENDATION_STATUSES)[number];
export type LinkedInRecommendationProgress = Record<string, { status: LinkedInRecommendationStatus; updatedAt: string }>;
export type LinkedInFreshnessFenceReason = "newer_analysis_exists" | "snapshot_missing" | "fingerprint_mismatch" | "unavailable";
export type LinkedInRecommendationProgressUpdate =
  | { status: "updated"; progress: LinkedInRecommendationProgress }
  | { status: "stale"; reason: LinkedInFreshnessFenceReason };
export { LINKEDIN_COACH_STEP_DECISIONS };
export type { LinkedInCoachStepDecision, LinkedInCoachStepProgress };
export type LinkedInCoachEmailDelivery = {
  status: "processing" | "delivered" | "failed" | "skipped";
  attemptedAt: string;
  sentAt: string | null;
  recipient?: string | null;
  requiresReconciliation?: boolean;
  retryAvailableAt?: string | null;
};
export type LinkedInCoachStepUpdate =
  | { status: "updated"; progress: LinkedInCoachStepProgress }
  | { status: "locked" }
  | { status: "stale"; reason: LinkedInFreshnessFenceReason }
  | { status: "upgrade_required" };

export type StoredLinkedInAnalysis = LinkedInResult & {
  analysisId?: string;
  analyzedAt?: string;
  evidenceSnapshot?: LinkedInEvidenceSnapshot;
  evidenceFreshness?: LinkedInEvidenceFreshness;
  recommendationProgress?: LinkedInRecommendationProgress;
  coachStepProgress?: LinkedInCoachStepProgress;
  coachEmailDelivery?: LinkedInCoachEmailDelivery;
  source: LinkedInImportSource;
  sourceDetails?: {
    positions?: number;
    skills?: number;
    education?: number;
    projects?: number;
    certifications?: number;
    featured?: number;
    volunteer?: number;
    organizations?: number;
    recommendations?: number;
    publications?: number;
    languages?: number;
    filesUsed?: string[];
    mediaInputs?: Array<"profile_photo" | "banner">;
  } | null;
  targetRole?: string | null;
  targetCompetencies?: string[];
  intelligence: LinkedInIntelligence;
};

type PersistInput = {
  analysisId: string;
  userId: string;
  baseResumeVersionId: string | null;
  profileUrl: string | null;
  result: StoredLinkedInAnalysis;
  projection: LinkedInIntelligenceProjection;
};

export type LinkedInAnalysisPersistenceOutcome = {
  reportSaved: boolean;
  projectionSynced: boolean;
};

function projectionSynced(
  operation: "user" | "base_resume",
  error: { code?: string } | null,
): boolean {
  if (!error) return true;
  if (!isMissingSchemaError(error)) {
    console.error("[linkedin] analysis projection update failed", {
      code: error.code ?? "unknown",
      operation,
    });
  }
  return false;
}

function logProjectionException(operation: "user" | "base_resume" | "combined", error: unknown): void {
  console.error("[linkedin] analysis projection update failed", {
    code: error && typeof error === "object" && "code" in error ? String(error.code) : "unknown",
    operation,
  });
}

export async function persistLinkedInAnalysis(input: PersistInput): Promise<LinkedInAnalysisPersistenceOutcome> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      // Local browser tests have no database by design and explicitly simulate the
      // persisted identity exercised by the Coach UI. Production can only receive false.
      reportSaved: isLocalPlaywrightRuntime(),
      projectionSynced: false,
    };
  }
  const score = (id: LinkedInIntelligence["scores"][number]["id"]) => input.result.intelligence.scores.find((item) => item.id === id)?.score ?? null;
  const expanded = {
    id: input.analysisId,
    user_id: input.userId,
    score: input.result.score,
    checklist: input.result,
    profile_source: input.result.source,
    profile_url: input.profileUrl,
    profile_snapshot: input.result.intelligence.profile,
    intelligence: input.result.intelligence,
    base_resume_version_id: input.baseResumeVersionId,
    branding_score: score("branding"),
    seo_score: score("seo"),
    consistency_score: score("consistency"),
    completeness_score: score("completeness"),
    recruiter_visibility_score: score("visibility"),
  };
  let { error } = await supabase.from("linkedin_audits").insert(expanded);
  if (error && isMissingSchemaError(error)) {
    ({ error } = await supabase.from("linkedin_audits").insert({
      id: input.analysisId,
      user_id: input.userId,
      score: input.result.score,
      checklist: input.result,
    }));
  }
  if (error) throw error;

  const now = input.result.intelligence.generatedAt;
  if (input.result.source === "base_resume_draft") {
    if (!input.profileUrl) return { reportSaved: true, projectionSynced: true };
    try {
      const draftUserUpdate = await supabase
        .from("app_users")
        .update({ linkedin_url: input.profileUrl, updated_at: now })
        .eq("id", input.userId);
      return {
        reportSaved: true,
        projectionSynced: projectionSynced("user", draftUserUpdate.error),
      };
    } catch (error) {
      logProjectionException("user", error);
      return { reportSaved: true, projectionSynced: false };
    }
  }
  try {
    const [userUpdate, baseUpdate] = await Promise.all([
      supabase
        .from("app_users")
        .update({
          ...(input.profileUrl ? { linkedin_url: input.profileUrl } : {}),
          linkedin_scan: input.projection,
          linkedin_scanned_at: now,
          updated_at: now,
        })
        .eq("id", input.userId),
      supabase
        .from("base_resumes")
        .update({ linkedin_scan: input.projection, updated_at: now })
        .eq("user_id", input.userId)
        .eq("is_current", true),
    ]);
    const userProjectionSynced = projectionSynced("user", userUpdate.error);
    const baseProjectionSynced = projectionSynced("base_resume", baseUpdate.error);
    return {
      reportSaved: true,
      projectionSynced: userProjectionSynced && baseProjectionSynced,
    };
  } catch (error) {
    logProjectionException("combined", error);
    return { reportSaved: true, projectionSynced: false };
  }
}

export async function getLatestLinkedInAnalysis(userId: string): Promise<StoredLinkedInAnalysis | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("id, checklist, created_at")
    .eq("user_id", userId)
    .or("profile_source.is.null,profile_source.neq.base_resume_draft")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin] latest analysis read failed", { code: error.code ?? "unknown" });
    return null;
  }
  return data && isStoredLinkedInAnalysis(data.checklist)
    ? withAnalysisIdentity(data.checklist, String(data.id), String(data.created_at))
    : null;
}

export async function getLinkedInAnalysisById(userId: string, analysisId: string): Promise<StoredLinkedInAnalysis | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("id, checklist, created_at")
    .eq("id", analysisId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin] analysis read failed", { code: error.code ?? "unknown" });
    return null;
  }
  return data && isStoredLinkedInAnalysis(data.checklist)
    ? withAnalysisIdentity(data.checklist, String(data.id), String(data.created_at))
    : null;
}

export async function getLatestLinkedInCoachAnalysisId(userId: string): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) {
      console.error("[linkedin] latest coach analysis identity read failed", { code: error.code ?? "unknown" });
    }
    return null;
  }
  return data?.id ? String(data.id) : null;
}

export async function claimLinkedInCoachEmailDelivery(input: {
  userId: string;
  analysisId: string;
  expectedFingerprint: string;
  recipient: string;
  subject: string;
}): Promise<
  | {
      status: "claimed";
      retryCount: number;
      claimToken: string;
      analysis: StoredLinkedInAnalysis;
    }
  | { status: "delivered"; sentAt: string | null; recipient: string | null }
  | { status: "processing" }
  | { status: "indeterminate" }
  | { status: "exhausted" }
  | { status: "incomplete" }
  | { status: "stale"; reason: LinkedInFreshnessFenceReason }
  | { status: "unavailable" }
> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { status: "unavailable" };
  const claimToken = randomUUID();
  const claim = await supabase.rpc("claim_current_linkedin_coach_email_delivery", {
    p_user_id: input.userId,
    p_analysis_id: input.analysisId,
    p_expected_fingerprint: input.expectedFingerprint,
    p_recipient: input.recipient,
    p_subject: input.subject.slice(0, 200),
    p_claim_token: claimToken,
  });
  if (claim.error) {
    if (!isMissingSchemaError(claim.error)) {
      console.error("[linkedin] checklist delivery claim failed", { code: claim.error.code ?? "unknown" });
    }
    return { status: "unavailable" };
  }
  if (!claim.data || typeof claim.data !== "object" || Array.isArray(claim.data)) {
    return { status: "unavailable" };
  }
  const record = claim.data as Record<string, unknown>;
  if (record.status === "delivered") {
    return {
      status: "delivered",
      sentAt: typeof record.sentAt === "string" ? record.sentAt : null,
      recipient: typeof record.recipient === "string" ? record.recipient : null,
    };
  }
  if (record.status === "processing") return { status: "processing" };
  if (record.status === "indeterminate") return { status: "indeterminate" };
  if (record.status === "exhausted") return { status: "exhausted" };
  if (record.status === "incomplete") return { status: "incomplete" };
  if (record.status === "stale") {
    return { status: "stale", reason: parseLinkedInFreshnessFenceReason(record.reason) };
  }
  if (record.status !== "claimed" || !isStoredLinkedInAnalysis(record.checklist)) {
    return { status: "unavailable" };
  }
  return {
    status: "claimed",
    retryCount: Number(record.retryCount ?? 0),
    claimToken,
    analysis: {
      ...record.checklist,
      analysisId: input.analysisId,
      intelligence: normalizeLinkedInEvidenceMetrics(record.checklist.intelligence),
    },
  };
}

export async function markLinkedInCoachEmailProviderAttempt(input: {
  userId: string;
  analysisId: string;
  claimToken: string;
  expectedFingerprint: string;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const attemptedAt = new Date().toISOString();
  const write = await supabase
    .from("notification_deliveries")
    .update({
      delivery_result: `provider_attempt_started:${input.claimToken}`,
      updated_at: attemptedAt,
    })
    .eq("id", input.analysisId)
    .eq("user_id", input.userId)
    .eq("channel", "email")
    .eq("status", "processing")
    .contains("payload", {
      claimToken: input.claimToken,
      evidenceFingerprint: input.expectedFingerprint,
    })
    .is("delivery_result", null)
    .select("id")
    .maybeSingle();
  if (write.error) {
    if (!isMissingSchemaError(write.error)) {
      console.error("[linkedin] checklist provider-attempt fence failed", { code: write.error.code ?? "unknown" });
    }
    return false;
  }
  return Boolean(write.data);
}

export async function finishLinkedInCoachEmailDelivery(input: {
  userId: string;
  analysisId: string;
  claimToken: string;
  expectedFingerprint: string;
  status: Exclude<LinkedInCoachEmailDelivery["status"], "processing">;
  message: string;
  providerMessageId: string | null;
}): Promise<LinkedInCoachEmailDelivery | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const attemptedAt = new Date().toISOString();
  const sentAt = input.status === "delivered" ? attemptedAt : null;
  const delivery = await supabase
    .from("notification_deliveries")
    .update({
      status: input.status,
      delivery_result: input.message.slice(0, 500),
      provider_message_id: input.providerMessageId,
      sent_at: sentAt,
      updated_at: attemptedAt,
    })
    .eq("id", input.analysisId)
    .eq("user_id", input.userId)
    .eq("channel", "email")
    .eq("status", "processing")
    .contains("payload", {
      claimToken: input.claimToken,
      evidenceFingerprint: input.expectedFingerprint,
    })
    .eq("delivery_result", `provider_attempt_started:${input.claimToken}`)
    .select("id, recipient")
    .maybeSingle();
  if (delivery.error) {
    if (!isMissingSchemaError(delivery.error)) {
      console.error("[linkedin] checklist delivery completion failed", { code: delivery.error.code ?? "unknown" });
    }
    return null;
  }
  if (!delivery.data) return null;

  const coachEmailDelivery: LinkedInCoachEmailDelivery = {
    status: input.status,
    attemptedAt,
    sentAt,
    recipient: delivery.data.recipient ? String(delivery.data.recipient) : null,
  };
  return coachEmailDelivery;
}

export async function listLinkedInAnalysisHistory(userId: string, limit = 6, offset = 0): Promise<StoredLinkedInAnalysis[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const safeLimit = Math.max(1, Math.min(21, Math.trunc(limit)));
  const safeOffset = Math.max(0, Math.trunc(offset));
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("id, checklist, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(safeOffset, safeOffset + safeLimit - 1);
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin] analysis history read failed", { code: error.code ?? "unknown" });
    return [];
  }
  const analyses = (data ?? []).flatMap((row) => isStoredLinkedInAnalysis(row.checklist)
    ? [withAnalysisIdentity(row.checklist, String(row.id), String(row.created_at))]
    : []);
  const analysisIds = analyses.flatMap((analysis) => analysis.analysisId ? [analysis.analysisId] : []);
  if (!analysisIds.length) return analyses;
  const deliveries = await supabase
    .from("notification_deliveries")
    .select("id, status, recipient, sent_at, updated_at, delivery_result")
    .eq("user_id", userId)
    .eq("channel", "email")
    .in("id", analysisIds)
    .in("status", ["processing", "delivered", "failed", "skipped"]);
  if (deliveries.error) {
    if (!isMissingSchemaError(deliveries.error)) {
      console.error("[linkedin] checklist delivery history read failed", { code: deliveries.error.code ?? "unknown" });
    }
    return analyses;
  }
  const deliveryByAnalysisId = new Map(
    (deliveries.data ?? []).flatMap((row) => {
      const status = String(row.status);
      if (
        status !== "processing"
        && status !== "delivered"
        && status !== "failed"
        && status !== "skipped"
      ) return [];
      const attemptedAt = String(row.updated_at);
      const requiresReconciliation = status === "processing"
        && String(row.delivery_result ?? "").startsWith("provider_attempt_started:");
      const attemptedAtTime = Date.parse(attemptedAt);
      return [[String(row.id), {
        status,
        attemptedAt,
        sentAt: row.sent_at ? String(row.sent_at) : null,
        recipient: row.recipient ? String(row.recipient) : null,
        requiresReconciliation,
        retryAvailableAt: status === "processing" && !requiresReconciliation && Number.isFinite(attemptedAtTime)
          ? new Date(attemptedAtTime + 2 * 60_000).toISOString()
          : null,
      } satisfies LinkedInCoachEmailDelivery] as const];
    }),
  );
  return analyses.map((analysis) => {
    const delivery = analysis.analysisId ? deliveryByAnalysisId.get(analysis.analysisId) : null;
    return delivery ? { ...analysis, coachEmailDelivery: delivery } : analysis;
  });
}

export async function updateLinkedInRecommendationProgress(input: {
  userId: string;
  analysisId: string;
  expectedFingerprint: string;
  recommendationId: string;
  status: LinkedInRecommendationStatus;
}): Promise<LinkedInRecommendationProgressUpdate | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const atomic = await supabase.rpc("update_current_linkedin_analysis_progress", {
    p_user_id: input.userId,
    p_analysis_id: input.analysisId,
    p_expected_fingerprint: input.expectedFingerprint,
    p_progress_kind: "recommendation",
    p_item_id: input.recommendationId,
    p_value: input.status,
  });
  if (!atomic.error) return parseLinkedInRecommendationProgressUpdate(atomic.data);
  if (!isMissingSchemaError(atomic.error)) {
    console.error("[linkedin] recommendation progress update failed", { code: atomic.error.code ?? "unknown" });
  }
  return null;
}

export async function updateLinkedInCoachStepProgress(input: {
  userId: string;
  analysisId: string;
  expectedFingerprint: string;
  stepId: string;
  decision: LinkedInCoachStepDecision;
  selection?: LinkedInCoachStepSelection;
}): Promise<LinkedInCoachStepUpdate | null> {
  if (!LINKEDIN_COACH_STEP_DECISIONS.includes(input.decision)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const atomic = await supabase.rpc("update_current_linkedin_coach_step_progress", {
    p_user_id: input.userId,
    p_analysis_id: input.analysisId,
    p_expected_fingerprint: input.expectedFingerprint,
    p_step_id: input.stepId,
    p_decision: input.decision,
    p_selection: input.selection ?? {},
  });
  if (!atomic.error) return parseLinkedInCoachStepUpdate(atomic.data);
  if (!isMissingSchemaError(atomic.error)) {
    console.error("[linkedin] coach step progress update failed", { code: atomic.error.code ?? "unknown" });
    return null;
  }
  return { status: "upgrade_required" };
}

export async function getLinkedInIntelligenceProjection(userId: string): Promise<LinkedInIntelligenceProjection | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("app_users").select("linkedin_scan").eq("id", userId).maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin] projection read failed", { code: error.code ?? "unknown" });
    return null;
  }
  return normalizeLinkedInIntelligenceProjection(data?.linkedin_scan);
}

export async function clearLinkedInAnalysis(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const removed = await supabase.from("linkedin_audits").delete().eq("user_id", userId);
  if (removed.error && !isMissingSchemaError(removed.error)) throw removed.error;
  const now = new Date().toISOString();
  const [userUpdate, baseUpdate] = await Promise.all([
    supabase.from("app_users").update({ linkedin_scan: null, linkedin_scanned_at: null, updated_at: now }).eq("id", userId),
    supabase.from("base_resumes").update({ linkedin_scan: null, updated_at: now }).eq("user_id", userId).eq("is_current", true),
  ]);
  if (userUpdate.error && !isMissingSchemaError(userUpdate.error)) throw userUpdate.error;
  if (baseUpdate.error && !isMissingSchemaError(baseUpdate.error)) throw baseUpdate.error;
}

function isStoredLinkedInAnalysis(value: unknown): value is StoredLinkedInAnalysis {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<StoredLinkedInAnalysis>;
  const intelligence = record.intelligence as Partial<LinkedInIntelligence> | undefined;
  return Number.isFinite(Number(record.score)) && typeof record.verdict === "string" &&
    intelligence?.schemaVersion === LINKEDIN_INTELLIGENCE_SCHEMA_VERSION &&
    intelligence?.profile?.schemaVersion === LINKEDIN_INTELLIGENCE_SCHEMA_VERSION &&
    Array.isArray(record.checklist) && Boolean(intelligence?.profile) && Array.isArray(intelligence?.scores) &&
    Array.isArray(intelligence?.comparison) && Array.isArray(intelligence?.recommendations) &&
    Array.isArray(intelligence?.missingSections) && Boolean(intelligence?.skills) && Boolean(intelligence?.targetKeywords);
}

function withAnalysisIdentity(result: StoredLinkedInAnalysis, analysisId: string, analyzedAt: string): StoredLinkedInAnalysis {
  const evidenceSnapshot = normalizeLinkedInEvidenceSnapshot(result.evidenceSnapshot);
  return {
    ...result,
    analysisId,
    analyzedAt,
    ...(evidenceSnapshot ? { evidenceSnapshot } : { evidenceSnapshot: undefined }),
    evidenceFreshness: undefined,
    intelligence: normalizeLinkedInEvidenceMetrics(result.intelligence),
  };
}

function parseLinkedInCoachStepUpdate(value: unknown): LinkedInCoachStepUpdate | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.status === "locked") return { status: "locked" };
  if (record.status === "stale") {
    return { status: "stale", reason: parseLinkedInFreshnessFenceReason(record.reason) };
  }
  if (record.status !== "updated" || !record.progress || typeof record.progress !== "object" || Array.isArray(record.progress)) {
    return null;
  }
  const progress: LinkedInCoachStepProgress = {};
  for (const [stepId, item] of Object.entries(record.progress as Record<string, unknown>)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const progressItem = item as Record<string, unknown>;
    if (
      !LINKEDIN_COACH_STEP_DECISIONS.includes(progressItem.decision as LinkedInCoachStepDecision)
      || typeof progressItem.updatedAt !== "string"
    ) return null;
    const selection = normalizeLinkedInCoachStepSelection(progressItem.selection);
    if (progressItem.selection != null && selection == null) return null;
    progress[stepId] = {
      decision: progressItem.decision as LinkedInCoachStepDecision,
      updatedAt: progressItem.updatedAt,
      ...(selection && Object.keys(selection).length ? { selection } : {}),
    };
  }
  return { status: "updated", progress };
}

function parseLinkedInRecommendationProgressUpdate(value: unknown): LinkedInRecommendationProgressUpdate | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.status === "stale") {
    return { status: "stale", reason: parseLinkedInFreshnessFenceReason(record.reason) };
  }
  if (record.status !== "updated" || !record.progress || typeof record.progress !== "object" || Array.isArray(record.progress)) {
    return null;
  }
  const progress: LinkedInRecommendationProgress = {};
  for (const [recommendationId, item] of Object.entries(record.progress as Record<string, unknown>)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const progressItem = item as Record<string, unknown>;
    if (
      !LINKEDIN_RECOMMENDATION_STATUSES.includes(progressItem.status as LinkedInRecommendationStatus)
      || typeof progressItem.updatedAt !== "string"
    ) return null;
    progress[recommendationId] = {
      status: progressItem.status as LinkedInRecommendationStatus,
      updatedAt: progressItem.updatedAt,
    };
  }
  return { status: "updated", progress };
}

function parseLinkedInFreshnessFenceReason(value: unknown): LinkedInFreshnessFenceReason {
  return value === "newer_analysis_exists"
    || value === "snapshot_missing"
    || value === "fingerprint_mismatch"
    || value === "unavailable"
    ? value
    : "unavailable";
}
