import "server-only";

import type { CareerIntelligenceReport } from "./career-intelligence";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

type SnapshotRow = {
  snapshot_id: string;
  report_json: CareerIntelligenceReport;
  career_score: number;
  created_at: string;
};

export async function saveCareerIntelligenceSnapshot(input: {
  userId: string;
  resumeId: string;
  resumeVersionId: string;
  report: CareerIntelligenceReport;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const report = input.report;
  const { error } = await supabase.from("career_intelligence_snapshots").insert({
    snapshot_id: report.snapshotId,
    user_id: input.userId,
    resume_id: input.resumeId,
    resume_version_id: input.resumeVersionId,
    engine_version: report.engineVersion,
    source_fingerprint: report.sourceFingerprint,
    target_role: report.targetRole,
    career_stage: report.profile.stage,
    career_score: report.profile.careerScore,
    technical_depth: report.profile.technicalDepth,
    industry_readiness: report.profile.industryReadiness,
    recruiter_readiness: report.profile.recruiterReadiness,
    skill_gaps: report.gaps,
    recommended_skills: report.recommendations.filter((item) => item.kind === "learning").map((item) => item.skill).filter(Boolean),
    project_recommendations: report.recommendations.filter((item) => item.kind === "project"),
    report_json: report,
    generated_at: report.generatedAt,
  });
  if (!error || error.code === "23505") return true;
  if (isMissingSchemaError(error)) return false;
  console.error("[career-intelligence] snapshot persistence failed", { code: error.code ?? "unknown" });
  return false;
}

export async function getLatestCareerIntelligenceSnapshot(userId: string): Promise<CareerIntelligenceReport | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("career_intelligence_snapshots")
    .select("snapshot_id, report_json, career_score, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[career-intelligence] latest snapshot failed", { code: error.code ?? "unknown" });
    return null;
  }
  return data ? (data as SnapshotRow).report_json : null;
}

export async function listCareerScoreHistory(userId: string, limit = 40): Promise<Array<{ score: number; createdAt: string }>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("career_intelligence_snapshots")
    .select("career_score, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(limit, 100)));
  if (error) return [];
  return (data ?? []).map((row) => ({ score: Number(row.career_score), createdAt: String(row.created_at) })).filter((row) => Number.isFinite(row.score));
}
