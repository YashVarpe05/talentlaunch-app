import "server-only";

import type { ProfileSyncSuggestion, SuggestionStatus, UnifiedCareerProfile } from "./profile-sync";
import type { ResumeBuilderEvidenceClaim, ResumeBuilderEvidenceContext } from "./resume-improvement-plan";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export class ProfileSyncRepositoryError extends Error {
  constructor(public readonly code: "DEPENDENCY_UNAVAILABLE" | "SUGGESTION_NOT_FOUND" | "SUGGESTION_ALREADY_DECIDED", message: string, public readonly status: number) {
    super(message);
    this.name = "ProfileSyncRepositoryError";
  }
}

export type StoredProfileSyncSuggestion = ProfileSyncSuggestion & {
  id: string;
  profileVersionId: string;
  decidedAt: string | null;
  decisionReason: string | null;
};

export type ProfileSyncTimelineItem = {
  id: string;
  action: "profile.generated" | "suggestion.approved" | "suggestion.rejected";
  suggestionId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
};

export type ProfileSyncState = {
  profileVersionId: string;
  versionNumber: number;
  profile: UnifiedCareerProfile;
  suggestions: StoredProfileSyncSuggestion[];
  timeline: ProfileSyncTimelineItem[];
  versions: { id: string; versionNumber: number; completenessScore: number; conflictCount: number; suggestionCount: number; generatedAt: string }[];
};

type VersionRow = {
  id: string;
  version_number: number;
  source_fingerprint: string;
  profile_json: UnifiedCareerProfile;
  completeness_score: number;
  conflict_count: number;
  suggestion_count: number;
  generated_at: string;
};

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new ProfileSyncRepositoryError("DEPENDENCY_UNAVAILABLE", "Profile Sync storage is unavailable.", 503);
  return supabase;
}

function dependencyError(error: { code?: string; message?: string } | null): ProfileSyncRepositoryError {
  return new ProfileSyncRepositoryError(
    "DEPENDENCY_UNAVAILABLE",
    isMissingSchemaError(error) ? "Apply the AI Profile Sync migration." : "Profile Sync storage could not complete the request.",
    503,
  );
}

export async function getLatestProfileVersion(userId: string): Promise<VersionRow | null> {
  const { data, error } = await client()
    .from("unified_career_profile_versions")
    .select("id, version_number, source_fingerprint, profile_json, completeness_score, conflict_count, suggestion_count, generated_at")
    .eq("user_id", userId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dependencyError(error);
  return data as VersionRow | null;
}

export async function getResumeBuilderEvidenceContext(userId: string, profileVersionId?: string | null): Promise<ResumeBuilderEvidenceContext | null> {
  let query = client()
    .from("unified_career_profile_versions")
    .select("id, profile_json")
    .eq("user_id", userId);
  query = profileVersionId
    ? query.eq("id", profileVersionId)
    : query.order("version_number", { ascending: false }).limit(1);
  const { data, error } = await query.maybeSingle();
  if (error) throw dependencyError(error);
  if (!data) return null;
  const profile = data?.profile_json as UnifiedCareerProfile | undefined;
  if (!profile?.baseResume?.versionId || !profile.evidenceGraph?.claims) return null;
  return {
    profileVersionId: String(data.id),
    resumeVersionId: profile.baseResume.versionId,
    claims: profile.evidenceGraph.claims.slice(0, 100).map(compactEvidenceClaim),
  };
}

function compactEvidenceClaim(claim: UnifiedCareerProfile["evidenceGraph"]["claims"][number]): ResumeBuilderEvidenceClaim {
  return {
    id: claim.id,
    kind: claim.kind,
    claim: claim.claim.slice(0, 200),
    status: claim.status,
    confidence: claim.confidence,
    explanation: claim.explanation.slice(0, 500),
    nextAction: claim.nextAction?.slice(0, 500) ?? null,
    sources: claim.sources.map((source) => ({
      source: source.source,
      status: source.status,
      summary: source.summary.slice(0, 300),
      evidence: source.evidence.slice(0, 3).map((item) => item.slice(0, 300)),
    })),
  };
}

export async function saveProfileVersion(userId: string, profile: UnifiedCareerProfile): Promise<{ id: string; versionNumber: number; created: boolean }> {
  const { data, error } = await client().rpc("save_unified_career_profile", {
    p_user_id: userId,
    p_resume_id: profile.baseResume.resumeId,
    p_resume_version_id: profile.baseResume.versionId,
    p_schema_version: profile.schemaVersion,
    p_source_fingerprint: profile.sourceFingerprint,
    p_profile_json: profile,
    p_completeness_score: profile.completeness.score,
    p_conflict_count: profile.conflicts.length,
    p_suggestion_count: profile.suggestions.length,
    p_generated_at: profile.generatedAt,
  });
  if (error) throw dependencyError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.profile_version_id) throw new ProfileSyncRepositoryError("DEPENDENCY_UNAVAILABLE", "Profile Sync did not return a saved version.", 503);
  return { id: String(row.profile_version_id), versionNumber: Number(row.version_number), created: Boolean(row.was_created) };
}

export async function saveProfileSuggestions(userId: string, profileVersionId: string, suggestions: ProfileSyncSuggestion[]): Promise<void> {
  if (!suggestions.length) return;
  const supabase = client();
  const keys = suggestions.map((suggestion) => suggestion.key);
  const prior = await supabase
    .from("profile_sync_suggestions")
    .select("suggestion_key, status, decision_reason, decided_at, updated_at")
    .eq("user_id", userId)
    .in("suggestion_key", keys)
    .neq("status", "pending")
    .order("updated_at", { ascending: false })
    .limit(500);
  if (prior.error && !isMissingSchemaError(prior.error)) throw dependencyError(prior.error);
  const decisions = new Map<string, { status: SuggestionStatus; decisionReason: string | null; decidedAt: string | null }>();
  for (const row of prior.data ?? []) {
    if (!decisions.has(String(row.suggestion_key))) decisions.set(String(row.suggestion_key), { status: row.status as SuggestionStatus, decisionReason: row.decision_reason ? String(row.decision_reason) : null, decidedAt: row.decided_at ? String(row.decided_at) : null });
  }
  const rows = suggestions.map((suggestion) => {
    const decision = decisions.get(suggestion.key);
    const status = decision?.status ?? "pending";
    return {
      user_id: userId,
      profile_version_id: profileVersionId,
      suggestion_key: suggestion.key,
      target_source: suggestion.targetSource,
      operation: suggestion.operation,
      status,
      suggestion_json: { ...suggestion, status },
      decision_reason: decision?.decisionReason ?? null,
      decided_at: decision?.decidedAt ?? null,
    };
  });
  const { error } = await supabase.from("profile_sync_suggestions").upsert(rows, { onConflict: "profile_version_id,suggestion_key" });
  if (error) throw dependencyError(error);
}

export async function recordProfileGenerated(userId: string, profileVersionId: string, profile: UnifiedCareerProfile): Promise<void> {
  const { error } = await client().from("profile_sync_audit_log").insert({
    user_id: userId,
    profile_version_id: profileVersionId,
    action: "profile.generated",
    details: { sourceFingerprint: profile.sourceFingerprint, completenessScore: profile.completeness.score, conflicts: profile.conflicts.length, suggestions: profile.suggestions.length, evidence: profile.evidenceGraph.summary },
  });
  if (error) throw dependencyError(error);
}

export async function getProfileSyncStateByVersion(userId: string, version: VersionRow): Promise<ProfileSyncState> {
  const supabase = client();
  const [suggestions, timeline, versions] = await Promise.all([
    supabase.from("profile_sync_suggestions").select("id, profile_version_id, suggestion_key, target_source, operation, status, suggestion_json, decision_reason, decided_at").eq("user_id", userId).eq("profile_version_id", version.id).order("created_at"),
    supabase.from("profile_sync_audit_log").select("id, action, suggestion_id, details, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
    supabase.from("unified_career_profile_versions").select("id, version_number, completeness_score, conflict_count, suggestion_count, generated_at").eq("user_id", userId).order("version_number", { ascending: false }).limit(30),
  ]);
  const failure = suggestions.error ?? timeline.error ?? versions.error;
  if (failure) throw dependencyError(failure);
  const mappedSuggestions = (suggestions.data ?? []).map((row) => {
    const payload = row.suggestion_json as ProfileSyncSuggestion;
    return { ...payload, id: String(row.id), profileVersionId: String(row.profile_version_id), key: String(row.suggestion_key), targetSource: row.target_source as ProfileSyncSuggestion["targetSource"], operation: row.operation as ProfileSyncSuggestion["operation"], status: row.status as SuggestionStatus, decidedAt: row.decided_at ? String(row.decided_at) : null, decisionReason: row.decision_reason ? String(row.decision_reason) : null };
  });
  return {
    profileVersionId: version.id,
    versionNumber: version.version_number,
    profile: {
      ...version.profile_json,
      suggestions: mappedSuggestions.map((suggestion) => ({
        key: suggestion.key,
        targetSource: suggestion.targetSource,
        operation: suggestion.operation,
        whatChanged: suggestion.whatChanged,
        why: suggestion.why,
        evidence: suggestion.evidence,
        confidence: suggestion.confidence,
        expectedImprovement: suggestion.expectedImprovement,
        status: suggestion.status,
      })),
    },
    suggestions: mappedSuggestions,
    timeline: (timeline.data ?? []).map((row) => ({ id: String(row.id), action: row.action as ProfileSyncTimelineItem["action"], suggestionId: row.suggestion_id ? String(row.suggestion_id) : null, details: (row.details && typeof row.details === "object" ? row.details : {}) as Record<string, unknown>, createdAt: String(row.created_at) })),
    versions: (versions.data ?? []).map((row) => ({ id: String(row.id), versionNumber: Number(row.version_number), completenessScore: Number(row.completeness_score), conflictCount: Number(row.conflict_count), suggestionCount: Number(row.suggestion_count), generatedAt: String(row.generated_at) })),
  };
}

export async function decideProfileSuggestion(userId: string, suggestionId: string, status: Exclude<SuggestionStatus, "pending">, reason: string | null): Promise<void> {
  const { data, error } = await client().rpc("review_profile_sync_suggestion", {
    p_user_id: userId,
    p_suggestion_id: suggestionId,
    p_status: status,
    p_reason: reason,
  });
  if (error) throw dependencyError(error);
  if (data === "not_found") throw new ProfileSyncRepositoryError("SUGGESTION_NOT_FOUND", "The profile suggestion was not found.", 404);
  if (data === "already_decided") throw new ProfileSyncRepositoryError("SUGGESTION_ALREADY_DECIDED", "This profile suggestion has already been reviewed.", 409);
  if (data !== "reviewed") throw new ProfileSyncRepositoryError("DEPENDENCY_UNAVAILABLE", "The profile suggestion could not be reviewed.", 503);
}

export async function listResumeProfileSuggestions(userId: string): Promise<StoredProfileSyncSuggestion[]> {
  const latest = await getLatestProfileVersion(userId);
  if (!latest) return [];
  const { data, error } = await client()
    .from("profile_sync_suggestions")
    .select("id, profile_version_id, suggestion_key, target_source, operation, status, suggestion_json, decision_reason, decided_at")
    .eq("user_id", userId)
    .eq("profile_version_id", latest.id)
    .eq("target_source", "resume")
    .in("status", ["pending", "approved"])
    .order("status")
    .order("created_at")
    .limit(20);
  if (error) throw dependencyError(error);
  return (data ?? []).map((row) => {
    const payload = row.suggestion_json as ProfileSyncSuggestion;
    return { ...payload, id: String(row.id), profileVersionId: String(row.profile_version_id), key: String(row.suggestion_key), targetSource: "resume", operation: row.operation as ProfileSyncSuggestion["operation"], status: row.status as SuggestionStatus, decidedAt: row.decided_at ? String(row.decided_at) : null, decisionReason: row.decision_reason ? String(row.decision_reason) : null };
  });
}
