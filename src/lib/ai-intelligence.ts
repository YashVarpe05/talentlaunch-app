import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { recordAdminAudit } from "./admin-config";
import { AI_PROMPTS, clearAiPromptRegistryCache, promptContentHash, resolveRegisteredPrompt, syncAiPromptRegistry, type AiPromptId } from "./ai-prompt-registry";
import { encryptConfigSecret } from "./config-crypto";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { sanitizeTelemetry } from "./telemetry-privacy";

export const AI_FEEDBACK_OUTCOMES = ["accepted", "rejected", "edited", "ignored", "corrected"] as const;
export type AiFeedbackOutcome = (typeof AI_FEEDBACK_OUTCOMES)[number];
export type AiIntelligenceWindow = "24h" | "7d" | "30d" | "90d";
type MutationResult = { ok: true } | { ok: false; error: string };

type MetricRow = {
  key: string;
  attempts: number;
  successes: number;
  failures: number;
  retries: number;
  fallbacks: number;
  promptErrors: number;
  tokens: number;
  cost: number;
  latencyMs: number | null;
  qualityScore: number | null;
  schemaComplianceRate: number | null;
  acceptanceRate: number | null;
};

export type AiPromptAdminView = MetricRow & {
  promptId: AiPromptId;
  module: string;
  owner: string;
  purpose: string;
  expectedOutputSchema: string;
  safetyConstraints: string[];
  evaluationMetrics: string[];
  activeVersion: number;
  deprecated: boolean;
  versions: { id: string; version: number; changeNote: string | null; authorUserId: string | null; createdAt: string; active: boolean; performanceBefore: Record<string, unknown>; performanceAfter: MetricRow }[];
};

export type AiExperimentAdminView = {
  id: string;
  promptId: string;
  name: string;
  controlVersion: number;
  challengerVersion: number;
  challengerAllocation: number;
  status: string;
  control: MetricRow;
  challenger: MetricRow;
  createdAt: string;
};

export type AiAlertView = { id: string; alertType: string; severity: string; status: string; message: string; promptId: string | null; providerSlug: string | null; occurrences: number; lastSeenAt: string };
export type AiRecommendationView = { id: string; category: string; priority: string; status: string; title: string; rationale: string; expectedImpact: string; promptId: string | null; providerSlug: string | null; createdAt: string };

export type AiIntelligenceDashboard = {
  ready: boolean;
  error: string | null;
  window: AiIntelligenceWindow;
  prompts: AiPromptAdminView[];
  models: MetricRow[];
  agents: MetricRow[];
  experiments: AiExperimentAdminView[];
  alerts: AiAlertView[];
  recommendations: AiRecommendationView[];
  feedback: { total: number; accepted: number; rejected: number; edited: number; ignored: number; corrected: number; acceptanceRate: number | null };
};

type RawLog = Record<string, unknown>;
type RawFeedback = Record<string, unknown>;
type RawQuality = Record<string, unknown>;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function windowStart(window: AiIntelligenceWindow): string {
  const days = window === "90d" ? 90 : window === "30d" ? 30 : window === "7d" ? 7 : 1;
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function normalizedWindow(value: unknown): AiIntelligenceWindow {
  return value === "7d" || value === "30d" || value === "90d" ? value : "24h";
}

function average(values: number[]): number | null {
  return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100 : null;
}

function feedbackQuality(outcome: AiFeedbackOutcome): number | null {
  if (outcome === "accepted") return 100;
  if (outcome === "edited") return 70;
  if (outcome === "corrected") return 50;
  if (outcome === "rejected") return 0;
  return null;
}

function aggregateMetric(key: string, logs: RawLog[], quality: RawQuality[], feedback: RawFeedback[]): MetricRow {
  const latencies = logs.map((row) => Number(row.latency_ms)).filter(Number.isFinite);
  const qualityScores = quality.map((row) => Number(row.quality_score)).filter(Number.isFinite);
  const schemaRows = quality.filter((row) => row.schema_compliant !== null && row.schema_compliant !== undefined);
  const decisions = feedback.filter((row) => row.outcome !== "ignored");
  const accepted = decisions.filter((row) => row.outcome === "accepted" || row.outcome === "edited").length;
  return {
    key,
    attempts: logs.length,
    successes: logs.filter((row) => row.status === "success").length,
    failures: logs.filter((row) => row.status === "failed").length,
    retries: logs.reduce((sum, row) => sum + (Number(row.retry_count) || 0), 0),
    fallbacks: logs.filter((row) => Boolean(row.fallback_from)).length,
    promptErrors: logs.filter((row) => row.error_code === "invalid_response").length,
    tokens: logs.reduce((sum, row) => sum + (Number(row.tokens_in) || 0) + (Number(row.tokens_out) || 0), 0),
    cost: logs.reduce((sum, row) => sum + (Number(row.estimated_cost) || 0), 0),
    latencyMs: average(latencies),
    qualityScore: average(qualityScores),
    schemaComplianceRate: schemaRows.length ? Math.round(schemaRows.filter((row) => row.schema_compliant === true).length / schemaRows.length * 10_000) / 100 : null,
    acceptanceRate: decisions.length ? Math.round(accepted / decisions.length * 10_000) / 100 : null,
  };
}

function group<T extends Record<string, unknown>>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
}

export function aggregateAiIntelligence(input: { logs: RawLog[]; quality: RawQuality[]; feedback: RawFeedback[] }) {
  const promptLogs = group(input.logs.filter((row) => row.prompt_id), (row) => String(row.prompt_id));
  const promptQuality = group(input.quality.filter((row) => row.prompt_id), (row) => String(row.prompt_id));
  const promptFeedback = group(input.feedback.filter((row) => row.prompt_id), (row) => String(row.prompt_id));
  const metricKey = (row: Record<string, unknown>, field: "agent" | "model_name") => field === "model_name" ? `${String(row.provider_slug ?? "unknown")}:${String(row.model_name ?? "unknown")}` : String(row[field] ?? "unknown");
  const metricGroups = (field: "agent" | "model_name") => [...group(input.logs, (row) => metricKey(row, field))]
    .map(([key, logs]) => aggregateMetric(key, logs, input.quality.filter((row) => metricKey(row, field) === key), []))
    .sort((left, right) => right.attempts - left.attempts);
  const promptMetrics = new Map(Object.keys(AI_PROMPTS).map((promptId) => [promptId, aggregateMetric(promptId, promptLogs.get(promptId) ?? [], promptQuality.get(promptId) ?? [], promptFeedback.get(promptId) ?? [])]));
  const counts = Object.fromEntries(AI_FEEDBACK_OUTCOMES.map((outcome) => [outcome, input.feedback.filter((row) => row.outcome === outcome).length])) as Record<AiFeedbackOutcome, number>;
  const decisions = counts.accepted + counts.rejected + counts.edited + counts.corrected;
  return {
    promptMetrics,
    models: metricGroups("model_name"),
    agents: metricGroups("agent"),
    feedback: { total: input.feedback.length, ...counts, acceptanceRate: decisions ? Math.round((counts.accepted + counts.edited) / decisions * 10_000) / 100 : null },
  };
}

type DerivedAlert = { fingerprint: string; alert_type: string; severity: string; provider_slug: string | null; prompt_id: string | null; agent: string | null; message: string; metrics: Record<string, number> };
type DerivedRecommendation = { fingerprint: string; category: string; priority: string; prompt_id: string | null; provider_slug: string | null; title: string; rationale: string; expected_impact: string; metrics: Record<string, number> };

function fingerprint(parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export function deriveAiOperations(input: { prompts: Map<string, MetricRow>; models: MetricRow[]; agents: MetricRow[] }): { alerts: DerivedAlert[]; recommendations: DerivedRecommendation[] } {
  const alerts: DerivedAlert[] = [];
  const recommendations: DerivedRecommendation[] = [];
  for (const [promptId, metric] of input.prompts) {
    if (metric.attempts >= 5 && metric.failures / metric.attempts >= 0.3) alerts.push({ fingerprint: fingerprint(["failure_rate", promptId]), alert_type: "failure_rate", severity: metric.failures / metric.attempts >= 0.5 ? "critical" : "warning", provider_slug: null, prompt_id: promptId, agent: null, message: `${promptId} failed ${Math.round(metric.failures / metric.attempts * 100)}% of attempts.`, metrics: { attempts: metric.attempts, failures: metric.failures } });
    if (metric.attempts >= 5 && metric.schemaComplianceRate !== null && metric.schemaComplianceRate < 90) alerts.push({ fingerprint: fingerprint(["schema_failure", promptId]), alert_type: "schema_failure", severity: metric.schemaComplianceRate < 70 ? "critical" : "warning", provider_slug: null, prompt_id: promptId, agent: null, message: `${promptId} schema compliance is ${metric.schemaComplianceRate}%.`, metrics: { complianceRate: metric.schemaComplianceRate } });
    if (metric.promptErrors >= 2) alerts.push({ fingerprint: fingerprint(["prompt_error", promptId]), alert_type: "prompt_error", severity: "warning", provider_slug: null, prompt_id: promptId, agent: null, message: `${promptId} returned ${metric.promptErrors} invalid structured responses.`, metrics: { promptErrors: metric.promptErrors, attempts: metric.attempts } });
    if (metric.attempts >= 5 && metric.tokens / metric.attempts > 8_000) recommendations.push({ fingerprint: fingerprint(["tokens", promptId]), category: "context_compression", priority: "high", prompt_id: promptId, provider_slug: null, title: `Reduce context for ${promptId}`, rationale: `Average token use is ${Math.round(metric.tokens / metric.attempts).toLocaleString()} per attempt.`, expected_impact: "Lower cost and latency without changing the user workflow.", metrics: { tokensPerAttempt: Math.round(metric.tokens / metric.attempts) } });
    if (metric.attempts >= 5 && metric.fallbacks / metric.attempts >= 0.2) recommendations.push({ fingerprint: fingerprint(["fallbacks", promptId]), category: "routing", priority: "high", prompt_id: promptId, provider_slug: null, title: `Review routing for ${promptId}`, rationale: `${Math.round(metric.fallbacks / metric.attempts * 100)}% of attempts used fallback routing.`, expected_impact: "Improve completion latency and reduce repeated provider work.", metrics: { fallbacks: metric.fallbacks, attempts: metric.attempts } });
  }
  for (const model of input.models) {
    if (model.attempts >= 5 && model.latencyMs !== null && model.latencyMs > 20_000) alerts.push({ fingerprint: fingerprint(["latency_spike", model.key]), alert_type: "latency_spike", severity: model.latencyMs > 45_000 ? "critical" : "warning", provider_slug: null, prompt_id: null, agent: null, message: `${model.key} average latency is ${Math.round(model.latencyMs).toLocaleString()} ms.`, metrics: { latencyMs: model.latencyMs } });
    if (model.attempts >= 5 && model.cost / model.attempts > 0.1) alerts.push({ fingerprint: fingerprint(["high_cost", model.key]), alert_type: "high_cost", severity: "warning", provider_slug: null, prompt_id: null, agent: null, message: `${model.key} average cost is $${(model.cost / model.attempts).toFixed(4)} per attempt.`, metrics: { cost: model.cost, attempts: model.attempts } });
    if (model.attempts >= 5 && model.failures / model.attempts >= 0.5) alerts.push({ fingerprint: fingerprint(["provider_outage", model.key]), alert_type: "provider_outage", severity: "critical", provider_slug: model.key.split(":", 1)[0] ?? null, prompt_id: null, agent: null, message: `${model.key} failed ${Math.round(model.failures / model.attempts * 100)}% of attempts.`, metrics: { failures: model.failures, attempts: model.attempts } });
    if (model.attempts >= 5 && model.retries / model.attempts >= 0.3) alerts.push({ fingerprint: fingerprint(["excessive_retries", model.key]), alert_type: "excessive_retries", severity: "warning", provider_slug: model.key.split(":", 1)[0] ?? null, prompt_id: null, agent: null, message: `${model.key} averages ${(model.retries / model.attempts).toFixed(1)} retries per attempt.`, metrics: { retries: model.retries, attempts: model.attempts } });
  }
  return { alerts, recommendations };
}

export async function recordAiFeedback(input: { userId: string; feature: unknown; promptId?: unknown; requestId?: unknown; suggestionId?: unknown; outcome: unknown; reasonCode?: unknown; correctedValue?: unknown; editDistance?: unknown; metadata?: unknown; idempotencyScope?: unknown }): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  await syncAiPromptRegistry();
  const feature = clean(input.feature, 100);
  let promptId = clean(input.promptId, 100);
  const requestId = clean(input.requestId, 64);
  const suggestionId = clean(input.suggestionId, 160);
  const reasonCode = clean(input.reasonCode, 80).toLowerCase().replace(/[^a-z0-9_:-]/g, "_");
  const outcome = AI_FEEDBACK_OUTCOMES.includes(input.outcome as AiFeedbackOutcome) ? input.outcome as AiFeedbackOutcome : null;
  if (!feature || !outcome || (promptId && !(promptId in AI_PROMPTS)) || (requestId && !/^[0-9a-f-]{36}$/i.test(requestId))) throw new Error("Invalid AI feedback input.");
  let promptVersion: number | null = null;
  let experimentId: string | null = null;
  let promptVariant: string | null = null;
  if (requestId) {
    const linked = await supabase.from("ai_request_logs").select("prompt_id, prompt_version, prompt_experiment_id, prompt_variant").eq("request_id", requestId).eq("user_id", input.userId).order("attempt_number", { ascending: false }).limit(1).maybeSingle();
    if (linked.error && isMissingSchemaError(linked.error)) return false;
    if (linked.error || !linked.data) throw new Error("AI request not found.");
    if (promptId && linked.data.prompt_id && linked.data.prompt_id !== promptId) throw new Error("AI request prompt does not match feedback.");
    promptId ||= linked.data.prompt_id ? String(linked.data.prompt_id) : "";
    promptVersion = linked.data.prompt_version == null ? null : Number(linked.data.prompt_version);
    experimentId = linked.data.prompt_experiment_id ? String(linked.data.prompt_experiment_id) : null;
    promptVariant = linked.data.prompt_variant ? String(linked.data.prompt_variant) : null;
  } else if (promptId) {
    const selection = await resolveRegisteredPrompt(promptId as AiPromptId, input.userId);
    promptVersion = selection.version;
    experimentId = selection.experimentId;
    promptVariant = selection.variant;
  }
  if (promptId && !(promptId in AI_PROMPTS)) throw new Error("AI request prompt is not registered.");
  const corrected = clean(input.correctedValue, 8_000);
  const editDistance = Number(input.editDistance);
  const metadata = record(sanitizeTelemetry(input.metadata));
  const idempotencyScope = clean(input.idempotencyScope, 160);
  const idempotencyKey = fingerprint(idempotencyScope
    ? [input.userId, feature, promptId, "scope", idempotencyScope]
    : [input.userId, feature, promptId, requestId, suggestionId, outcome]);
  const { error } = await supabase.from("ai_feedback_events").insert({
    idempotency_key: idempotencyKey,
    user_id: input.userId,
    request_id: requestId || null,
    feature,
    prompt_id: promptId || null,
    prompt_version: promptVersion,
    experiment_id: experimentId,
    prompt_variant: promptVariant,
    suggestion_id: suggestionId || null,
    outcome,
    reason_code: reasonCode || null,
    corrected_value_encrypted: corrected ? encryptConfigSecret(corrected) : null,
    edit_distance: Number.isInteger(editDistance) && editDistance >= 0 ? editDistance : null,
    metadata,
  });
  if (error?.code === "23505") return true;
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[ai-intelligence] feedback insert failed", { code: error.code ?? "unknown" });
    return false;
  }
  const score = feedbackQuality(outcome);
  await supabase.from("ai_quality_evaluations").insert({
    request_id: requestId || randomUUID(),
    prompt_id: promptId || null,
    prompt_version: promptVersion,
    experiment_id: experimentId,
    prompt_variant: promptVariant,
    evaluation_source: "user_feedback",
    quality_score: score,
    metrics: { outcome, feature },
  });
  return true;
}

async function promptPerformance(promptId: string): Promise<Record<string, unknown>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return {};
  const { data } = await supabase.from("ai_request_logs").select("status, latency_ms, tokens_in, tokens_out, estimated_cost").eq("prompt_id", promptId).gte("created_at", windowStart("30d")).limit(2_000);
  return aggregateMetric(promptId, data ?? [], [], []);
}

export async function savePromptVersion(adminUserId: string, input: { promptId: unknown; systemTask: unknown; changeNote?: unknown }): Promise<MutationResult> {
  const promptId = clean(input.promptId, 100) as AiPromptId;
  const systemTask = typeof input.systemTask === "string" ? input.systemTask.trim() : "";
  const changeNote = clean(input.changeNote, 1_000);
  if (!(promptId in AI_PROMPTS) || systemTask.length < 10 || systemTask.length > 12_000) return { ok: false, error: "Choose a registered prompt and enter 10-12,000 characters." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "AI prompt storage is unavailable." };
  await syncAiPromptRegistry();
  const latest = await supabase.from("ai_prompt_versions").select("version").eq("prompt_id", promptId).order("version", { ascending: false }).limit(1).maybeSingle();
  if (latest.error) return { ok: false, error: isMissingSchemaError(latest.error) ? "Apply the AI intelligence migration first." : "Prompt history could not be loaded." };
  const version = (Number(latest.data?.version) || 0) + 1;
  const { error } = await supabase.from("ai_prompt_versions").insert({ prompt_id: promptId, version, system_task: systemTask, content_hash: promptContentHash(systemTask), change_note: changeNote || null, author_user_id: adminUserId, performance_before: await promptPerformance(promptId), status: "published" });
  if (error) return { ok: false, error: error.code === "23505" ? "This prompt content already exists." : "Prompt version could not be saved." };
  await Promise.all([
    supabase.from("ai_prompt_audit_log").insert({ prompt_id: promptId, actor_user_id: adminUserId, action: "prompt.version_created", new_value: { version, contentHash: promptContentHash(systemTask), changeNote } }),
    recordAdminAudit(adminUserId, "ai_prompt.version_created", "ai_prompt", promptId, { module: "ai", newValue: { version, contentHash: promptContentHash(systemTask), changeNote } }),
  ]);
  clearAiPromptRegistryCache();
  return { ok: true };
}

export async function activatePromptVersion(adminUserId: string, input: { promptId: unknown; version: unknown }): Promise<MutationResult> {
  const promptId = clean(input.promptId, 100) as AiPromptId;
  const version = Number(input.version);
  if (!(promptId in AI_PROMPTS) || !Number.isInteger(version) || version < 1) return { ok: false, error: "Prompt version is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "AI prompt storage is unavailable." };
  if (!(await syncAiPromptRegistry())) return { ok: false, error: "AI prompt registry could not be synchronized." };
  const [current, target] = await Promise.all([
    supabase.from("ai_prompts").select("active_version").eq("prompt_id", promptId).maybeSingle(),
    supabase.from("ai_prompt_versions").select("version").eq("prompt_id", promptId).eq("version", version).maybeSingle(),
  ]);
  if (current.error || target.error || !target.data) return { ok: false, error: "Prompt version could not be found." };
  const { error } = await supabase.from("ai_prompts").update({ active_version: version, updated_by: adminUserId, updated_at: new Date().toISOString() }).eq("prompt_id", promptId);
  if (error) return { ok: false, error: "Prompt version could not be activated." };
  await Promise.all([
    supabase.from("ai_prompt_audit_log").insert({ prompt_id: promptId, actor_user_id: adminUserId, action: "prompt.version_activated", previous_value: { version: current.data?.active_version }, new_value: { version } }),
    recordAdminAudit(adminUserId, "ai_prompt.version_activated", "ai_prompt", promptId, { module: "ai", previousValue: { version: current.data?.active_version }, newValue: { version } }),
  ]);
  clearAiPromptRegistryCache();
  return { ok: true };
}

export async function savePromptExperiment(adminUserId: string, input: { promptId: unknown; name: unknown; controlVersion: unknown; challengerVersion: unknown; challengerAllocation: unknown }): Promise<MutationResult> {
  const promptId = clean(input.promptId, 100) as AiPromptId;
  const name = clean(input.name, 160);
  const controlVersion = Number(input.controlVersion);
  const challengerVersion = Number(input.challengerVersion);
  const challengerAllocation = Number(input.challengerAllocation);
  if (!(promptId in AI_PROMPTS) || name.length < 2 || !Number.isInteger(controlVersion) || !Number.isInteger(challengerVersion) || controlVersion === challengerVersion || challengerAllocation < 1 || challengerAllocation > 99) return { ok: false, error: "Experiment configuration is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "AI experiment storage is unavailable." };
  await syncAiPromptRegistry();
  const versions = await supabase.from("ai_prompt_versions").select("version").eq("prompt_id", promptId).in("version", [controlVersion, challengerVersion]);
  if (versions.error || (versions.data ?? []).length !== 2) return { ok: false, error: "Both prompt versions must exist before testing." };
  await supabase.from("ai_prompt_experiments").update({ status: "paused", updated_at: new Date().toISOString() }).eq("prompt_id", promptId).eq("status", "active");
  const { data, error } = await supabase.from("ai_prompt_experiments").insert({ prompt_id: promptId, name, control_version: controlVersion, challenger_version: challengerVersion, challenger_allocation: challengerAllocation, status: "active", starts_at: new Date().toISOString(), created_by: adminUserId }).select("id").single();
  if (error) return { ok: false, error: error.code === "23505" ? "An experiment with this name already exists." : "Experiment could not be started." };
  await Promise.all([
    supabase.from("ai_prompt_audit_log").insert({ prompt_id: promptId, actor_user_id: adminUserId, action: "prompt.experiment_started", new_value: { experimentId: data.id, controlVersion, challengerVersion, challengerAllocation } }),
    recordAdminAudit(adminUserId, "ai_prompt.experiment_started", "ai_prompt_experiment", String(data.id), { module: "ai", promptId, controlVersion, challengerVersion, challengerAllocation }),
  ]);
  clearAiPromptRegistryCache();
  return { ok: true };
}

export async function finishPromptExperiment(adminUserId: string, input: { experimentId: unknown; decision: unknown }): Promise<MutationResult> {
  const experimentId = clean(input.experimentId, 64);
  const decision = input.decision === "complete" || input.decision === "rollback" ? input.decision : null;
  if (!/^[0-9a-f-]{36}$/i.test(experimentId) || !decision) return { ok: false, error: "Experiment decision is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "AI experiment storage is unavailable." };
  const current = await supabase.from("ai_prompt_experiments").select("prompt_id, control_version, challenger_version, status").eq("id", experimentId).maybeSingle();
  if (current.error || !current.data) return { ok: false, error: "Experiment could not be found." };
  const status = decision === "rollback" ? "rolled_back" : "completed";
  const updates = [
    supabase.from("ai_prompt_experiments").update({ status, ends_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", experimentId),
  ];
  if (decision === "rollback") updates.push(supabase.from("ai_prompts").update({ active_version: current.data.control_version, updated_by: adminUserId, updated_at: new Date().toISOString() }).eq("prompt_id", current.data.prompt_id));
  const results = await Promise.all(updates);
  if (results.some((result) => result.error)) return { ok: false, error: "Experiment could not be closed." };
  await Promise.all([
    supabase.from("ai_prompt_audit_log").insert({ prompt_id: current.data.prompt_id, actor_user_id: adminUserId, action: `prompt.experiment_${status}`, previous_value: { status: current.data.status }, new_value: { status, activeVersion: decision === "rollback" ? current.data.control_version : undefined } }),
    recordAdminAudit(adminUserId, `ai_prompt.experiment_${status}`, "ai_prompt_experiment", experimentId, { module: "ai", promptId: current.data.prompt_id, previousValue: { status: current.data.status }, newValue: { status } }),
  ]);
  clearAiPromptRegistryCache();
  return { ok: true };
}

export async function updateAiIntelligenceStatus(adminUserId: string, input: { kind: "alert" | "recommendation"; id: unknown; status: unknown }): Promise<MutationResult> {
  const id = clean(input.id, 64);
  const allowed = input.kind === "alert" ? ["acknowledged", "resolved"] : ["accepted", "dismissed", "completed"];
  const status = clean(input.status, 30);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !allowed.includes(status)) return { ok: false, error: "Status update is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "AI observability storage is unavailable." };
  const table = input.kind === "alert" ? "ai_observability_alerts" : "ai_optimization_recommendations";
  const update = input.kind === "alert" ? { status, resolved_at: status === "resolved" ? new Date().toISOString() : null } : { status, updated_at: new Date().toISOString() };
  const { error } = await supabase.from(table).update(update).eq("id", id);
  if (error) return { ok: false, error: "Status could not be updated." };
  await recordAdminAudit(adminUserId, `ai_${input.kind}.${status}`, input.kind, id, { module: "ai", newValue: { status } });
  return { ok: true };
}

async function persistOperations(supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>, operations: ReturnType<typeof deriveAiOperations>): Promise<void> {
  const now = new Date().toISOString();
  if (operations.alerts.length) await supabase.from("ai_observability_alerts").upsert(operations.alerts.map((alert) => ({ ...alert, last_seen_at: now })), { onConflict: "fingerprint", ignoreDuplicates: false });
  if (operations.recommendations.length) await supabase.from("ai_optimization_recommendations").upsert(operations.recommendations, { onConflict: "fingerprint", ignoreDuplicates: true });
}

export async function getAiIntelligenceDashboard(windowValue: unknown = "24h"): Promise<AiIntelligenceDashboard> {
  const window = normalizedWindow(windowValue);
  const fallback: AiIntelligenceDashboard = { ready: false, error: "Apply 20260712030000_ai_intelligence_platform.sql.", window, prompts: [], models: [], agents: [], experiments: [], alerts: [], recommendations: [], feedback: { total: 0, accepted: 0, rejected: 0, edited: 0, ignored: 0, corrected: 0, acceptanceRate: null } };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ...fallback, error: "Supabase bootstrap configuration is missing." };
  await syncAiPromptRegistry();
  const since = windowStart(window);
  const [registry, versions, experiments, logs, quality, feedback] = await Promise.all([
    supabase.from("ai_prompts").select("*").order("prompt_id"),
    supabase.from("ai_prompt_versions").select("id, prompt_id, version, change_note, author_user_id, performance_before, created_at").order("version", { ascending: false }),
    supabase.from("ai_prompt_experiments").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("ai_request_logs").select("prompt_id, prompt_version, prompt_experiment_id, prompt_variant, agent, provider_slug, model_name, status, latency_ms, tokens_in, tokens_out, estimated_cost, retry_count, fallback_from, error_code, schema_valid, quality_score").gte("created_at", since).limit(5_000),
    supabase.from("ai_quality_evaluations").select("prompt_id, prompt_version, experiment_id, prompt_variant, provider_slug, model_name, agent, schema_compliant, quality_score, created_at").gte("created_at", since).limit(5_000),
    supabase.from("ai_feedback_events").select("prompt_id, prompt_version, experiment_id, prompt_variant, outcome, created_at").gte("created_at", since).limit(5_000),
  ]);
  const firstError = registry.error ?? versions.error ?? experiments.error ?? logs.error ?? quality.error ?? feedback.error;
  if (firstError) return { ...fallback, error: isMissingSchemaError(firstError) ? fallback.error : "AI intelligence metrics could not be loaded." };
  const analytics = aggregateAiIntelligence({ logs: logs.data ?? [], quality: quality.data ?? [], feedback: feedback.data ?? [] });
  const operations = deriveAiOperations({ prompts: analytics.promptMetrics, models: analytics.models, agents: analytics.agents });
  await persistOperations(supabase, operations);
  const [alerts, recommendations] = await Promise.all([
    supabase.from("ai_observability_alerts").select("*").neq("status", "resolved").order("last_seen_at", { ascending: false }).limit(50),
    supabase.from("ai_optimization_recommendations").select("*").eq("status", "open").order("created_at", { ascending: false }).limit(50),
  ]);
  const registryById = new Map((registry.data ?? []).map((row) => [String(row.prompt_id), row]));
  const versionRows = versions.data ?? [];
  const prompts = (Object.keys(AI_PROMPTS) as AiPromptId[]).map((promptId): AiPromptAdminView => {
    const definition = AI_PROMPTS[promptId];
    const row = registryById.get(promptId);
    const activeVersion = Number(row?.active_version) || definition.version;
    return {
      ...analytics.promptMetrics.get(promptId)!,
      promptId,
      module: String(row?.module ?? definition.module),
      owner: String(row?.owner ?? definition.owner),
      purpose: String(row?.purpose ?? definition.purpose),
      expectedOutputSchema: String(row?.expected_output_schema ?? definition.expectedOutputSchema),
      safetyConstraints: Array.isArray(row?.safety_constraints) ? row.safety_constraints.map(String) : definition.safetyConstraints,
      evaluationMetrics: Array.isArray(row?.evaluation_metrics) ? row.evaluation_metrics.map(String) : definition.evaluationMetrics,
      activeVersion,
      deprecated: row?.deprecated === true,
      versions: versionRows.filter((version) => version.prompt_id === promptId).map((version) => {
        const versionNumber = Number(version.version);
        return {
          id: String(version.id),
          version: versionNumber,
          changeNote: version.change_note ? String(version.change_note) : null,
          authorUserId: version.author_user_id ? String(version.author_user_id) : null,
          createdAt: String(version.created_at),
          active: versionNumber === activeVersion,
          performanceBefore: record(version.performance_before),
          performanceAfter: aggregateMetric(`${promptId}:v${versionNumber}`, (logs.data ?? []).filter((item) => item.prompt_id === promptId && Number(item.prompt_version) === versionNumber), (quality.data ?? []).filter((item) => item.prompt_id === promptId && Number(item.prompt_version) === versionNumber), (feedback.data ?? []).filter((item) => item.prompt_id === promptId && Number(item.prompt_version) === versionNumber)),
        };
      }),
    };
  });
  const experimentViews = (experiments.data ?? []).map((experiment): AiExperimentAdminView => {
    const experimentLogs = (logs.data ?? []).filter((row) => row.prompt_experiment_id === experiment.id);
    const metric = (variant: "control" | "challenger") => aggregateMetric(variant, experimentLogs.filter((row) => row.prompt_variant === variant), (quality.data ?? []).filter((row) => row.experiment_id === experiment.id && row.prompt_variant === variant), (feedback.data ?? []).filter((row) => row.experiment_id === experiment.id && row.prompt_variant === variant));
    return { id: String(experiment.id), promptId: String(experiment.prompt_id), name: String(experiment.name), controlVersion: Number(experiment.control_version), challengerVersion: Number(experiment.challenger_version), challengerAllocation: Number(experiment.challenger_allocation), status: String(experiment.status), control: metric("control"), challenger: metric("challenger"), createdAt: String(experiment.created_at) };
  });
  return {
    ready: true,
    error: null,
    window,
    prompts,
    models: analytics.models,
    agents: analytics.agents,
    experiments: experimentViews,
    alerts: (alerts.data ?? []).map((row) => ({ id: String(row.id), alertType: String(row.alert_type), severity: String(row.severity), status: String(row.status), message: String(row.message), promptId: row.prompt_id ? String(row.prompt_id) : null, providerSlug: row.provider_slug ? String(row.provider_slug) : null, occurrences: Number(row.occurrences) || 1, lastSeenAt: String(row.last_seen_at) })),
    recommendations: (recommendations.data ?? []).map((row) => ({ id: String(row.id), category: String(row.category), priority: String(row.priority), status: String(row.status), title: String(row.title), rationale: String(row.rationale), expectedImpact: String(row.expected_impact), promptId: row.prompt_id ? String(row.prompt_id) : null, providerSlug: row.provider_slug ? String(row.provider_slug) : null, createdAt: String(row.created_at) })),
    feedback: analytics.feedback,
  };
}
