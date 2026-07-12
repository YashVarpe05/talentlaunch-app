import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type LinkedInAnalyticsGroup = { id: string; label: string; count: number };
export type LinkedInAnalyticsPoint = { date: string; averageSeoScore: number; audits: number };
export type AdminLinkedInAnalytics = {
  ready: boolean;
  totalAudits: number;
  usersAnalyzed: number;
  connectionRate: number;
  averageCompletion: number;
  averageBranding: number;
  averageSeo: number;
  commonMissingSections: LinkedInAnalyticsGroup[];
  commonBrandingIssues: LinkedInAnalyticsGroup[];
  seoTrend: LinkedInAnalyticsPoint[];
};

export type LinkedInAnalyticsRow = {
  user_id: unknown;
  branding_score: unknown;
  seo_score: unknown;
  completeness_score: unknown;
  intelligence: unknown;
  created_at: unknown;
};

const EMPTY: AdminLinkedInAnalytics = {
  ready: false,
  totalAudits: 0,
  usersAnalyzed: 0,
  connectionRate: 0,
  averageCompletion: 0,
  averageBranding: 0,
  averageSeo: 0,
  commonMissingSections: [],
  commonBrandingIssues: [],
  seoTrend: [],
};

export async function getAdminLinkedInAnalytics(): Promise<AdminLinkedInAnalytics> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return EMPTY;
  const [allUsers, connectedUsers, audits] = await Promise.all([
    supabase.from("app_users").select("id", { count: "exact", head: true }),
    supabase.from("app_users").select("id", { count: "exact", head: true }).not("linkedin_url", "is", null),
    supabase
      .from("linkedin_audits")
      .select("user_id, branding_score, seo_score, completeness_score, intelligence, created_at")
      .order("created_at", { ascending: true })
      .limit(5000),
  ]);
  if (audits.error) {
    if (!isMissingSchemaError(audits.error)) console.error("[admin-linkedin-analytics] audit read failed", { code: audits.error.code ?? "unknown" });
    return EMPTY;
  }
  return buildAdminLinkedInAnalytics(
    (audits.data ?? []) as LinkedInAnalyticsRow[],
    allUsers.count ?? 0,
    connectedUsers.count ?? 0,
  );
}

export function buildAdminLinkedInAnalytics(rows: LinkedInAnalyticsRow[], totalUsers: number, connectedUsers: number): AdminLinkedInAnalytics {
  const missingSections = new Map<string, number>();
  const brandingIssues = new Map<string, number>();
  const brandingScores: number[] = [];
  const seoScores: number[] = [];
  const completionScores: number[] = [];

  for (const row of rows) {
    pushFinite(brandingScores, row.branding_score);
    pushFinite(seoScores, row.seo_score);
    pushFinite(completionScores, row.completeness_score);
    const intelligence = record(row.intelligence);
    for (const section of array(intelligence.missingSections)) increment(missingSections, title(String(section ?? "")));
    for (const recommendation of array(intelligence.recommendations)) {
      const item = record(recommendation);
      if (item.priority === "high" || item.priority === "medium") increment(brandingIssues, String(item.title ?? "").trim());
    }
  }

  return {
    ready: true,
    totalAudits: rows.length,
    usersAnalyzed: new Set(rows.map((row) => String(row.user_id ?? "")).filter(Boolean)).size,
    connectionRate: totalUsers ? Math.round(connectedUsers / totalUsers * 100) : 0,
    averageCompletion: average(completionScores),
    averageBranding: average(brandingScores),
    averageSeo: average(seoScores),
    commonMissingSections: groups(missingSections),
    commonBrandingIssues: groups(brandingIssues),
    seoTrend: trend(rows),
  };
}

function trend(rows: LinkedInAnalyticsRow[]): LinkedInAnalyticsPoint[] {
  const days = new Map<string, number[]>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - offset);
    days.set(date.toISOString().slice(0, 10), []);
  }
  for (const row of rows) {
    const key = String(row.created_at ?? "").slice(0, 10);
    const score = finite(row.seo_score);
    if (score != null && days.has(key)) days.get(key)!.push(score);
  }
  return [...days.entries()].map(([date, values]) => ({ date, averageSeoScore: average(values), audits: values.length }));
}

function groups(values: Map<string, number>): LinkedInAnalyticsGroup[] {
  return [...values.entries()]
    .filter(([label]) => Boolean(label))
    .map(([label, count]) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
    .slice(0, 8);
}

function increment(values: Map<string, number>, label: string): void {
  if (label) values.set(label, (values.get(label) ?? 0) + 1);
}

function pushFinite(values: number[], value: unknown): void {
  const parsed = finite(value);
  if (parsed != null) values.push(parsed);
}

function finite(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function average(values: number[]): number {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : 0;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function title(value: string): string {
  return value.split("_").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}
