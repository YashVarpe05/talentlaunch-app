import "server-only";

import { RECRUITER_CANDIDATE_STAGES, type RecruiterCandidateStage } from "./recruiter-contract";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export type AdminRecruiterAnalytics = {
  ready: boolean;
  organizations: number;
  workspaces: number;
  activeRecruiters: number;
  openJobs: number;
  candidates: number;
  candidateMatches: number;
  activity30Days: number;
  students: number;
  placementDrives: number;
  universities: number;
  funnel: Array<{ id: RecruiterCandidateStage; label: string; count: number }>;
};

const EMPTY: AdminRecruiterAnalytics = {
  ready: false,
  organizations: 0,
  workspaces: 0,
  activeRecruiters: 0,
  openJobs: 0,
  candidates: 0,
  candidateMatches: 0,
  activity30Days: 0,
  students: 0,
  placementDrives: 0,
  universities: 0,
  funnel: RECRUITER_CANDIDATE_STAGES.map((id) => ({ id, label: id.replaceAll("_", " "), count: 0 })),
};

export async function getAdminRecruiterAnalytics(): Promise<AdminRecruiterAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const count = (table: string) => supabase.from(table).select("id", { count: "exact", head: true });
  const results = await Promise.all([
    count("recruiter_organizations"),
    count("recruiter_workspaces").eq("status", "active"),
    count("recruiter_members").eq("status", "active"),
    count("recruiter_jobs").eq("status", "open"),
    count("recruiter_candidates"),
    count("recruiter_candidates").not("match_snapshot", "is", null),
    count("recruiter_decision_logs").gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString()),
    count("recruiter_members").eq("role", "student").eq("status", "active"),
    count("enterprise_placement_drives").neq("status", "cancelled"),
    count("recruiter_organizations").eq("organization_type", "university"),
    ...RECRUITER_CANDIDATE_STAGES.map((stage) => count("recruiter_candidates").eq("stage", stage)),
  ]);
  const error = results.find((result) => result.error)?.error;
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[admin-recruiter-analytics] read failed", { code: error.code ?? "unknown" });
    return EMPTY;
  }
  return {
    ready: true,
    organizations: results[0].count ?? 0,
    workspaces: results[1].count ?? 0,
    activeRecruiters: results[2].count ?? 0,
    openJobs: results[3].count ?? 0,
    candidates: results[4].count ?? 0,
    candidateMatches: results[5].count ?? 0,
    activity30Days: results[6].count ?? 0,
    students: results[7].count ?? 0,
    placementDrives: results[8].count ?? 0,
    universities: results[9].count ?? 0,
    funnel: RECRUITER_CANDIDATE_STAGES.map((id, index) => ({ id, label: id.replaceAll("_", " "), count: results[index + 10].count ?? 0 })),
  };
}
