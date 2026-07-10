import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type CareerAnalyticsGroup = { id: string; label: string; count: number };
export type CareerAnalyticsPoint = { date: string; averageScore: number; snapshots: number };
export type AdminCareerAnalytics = {
  ready: boolean;
  totalSnapshots: number;
  usersAnalyzed: number;
  averageCareerScore: number;
  averageProgress: number;
  commonGaps: CareerAnalyticsGroup[];
  requestedRoles: CareerAnalyticsGroup[];
  recommendedSkills: CareerAnalyticsGroup[];
  projectTrends: CareerAnalyticsGroup[];
  scoreTrend: CareerAnalyticsPoint[];
};

export type CareerSnapshotAnalyticsRow = {
  user_id: unknown;
  target_role: unknown;
  career_score: unknown;
  skill_gaps: unknown;
  recommended_skills: unknown;
  project_recommendations: unknown;
  created_at: unknown;
};

const EMPTY: AdminCareerAnalytics = { ready: false, totalSnapshots: 0, usersAnalyzed: 0, averageCareerScore: 0, averageProgress: 0, commonGaps: [], requestedRoles: [], recommendedSkills: [], projectTrends: [], scoreTrend: [] };

export async function getAdminCareerAnalytics(): Promise<AdminCareerAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const rows: CareerSnapshotAnalyticsRow[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await supabase.from("career_intelligence_snapshots").select("user_id, target_role, career_score, skill_gaps, recommended_skills, project_recommendations, created_at").order("created_at", { ascending: true }).range(from, from + 999);
    if (error) {
      if (!isMissingSchemaError(error)) console.error("[admin-career-analytics] snapshots failed", { code: error.code ?? "unknown" });
      return EMPTY;
    }
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return buildAdminCareerAnalytics(rows);
}

export function buildAdminCareerAnalytics(rows: CareerSnapshotAnalyticsRow[]): AdminCareerAnalytics {
  const roleCounts = new Map<string, number>();
  const gapCounts = new Map<string, number>();
  const skillCounts = new Map<string, number>();
  const projectCounts = new Map<string, number>();
  const userScores = new Map<string, number[]>();
  const scores: number[] = [];
  for (const row of rows) {
    const userId = String(row.user_id ?? "");
    const role = String(row.target_role ?? "").trim();
    const score = finite(row.career_score);
    if (role) roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
    if (score != null) {
      scores.push(score);
      const values = userScores.get(userId) ?? [];
      values.push(score);
      userScores.set(userId, values);
    }
    for (const item of array(row.skill_gaps)) {
      const gap = record(item);
      const skill = String(gap.skill ?? "").trim();
      if (skill) gapCounts.set(skill, (gapCounts.get(skill) ?? 0) + 1);
    }
    for (const item of array(row.recommended_skills)) {
      const skill = String(item ?? "").trim();
      if (skill) skillCounts.set(skill, (skillCounts.get(skill) ?? 0) + 1);
    }
    for (const item of array(row.project_recommendations)) {
      const title = String(record(item).title ?? "").trim();
      if (title) projectCounts.set(title, (projectCounts.get(title) ?? 0) + 1);
    }
  }
  const progress = [...userScores.values()].filter((values) => values.length > 1).map((values) => values[values.length - 1] - values[0]);
  return {
    ready: true,
    totalSnapshots: rows.length,
    usersAnalyzed: new Set(rows.map((row) => String(row.user_id ?? "")).filter(Boolean)).size,
    averageCareerScore: average(scores),
    averageProgress: average(progress),
    commonGaps: groups(gapCounts),
    requestedRoles: groups(roleCounts),
    recommendedSkills: groups(skillCounts),
    projectTrends: groups(projectCounts),
    scoreTrend: trend(rows),
  };
}

function groups(values: Map<string, number>): CareerAnalyticsGroup[] {
  return [...values.entries()].map(([label, count]) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, count })).sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)).slice(0, 8);
}

function trend(rows: CareerSnapshotAnalyticsRow[]): CareerAnalyticsPoint[] {
  const days = new Map<string, number[]>();
  for (let offset = 13; offset >= 0; offset--) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    days.set(date.toISOString().slice(0, 10), []);
  }
  for (const row of rows) {
    const key = String(row.created_at ?? "").slice(0, 10);
    const score = finite(row.career_score);
    if (score != null && days.has(key)) days.get(key)!.push(score);
  }
  return [...days.entries()].map(([date, values]) => ({ date, averageScore: average(values), snapshots: values.length }));
}

function finite(value: unknown): number | null { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : 0; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
