import "server-only";

import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export type AdminInterviewAnalytics = {
  ready: boolean;
  sessions: number;
  completed: number;
  users: number;
  averageScore: number;
  averageAnswerScore: number;
  completionRate: number;
  topTypes: Array<{ label: string; count: number }>;
  weakTopics: Array<{ label: string; score: number; attempts: number }>;
};

export async function getAdminInterviewAnalytics(): Promise<AdminInterviewAnalytics> {
  const empty: AdminInterviewAnalytics = { ready: false, sessions: 0, completed: 0, users: 0, averageScore: 0, averageAnswerScore: 0, completionRate: 0, topTypes: [], weakTopics: [] };
  const supabase = getSupabaseAdmin();
  if (!supabase) return empty;
  const [sessions, attempts] = await Promise.all([
    supabase.from("resume_interview_sessions").select("user_id, status, interview_type, final_report").limit(10_000),
    supabase.from("interview_answer_attempts").select("topic, score").limit(25_000),
  ]);
  const error = sessions.error ?? attempts.error;
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[admin-interview-analytics] read failed", { code: error.code ?? "unknown" });
    return empty;
  }
  const rows = sessions.data ?? [];
  const completed = rows.filter((row) => row.status === "completed");
  const readinessScores = completed.map((row) => number((row.final_report as Record<string, unknown> | null)?.readinessScore)).filter((value): value is number => value != null);
  const answerScores = (attempts.data ?? []).map((row) => number(row.score)).filter((value): value is number => value != null);
  const typeCounts = count(rows.map((row) => String(row.interview_type || "resume")));
  const topics = new Map<string, number[]>();
  for (const row of attempts.data ?? []) { const topic = String(row.topic || "").trim(); const score = number(row.score); if (topic && score != null) topics.set(topic, [...(topics.get(topic) ?? []), score]); }
  return {
    ready: true,
    sessions: rows.length,
    completed: completed.length,
    users: new Set(rows.map((row) => String(row.user_id))).size,
    averageScore: average(readinessScores),
    averageAnswerScore: average(answerScores),
    completionRate: rows.length ? Math.round(completed.length / rows.length * 100) : 0,
    topTypes: typeCounts.slice(0, 6),
    weakTopics: [...topics].map(([label, values]) => ({ label, score: average(values), attempts: values.length })).sort((left, right) => left.score - right.score || right.attempts - left.attempts).slice(0, 8),
  };
}

function number(value: unknown): number | null { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
function count(values: string[]): Array<{ label: string; count: number }> { const grouped = new Map<string, number>(); for (const value of values) grouped.set(value, (grouped.get(value) ?? 0) + 1); return [...grouped].map(([label, value]) => ({ label, count: value })).sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)); }
