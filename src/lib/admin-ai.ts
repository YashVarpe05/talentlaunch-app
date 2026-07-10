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

export type AiUserUsageAdminView = {
  userId: string | null;
  name: string;
  email: string | null;
  currentPlan: string | null;
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  estimatedCost: number;
  averageLatencyMs: number | null;
  featuresUsed: number;
  productEvents: number;
  lastRequestAt: string | null;
};

export type AiModelUsageAdminView = AiMetricGroup & {
  provider_slug: string;
  model_name: string;
};

export type AiUsageTimelinePoint = {
  bucket: string;
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  tokensIn: number;
  tokensOut: number;
  estimatedCost: number;
};

export type ProductFeatureUsage = { feature: string; events: number; users: number };
export type AiUsageWindow = "24h" | "7d" | "30d" | "90d";
export type AiDashboardFilters = {
  window?: AiUsageWindow;
  userId?: string;
  feature?: string;
  provider?: string;
  status?: "running" | "success" | "failed";
  page?: number;
};

export type AiAdminMetrics = {
  requests: number;
  attempts: number;
  successes: number;
  failures: number;
  active: number;
  activeUsers: number;
  productActiveUsers: number;
  productEvents: number;
  systemRequests: number;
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
  recentRequestCount: number;
  metrics: AiAdminMetrics;
  analyticsReady: boolean;
  analyticsError: string | null;
  window: AiUsageWindow;
  users: AiUserUsageAdminView[];
  models: AiModelUsageAdminView[];
  timeline: AiUsageTimelinePoint[];
  productFeatures: ProductFeatureUsage[];
};

export type AiUserUsageDetail = {
  ready: boolean;
  error: string | null;
  window: AiUsageWindow;
  metrics: AiAdminMetrics;
  user: AiUserUsageAdminView | null;
  models: AiModelUsageAdminView[];
  timeline: AiUsageTimelinePoint[];
  productFeatures: ProductFeatureUsage[];
  recentRequests: AiRequestLogAdminView[];
};

export type AiUsageOverview = Omit<AiUserUsageDetail, "user" | "recentRequests"> & {
  users: AiUserUsageAdminView[];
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
    activeUsers: 0,
    productActiveUsers: 0,
    productEvents: 0,
    systemRequests: 0,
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
    activeUsers: Number(data.active_users) || 0,
    productActiveUsers: Number(data.product_active_users) || 0,
    productEvents: Number(data.product_events) || 0,
    systemRequests: Number(data.system_requests) || 0,
    tokensIn: Number(data.tokens_in) || 0,
    tokensOut: Number(data.tokens_out) || 0,
    estimatedCost: Number(data.estimated_cost) || 0,
    averageLatencyMs: data.average_latency_ms == null ? null : Number(data.average_latency_ms),
    fallbacks: Number(data.fallbacks) || 0,
    providers: Array.isArray(data.providers) ? (data.providers as AiMetricGroup[]) : [],
    features: Array.isArray(data.features) ? (data.features as AiMetricGroup[]) : [],
  };
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function metricGroup(value: unknown): AiMetricGroup {
  const data = record(value);
  return {
    ...(typeof data.provider_slug === "string" ? { provider_slug: data.provider_slug } : {}),
    ...(typeof data.feature === "string" ? { feature: data.feature } : {}),
    requests: Number(data.requests) || 0,
    attempts: Number(data.attempts) || 0,
    successes: Number(data.successes) || 0,
    failures: Number(data.failures) || 0,
    avg_latency_ms: data.avg_latency_ms == null ? null : Number(data.avg_latency_ms),
    tokens_in: Number(data.tokens_in) || 0,
    tokens_out: Number(data.tokens_out) || 0,
    estimated_cost: Number(data.estimated_cost) || 0,
    ...(data.fallbacks == null ? {} : { fallbacks: Number(data.fallbacks) || 0 }),
  };
}

export function normalizeAiUsageAnalytics(value: unknown) {
  const data = record(value);
  const summary = record(data.summary);
  const productUsers = new Map(
    records(data.product_users).map((row) => [String(row.user_id), Number(row.events) || 0]),
  );
  const users = records(data.users).map((row): AiUserUsageAdminView => ({
    userId: row.user_id ? String(row.user_id) : null,
    name: String(row.name ?? (row.user_id ? "Unknown user" : "System")),
    email: row.email ? String(row.email) : null,
    currentPlan: row.current_plan ? String(row.current_plan) : null,
    requests: Number(row.requests) || 0,
    attempts: Number(row.attempts) || 0,
    successes: Number(row.successes) || 0,
    failures: Number(row.failures) || 0,
    tokensIn: Number(row.tokens_in) || 0,
    tokensOut: Number(row.tokens_out) || 0,
    totalTokens: Number(row.total_tokens) || 0,
    estimatedCost: Number(row.estimated_cost) || 0,
    averageLatencyMs: row.avg_latency_ms == null ? null : Number(row.avg_latency_ms),
    featuresUsed: Number(row.features_used) || 0,
    productEvents: row.user_id ? productUsers.get(String(row.user_id)) ?? 0 : 0,
    lastRequestAt: row.last_request_at ? String(row.last_request_at) : null,
  }));
  const knownUsers = new Set(users.map((user) => user.userId).filter(Boolean));
  for (const row of records(data.product_users)) {
    const userId = row.user_id ? String(row.user_id) : null;
    if (!userId || knownUsers.has(userId)) continue;
    users.push({
      userId,
      name: String(row.name ?? "Unknown user"),
      email: row.email ? String(row.email) : null,
      currentPlan: row.current_plan ? String(row.current_plan) : null,
      requests: 0,
      attempts: 0,
      successes: 0,
      failures: 0,
      tokensIn: 0,
      tokensOut: 0,
      totalTokens: 0,
      estimatedCost: 0,
      averageLatencyMs: null,
      featuresUsed: Number(row.features_used) || 0,
      productEvents: Number(row.events) || 0,
      lastRequestAt: row.last_event_at ? String(row.last_event_at) : null,
    });
  }
  users.sort((left, right) => right.totalTokens - left.totalTokens || right.productEvents - left.productEvents);
  return {
    metrics: normalizeMetrics({
      ...summary,
      providers: records(data.providers).map(metricGroup),
      features: records(data.features).map(metricGroup),
    }),
    users,
    models: records(data.models).map((row) => ({
      ...metricGroup(row),
      provider_slug: String(row.provider_slug ?? "unknown"),
      model_name: String(row.model_name ?? "unknown"),
    })),
    timeline: records(data.timeline).map((row) => ({
      bucket: String(row.bucket),
      requests: Number(row.requests) || 0,
      attempts: Number(row.attempts) || 0,
      successes: Number(row.successes) || 0,
      failures: Number(row.failures) || 0,
      tokensIn: Number(row.tokens_in) || 0,
      tokensOut: Number(row.tokens_out) || 0,
      estimatedCost: Number(row.estimated_cost) || 0,
    })),
    productFeatures: records(data.product_features).map((row) => ({
      feature: String(row.feature),
      events: Number(row.events) || 0,
      users: Number(row.users) || 0,
    })),
  };
}

function normalizeWindow(value: unknown): AiUsageWindow {
  return value === "7d" || value === "30d" || value === "90d" ? value : "24h";
}

function windowStart(window: AiUsageWindow): string {
  const milliseconds = window === "90d" ? 90 * 86_400_000 : window === "30d" ? 30 * 86_400_000 : window === "7d" ? 7 * 86_400_000 : 86_400_000;
  return new Date(Date.now() - milliseconds).toISOString();
}

function normalizeRequestLog(row: Record<string, unknown>): AiRequestLogAdminView {
  return {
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
  };
}

type AiUsageRowsInput = {
  logs: Record<string, unknown>[];
  productEvents?: Record<string, unknown>[];
  profiles?: Record<string, unknown>[];
  window?: AiUsageWindow;
  userLimit?: number;
};

function groupRows(rows: Record<string, unknown>[], key: (row: Record<string, unknown>) => string) {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const value = key(row);
    const group = groups.get(value);
    if (group) group.push(row);
    else groups.set(value, [row]);
  }
  return groups;
}

function aggregateLogRows(rows: Record<string, unknown>[]) {
  const successfulLatencies = rows
    .filter((row) => row.status === "success")
    .map((row) => Number(row.latency_ms))
    .filter(Number.isFinite);
  return {
    requests: new Set(rows.map((row) => String(row.request_id))).size,
    attempts: rows.length,
    successes: rows.filter((row) => row.status === "success").length,
    failures: rows.filter((row) => row.status === "failed").length,
    tokens_in: rows.reduce((sum, row) => sum + (Number(row.tokens_in) || 0), 0),
    tokens_out: rows.reduce((sum, row) => sum + (Number(row.tokens_out) || 0), 0),
    estimated_cost: rows.reduce((sum, row) => sum + (Number(row.estimated_cost) || 0), 0),
    avg_latency_ms: successfulLatencies.length
      ? Math.round(successfulLatencies.reduce((sum, value) => sum + value, 0) / successfulLatencies.length)
      : null,
  };
}

function usageBucket(createdAt: unknown, window: AiUsageWindow): string {
  const date = new Date(String(createdAt));
  if (window === "24h") date.setUTCMinutes(0, 0, 0);
  else date.setUTCHours(0, 0, 0, 0);
  return date.toISOString();
}

export function aggregateAiUsageRows(input: AiUsageRowsInput) {
  const logs = input.logs;
  const productEvents = input.productEvents ?? [];
  const window = normalizeWindow(input.window);
  const userLimit = integer(input.userLimit, 100, 1, 500);
  const profiles = new Map(
    (input.profiles ?? []).map((profile) => [String(profile.id), profile]),
  );
  const users = [...groupRows(logs, (row) => (row.user_id ? String(row.user_id) : "__system__"))]
    .map(([key, rows]) => {
      const userId = key === "__system__" ? null : key;
      const profile = userId ? profiles.get(userId) : null;
      const totals = aggregateLogRows(rows);
      return {
        user_id: userId,
        name: profile?.name ?? (userId ? "Unknown user" : "System"),
        email: profile?.email ?? null,
        current_plan: profile?.current_plan ?? null,
        ...totals,
        total_tokens: totals.tokens_in + totals.tokens_out,
        features_used: new Set(rows.map((row) => String(row.feature))).size,
        last_request_at: rows.reduce<string | null>((latest, row) => {
          const value = String(row.created_at);
          return !latest || value > latest ? value : latest;
        }, null),
      };
    })
    .sort((left, right) => right.total_tokens - left.total_tokens || right.attempts - left.attempts)
    .slice(0, userLimit);
  const productUsers = [...groupRows(productEvents, (row) => String(row.user_id))].map(([userId, rows]) => {
    const profile = profiles.get(userId);
    return {
      user_id: userId,
      name: profile?.name ?? "Unknown user",
      email: profile?.email ?? null,
      current_plan: profile?.current_plan ?? null,
      events: rows.length,
      features_used: new Set(rows.map((row) => String(row.feature))).size,
      last_event_at: rows.reduce<string | null>((latest, row) => {
        const value = String(row.created_at);
        return !latest || value > latest ? value : latest;
      }, null),
    };
  });
  const groups = (field: "feature" | "provider_slug") =>
    [...groupRows(logs, (row) => String(row[field]))].map(([value, rows]) => ({
      [field]: value,
      ...aggregateLogRows(rows),
      ...(field === "provider_slug"
        ? { fallbacks: rows.filter((row) => Boolean(row.fallback_from)).length }
        : {}),
    }));
  const modelGroups = [...groupRows(logs, (row) => `${String(row.provider_slug)}\u0000${String(row.model_name)}`)]
    .map(([, rows]) => ({
      provider_slug: String(rows[0]?.provider_slug ?? "unknown"),
      model_name: String(rows[0]?.model_name ?? "unknown"),
      ...aggregateLogRows(rows),
    }));
  const timeline = [...groupRows(logs, (row) => usageBucket(row.created_at, window))]
    .map(([bucket, rows]) => ({ bucket, ...aggregateLogRows(rows) }))
    .sort((left, right) => left.bucket.localeCompare(right.bucket));
  const now = Date.now();
  const summary = aggregateLogRows(logs);

  return normalizeAiUsageAnalytics({
    summary: {
      ...summary,
      active: logs.filter((row) => row.status === "running" && now - Date.parse(String(row.created_at)) <= 600_000).length,
      active_users: new Set(logs.map((row) => row.user_id).filter(Boolean).map(String)).size,
      product_active_users: new Set(productEvents.map((row) => String(row.user_id))).size,
      product_events: productEvents.length,
      system_requests: new Set(logs.filter((row) => !row.user_id).map((row) => String(row.request_id))).size,
      average_latency_ms: summary.avg_latency_ms,
      fallbacks: logs.filter((row) => Boolean(row.fallback_from)).length,
    },
    users,
    product_users: productUsers,
    features: groups("feature"),
    providers: groups("provider_slug"),
    models: modelGroups,
    timeline,
    product_features: [...groupRows(productEvents, (row) => String(row.feature))].map(([feature, rows]) => ({
      feature,
      events: rows.length,
      users: new Set(rows.map((row) => String(row.user_id))).size,
    })),
  });
}

type AdminSupabase = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

async function loadAiUsageFallback(
  supabase: AdminSupabase,
  startedAt: string,
  window: AiUsageWindow,
  userId: string | null,
  userLimit: number,
  existingLogs?: Record<string, unknown>[],
) {
  let logs = existingLogs;
  if (!logs) {
    let query = supabase
      .from("ai_request_logs")
      .select("request_id, user_id, feature, provider_slug, model_name, status, latency_ms, tokens_in, tokens_out, estimated_cost, fallback_from, created_at")
      .gte("created_at", startedAt)
      .order("created_at", { ascending: false })
      .limit(1_000);
    if (userId) query = query.eq("user_id", userId);
    const result = await query;
    if (result.error) return null;
    logs = result.data ?? [];
  }

  let eventsQuery = supabase
    .from("usage_events")
    .select("user_id, feature, created_at")
    .gte("created_at", startedAt)
    .order("created_at", { ascending: false })
    .limit(1_000);
  if (userId) eventsQuery = eventsQuery.eq("user_id", userId);
  const eventsResult = await eventsQuery;
  const userIds = [...new Set([
    ...logs.map((row) => row.user_id).filter(Boolean).map(String),
    ...(eventsResult.data ?? []).map((row) => String(row.user_id)),
  ])];
  const profilesResult = userIds.length
    ? await supabase.from("app_users").select("id, name, email, current_plan").in("id", userIds.slice(0, 500))
    : { data: [] };

  return aggregateAiUsageRows({
    logs,
    productEvents: eventsResult.error ? [] : eventsResult.data ?? [],
    profiles: profilesResult.data ?? [],
    window,
    userLimit,
  });
}

export async function getAiAdminDashboard(filters: AiDashboardFilters = {}): Promise<AiAdminDashboard> {
  const window = normalizeWindow(filters.window);
  const fallback: AiAdminDashboard = {
    ready: false,
    error: "Apply the AI orchestration migration before configuring providers.",
    providers: [],
    routes: [],
    recentRequests: [],
    recentRequestCount: 0,
    metrics: emptyMetrics(),
    analyticsReady: false,
    analyticsError: "Apply the AI usage analytics migration.",
    window,
    users: [],
    models: [],
    timeline: [],
    productFeatures: [],
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ...fallback, error: "Supabase bootstrap configuration is missing." };

  const startedAt = windowStart(window);
  const userId = typeof filters.userId === "string" && /^[a-zA-Z0-9_:\-|]{3,200}$/.test(filters.userId) ? filters.userId : null;
  const feature = typeof filters.feature === "string" && /^[a-z0-9_-]{1,80}$/i.test(filters.feature) ? filters.feature : null;
  const provider = typeof filters.provider === "string" && /^[a-z0-9_-]{1,80}$/i.test(filters.provider) ? filters.provider : null;
  const status = filters.status === "running" || filters.status === "success" || filters.status === "failed" ? filters.status : null;
  const page = integer(filters.page, 1, 1, 10_000);
  const pageSize = 50;
  let logsQuery = supabase
    .from("ai_request_logs")
    .select("id, request_id, user_id, feature, agent, provider_slug, model_name, status, latency_ms, tokens_in, tokens_out, estimated_cost, attempt_number, retry_count, fallback_from, error_code, error_message, created_at", { count: "exact" })
    .gte("created_at", startedAt)
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (userId) logsQuery = logsQuery.eq("user_id", userId);
  if (feature) logsQuery = logsQuery.eq("feature", feature);
  if (provider) logsQuery = logsQuery.eq("provider_slug", provider);
  if (status) logsQuery = logsQuery.eq("status", status);

  const [providersResult, keysResult, modelsResult, routesResult, logsResult, metricsResult, analyticsResult] = await Promise.all([
    supabase.from("ai_providers").select("*").order("priority"),
    supabase.from("ai_provider_keys").select("id, provider_id, label, masked_value, enabled, priority, consecutive_failures, circuit_open_until, last_success_at, last_error_at, last_error").order("priority"),
    supabase.from("ai_models").select("*").order("priority"),
    supabase.from("ai_feature_routes").select("*").order("feature"),
    logsQuery,
    supabase.rpc("get_ai_admin_metrics", { window_start: startedAt }),
    supabase.rpc("get_ai_usage_analytics", {
      p_window_start: startedAt,
      p_window_end: new Date().toISOString(),
      p_user_id: null,
      p_user_limit: 200,
    }),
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

  const recentRequests = (logsResult.data ?? []).map((row) => normalizeRequestLog(row));
  const analytics = analyticsResult.error ? null : normalizeAiUsageAnalytics(analyticsResult.data);
  const fallbackAnalytics = analytics
    ? null
    : await loadAiUsageFallback(supabase, startedAt, window, null, 200);
  if (analyticsResult.error && !isMissingSchemaError(analyticsResult.error)) {
    console.error("[admin-ai] usage analytics read failed:", analyticsResult.error.message);
  }

  return {
    ready: true,
    error: null,
    providers,
    routes,
    recentRequests,
    recentRequestCount: logsResult.count ?? recentRequests.length,
    metrics: analytics?.metrics ?? fallbackAnalytics?.metrics ?? normalizeMetrics(metricsResult.data),
    analyticsReady: Boolean(analytics),
    analyticsError: analytics ? null : "Apply 20260710165256_ai_usage_analytics.sql for scalable database aggregation; current values use a bounded server fallback.",
    window,
    users: analytics?.users ?? fallbackAnalytics?.users ?? [],
    models: analytics?.models ?? fallbackAnalytics?.models ?? [],
    timeline: analytics?.timeline ?? fallbackAnalytics?.timeline ?? [],
    productFeatures: analytics?.productFeatures ?? fallbackAnalytics?.productFeatures ?? [],
  };
}

export async function getAiUsageOverview(requestedWindow: AiUsageWindow = "24h"): Promise<AiUsageOverview> {
  const window = normalizeWindow(requestedWindow);
  const fallback: AiUsageOverview = {
    ready: false,
    error: "Apply 20260710165256_ai_usage_analytics.sql to enable AI usage analytics.",
    window,
    metrics: emptyMetrics(),
    users: [],
    models: [],
    timeline: [],
    productFeatures: [],
  };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ...fallback, error: "Supabase bootstrap configuration is missing." };
  const { data, error } = await supabase.rpc("get_ai_usage_analytics", {
    p_window_start: windowStart(window),
    p_window_end: new Date().toISOString(),
    p_user_id: null,
    p_user_limit: 10,
  });
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[admin-ai] usage overview failed:", error.message);
    const analytics = await loadAiUsageFallback(supabase, windowStart(window), window, null, 10);
    return analytics
      ? { ...fallback, ...analytics, error: "Apply 20260710165256_ai_usage_analytics.sql for scalable database aggregation; current values use a bounded server fallback." }
      : { ...fallback, error: isMissingSchemaError(error) ? fallback.error : "AI usage analytics could not be loaded." };
  }
  const analytics = normalizeAiUsageAnalytics(data);
  return { ready: true, error: null, window, ...analytics };
}

export async function getAiUserUsage(userId: string, requestedWindow: AiUsageWindow = "30d"): Promise<AiUserUsageDetail> {
  const window = normalizeWindow(requestedWindow);
  const fallback: AiUserUsageDetail = {
    ready: false,
    error: "Apply 20260710165256_ai_usage_analytics.sql to enable per-user AI usage.",
    window,
    metrics: emptyMetrics(),
    user: null,
    models: [],
    timeline: [],
    productFeatures: [],
    recentRequests: [],
  };
  if (!/^[a-zA-Z0-9_:\-|]{3,200}$/.test(userId)) return { ...fallback, error: "Invalid user id." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ...fallback, error: "Supabase bootstrap configuration is missing." };
  const startedAt = windowStart(window);
  const [analyticsResult, logsResult] = await Promise.all([
    supabase.rpc("get_ai_usage_analytics", {
      p_window_start: startedAt,
      p_window_end: new Date().toISOString(),
      p_user_id: userId,
      p_user_limit: 1,
    }),
    supabase
      .from("ai_request_logs")
      .select("id, request_id, user_id, feature, agent, provider_slug, model_name, status, latency_ms, tokens_in, tokens_out, estimated_cost, attempt_number, retry_count, fallback_from, error_code, error_message, created_at")
      .eq("user_id", userId)
      .gte("created_at", startedAt)
      .order("created_at", { ascending: false })
      .limit(1_000),
  ]);
  if (logsResult.error) {
    if (!isMissingSchemaError(logsResult.error)) console.error("[admin-ai] user usage read failed:", logsResult.error.message);
    return { ...fallback, error: isMissingSchemaError(logsResult.error) ? fallback.error : "User AI usage could not be loaded." };
  }
  if (analyticsResult.error) {
    if (!isMissingSchemaError(analyticsResult.error)) console.error("[admin-ai] user usage read failed:", analyticsResult.error.message);
    const analytics = await loadAiUsageFallback(supabase, startedAt, window, userId, 1, logsResult.data ?? []);
    return {
      ...fallback,
      ...(analytics ?? {}),
      error: analytics
        ? "Apply 20260710165256_ai_usage_analytics.sql for scalable database aggregation; current values use a bounded server fallback."
        : fallback.error,
      user: analytics?.users.find((user) => user.userId === userId) ?? null,
      recentRequests: (logsResult.data ?? []).slice(0, 100).map((row) => normalizeRequestLog(row)),
    };
  }
  const analytics = normalizeAiUsageAnalytics(analyticsResult.data);
  return {
    ready: true,
    error: null,
    window,
    metrics: analytics.metrics,
    user: analytics.users.find((user) => user.userId === userId) ?? null,
    models: analytics.models,
    timeline: analytics.timeline,
    productFeatures: analytics.productFeatures,
    recentRequests: (logsResult.data ?? []).slice(0, 100).map((row) => normalizeRequestLog(row)),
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
