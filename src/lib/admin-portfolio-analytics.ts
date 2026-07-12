import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type PortfolioAnalyticsGroup = { id: string; label: string; count: number };
export type PortfolioAnalyticsPoint = { date: string; averageScore: number; averageSeo: number; averageAccessibility: number; analyses: number };
export type AdminPortfolioAnalytics = {
  ready: boolean;
  totalAnalyses: number;
  usersAnalyzed: number;
  completionRate: number;
  averageScore: number;
  averageSeo: number;
  averageAccessibility: number;
  averageVerifiedProjects: number;
  commonIssues: PortfolioAnalyticsGroup[];
  commonRecommendations: PortfolioAnalyticsGroup[];
  trend: PortfolioAnalyticsPoint[];
};

export type PortfolioAnalyticsRow = { user_id: unknown; overall_score: unknown; seo_score: unknown; accessibility_score: unknown; analysis_json: unknown; created_at: unknown };

const EMPTY: AdminPortfolioAnalytics = { ready: false, totalAnalyses: 0, usersAnalyzed: 0, completionRate: 0, averageScore: 0, averageSeo: 0, averageAccessibility: 0, averageVerifiedProjects: 0, commonIssues: [], commonRecommendations: [], trend: [] };

export async function getAdminPortfolioAnalytics(): Promise<AdminPortfolioAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const [users, analyses] = await Promise.all([
    supabase.from("app_users").select("id", { count: "exact", head: true }),
    supabase.from("portfolio_analyses").select("user_id, overall_score, seo_score, accessibility_score, analysis_json, created_at").order("created_at", { ascending: true }).limit(5_000),
  ]);
  if (analyses.error) { if (!isMissingSchemaError(analyses.error)) console.error("[admin-portfolio] analytics failed", { code: analyses.error.code ?? "unknown" }); return EMPTY; }
  return buildAdminPortfolioAnalytics((analyses.data ?? []) as PortfolioAnalyticsRow[], users.count ?? 0);
}

export function buildAdminPortfolioAnalytics(rows: PortfolioAnalyticsRow[], totalUsers: number): AdminPortfolioAnalytics {
  const latest = new Map<string, PortfolioAnalyticsRow>();
  const issues = new Map<string, number>();
  const recommendations = new Map<string, number>();
  for (const row of rows) {
    const userId = String(row.user_id ?? "");
    if (userId) latest.set(userId, row);
    const analysis = record(row.analysis_json);
    for (const item of array(analysis.recommendations)) {
      const recommendation = record(item);
      const title = String(recommendation.title ?? "").trim();
      if (!title) continue;
      increment(recommendations, title);
      if (recommendation.priority === "critical" || recommendation.priority === "high") increment(issues, title);
    }
  }
  const values = [...latest.values()];
  return {
    ready: true,
    totalAnalyses: rows.length,
    usersAnalyzed: latest.size,
    completionRate: totalUsers ? Math.round(latest.size / totalUsers * 100) : 0,
    averageScore: average(values.map((row) => finite(row.overall_score)).filter((value): value is number => value != null)),
    averageSeo: average(values.map((row) => finite(row.seo_score)).filter((value): value is number => value != null)),
    averageAccessibility: average(values.map((row) => finite(row.accessibility_score)).filter((value): value is number => value != null)),
    averageVerifiedProjects: average(values.map((row) => { const verification = record(record(row.analysis_json).verification); return array(verification.verifiedProjects).filter((item) => array(record(item).sources).length > 1).length; })),
    commonIssues: groups(issues),
    commonRecommendations: groups(recommendations),
    trend: trend(rows),
  };
}

function trend(rows: PortfolioAnalyticsRow[]): PortfolioAnalyticsPoint[] {
  const days = new Map<string, { scores: number[]; seo: number[]; accessibility: number[] }>();
  for (let offset = 13; offset >= 0; offset -= 1) { const date = new Date(); date.setUTCDate(date.getUTCDate() - offset); days.set(date.toISOString().slice(0, 10), { scores: [], seo: [], accessibility: [] }); }
  for (const row of rows) {
    const bucket = days.get(String(row.created_at ?? "").slice(0, 10));
    if (!bucket) continue;
    push(bucket.scores, row.overall_score); push(bucket.seo, row.seo_score); push(bucket.accessibility, row.accessibility_score);
  }
  return [...days].map(([date, values]) => ({ date, averageScore: average(values.scores), averageSeo: average(values.seo), averageAccessibility: average(values.accessibility), analyses: values.scores.length }));
}

function groups(values: Map<string, number>): PortfolioAnalyticsGroup[] { return [...values].map(([label, count]) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 8); }
function increment(values: Map<string, number>, label: string): void { values.set(label, (values.get(label) ?? 0) + 1); }
function push(values: number[], value: unknown): void { const parsed = finite(value); if (parsed != null) values.push(parsed); }
function finite(value: unknown): number | null { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : 0; }
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
