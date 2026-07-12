import "server-only";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type AdminApplicationAnalytics = {
  ready: boolean;
  total: number;
  users: number;
  active: number;
  interviews: number;
  offers: number;
  accepted: number;
  rejected: number;
  interviewRate: number;
  offerRate: number;
  averageMatchScore: number;
  averageResumeScore: number;
  topCompanies: Array<{ id: string; label: string; count: number }>;
  topRoles: Array<{ id: string; label: string; count: number }>;
  topVariants: Array<{ id: string; label: string; count: number }>;
};

type Row = { user_id: string; company: string; role_title: string; status: string; stage_key: string | null; match_score: number | null; resume_variant_id: string | null; intelligence: Record<string, unknown> | null };

export function summarizeAdminApplications(rows: Row[], variantNames: Map<string, string> = new Map()): AdminApplicationAnalytics {
  const stage = (row: Row) => row.stage_key || row.status;
  const applied = rows.filter((row) => !["saved", "wishlist", "preparing", "resume_tailored"].includes(stage(row)));
  const interviews = rows.filter((row) => /interview|assessment|recruiter_call/.test(stage(row))).length;
  const offers = rows.filter((row) => ["offer", "accepted"].includes(stage(row))).length;
  const scores = rows.map((row) => row.match_score).filter((value): value is number => value != null);
  const resumeScores = rows.map((row) => {
    const scores = row.intelligence?.scores;
    if (!Array.isArray(scores)) return null;
    const resume = scores.find((item) => item && typeof item === "object" && (item as Record<string, unknown>).id === "resume_match") as Record<string, unknown> | undefined;
    return Number.isFinite(Number(resume?.score)) ? Number(resume?.score) : null;
  }).filter((value): value is number => value != null);
  const count = (values: string[]) => { const map = new Map<string, { id: string; label: string; count: number }>(); for (const label of values) { const id = label.toLowerCase().trim(); if (!id) continue; const item = map.get(id) ?? { id, label: label.trim(), count: 0 }; item.count += 1; map.set(id, item); } return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 8); };
  return {
    ready: true, total: rows.length, users: new Set(rows.map((row) => row.user_id)).size,
    active: rows.filter((row) => !["accepted", "rejected", "archived"].includes(stage(row))).length,
    interviews, offers, accepted: rows.filter((row) => stage(row) === "accepted").length, rejected: rows.filter((row) => stage(row) === "rejected").length,
    interviewRate: ratio(interviews, applied.length), offerRate: ratio(offers, applied.length), averageMatchScore: average(scores), averageResumeScore: average(resumeScores),
    topCompanies: count(rows.map((row) => row.company)), topRoles: count(rows.map((row) => row.role_title)),
    topVariants: count(rows.filter((row) => row.resume_variant_id).map((row) => variantNames.get(row.resume_variant_id!) ?? "Resume variant")),
  };
}

export async function getAdminApplicationAnalytics(): Promise<AdminApplicationAnalytics> {
  const empty = summarizeAdminApplications([]); empty.ready = false;
  const supabase = getSupabaseAdmin(); if (!supabase) return empty;
  const [applications, variants] = await Promise.all([
    supabase.from("applications").select("user_id, company, role_title, status, stage_key, match_score, resume_variant_id, intelligence").is("deleted_at", null).limit(10_000),
    supabase.from("resume_variants").select("id, name").limit(10_000),
  ]);
  if (applications.error) { if (!isMissingSchemaError(applications.error)) console.error("[admin-application-analytics] read failed", { code: applications.error.code ?? "unknown" }); return empty; }
  const names = new Map((variants.data ?? []).map((row) => [String(row.id), String(row.name)]));
  return summarizeAdminApplications((applications.data ?? []) as Row[], names);
}

function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
function ratio(value: number, total: number): number { return total ? Math.round(value / total * 100) : 0; }
