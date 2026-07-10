import "server-only";

import {
  encryptConfigSecret,
  maskSecret,
  secretFingerprint,
} from "./config-crypto";
import { recordAdminAudit } from "./admin-config";
import { type AiAdapter, type AiAgent, type AiRoutingMode } from "./ai-routing";
import { testAiProvider } from "./llm";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { allowPrivateAiEndpoints, assertSafeOutboundUrl, parseOutboundHttpUrl } from "./network-security";

const ADAPTERS: AiAdapter[] = [
  "openai_responses",
  "openai_compatible",
  "anthropic",
  "gemini",
  "custom",
];

const ROUTING_MODES: AiRoutingMode[] = [
  "auto",
  "manual",
  "priority",
  "cost",
  "performance",
  "latency",
  "fallback",
];

const AGENTS: AiAgent[] = [
  "resume",
  "github",
  "linkedin",
  "job_description",
  "career",
  "template",
  "project",
];

export type AiProviderAdminView = {
  id: string;
  slug: string;
  name: string;
  adapter: AiAdapter;
  baseUrl: string | null;
  enabled: boolean;
  priority: number;
  region: string | null;
  timeoutMs: number;
  maxRetries: number;
  rateLimitRpm: number | null;
  circuitFailureThreshold: number;
  circuitCooldownSeconds: number;
  consecutiveFailures: number;
  circuitOpenUntil: string | null;
  circuitOpen: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  metadata: Record<string, unknown>;
  keys: AiProviderKeyAdminView[];
  models: AiModelAdminView[];
};

export type AiProviderKeyAdminView = {
  id: string;
  label: string;
  maskedValue: string;
  enabled: boolean;
  priority: number;
  consecutiveFailures: number;
  circuitOpenUntil: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
};

export type AiModelAdminView = {
  id: string;
  modelId: string;
  name: string;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  capabilities: Record<string, unknown>;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  qualityScore: number;
  latencyScore: number;
  contextWindow: number | null;
};

export type AiFeatureRouteAdminView = {
  feature: string;
  agent: AiAgent;
  mode: AiRoutingMode;
  modelChain: string[];
  enabled: boolean;
  maxAttempts: number;
  timeoutMs: number | null;
};

export type AiRequestLogAdminView = {
  id: string;
  requestId: string;
  userId: string | null;
  feature: string;
  agent: string;
  providerSlug: string;
  modelName: string;
  status: string;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  estimatedCost: number | null;
  attemptNumber: number;
  retryCount: number;
  fallbackFrom: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
};

export type AiMetricGroup = {
  provider_slug?: string;
  feature?: string;
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  avg_latency_ms: number | null;
  tokens_in: number;
  tokens_out: number;
  estimated_cost: number;
  fallbacks?: number;
};

export type AiAdminMetrics = {
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  active: number;
  tokensIn: number;
  tokensOut: number;
  estimatedCost: number;
  averageLatencyMs: number | null;
  fallbacks: number;
  providers: AiMetricGroup[];
  features: AiMetricGroup[];
};

export type AiAdminDashboard = {
  ready: boolean;
  error: string | null;
  providers: AiProviderAdminView[];
  routes: AiFeatureRouteAdminView[];
  recentRequests: AiRequestLogAdminView[];
  metrics: AiAdminMetrics;
};

type MutationResult = { ok: true } | { ok: false; error: string };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function integer(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function decimal(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function emptyMetrics(): AiAdminMetrics {
  return {
    requests: 0,
    attempts: 0,
    successes: 0,
    failures: 0,
    active: 0,
    tokensIn: 0,
    tokensOut: 0,
    estimatedCost: 0,
    averageLatencyMs: null,
    fallbacks: 0,
    providers: [],
    features: [],
  };
}

function normalizeMetrics(value: unknown): AiAdminMetrics {
  const data = record(value);
  return {
    requests: Number(data.requests) || 0,
    attempts: Number(data.attempts) || 0,
    successes: Number(data.successes) || 0,
    failures: Number(data.failures) || 0,
    active: Number(data.active) || 0,
    tokensIn: Number(data.tokens_in) || 0,
    tokensOut: Number(data.tokens_out) || 0,
    estimatedCost: Number(data.estimated_cost) || 0,
    averageLatencyMs: data.average_latency_ms == null ? null : Number(data.average_latency_ms),
    fallbacks: Number(data.fallbacks) || 0,
    providers: Array.isArray(data.providers) ? (data.providers as AiMetricGroup[]) : [],
    features: Array.isArray(data.features) ? (data.features as AiMetricGroup[]) : [],
  };
}

export async function getAiAdminDashboard(): Promise<AiAdminDashboard> {
  const fallback: AiAdminDashboard = {
    ready: false,
    error: "Apply the AI orchestration migration before configuring providers.",
    providers: [],
    routes: [],
    recentRequests: [],
    metrics: emptyMetrics(),
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ...fallback, error: "Supabase bootstrap configuration is missing." };

  const [providersResult, keysResult, modelsResult, routesResult, logsResult, metricsResult] = await Promise.all([
    supabase.from("ai_providers").select("*").order("priority"),
    supabase.from("ai_provider_keys").select("id, provider_id, label, masked_value, enabled, priority, consecutive_failures, circuit_open_until, last_success_at, last_error_at, last_error").order("priority"),
    supabase.from("ai_models").select("*").order("priority"),
    supabase.from("ai_feature_routes").select("*").order("feature"),
    supabase.from("ai_request_logs").select("id, request_id, user_id, feature, agent, provider_slug, model_name, status, latency_ms, tokens_in, tokens_out, estimated_cost, attempt_number, retry_count, fallback_from, error_code, error_message, created_at").order("created_at", { ascending: false }).limit(100),
    supabase.rpc("get_ai_admin_metrics", { window_start: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() }),
  ]);
  const firstError = providersResult.error ?? keysResult.error ?? modelsResult.error ?? routesResult.error ?? logsResult.error ?? metricsResult.error;
  if (firstError) {
    if (!isMissingSchemaError(firstError)) console.error("[admin-ai] dashboard read failed:", firstError.message);
    return { ...fallback, error: isMissingSchemaError(firstError) ? fallback.error : "AI configuration could not be loaded." };
  }

  const keyRows = keysResult.data ?? [];
  const modelRows = modelsResult.data ?? [];
  const providers: AiProviderAdminView[] = (providersResult.data ?? []).map((row) => ({
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    adapter: row.adapter as AiAdapter,
    baseUrl: row.base_url ? String(row.base_url) : null,
    enabled: row.enabled === true,
    priority: Number(row.priority) || 0,
    region: row.region ? String(row.region) : null,
    timeoutMs: Number(row.timeout_ms) || 45_000,
    maxRetries: Number(row.max_retries) || 0,
    rateLimitRpm: row.rate_limit_rpm == null ? null : Number(row.rate_limit_rpm),
    circuitFailureThreshold: Number(row.circuit_failure_threshold) || 3,
    circuitCooldownSeconds: Number(row.circuit_cooldown_seconds) || 60,
    consecutiveFailures: Number(row.consecutive_failures) || 0,
    circuitOpenUntil: row.circuit_open_until ? String(row.circuit_open_until) : null,
    circuitOpen: Boolean(row.circuit_open_until && Date.parse(String(row.circuit_open_until)) > Date.now()),
    lastSuccessAt: row.last_success_at ? String(row.last_success_at) : null,
    lastErrorAt: row.last_error_at ? String(row.last_error_at) : null,
    lastError: row.last_error ? String(row.last_error) : null,
    metadata: record(row.metadata),
    keys: keyRows
      .filter((key) => key.provider_id === row.id)
      .map((key) => ({
        id: String(key.id),
        label: String(key.label),
        maskedValue: String(key.masked_value),
        enabled: key.enabled === true,
        priority: Number(key.priority) || 0,
        consecutiveFailures: Number(key.consecutive_failures) || 0,
        circuitOpenUntil: key.circuit_open_until ? String(key.circuit_open_until) : null,
        lastSuccessAt: key.last_success_at ? String(key.last_success_at) : null,
        lastErrorAt: key.last_error_at ? String(key.last_error_at) : null,
        lastError: key.last_error ? String(key.last_error) : null,
      })),
    models: modelRows
      .filter((model) => model.provider_id === row.id)
      .map((model) => ({
        id: String(model.id),
        modelId: String(model.model_id),
        name: String(model.name),
        enabled: model.enabled === true,
        isDefault: model.is_default === true,
        priority: Number(model.priority) || 0,
        capabilities: record(model.capabilities),
        inputCostPerMillion: Number(model.input_cost_per_million) || 0,
        outputCostPerMillion: Number(model.output_cost_per_million) || 0,
        qualityScore: Number(model.quality_score) || 0,
        latencyScore: Number(model.latency_score) || 0,
        contextWindow: model.context_window == null ? null : Number(model.context_window),
      })),
  }));

  const routes: AiFeatureRouteAdminView[] = (routesResult.data ?? []).map((row) => ({
    feature: String(row.feature),
    agent: row.agent as AiAgent,
    mode: row.mode as AiRoutingMode,
    modelChain: stringArray(row.model_chain),
    enabled: row.enabled !== false,
    maxAttempts: Number(row.max_attempts) || 5,
    timeoutMs: row.timeout_ms == null ? null : Number(row.timeout_ms),
  }));

  const recentRequests: AiRequestLogAdminView[] = (logsResult.data ?? []).map((row) => ({
    id: String(row.id),
    requestId: String(row.request_id),
    userId: row.user_id ? String(row.user_id) : null,
    feature: String(row.feature),
    agent: String(row.agent),
    providerSlug: String(row.provider_slug),
    modelName: String(row.model_name),
    status: String(row.status),
    latencyMs: row.latency_ms == null ? null : Number(row.latency_ms),
    tokensIn: row.tokens_in == null ? null : Number(row.tokens_in),
    tokensOut: row.tokens_out == null ? null : Number(row.tokens_out),
    estimatedCost: row.estimated_cost == null ? null : Number(row.estimated_cost),
    attemptNumber: Number(row.attempt_number) || 1,
    retryCount: Number(row.retry_count) || 0,
    fallbackFrom: row.fallback_from ? String(row.fallback_from) : null,
    errorCode: row.error_code ? String(row.error_code) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
  }));

  return {
    ready: true,
    error: null,
    providers,
    routes,
    recentRequests,
    metrics: normalizeMetrics(metricsResult.data),
  };
}

export type SaveAiProviderInput = {
  id?: string;
  slug: string;
  name: string;
  adapter: string;
  baseUrl?: string;
  enabled: boolean;
  priority: number;
  region?: string;
  timeoutMs: number;
  maxRetries: number;
  rateLimitRpm?: number | null;
  circuitFailureThreshold: number;
  circuitCooldownSeconds: number;
};

export function validateAiProviderInput(input: SaveAiProviderInput): string | null {
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(input.slug)) return "Provider slug must be 2-40 lowercase characters.";
  if (!input.name.trim() || input.name.trim().length > 80) return "Provider name is required and must be under 80 characters.";
  if (!ADAPTERS.includes(input.adapter as AiAdapter)) return "Unsupported provider adapter.";
  if (input.baseUrl) {
    try {
      const allowPrivateNetwork = allowPrivateAiEndpoints();
      parseOutboundHttpUrl(input.baseUrl, { allowHttp: allowPrivateNetwork, allowPrivateNetwork });
    } catch {
      return "Provider base URL must be a public HTTPS URL.";
    }
  }
  if (!Number.isInteger(input.priority) || input.priority < 0 || input.priority > 10_000) return "Provider priority is invalid.";
  if (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1_000 || input.timeoutMs > 300_000) return "Timeout must be between 1,000 and 300,000 ms.";
  if (!Number.isInteger(input.maxRetries) || input.maxRetries < 0 || input.maxRetries > 5) return "Retries must be between 0 and 5.";
  if (input.rateLimitRpm != null && (!Number.isInteger(input.rateLimitRpm) || input.rateLimitRpm < 1)) return "Rate limit must be a positive integer.";
  if (!Number.isInteger(input.circuitFailureThreshold) || input.circuitFailureThreshold < 1 || input.circuitFailureThreshold > 20) return "Circuit threshold must be between 1 and 20.";
  if (!Number.isInteger(input.circuitCooldownSeconds) || input.circuitCooldownSeconds < 5 || input.circuitCooldownSeconds > 3600) return "Circuit cooldown must be between 5 and 3,600 seconds.";
  return null;
}

export async function saveAiProvider(adminUserId: string, input: SaveAiProviderInput): Promise<MutationResult> {
  const validationError = validateAiProviderInput(input);
  if (validationError) return { ok: false, error: validationError };
  if (input.baseUrl) {
    const allowPrivateNetwork = allowPrivateAiEndpoints();
    try {
      await assertSafeOutboundUrl(input.baseUrl, { allowHttp: allowPrivateNetwork, allowPrivateNetwork });
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Provider base URL is not reachable." };
    }
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const payload = {
    slug: input.slug,
    name: input.name.trim(),
    adapter: input.adapter,
    base_url: input.baseUrl?.trim().replace(/\/$/, "") || null,
    enabled: input.enabled,
    priority: input.priority,
    region: input.region?.trim() || null,
    timeout_ms: input.timeoutMs,
    max_retries: input.maxRetries,
    rate_limit_rpm: input.rateLimitRpm ?? null,
    circuit_failure_threshold: input.circuitFailureThreshold,
    circuit_cooldown_seconds: input.circuitCooldownSeconds,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  };
  const operation = input.id
    ? supabase.from("ai_providers").update(payload).eq("id", input.id).select("id").maybeSingle()
    : supabase.from("ai_providers").insert(payload).select("id").single();
  const { data, error } = await operation;
  if (error || !data) return { ok: false, error: error?.message ?? "Provider was not saved." };
  await recordAdminAudit(adminUserId, input.id ? "ai_provider.updated" : "ai_provider.created", "ai_provider", String(data.id), {
    slug: input.slug,
    enabled: input.enabled,
  });
  return { ok: true };
}

export async function addAiProviderKey(
  adminUserId: string,
  input: { providerId: string; label: string; secret: string; priority: number },
): Promise<MutationResult> {
  const label = input.label.trim();
  const secret = input.secret.trim();
  if (!label || label.length > 80) return { ok: false, error: "Key label is required and must be under 80 characters." };
  if (secret.length < 8 || secret.length > 5_000) return { ok: false, error: "API key must be between 8 and 5,000 characters." };
  const priority = integer(input.priority, -1, 0, 10_000);
  if (priority < 0) return { ok: false, error: "Key priority is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  let encryptedValue: string;
  try {
    encryptedValue = encryptConfigSecret(secret);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "API key could not be encrypted." };
  }
  const { data, error } = await supabase.from("ai_provider_keys").insert({
    provider_id: input.providerId,
    label,
    encrypted_value: encryptedValue,
    masked_value: maskSecret(secret) ?? "stored",
    fingerprint: secretFingerprint(secret),
    priority,
    updated_by: adminUserId,
  }).select("id").single();
  if (error || !data) {
    return { ok: false, error: error?.code === "23505" ? "This API key is already configured for the provider." : error?.message ?? "API key was not saved." };
  }
  await recordAdminAudit(adminUserId, "ai_provider_key.created", "ai_provider_key", String(data.id), {
    providerId: input.providerId,
    label,
  });
  return { ok: true };
}

export async function updateAiProviderKey(
  adminUserId: string,
  input: { keyId: string; enabled: boolean; priority: number },
): Promise<MutationResult> {
  const priority = integer(input.priority, -1, 0, 10_000);
  if (priority < 0) return { ok: false, error: "Key priority is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await supabase.from("ai_provider_keys").update({
    enabled: input.enabled,
    priority,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  }).eq("id", input.keyId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "API key was not updated." };
  await recordAdminAudit(adminUserId, "ai_provider_key.updated", "ai_provider_key", input.keyId, {
    enabled: input.enabled,
    priority,
  });
  return { ok: true };
}

export async function deleteAiProviderKey(adminUserId: string, keyId: string): Promise<MutationResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await supabase.from("ai_provider_keys").delete().eq("id", keyId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "API key was not removed." };
  await recordAdminAudit(adminUserId, "ai_provider_key.deleted", "ai_provider_key", keyId);
  return { ok: true };
}

export type SaveAiModelInput = {
  id?: string;
  providerId: string;
  modelId: string;
  name: string;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  qualityScore: number;
  latencyScore: number;
  contextWindow?: number | null;
  supportsJson: boolean;
  supportsStreaming: boolean;
  supportsVision: boolean;
};

export function validateAiModelInput(input: SaveAiModelInput): string | null {
  if (!/^[a-z0-9][a-z0-9._:/-]{0,159}$/i.test(input.modelId)) return "Model ID contains unsupported characters.";
  if (!input.name.trim() || input.name.trim().length > 120) return "Model name is required and must be under 120 characters.";
  if (!Number.isInteger(input.priority) || input.priority < 0 || input.priority > 10_000) return "Model priority is invalid.";
  if (![input.inputCostPerMillion, input.outputCostPerMillion].every((value) => Number.isFinite(value) && value >= 0 && value <= 1_000_000)) return "Model costs must be non-negative values per million tokens.";
  if (![input.qualityScore, input.latencyScore].every((value) => Number.isInteger(value) && value >= 0 && value <= 100)) return "Quality and latency scores must be between 0 and 100.";
  if (input.contextWindow != null && (!Number.isInteger(input.contextWindow) || input.contextWindow < 1)) return "Context window must be a positive integer.";
  return null;
}

export async function saveAiModel(adminUserId: string, input: SaveAiModelInput): Promise<MutationResult> {
  const validationError = validateAiModelInput(input);
  if (validationError) return { ok: false, error: validationError };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  if (input.isDefault) {
    const { error } = await supabase.from("ai_models").update({ is_default: false }).eq("provider_id", input.providerId);
    if (error) return { ok: false, error: error.message };
  }
  const payload = {
    provider_id: input.providerId,
    model_id: input.modelId,
    name: input.name.trim(),
    enabled: input.enabled,
    is_default: input.isDefault,
    priority: input.priority,
    capabilities: {
      text: true,
      json: input.supportsJson,
      json_mode: input.supportsJson,
      stream: input.supportsStreaming,
      vision: input.supportsVision,
    },
    input_cost_per_million: input.inputCostPerMillion,
    output_cost_per_million: input.outputCostPerMillion,
    quality_score: input.qualityScore,
    latency_score: input.latencyScore,
    context_window: input.contextWindow ?? null,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  };
  const operation = input.id
    ? supabase.from("ai_models").update(payload).eq("id", input.id).select("id").maybeSingle()
    : supabase.from("ai_models").insert(payload).select("id").single();
  const { data, error } = await operation;
  if (error || !data) return { ok: false, error: error?.message ?? "Model was not saved." };
  await recordAdminAudit(adminUserId, input.id ? "ai_model.updated" : "ai_model.created", "ai_model", String(data.id), {
    providerId: input.providerId,
    modelId: input.modelId,
  });
  return { ok: true };
}

export async function deleteAiModel(adminUserId: string, modelId: string): Promise<MutationResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await supabase.from("ai_models").delete().eq("id", modelId).select("id").maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? "Model was not removed." };
  await recordAdminAudit(adminUserId, "ai_model.deleted", "ai_model", modelId);
  return { ok: true };
}

export type SaveAiFeatureRouteInput = {
  feature: string;
  agent: string;
  mode: string;
  modelChain: string[];
  enabled: boolean;
  maxAttempts: number;
  timeoutMs?: number | null;
};

export function validateAiFeatureRouteInput(input: SaveAiFeatureRouteInput): string | null {
  if (!/^[a-z][a-z0-9_]{1,79}$/.test(input.feature)) return "Feature key must use lowercase letters, numbers, and underscores.";
  if (!AGENTS.includes(input.agent as AiAgent)) return "Unknown AI agent.";
  if (!ROUTING_MODES.includes(input.mode as AiRoutingMode)) return "Unknown routing mode.";
  if (input.mode === "manual" && input.modelChain.length === 0) return "Manual routing requires at least one provider or model in the chain.";
  if (!Number.isInteger(input.maxAttempts) || input.maxAttempts < 1 || input.maxAttempts > 20) return "Maximum attempts must be between 1 and 20.";
  if (input.timeoutMs != null && (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1_000 || input.timeoutMs > 300_000)) return "Route timeout must be between 1,000 and 300,000 ms.";
  if (input.modelChain.length > 30 || input.modelChain.some((entry) => !/^[a-z0-9._:/-]{1,200}$/i.test(entry))) return "Model chain contains an invalid entry.";
  return null;
}

export async function saveAiFeatureRoute(adminUserId: string, input: SaveAiFeatureRouteInput): Promise<MutationResult> {
  const validationError = validateAiFeatureRouteInput(input);
  if (validationError) return { ok: false, error: validationError };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { error } = await supabase.from("ai_feature_routes").upsert({
    feature: input.feature,
    agent: input.agent,
    mode: input.mode,
    model_chain: input.modelChain,
    enabled: input.enabled,
    max_attempts: input.maxAttempts,
    timeout_ms: input.timeoutMs ?? null,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  }, { onConflict: "feature" });
  if (error) return { ok: false, error: error.message };
  await recordAdminAudit(adminUserId, "ai_feature_route.updated", "ai_feature_route", input.feature, {
    agent: input.agent,
    mode: input.mode,
    modelChain: input.modelChain,
  });
  return { ok: true };
}

export async function runAiProviderTest(adminUserId: string, providerId: string): Promise<MutationResult> {
  const result = await testAiProvider(providerId);
  await recordAdminAudit(adminUserId, "ai_provider.tested", "ai_provider", providerId, {
    ok: result.ok,
    message: result.message,
  });
  return result.ok ? { ok: true } : { ok: false, error: result.message };
}

export function parseIntegerField(value: FormDataEntryValue | null, fallback: number, min: number, max: number): number {
  return integer(value, fallback, min, max);
}

export function parseDecimalField(value: FormDataEntryValue | null, fallback = 0): number {
  return decimal(value, fallback);
}
