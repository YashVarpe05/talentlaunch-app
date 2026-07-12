import "server-only";

import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export type AdminCareerMemoryAnalytics = {
  ready: boolean;
  users: number;
  snapshots: number;
  graphNodes: number;
  graphEdges: number;
  averageGraphHealth: number;
  aiContextUsers: number;
  activeGoals: number;
};

export async function getAdminCareerMemoryAnalytics(): Promise<AdminCareerMemoryAnalytics> {
  const empty = { ready: false, users: 0, snapshots: 0, graphNodes: 0, graphEdges: 0, averageGraphHealth: 0, aiContextUsers: 0, activeGoals: 0 };
  const supabase = getSupabaseAdmin();
  if (!supabase) return empty;
  const [snapshots, nodes, edges, contexts, goals] = await Promise.all([
    supabase.from("career_memory_snapshots").select("user_id, graph_health").limit(10_000),
    supabase.from("career_graph_nodes").select("id", { count: "exact", head: true }),
    supabase.from("career_graph_edges").select("id", { count: "exact", head: true }),
    supabase.from("career_ai_contexts").select("user_id").limit(10_000),
    supabase.from("career_goal_versions").select("goal_json").eq("is_current", true).limit(10_000),
  ]);
  const error = snapshots.error ?? nodes.error ?? edges.error ?? contexts.error ?? goals.error;
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[admin-career-memory] analytics failed", { code: error.code ?? "unknown" });
    return empty;
  }
  const rows = snapshots.data ?? [];
  const users = new Set(rows.map((row) => String(row.user_id))).size;
  const averageGraphHealth = rows.length ? Math.round(rows.reduce((sum, row) => sum + Number(row.graph_health || 0), 0) / rows.length) : 0;
  const activeGoals = (goals.data ?? []).filter((row) => row.goal_json && typeof row.goal_json === "object" && !Array.isArray(row.goal_json) && (row.goal_json as Record<string, unknown>).status === "active").length;
  return { ready: true, users, snapshots: rows.length, graphNodes: nodes.count ?? 0, graphEdges: edges.count ?? 0, averageGraphHealth, aiContextUsers: new Set((contexts.data ?? []).map((row) => String(row.user_id))).size, activeGoals };
}
