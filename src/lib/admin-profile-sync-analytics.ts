import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type AdminProfileSyncAnalytics = {
  ready: boolean;
  usersSynced: number;
  profileVersions: number;
  averageCompleteness: number;
  openConflicts: number;
  pendingSuggestions: number;
  approvedSuggestions: number;
  rejectedSuggestions: number;
  verifiedClaims: number;
  needsEvidenceClaims: number;
  averageEvidenceConfidence: number;
};

const EMPTY: AdminProfileSyncAnalytics = { ready: false, usersSynced: 0, profileVersions: 0, averageCompleteness: 0, openConflicts: 0, pendingSuggestions: 0, approvedSuggestions: 0, rejectedSuggestions: 0, verifiedClaims: 0, needsEvidenceClaims: 0, averageEvidenceConfidence: 0 };

export async function getAdminProfileSyncAnalytics(): Promise<AdminProfileSyncAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const [versions, suggestions] = await Promise.all([
    supabase.from("unified_career_profile_versions").select("user_id, version_number, completeness_score, conflict_count, profile_json").order("version_number", { ascending: false }).limit(5000),
    supabase.from("profile_sync_suggestions").select("status").limit(5000),
  ]);
  if (versions.error || suggestions.error) {
    const error = versions.error ?? suggestions.error;
    if (!isMissingSchemaError(error)) console.error("[admin-profile-sync] analytics failed", { code: error?.code ?? "unknown" });
    return EMPTY;
  }
  const latest = new Map<string, { completeness: number; conflicts: number; verifiedClaims: number; needsEvidenceClaims: number; evidenceConfidence: number }>();
  for (const row of versions.data ?? []) {
    const userId = String(row.user_id ?? "");
    if (userId && !latest.has(userId)) {
      const profile = row.profile_json && typeof row.profile_json === "object" ? row.profile_json as Record<string, unknown> : {};
      const graph = profile.evidenceGraph && typeof profile.evidenceGraph === "object" ? profile.evidenceGraph as Record<string, unknown> : {};
      const summary = graph.summary && typeof graph.summary === "object" ? graph.summary as Record<string, unknown> : {};
      latest.set(userId, { completeness: Number(row.completeness_score) || 0, conflicts: Number(row.conflict_count) || 0, verifiedClaims: Number(summary.verifiedClaims) || 0, needsEvidenceClaims: Number(summary.needsEvidenceClaims) || 0, evidenceConfidence: Number(summary.averageConfidence) || 0 });
    }
  }
  const values = [...latest.values()];
  const statuses = (suggestions.data ?? []).map((row) => String(row.status));
  return {
    ready: true,
    usersSynced: latest.size,
    profileVersions: versions.data?.length ?? 0,
    averageCompleteness: values.length ? Math.round(values.reduce((sum, value) => sum + value.completeness, 0) / values.length) : 0,
    openConflicts: values.reduce((sum, value) => sum + value.conflicts, 0),
    pendingSuggestions: statuses.filter((status) => status === "pending").length,
    approvedSuggestions: statuses.filter((status) => status === "approved").length,
    rejectedSuggestions: statuses.filter((status) => status === "rejected").length,
    verifiedClaims: values.reduce((sum, value) => sum + value.verifiedClaims, 0),
    needsEvidenceClaims: values.reduce((sum, value) => sum + value.needsEvidenceClaims, 0),
    averageEvidenceConfidence: values.length ? Math.round(values.reduce((sum, value) => sum + value.evidenceConfidence, 0) / values.length) : 0,
  };
}
