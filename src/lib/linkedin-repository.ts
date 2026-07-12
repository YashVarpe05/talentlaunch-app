import "server-only";

import type { LinkedInResult } from "./ai";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  normalizeLinkedInIntelligenceProjection,
  type LinkedInIntelligence,
  type LinkedInIntelligenceProjection,
  type LinkedInImportSource,
} from "./linkedin-intelligence";

export const LINKEDIN_RECOMMENDATION_STATUSES = ["pending", "applied", "needs_clarification", "dismissed"] as const;
export type LinkedInRecommendationStatus = (typeof LINKEDIN_RECOMMENDATION_STATUSES)[number];
export type LinkedInRecommendationProgress = Record<string, { status: LinkedInRecommendationStatus; updatedAt: string }>;

export type StoredLinkedInAnalysis = LinkedInResult & {
  analysisId?: string;
  analyzedAt?: string;
  recommendationProgress?: LinkedInRecommendationProgress;
  source: LinkedInImportSource;
  sourceDetails?: {
    positions: number;
    skills: number;
    education: number;
    projects: number;
    certifications: number;
  } | null;
  targetRole?: string | null;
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

export async function persistLinkedInAnalysis(input: PersistInput): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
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
  const userUpdate = await supabase
    .from("app_users")
    .update({
      ...(input.profileUrl ? { linkedin_url: input.profileUrl } : {}),
      linkedin_scan: input.projection,
      linkedin_scanned_at: now,
      updated_at: now,
    })
    .eq("id", input.userId);
  if (userUpdate.error && !isMissingSchemaError(userUpdate.error)) throw userUpdate.error;

  const baseUpdate = await supabase
    .from("base_resumes")
    .update({ linkedin_scan: input.projection, updated_at: now })
    .eq("user_id", input.userId)
    .eq("is_current", true);
  if (baseUpdate.error && !isMissingSchemaError(baseUpdate.error)) throw baseUpdate.error;
}

export async function getLatestLinkedInAnalysis(userId: string): Promise<StoredLinkedInAnalysis | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("id, checklist, created_at")
    .eq("user_id", userId)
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
    .range(safeOffset, safeOffset + safeLimit - 1);
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[linkedin] analysis history read failed", { code: error.code ?? "unknown" });
    return [];
  }
  return (data ?? []).flatMap((row) => isStoredLinkedInAnalysis(row.checklist)
    ? [withAnalysisIdentity(row.checklist, String(row.id), String(row.created_at))]
    : []);
}

export async function updateLinkedInRecommendationProgress(input: {
  userId: string;
  analysisId: string;
  recommendationId: string;
  status: LinkedInRecommendationStatus;
}): Promise<LinkedInRecommendationProgress | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("linkedin_audits")
    .select("checklist, created_at")
    .eq("id", input.analysisId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (error || !data || !isStoredLinkedInAnalysis(data.checklist)) {
    if (error && !isMissingSchemaError(error)) console.error("[linkedin] recommendation progress read failed", { code: error.code ?? "unknown" });
    return null;
  }
  if (!data.checklist.intelligence.recommendations.some((item) => item.id === input.recommendationId)) return null;
  const progress: LinkedInRecommendationProgress = {
    ...(data.checklist.recommendationProgress ?? {}),
    [input.recommendationId]: { status: input.status, updatedAt: new Date().toISOString() },
  };
  const updated: StoredLinkedInAnalysis = {
    ...data.checklist,
    analysisId: input.analysisId,
    analyzedAt: String(data.created_at),
    recommendationProgress: progress,
  };
  const write = await supabase
    .from("linkedin_audits")
    .update({ checklist: updated })
    .eq("id", input.analysisId)
    .eq("user_id", input.userId);
  if (write.error) {
    if (!isMissingSchemaError(write.error)) console.error("[linkedin] recommendation progress write failed", { code: write.error.code ?? "unknown" });
    return null;
  }
  return progress;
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
    Array.isArray(record.checklist) && Boolean(intelligence?.profile) && Array.isArray(intelligence?.scores) &&
    Array.isArray(intelligence?.comparison) && Array.isArray(intelligence?.recommendations) &&
    Array.isArray(intelligence?.missingSections) && Boolean(intelligence?.skills) && Boolean(intelligence?.targetKeywords);
}

function withAnalysisIdentity(result: StoredLinkedInAnalysis, analysisId: string, analyzedAt: string): StoredLinkedInAnalysis {
  return { ...result, analysisId, analyzedAt };
}
