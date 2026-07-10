import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type ResumeAnalyticsPoint = { date: string; averageScore: number; reports: number };
export type ResumeAnalyticsGroup = { id: string; label: string; count: number; averageScore?: number };

export type AdminResumeAnalytics = {
  ready: boolean;
  totalReports: number;
  usersAnalyzed: number;
  averageScore: number;
  averageJobMatch: number | null;
  averageImprovement: number;
  improvedUsers: number;
  commonIssues: ResumeAnalyticsGroup[];
  categoryAverages: ResumeAnalyticsGroup[];
  featureUsage: ResumeAnalyticsGroup[];
  scoreTrend: ResumeAnalyticsPoint[];
};

type ReportRow = { user_id: unknown; overall_score: unknown; report: unknown; created_at: unknown };

const EMPTY: AdminResumeAnalytics = {
  ready: false,
  totalReports: 0,
  usersAnalyzed: 0,
  averageScore: 0,
  averageJobMatch: null,
  averageImprovement: 0,
  improvedUsers: 0,
  commonIssues: [],
  categoryAverages: [],
  featureUsage: [],
  scoreTrend: [],
};

export async function getAdminResumeAnalytics(): Promise<AdminResumeAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const rows: ReportRow[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await supabase.from("resume_checker_reports").select("user_id, overall_score, report, created_at").order("created_at", { ascending: true }).range(from, from + 999);
    if (error) {
      if (!isMissingSchemaError(error)) console.error("[admin-resume-analytics] reports failed:", error.message);
      return EMPTY;
    }
    rows.push(...((data ?? []) as ReportRow[]));
    if ((data ?? []).length < 1000) break;
  }

  const { data: usageRows } = await supabase.from("usage_events").select("feature").in("feature", ["resume_check", "resume_match", "resume_optimize"]).limit(5000);
  return buildAdminResumeAnalytics(rows, (usageRows ?? []).map((row) => String(row.feature)));
}

export function buildAdminResumeAnalytics(rows: ReportRow[], usageFeatures: string[] = []): AdminResumeAnalytics {
  const scores = rows.map((row) => number(row.overall_score)).filter((score): score is number => score != null);
  const users = new Set(rows.map((row) => String(row.user_id)).filter(Boolean));
  const jobMatches: number[] = [];
  const issueMap = new Map<string, ResumeAnalyticsGroup>();
  const categoryMap = new Map<string, { label: string; total: number; count: number }>();
  const userScores = new Map<string, number[]>();

  for (const row of rows) {
    const report = record(row.report);
    const jdMatch = number(report.jdMatchScore);
    if (jdMatch != null) jobMatches.push(jdMatch);
    const userId = String(row.user_id);
    const score = number(row.overall_score);
    if (score != null) {
      const values = userScores.get(userId) ?? [];
      values.push(score);
      userScores.set(userId, values);
    }
    for (const categoryValue of array(report.categories)) {
      const category = record(categoryValue);
      const id = String(category.id ?? "unknown");
      const label = String(category.name ?? id.replaceAll("_", " "));
      const categoryScore = number(category.score);
      if (categoryScore != null) {
        const current = categoryMap.get(id) ?? { label, total: 0, count: 0 };
        current.total += categoryScore;
        current.count += 1;
        categoryMap.set(id, current);
      }
      for (const checkValue of array(category.checks)) {
        const check = record(checkValue);
        if (check.status !== "fail" && check.status !== "warning") continue;
        const checkId = String(check.id ?? check.title ?? "unknown");
        const current = issueMap.get(checkId) ?? { id: checkId, label: String(check.title ?? checkId.replaceAll("_", " ")), count: 0 };
        current.count += 1;
        issueMap.set(checkId, current);
      }
    }
  }

  const improvements = [...userScores.values()].filter((values) => values.length > 1).map((values) => values[values.length - 1] - values[0]);
  const usageMap = new Map<string, number>();
  for (const feature of usageFeatures) usageMap.set(feature, (usageMap.get(feature) ?? 0) + 1);

  return {
    ready: true,
    totalReports: rows.length,
    usersAnalyzed: users.size,
    averageScore: average(scores),
    averageJobMatch: jobMatches.length ? average(jobMatches) : null,
    averageImprovement: average(improvements),
    improvedUsers: improvements.filter((value) => value > 0).length,
    commonIssues: [...issueMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 8),
    categoryAverages: [...categoryMap.entries()].map(([id, value]) => ({ id, label: value.label, count: value.count, averageScore: Math.round(value.total / value.count) })).sort((a, b) => (a.averageScore ?? 0) - (b.averageScore ?? 0)),
    featureUsage: [...usageMap.entries()].map(([id, count]) => ({ id, label: id.replaceAll("_", " "), count })).sort((a, b) => b.count - a.count),
    scoreTrend: buildScoreTrend(rows),
  };
}

function buildScoreTrend(rows: ReportRow[]): ResumeAnalyticsPoint[] {
  const days = new Map<string, number[]>();
  for (let offset = 13; offset >= 0; offset--) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    days.set(date.toISOString().slice(0, 10), []);
  }
  for (const row of rows) {
    const key = String(row.created_at ?? "").slice(0, 10);
    const score = number(row.overall_score);
    if (score != null && days.has(key)) days.get(key)!.push(score);
  }
  return [...days.entries()].map(([date, values]) => ({ date, averageScore: average(values), reports: values.length }));
}

function average(values: number[]): number {
  return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : 0;
}

function number(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
