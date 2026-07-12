import "server-only";

import { decryptConfigSecret, encryptConfigSecret } from "./config-crypto";
import type { CareerGoal, CareerLearningRecord, CareerMemory, CareerRecommendationMemory } from "./career-memory";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type CareerMemorySettings = {
  memoryEnabled: boolean;
  aiContextEnabled: boolean;
  includeApplications: boolean;
  includeInterviews: boolean;
  includeLearning: boolean;
  updatedAt: string | null;
};

export type CareerMemoryVersion = {
  id: string;
  versionNumber: number;
  graphHealth: number;
  careerGrowth: number;
  generatedAt: string;
};

export type CareerMemoryState = {
  snapshotId: string;
  versionNumber: number;
  memory: CareerMemory;
  versions: CareerMemoryVersion[];
  settings: CareerMemorySettings;
};

type SnapshotRow = {
  id: string;
  version_number: number;
  source_fingerprint: string;
  memory_json: CareerMemory;
  graph_health: number;
  career_growth: number;
  generated_at: string;
};

const DEFAULT_SETTINGS: CareerMemorySettings = {
  memoryEnabled: true,
  aiContextEnabled: true,
  includeApplications: true,
  includeInterviews: true,
  includeLearning: true,
  updatedAt: null,
};

export class CareerMemoryRepositoryError extends Error {
  constructor(public readonly code: "DEPENDENCY_UNAVAILABLE" | "NOT_FOUND", message: string, public readonly status: number) {
    super(message);
    this.name = "CareerMemoryRepositoryError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new CareerMemoryRepositoryError("DEPENDENCY_UNAVAILABLE", "Career Memory storage is unavailable.", 503);
  return supabase;
}

function dependencyError(error: { code?: string; message?: string } | null): CareerMemoryRepositoryError {
  return new CareerMemoryRepositoryError(
    "DEPENDENCY_UNAVAILABLE",
    isMissingSchemaError(error) ? "Apply the Career Memory migration." : "Career Memory storage could not complete the request.",
    503,
  );
}

export async function getCareerMemorySettings(userId: string): Promise<CareerMemorySettings> {
  const { data, error } = await client()
    .from("career_memory_settings")
    .select("memory_enabled, ai_context_enabled, include_applications, include_interviews, include_learning, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw dependencyError(error);
  if (!data) return DEFAULT_SETTINGS;
  return {
    memoryEnabled: Boolean(data.memory_enabled),
    aiContextEnabled: Boolean(data.ai_context_enabled),
    includeApplications: Boolean(data.include_applications),
    includeInterviews: Boolean(data.include_interviews),
    includeLearning: Boolean(data.include_learning),
    updatedAt: data.updated_at ? String(data.updated_at) : null,
  };
}

export async function updateCareerMemorySettings(userId: string, patch: Partial<Omit<CareerMemorySettings, "updatedAt">>): Promise<CareerMemorySettings> {
  const current = await getCareerMemorySettings(userId);
  const next = { ...current, ...patch };
  const now = new Date().toISOString();
  const supabase = client();
  const { error } = await supabase.from("career_memory_settings").upsert({
    user_id: userId,
    memory_enabled: next.memoryEnabled,
    ai_context_enabled: next.aiContextEnabled,
    include_applications: next.includeApplications,
    include_interviews: next.includeInterviews,
    include_learning: next.includeLearning,
    updated_at: now,
  });
  if (error) throw dependencyError(error);
  await supabase.from("career_memory_audit_log").insert({ user_id: userId, actor_user_id: userId, action: "settings.updated", details: patch });
  return { ...next, updatedAt: now };
}

export async function getLatestCareerMemorySnapshot(userId: string): Promise<SnapshotRow | null> {
  const { data, error } = await client()
    .from("career_memory_snapshots")
    .select("id, version_number, source_fingerprint, memory_json, graph_health, career_growth, generated_at")
    .eq("user_id", userId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dependencyError(error);
  return data as SnapshotRow | null;
}

export async function saveCareerMemory(userId: string, memory: CareerMemory): Promise<{ id: string; versionNumber: number; created: boolean }> {
  const encryptedContext = encryptConfigSecret(memory.aiContext.text);
  const persistedMemory: CareerMemory = {
    ...memory,
    aiContext: { ...memory.aiContext, sections: {}, text: "" },
  };
  const { data, error } = await client().rpc("save_career_memory", {
    p_user_id: userId,
    p_profile_version_id: memory.profileVersionId,
    p_schema_version: memory.schemaVersion,
    p_engine_version: memory.engineVersion,
    p_source_fingerprint: memory.sourceFingerprint,
    p_memory_json: persistedMemory,
    p_nodes: memory.graph.nodes,
    p_edges: memory.graph.edges,
    p_timeline: memory.timeline,
    p_encrypted_context: encryptedContext,
    p_context_fingerprint: memory.aiContext.fingerprint,
    p_context_token_estimate: memory.aiContext.tokenEstimate,
    p_graph_health: memory.summary.graphHealth,
    p_career_growth: memory.summary.careerGrowth,
    p_generated_at: memory.generatedAt,
  });
  if (error) throw dependencyError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.snapshot_id) throw new CareerMemoryRepositoryError("DEPENDENCY_UNAVAILABLE", "Career Memory did not return a saved snapshot.", 503);
  return { id: String(row.snapshot_id), versionNumber: Number(row.version_number), created: Boolean(row.was_created) };
}

export async function getCareerMemoryStateBySnapshot(userId: string, snapshot: SnapshotRow): Promise<CareerMemoryState> {
  const [versions, settings] = await Promise.all([
    client().from("career_memory_snapshots").select("id, version_number, graph_health, career_growth, generated_at").eq("user_id", userId).order("version_number", { ascending: false }).limit(30),
    getCareerMemorySettings(userId),
  ]);
  if (versions.error) throw dependencyError(versions.error);
  return {
    snapshotId: snapshot.id,
    versionNumber: snapshot.version_number,
    memory: snapshot.memory_json,
    versions: (versions.data ?? []).map((item) => ({ id: String(item.id), versionNumber: Number(item.version_number), graphHealth: Number(item.graph_health), careerGrowth: Number(item.career_growth), generatedAt: String(item.generated_at) })),
    settings,
  };
}

export async function listCareerGoals(userId: string): Promise<CareerGoal[]> {
  const { data, error } = await client().from("career_goal_versions").select("goal_id, version_number, goal_json, created_at").eq("user_id", userId).eq("is_current", true).order("created_at", { ascending: false }).limit(50);
  if (error) throw dependencyError(error);
  return (data ?? []).map((row) => ({ ...(row.goal_json as CareerGoal), id: String(row.goal_id), version: Number(row.version_number), createdAt: String(row.created_at) }));
}

export async function saveCareerGoal(userId: string, goalId: string | null, goal: Omit<CareerGoal, "id" | "version" | "createdAt">): Promise<{ id: string; version: number }> {
  const { data, error } = await client().rpc("save_career_goal_version", { p_user_id: userId, p_goal_id: goalId, p_goal_json: goal });
  if (error) throw dependencyError(error);
  const row = Array.isArray(data) ? data[0] : data;
  return { id: String(row.goal_id), version: Number(row.version_number) };
}

export async function listCareerLearning(userId: string): Promise<CareerLearningRecord[]> {
  const { data, error } = await client().from("career_learning_versions").select("learning_id, learning_json, created_at").eq("user_id", userId).eq("is_current", true).order("created_at", { ascending: false }).limit(100);
  if (error) throw dependencyError(error);
  return (data ?? []).map((row) => ({ ...(row.learning_json as CareerLearningRecord), id: String(row.learning_id), occurredAt: String((row.learning_json as CareerLearningRecord).occurredAt || row.created_at) }));
}

export async function saveCareerLearning(userId: string, learningId: string | null, learning: Omit<CareerLearningRecord, "id">): Promise<{ id: string; version: number }> {
  const { data, error } = await client().rpc("save_career_learning_version", { p_user_id: userId, p_learning_id: learningId, p_learning_json: learning });
  if (error) throw dependencyError(error);
  const row = Array.isArray(data) ? data[0] : data;
  return { id: String(row.learning_id), version: Number(row.version_number) };
}

export async function listCareerRecommendations(userId: string): Promise<CareerRecommendationMemory[]> {
  const { data, error } = await client().from("career_recommendation_memory").select("source_type, source_key, status, effectiveness, last_decision_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(500);
  if (error) throw dependencyError(error);
  return (data ?? []).map((row) => ({ sourceType: String(row.source_type), sourceKey: String(row.source_key), status: row.status as CareerRecommendationMemory["status"], effectiveness: row.effectiveness == null ? null : Number(row.effectiveness), lastDecisionAt: row.last_decision_at ? String(row.last_decision_at) : null }));
}

export async function seedCareerRecommendations(userId: string, values: CareerRecommendationMemory[]): Promise<void> {
  if (!values.length) return;
  const { error } = await client().from("career_recommendation_memory").upsert(values.map((item) => ({
    user_id: userId,
    source_type: item.sourceType,
    source_key: item.sourceKey,
    status: item.status,
    effectiveness: item.effectiveness,
    last_decision_at: item.lastDecisionAt,
  })), { onConflict: "user_id,source_type,source_key", ignoreDuplicates: true });
  if (error) throw dependencyError(error);
}

export async function reviewCareerRecommendation(input: { userId: string; sourceType: string; sourceKey: string; status: CareerRecommendationMemory["status"]; effectiveness: number | null; reason: string | null }): Promise<void> {
  const { error } = await client().rpc("review_career_recommendation", {
    p_user_id: input.userId,
    p_source_type: input.sourceType,
    p_source_key: input.sourceKey,
    p_status: input.status,
    p_effectiveness: input.effectiveness,
    p_reason: input.reason,
  });
  if (error) throw dependencyError(error);
}

export async function getCareerAiContext(userId: string): Promise<{ text: string; fingerprint: string; tokenEstimate: number } | null> {
  const settings = await getCareerMemorySettings(userId);
  if (!settings.memoryEnabled || !settings.aiContextEnabled) return null;
  const { data, error } = await client().from("career_ai_contexts").select("context_fingerprint, encrypted_context, token_estimate, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw dependencyError(error);
  if (!data) return null;
  return { text: decryptConfigSecret(String(data.encrypted_context)), fingerprint: String(data.context_fingerprint), tokenEstimate: Number(data.token_estimate) };
}

export async function exportCareerMemory(userId: string): Promise<Record<string, unknown>> {
  const supabase = client();
  const [snapshots, goals, learning, recommendations, recommendationEvents, settings, audit] = await Promise.all([
    supabase.from("career_memory_snapshots").select("version_number, schema_version, engine_version, source_fingerprint, memory_json, graph_health, career_growth, generated_at, created_at").eq("user_id", userId).order("version_number"),
    supabase.from("career_goal_versions").select("goal_id, version_number, goal_json, is_current, created_at").eq("user_id", userId).order("created_at"),
    supabase.from("career_learning_versions").select("learning_id, version_number, learning_json, is_current, created_at").eq("user_id", userId).order("created_at"),
    supabase.from("career_recommendation_memory").select("source_type, source_key, status, effectiveness, last_decision_at, created_at, updated_at").eq("user_id", userId),
    supabase.from("career_recommendation_events").select("recommendation_id, previous_status, new_status, effectiveness, reason, created_at").eq("user_id", userId).order("created_at"),
    supabase.from("career_memory_settings").select("memory_enabled, ai_context_enabled, include_applications, include_interviews, include_learning, updated_at").eq("user_id", userId).maybeSingle(),
    supabase.from("career_memory_audit_log").select("action, details, created_at").eq("user_id", userId).order("created_at"),
  ]);
  const error = snapshots.error ?? goals.error ?? learning.error ?? recommendations.error ?? recommendationEvents.error ?? settings.error ?? audit.error;
  if (error) throw dependencyError(error);
  await supabase.from("career_memory_audit_log").insert({ user_id: userId, actor_user_id: userId, action: "memory.exported", details: { format: "json" } });
  return { schemaVersion: "1.0", exportedAt: new Date().toISOString(), snapshots: snapshots.data ?? [], goals: goals.data ?? [], learning: learning.data ?? [], recommendations: recommendations.data ?? [], recommendationEvents: recommendationEvents.data ?? [], settings: settings.data ?? null, audit: audit.data ?? [] };
}

export async function deleteCareerMemory(userId: string): Promise<number> {
  const { data, error } = await client().rpc("delete_career_memory", { p_user_id: userId });
  if (error) throw dependencyError(error);
  return Number(data ?? 0);
}
