import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { startActiveObservation } from "@langfuse/tracing";
import { getIntegrationRuntimeConfig } from "./admin-config";
import { decryptConfigSecret } from "./config-crypto";
import {
  classifyAiError,
  estimateAiCost,
  sortAiCandidates,
  type AiAdapter,
  type AiAgent,
  type AiRoutingMode,
} from "./ai-routing";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";
import { allowPrivateAiEndpoints, assertSafeOutboundUrl, parseOutboundHttpUrl } from "./network-security";
import { isStrictJsonSchema } from "./ai-json";
import { AI_PROMPT_VERSION } from "./ai-prompt";
import { registeredPrompt, resolveRegisteredPrompt, type AiPromptId } from "./ai-prompt-registry";
import { getCareerAiContextForUser } from "./career-ai-context";

type JsonRecord = Record<string, unknown>;

type ProviderRow = {
  id: string;
  slug: string;
  name: string;
  adapter: AiAdapter;
  base_url: string | null;
  enabled: boolean;
  priority: number;
  timeout_ms: number;
  max_retries: number;
  rate_limit_rpm: number | null;
  circuit_open_until: string | null;
  metadata: JsonRecord | null;
};

type ProviderKeyRow = {
  id: string;
  provider_id: string;
  encrypted_value: string;
  enabled: boolean;
  priority: number;
  circuit_open_until: string | null;
};

type ModelRow = {
  id: string;
  provider_id: string;
  model_id: string;
  name: string;
  enabled: boolean;
  priority: number;
  capabilities: JsonRecord | null;
  input_cost_per_million: number | string;
  output_cost_per_million: number | string;
  quality_score: number;
  latency_score: number;
};

type FeatureRouteRow = {
  feature: string;
  agent: string;
  mode: AiRoutingMode;
  model_chain: unknown;
  enabled: boolean;
  max_attempts: number;
  timeout_ms: number | null;
};

type RuntimeCandidate = {
  providerId: string | null;
  providerSlug: string;
  providerName: string;
  adapter: AiAdapter;
  baseUrl: string;
  providerPriority: number;
  providerMaxRetries: number;
  timeoutMs: number;
  rateLimitRpm: number | null;
  providerMetadata: JsonRecord;
  keyId: string | null;
  apiKey: string;
  keyPriority: number;
  modelId: string | null;
  modelName: string;
  modelLabel: string;
  modelPriority: number;
  capabilities: JsonRecord;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  qualityScore: number;
  latencyScore: number;
};

type ResolvedRouting = {
  agent: AiAgent;
  mode: AiRoutingMode;
  maxAttempts: number;
  candidates: RuntimeCandidate[];
};

type DatabaseRouting = {
  route: FeatureRouteRow | null;
  candidates: RuntimeCandidate[];
  knownProviderSlugs: string[];
};

export type AiGenerateOptions = {
  system: string;
  promptId?: AiPromptId;
  promptVersion?: number;
  promptExperimentId?: string | null;
  promptVariant?: "control" | "challenger";
  prompt: string;
  schema?: Record<string, unknown>;
  maxTokens?: number;
  thinkingBudget?: number;
  feature?: string;
  agent?: AiAgent;
  userId?: string;
  cacheKey?: string;
  useCareerMemory?: boolean;
  validateResponse?: (text: string) => void;
};

type ProviderResult = {
  text: string;
  tokensIn: number;
  tokensOut: number;
};

class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "ProviderRequestError";
  }
}

const requestContext = new AsyncLocalStorage<{ userId?: string }>();
const inFlightRequests = new Map<string, Promise<string>>();
const databaseRoutingCache = new Map<string, { expiresAt: number; value: Promise<DatabaseRouting> }>();
const ROUTING_CACHE_TTL_MS = 15_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 2_048;
const MAX_OUTPUT_TOKENS = 8_192;
const MAX_SYSTEM_CHARS = 12_000;
const MAX_PROMPT_CHARS = 64_000;
const MEMORY_CONTEXT_FEATURES = new Set(["application_kit", "interview_prep", "cover_letter", "project_metadata", "github_readme"]);

const FEATURE_AGENTS: Record<string, AiAgent> = {
  resume_match: "resume",
  resume_optimize: "resume",
  resume_check: "resume",
  linkedin_analyze: "linkedin",
  github_readme: "github",
  application_kit: "job_description",
  interview_prep: "career",
  cover_letter: "career",
  project_metadata: "project",
};

const ENV_PROVIDERS: Record<
  string,
  { name: string; adapter: AiAdapter; baseUrl: string; keyEnv?: string; modelEnv?: string; defaultModel?: string }
> = {
  openai: {
    name: "OpenAI",
    adapter: "openai_responses",
    baseUrl: "https://api.openai.com/v1",
    keyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: "gpt-5.4-mini",
  },
  xai: { name: "xAI", adapter: "openai_compatible", baseUrl: "https://api.x.ai/v1", keyEnv: "XAI_API_KEY", modelEnv: "XAI_MODEL" },
  mistral: { name: "Mistral AI", adapter: "openai_compatible", baseUrl: "https://api.mistral.ai/v1", keyEnv: "MISTRAL_API_KEY", modelEnv: "MISTRAL_MODEL" },
  groq: { name: "Groq", adapter: "openai_compatible", baseUrl: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", modelEnv: "GROQ_MODEL" },
  cerebras: { name: "Cerebras", adapter: "openai_compatible", baseUrl: "https://api.cerebras.ai/v1", keyEnv: "CEREBRAS_API_KEY", modelEnv: "CEREBRAS_MODEL" },
  together: { name: "Together AI", adapter: "openai_compatible", baseUrl: "https://api.together.xyz/v1", keyEnv: "TOGETHER_API_KEY", modelEnv: "TOGETHER_MODEL" },
  openrouter: { name: "OpenRouter", adapter: "openai_compatible", baseUrl: "https://openrouter.ai/api/v1", keyEnv: "OPENROUTER_API_KEY", modelEnv: "OPENROUTER_MODEL" },
  cohere: { name: "Cohere", adapter: "openai_compatible", baseUrl: "https://api.cohere.ai/compatibility/v1", keyEnv: "COHERE_API_KEY", modelEnv: "COHERE_MODEL" },
  deepseek: { name: "DeepSeek", adapter: "openai_compatible", baseUrl: "https://api.deepseek.com", keyEnv: "DEEPSEEK_API_KEY", modelEnv: "DEEPSEEK_MODEL" },
  ollama: { name: "Ollama", adapter: "openai_compatible", baseUrl: "http://127.0.0.1:11434/v1", modelEnv: "OLLAMA_MODEL" },
};

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function isCircuitOpen(until: string | null): boolean {
  return Boolean(until && Date.parse(until) > Date.now());
}

function routeAgent(feature: string, agent?: AiAgent): AiAgent {
  return agent ?? FEATURE_AGENTS[feature] ?? "career";
}

function fallbackCandidate(
  providerSlug: string,
  apiKey: string,
  modelName: string,
  overrides: Partial<RuntimeCandidate> = {},
): RuntimeCandidate {
  const provider = ENV_PROVIDERS[providerSlug] ?? {
    name: providerSlug,
    adapter: "openai_compatible" as const,
    baseUrl: "",
  };
  return {
    providerId: null,
    providerSlug,
    providerName: provider.name,
    adapter: provider.adapter,
    baseUrl: provider.baseUrl,
    providerPriority: 100,
    providerMaxRetries: 1,
    timeoutMs: 45_000,
    rateLimitRpm: null,
    providerMetadata: providerSlug === "ollama" ? { auth: "none" } : { auth: "bearer" },
    keyId: null,
    apiKey,
    keyPriority: 100,
    modelId: null,
    modelName,
    modelLabel: modelName,
    modelPriority: 100,
    capabilities: { text: true, json: true, stream: true },
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    qualityScore: 50,
    latencyScore: 50,
    ...overrides,
  };
}

// A real provider key is never this short. Placeholder values left in a shell
// profile (a 6-character "freecc" stub, a "changeme", an empty-ish string) would
// otherwise register as a working provider, win a slot in the failover chain by
// priority, and turn every fallback attempt into an instant 401 — leaving the
// app with no usable provider behind the primary and no obvious reason why.
function usableKey(value: string | undefined): string {
  const key = value?.trim() ?? "";
  return key.length >= 20 ? key : "";
}

async function loadEnvironmentCandidates(): Promise<RuntimeCandidate[]> {
  const legacy = await getIntegrationRuntimeConfig("llm");
  const candidates: RuntimeCandidate[] = [];
  const anthropicKey = usableKey(legacy.anthropic_api_key);
  const geminiKey = usableKey(legacy.gemini_api_key);

  if (anthropicKey) {
    candidates.push(
      fallbackCandidate("anthropic", anthropicKey, legacy.model || "claude-opus-4-8", {
        providerName: "Anthropic",
        adapter: "anthropic",
        baseUrl: "https://api.anthropic.com/v1",
        providerPriority: 30,
        providerMetadata: { auth: "api_key" },
      }),
    );
  }
  if (geminiKey) {
    candidates.push(
      fallbackCandidate("gemini", geminiKey, anthropicKey ? "gemini-2.5-flash" : legacy.model || "gemini-2.5-flash", {
        providerName: "Google Gemini",
        adapter: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        providerPriority: 20,
        providerMetadata: { auth: "api_key" },
      }),
    );
  }

// Explicit order beats a magic ternary. Lower wins; the legacy Gemini and
// Anthropic candidates sit at 20 and 30, so anything meant to outrank them must
// be below 20. Groq leads because it is the only provider currently passing all
// four safety cases in `npm run qa:compare-models` — change this when that changes.
const ENV_PROVIDER_PRIORITY: Record<string, number> = { groq: 5, cerebras: 15, openai: 25, cohere: 100 };

  for (const [slug, provider] of Object.entries(ENV_PROVIDERS)) {
    const key = provider.keyEnv ? usableKey(process.env[provider.keyEnv]) : "";
    const model = (provider.modelEnv ? process.env[provider.modelEnv]?.trim() : "") || provider.defaultModel || "";
    if ((!key && slug !== "ollama") || !model) continue;
    candidates.push(
      fallbackCandidate(slug, key || "local", model, {
        providerPriority: ENV_PROVIDER_PRIORITY[slug] ?? 100,
      }),
    );
  }

  return candidates.filter(
    (candidate, index, all) =>
      all.findIndex(
        (entry) => entry.providerSlug === candidate.providerSlug && entry.modelName === candidate.modelName && entry.apiKey === candidate.apiKey,
      ) === index,
  );
}

async function loadDatabaseRouting(
  feature: string,
  options: { providerId?: string; includeDisabled?: boolean } = {},
): Promise<DatabaseRouting> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { route: null, candidates: [], knownProviderSlugs: [] };

  let providerQuery = supabase
      .from("ai_providers")
      .select("id, slug, name, adapter, base_url, enabled, priority, timeout_ms, max_retries, rate_limit_rpm, circuit_open_until, metadata")
      .order("priority");
  if (options.providerId) providerQuery = providerQuery.eq("id", options.providerId);

  const [{ data: providers, error: providerError }, { data: routes, error: routeError }] = await Promise.all([
    providerQuery,
    supabase
      .from("ai_feature_routes")
      .select("feature, agent, mode, model_chain, enabled, max_attempts, timeout_ms")
      .in("feature", [feature, "default"]),
  ]);
  if (providerError || routeError) {
    const error = providerError ?? routeError;
    if (error && !isMissingSchemaError(error)) console.error("[ai-orchestrator] config read failed:", error.message);
    return { route: null, candidates: [], knownProviderSlugs: [] };
  }

  const allProviderRows = (providers ?? []) as ProviderRow[];
  // Only ENABLED rows shadow an environment provider. Including disabled rows
  // here meant a row switched off in the database also blocked the matching
  // .env.local key, so the provider could not serve from either source and
  // nothing said why. Disabling a row should hand over to env, not black-hole it.
  const knownProviderSlugs = allProviderRows.filter((provider) => provider.enabled).map((provider) => provider.slug);
  const providerRows = allProviderRows.filter((provider) =>
    (options.includeDisabled || (provider.enabled && !isCircuitOpen(provider.circuit_open_until)))
    && provider.adapter !== "custom"
  );
  const routeRows = (routes ?? []) as FeatureRouteRow[];
  const route = routeRows.find((entry) => entry.feature === feature && entry.enabled)
    ?? routeRows.find((entry) => entry.feature === "default" && entry.enabled)
    ?? null;
  if (!providerRows.length) return { route, candidates: [], knownProviderSlugs };

  const providerIds = providerRows.map((provider) => provider.id);
  const [{ data: keys, error: keyError }, { data: models, error: modelError }] = await Promise.all([
    supabase
      .from("ai_provider_keys")
      .select("id, provider_id, encrypted_value, enabled, priority, circuit_open_until")
      .in("provider_id", providerIds)
      .eq("enabled", true)
      .order("priority"),
    supabase
      .from("ai_models")
      .select("id, provider_id, model_id, name, enabled, priority, capabilities, input_cost_per_million, output_cost_per_million, quality_score, latency_score")
      .in("provider_id", providerIds)
      .eq("enabled", true)
      .order("priority"),
  ]);
  if (keyError || modelError) {
    const error = keyError ?? modelError;
    if (error && !isMissingSchemaError(error)) console.error("[ai-orchestrator] model/key read failed:", error.message);
    return { route, candidates: [], knownProviderSlugs };
  }

  const keyRows = ((keys ?? []) as ProviderKeyRow[]).filter((key) => !isCircuitOpen(key.circuit_open_until));
  const modelRows = (models ?? []) as ModelRow[];
  const candidates: RuntimeCandidate[] = [];
  const legacy = await getIntegrationRuntimeConfig("llm");

  for (const provider of providerRows) {
    const metadata = asRecord(provider.metadata);
    const auth = typeof metadata.auth === "string" ? metadata.auth : "bearer";
    const providerKeys: { id: string | null; value: string; priority: number }[] = [];
    for (const key of keyRows.filter((entry) => entry.provider_id === provider.id)) {
      try {
        providerKeys.push({ id: key.id, value: decryptConfigSecret(key.encrypted_value), priority: key.priority });
      } catch {
        console.error(`[ai-orchestrator] could not decrypt key for ${provider.slug}`);
      }
    }
    const envName = typeof metadata.env === "string" ? metadata.env : "";
    const envKey = envName ? process.env[envName]?.trim() : "";
    if (envKey && !providerKeys.some((entry) => entry.value === envKey)) {
      providerKeys.push({ id: null, value: envKey, priority: 9_000 });
    }
    const legacyKey = provider.slug === "anthropic"
      ? legacy.anthropic_api_key?.trim()
      : provider.slug === "gemini"
        ? legacy.gemini_api_key?.trim()
        : "";
    if (legacyKey && !providerKeys.some((entry) => entry.value === legacyKey)) {
      providerKeys.push({ id: null, value: legacyKey, priority: 8_000 });
    }
    if (auth === "none" && !providerKeys.length) providerKeys.push({ id: null, value: "local", priority: 100 });
    if (!providerKeys.length) continue;
    providerKeys.sort((a, b) => a.priority - b.priority || Math.random() - 0.5);

    const baseUrl = provider.base_url?.replace(/\/$/, "") ?? "";
    if (!baseUrl) continue;
    try {
      const allowPrivateNetwork = allowPrivateAiEndpoints();
      parseOutboundHttpUrl(baseUrl, { allowHttp: allowPrivateNetwork, allowPrivateNetwork });
    } catch {
      continue;
    }
    for (const model of modelRows.filter((entry) => entry.provider_id === provider.id)) {
      for (const key of providerKeys) {
        candidates.push({
          providerId: provider.id,
          providerSlug: provider.slug,
          providerName: provider.name,
          adapter: provider.adapter,
          baseUrl,
          providerPriority: provider.priority,
          providerMaxRetries: provider.max_retries,
          timeoutMs: route?.timeout_ms ?? provider.timeout_ms,
          rateLimitRpm: provider.rate_limit_rpm,
          providerMetadata: metadata,
          keyId: key.id,
          apiKey: key.value,
          keyPriority: key.priority,
          modelId: model.id,
          modelName: model.model_id,
          modelLabel: model.name,
          modelPriority: model.priority,
          capabilities: asRecord(model.capabilities),
          inputCostPerMillion: Number(model.input_cost_per_million) || 0,
          outputCostPerMillion: Number(model.output_cost_per_million) || 0,
          qualityScore: model.quality_score,
          latencyScore: model.latency_score,
        });
      }
    }
  }
  return { route, candidates, knownProviderSlugs };
}

function loadCachedDatabaseRouting(feature: string): Promise<DatabaseRouting> {
  const cached = databaseRoutingCache.get(feature);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = loadDatabaseRouting(feature);
  databaseRoutingCache.set(feature, { expiresAt: Date.now() + ROUTING_CACHE_TTL_MS, value });
  void value.catch(() => databaseRoutingCache.delete(feature));
  return value;
}

export function clearAiRoutingCache(): void {
  databaseRoutingCache.clear();
}

async function resolveRouting(feature: string, requestedAgent?: AiAgent): Promise<ResolvedRouting> {
  const [{ route, candidates: databaseCandidates, knownProviderSlugs }, environmentCandidates] = await Promise.all([
    loadCachedDatabaseRouting(feature),
    loadEnvironmentCandidates(),
  ]);
  const configuredSlugs = new Set(knownProviderSlugs);
  const candidates = [
    ...databaseCandidates,
    ...environmentCandidates.filter((candidate) => !configuredSlugs.has(candidate.providerSlug)),
  ];
  const mode = route?.mode ?? "priority";
  const chain = asStringArray(route?.model_chain);
  return {
    agent: routeAgent(feature, requestedAgent ?? (route?.agent as AiAgent | undefined)),
    mode,
    maxAttempts: route?.max_attempts ?? 5,
    candidates: sortAiCandidates(candidates, mode, chain),
  };
}

function providerHeaders(candidate: RuntimeCandidate): Record<string, string> {
  const auth = candidate.providerMetadata.auth;
  if (auth === "none") return { "Content-Type": "application/json" };
  if (candidate.adapter === "anthropic") {
    return {
      "Content-Type": "application/json",
      "x-api-key": candidate.apiKey,
      "anthropic-version": "2023-06-01",
    };
  }
  if (auth === "api_key") return { "Content-Type": "application/json", "api-key": candidate.apiKey };
  return { "Content-Type": "application/json", Authorization: `Bearer ${candidate.apiKey}` };
}

function outputTokenLimit(opts: AiGenerateOptions): number {
  const requested = typeof opts.maxTokens === "number" && Number.isFinite(opts.maxTokens)
    ? Math.trunc(opts.maxTokens)
    : DEFAULT_MAX_OUTPUT_TOKENS;
  return Math.max(16, Math.min(MAX_OUTPUT_TOKENS, requested));
}

async function providerRequest<T>(
  candidate: RuntimeCandidate,
  url: string,
  init: () => { body: BodyInit; headers: Record<string, string> },
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), candidate.timeoutMs);
  try {
    const allowPrivateNetwork = allowPrivateAiEndpoints();
    const safeUrl = await assertSafeOutboundUrl(url, {
      allowHttp: allowPrivateNetwork,
      allowPrivateNetwork,
    });
    const { body, headers } = init();
    const response = await fetch(safeUrl, {
      method: "POST",
      headers,
      body,
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as JsonRecord;
      const error = asRecord(payload.error);
      const code = String(error.code ?? error.type ?? payload.code ?? `http_${response.status}`);
      throw new ProviderRequestError(`${candidate.providerName} returned HTTP ${response.status}`, response.status, code.slice(0, 80));
    }
    return await read(response);
  } catch (error) {
    if (error instanceof ProviderRequestError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderRequestError(`${candidate.providerName} request timed out`, 408, "timeout");
    }
    // Preserve the real cause. This catch also covers assertSafeOutboundUrl and
    // JSON.stringify of the request body, which run before any socket is opened,
    // so labelling everything "network request failed" sent anyone debugging a
    // payload or URL-policy rejection off hunting a connectivity problem.
    const detail = error instanceof Error ? error.message : String(error);
    throw new ProviderRequestError(
      `${candidate.providerName} request failed before a response: ${detail}`,
      undefined,
      "request_failed",
      { cause: error },
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function postJson(candidate: RuntimeCandidate, url: string, body: JsonRecord): Promise<JsonRecord> {
  return providerRequest(
    candidate,
    url,
    () => ({ body: JSON.stringify(body), headers: providerHeaders(candidate) }),
    async (response) => (await response.json().catch(() => ({}))) as JsonRecord,
  );
}

function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (schema && typeof schema === "object") {
    return Object.fromEntries(
      Object.entries(schema)
        .filter(([key]) => key !== "additionalProperties" && key !== "$schema")
        .map(([key, value]) => [key, toGeminiSchema(value)]),
    );
  }
  return schema;
}

async function callAnthropic(candidate: RuntimeCandidate, opts: AiGenerateOptions): Promise<ProviderResult> {
  const payload = await postJson(candidate, `${candidate.baseUrl}/messages`, {
    model: candidate.modelName,
    max_tokens: outputTokenLimit(opts),
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    ...(opts.schema ? { output_config: { format: { type: "json_schema", schema: opts.schema } } } : {}),
  });
  const content = Array.isArray(payload.content) ? payload.content : [];
  const text = content
    .map((block) => asRecord(block))
    .filter((block) => block.type === "text")
    .map((block) => String(block.text ?? ""))
    .join("")
    .trim();
  const usage = asRecord(payload.usage);
  return { text, tokensIn: Number(usage.input_tokens) || 0, tokensOut: Number(usage.output_tokens) || 0 };
}

async function callGemini(candidate: RuntimeCandidate, opts: AiGenerateOptions): Promise<ProviderResult> {
  const url = `${candidate.baseUrl}/models/${encodeURIComponent(candidate.modelName)}:generateContent`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), candidate.timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": candidate.apiKey },
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
        generationConfig: {
          maxOutputTokens: outputTokenLimit(opts),
          thinkingConfig: { thinkingBudget: opts.thinkingBudget ?? 0 },
          ...(opts.schema
            ? { responseMimeType: "application/json", responseSchema: toGeminiSchema(opts.schema) }
            : {}),
        },
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as JsonRecord;
    if (!response.ok) {
      const error = asRecord(payload.error);
      throw new ProviderRequestError(`Google Gemini returned HTTP ${response.status}`, response.status, String(error.status ?? error.code ?? `http_${response.status}`));
    }
    const candidates = Array.isArray(payload.candidates) ? payload.candidates.map(asRecord) : [];
    const content = asRecord(candidates[0]?.content);
    const parts = Array.isArray(content.parts) ? content.parts.map(asRecord) : [];
    const text = parts.map((part) => String(part.text ?? "")).join("").trim();
    const usage = asRecord(payload.usageMetadata);
    return {
      text,
      tokensIn: Number(usage.promptTokenCount) || 0,
      tokensOut: Number(usage.candidatesTokenCount) || 0,
    };
  } catch (error) {
    if (error instanceof ProviderRequestError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderRequestError("Google Gemini request timed out", 408, "timeout");
    }
    throw new ProviderRequestError("Google Gemini network request failed", undefined, "network_error");
  } finally {
    clearTimeout(timeout);
  }
}

async function callOpenAiResponses(candidate: RuntimeCandidate, opts: AiGenerateOptions): Promise<ProviderResult> {
  const schemaName = `talentlaunch_${(opts.feature ?? "response").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)}_v${AI_PROMPT_VERSION}`;
  const payload = await postJson(candidate, `${candidate.baseUrl}/responses`, {
    model: candidate.modelName,
    input: [
      { role: "developer", content: opts.system },
      { role: "user", content: opts.prompt },
    ],
    max_output_tokens: outputTokenLimit(opts),
    ...(opts.cacheKey ? { prompt_cache_key: opts.cacheKey } : {}),
    ...(opts.schema
      ? { text: { format: { type: "json_schema", name: schemaName, strict: isStrictJsonSchema(opts.schema), schema: opts.schema } } }
      : {}),
  });
  const output = Array.isArray(payload.output) ? payload.output.map(asRecord) : [];
  const text = output
    .flatMap((item) => (Array.isArray(item.content) ? item.content.map(asRecord) : []))
    .filter((item) => item.type === "output_text")
    .map((item) => String(item.text ?? ""))
    .join("")
    .trim();
  const usage = asRecord(payload.usage);
  return { text, tokensIn: Number(usage.input_tokens) || 0, tokensOut: Number(usage.output_tokens) || 0 };
}

async function callOpenAiCompatible(candidate: RuntimeCandidate, opts: AiGenerateOptions): Promise<ProviderResult> {
  const useJsonMode = Boolean(opts.schema) && candidate.capabilities.json_mode !== false;
  const system = opts.schema
    ? `${opts.system}\nReturn only JSON matching this schema exactly:\n${JSON.stringify(opts.schema)}`
    : opts.system;
  const payload = await postJson(candidate, `${candidate.baseUrl}/chat/completions`, {
    model: candidate.modelName,
    messages: [
      { role: "system", content: system },
      { role: "user", content: opts.prompt },
    ],
    max_tokens: outputTokenLimit(opts),
    stream: false,
    ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
  });
  const choices = Array.isArray(payload.choices) ? payload.choices.map(asRecord) : [];
  const message = asRecord(choices[0]?.message);
  const usage = asRecord(payload.usage);
  return {
    text: String(message.content ?? "").trim(),
    tokensIn: Number(usage.prompt_tokens) || 0,
    tokensOut: Number(usage.completion_tokens) || 0,
  };
}

async function callProvider(candidate: RuntimeCandidate, opts: AiGenerateOptions): Promise<ProviderResult> {
  const result = candidate.adapter === "anthropic"
    ? await callAnthropic(candidate, opts)
    : candidate.adapter === "gemini"
      ? await callGemini(candidate, opts)
      : candidate.adapter === "openai_responses"
        ? await callOpenAiResponses(candidate, opts)
        : await callOpenAiCompatible(candidate, opts);
  if (!result.text) throw new ProviderRequestError(`${candidate.providerName} returned no text`, 502, "empty_response");
  return result;
}

async function callProviderObserved(
  candidate: RuntimeCandidate,
  opts: AiGenerateOptions,
  agent: AiAgent,
  attemptNumber: number,
): Promise<ProviderResult> {
  const feature = opts.feature ?? "default";
  return startActiveObservation(
    `talentlaunch.ai.${feature}`,
    async (generation) => {
      generation.update({
        model: candidate.modelName,
        version: AI_PROMPT_VERSION,
        metadata: {
          feature,
          agent,
          provider: candidate.providerSlug,
          attempt: attemptNumber,
          structured: Boolean(opts.schema),
        },
      });
      try {
        const result = await callProvider(candidate, opts);
        generation.update({
          usageDetails: { input: result.tokensIn, output: result.tokensOut },
          costDetails: {
            total: estimateAiCost(
              result.tokensIn,
              result.tokensOut,
              candidate.inputCostPerMillion,
              candidate.outputCostPerMillion,
            ),
          },
        });
        return result;
      } catch (error) {
        generation.update({ level: "ERROR", statusMessage: "Provider request failed" });
        throw error;
      }
    },
    { asType: "generation" },
  );
}

async function withinProviderRateLimit(candidate: RuntimeCandidate): Promise<boolean> {
  if (!candidate.providerId || !candidate.rateLimitRpm) return true;
  const supabase = getSupabaseAdmin();
  if (!supabase) return true;
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count, error } = await supabase
    .from("ai_request_logs")
    .select("id", { count: "exact", head: true })
    .eq("provider_id", candidate.providerId)
    .or("error_code.is.null,error_code.neq.local_rate_limit")
    .gte("created_at", since);
  return error ? true : (count ?? 0) < candidate.rateLimitRpm;
}

async function startAttemptLog(
  requestId: string,
  feature: string,
  agent: AiAgent,
  mode: AiRoutingMode,
  candidate: RuntimeCandidate,
  attemptNumber: number,
  retryCount: number,
  fallbackFrom: string | null,
  opts: AiGenerateOptions,
  userId?: string,
): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("ai_request_logs")
    .insert({
      request_id: requestId,
      user_id: userId ?? null,
      feature,
      agent,
      mode,
      provider_id: candidate.providerId,
      provider_slug: candidate.providerSlug,
      model_id: candidate.modelId,
      model_name: candidate.modelName,
      key_id: candidate.keyId,
      status: "running",
      attempt_number: attemptNumber,
      retry_count: retryCount,
      fallback_from: fallbackFrom,
      prompt_id: opts.promptId ?? null,
      prompt_version: opts.promptVersion ?? null,
      prompt_experiment_id: opts.promptExperimentId ?? null,
      prompt_variant: opts.promptVariant ?? null,
      context_chars: opts.prompt.length + opts.system.length,
    })
    .select("id")
    .single();
  if (error && !isMissingSchemaError(error)) console.error("[ai-orchestrator] request log insert failed:", error.message);
  return data?.id ? String(data.id) : null;
}

async function finishAttemptLog(
  logId: string | null,
  status: "success" | "failed",
  latencyMs: number,
  result?: ProviderResult,
  cost?: number,
  errorCode?: string,
  errorMessage?: string,
  schemaValid?: boolean | null,
  qualityScore?: number | null,
): Promise<void> {
  if (!logId) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase
    .from("ai_request_logs")
    .update({
      status,
      latency_ms: latencyMs,
      tokens_in: result?.tokensIn ?? null,
      tokens_out: result?.tokensOut ?? null,
      estimated_cost: cost ?? null,
      error_code: errorCode?.slice(0, 80) ?? null,
      error_message: errorMessage?.slice(0, 300) ?? null,
      schema_valid: schemaValid ?? null,
      quality_score: qualityScore ?? (schemaValid === false ? 0 : null),
      completed_at: new Date().toISOString(),
    })
    .eq("id", logId);
}

export function evaluateRuntimeOutput(
  source: string,
  output: string,
  schemaValid: boolean | null,
): { groundingScore: number | null; hallucinationRisk: number | null; qualityScore: number | null } {
  const evidencePattern = /\b(?:https?:\/\/\S+|\d+(?:\.\d+)?%?|(?:19|20)\d{2})\b/gi;
  const normalizeSignal = (value: string) => value.toLowerCase().replace(/[%),.;]+$/, "");
  const sourceSignals = new Set((source.match(evidencePattern) ?? []).map(normalizeSignal));
  const outputSignals = [...new Set((output.match(evidencePattern) ?? []).map(normalizeSignal))];
  const groundingScore = outputSignals.length
    ? Math.round(outputSignals.filter((value) => sourceSignals.has(value)).length / outputSignals.length * 100)
    : null;
  const hallucinationRisk = groundingScore == null ? null : 100 - groundingScore;
  const qualityParts = [schemaValid == null ? null : schemaValid ? 100 : 0, groundingScore]
    .filter((value): value is number => value !== null);
  return {
    groundingScore,
    hallucinationRisk,
    qualityScore: qualityParts.length ? Math.round(qualityParts.reduce((sum, value) => sum + value, 0) / qualityParts.length) : null,
  };
}

async function recordRuntimeQuality(
  logId: string | null,
  requestId: string,
  opts: AiGenerateOptions,
  candidate: RuntimeCandidate,
  schemaValid: boolean | null,
  output: string | null,
): Promise<void> {
  if (!logId || !opts.promptId) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const evaluation = output ? evaluateRuntimeOutput(`${opts.system}\n${opts.prompt}`, output, schemaValid) : { groundingScore: null, hallucinationRisk: null, qualityScore: schemaValid === false ? 0 : null };
  const { error } = await supabase.from("ai_quality_evaluations").insert({
    request_log_id: logId,
    request_id: requestId,
    prompt_id: opts.promptId,
    prompt_version: opts.promptVersion ?? 1,
    experiment_id: opts.promptExperimentId ?? null,
    prompt_variant: opts.promptVariant ?? null,
    provider_slug: candidate.providerSlug,
    model_name: candidate.modelName,
    agent: opts.agent ?? null,
    evaluation_source: "runtime_contract",
    json_valid: schemaValid,
    schema_compliant: schemaValid,
    grounding_score: evaluation.groundingScore,
    hallucination_risk: evaluation.hallucinationRisk,
    quality_score: evaluation.qualityScore,
    metrics: { structured: Boolean(opts.schema), contextChars: opts.prompt.length + opts.system.length },
  });
  if (error && !isMissingSchemaError(error))
    console.error("[ai-orchestrator] quality log insert failed", { code: error.code ?? "unknown" });
}

async function recordAttemptHealth(
  candidate: RuntimeCandidate,
  successful: boolean,
  errorMessage?: string,
): Promise<void> {
  if (!candidate.providerId) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.rpc("record_ai_attempt_result", {
    target_provider_id: candidate.providerId,
    target_key_id: candidate.keyId,
    was_successful: successful,
    failure_message: errorMessage?.slice(0, 300) ?? null,
  });
  if (error && !isMissingSchemaError(error)) console.error("[ai-orchestrator] health update failed:", error.message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestFingerprint(opts: AiGenerateOptions, userId: string | undefined): string {
  return createHash("sha256")
    .update(userId ?? "anonymous")
    .update("\0")
    .update(opts.feature ?? "default")
    .update("\0")
    .update(opts.agent ?? "default")
    .update("\0")
    .update(opts.system)
    .update("\0")
    .update(opts.prompt)
    .update("\0")
    .update(JSON.stringify(opts.schema ?? null))
    .update("\0")
    .update(String(outputTokenLimit(opts)))
    .update("\0")
    .update(String(opts.thinkingBudget ?? "default"))
    .update("\0")
    .update(opts.cacheKey ?? "default")
    .digest("base64url");
}

function defaultPromptCacheKey(feature: string, agent: AiAgent, userId: string | undefined): string {
  const partition = createHash("sha256").update(userId ?? "shared").digest("hex").slice(0, 2);
  return `talentlaunch:${feature}:${agent}:v${AI_PROMPT_VERSION}:${partition}`;
}

async function orchestrateTextUncached(opts: AiGenerateOptions, userId: string | undefined): Promise<string> {
  const feature = opts.feature ?? "default";
  const routing = await resolveRouting(feature, opts.agent);
  const eligibleCandidates = routing.candidates.filter((candidate) =>
    candidate.capabilities.text !== false && (!opts.schema || candidate.capabilities.json !== false)
  );
  if (!eligibleCandidates.length) {
    throw new Error("No enabled AI provider has both a usable key and model.");
  }

  const requestId = randomUUID();
  let attemptNumber = 0;
  let fallbackFrom: string | null = null;
  let lastError: Error | null = null;
  const blockedKeys = new Set<string>();

  for (const candidate of eligibleCandidates) {
    const candidateName = `${candidate.providerSlug}:${candidate.modelName}`;
    const candidateKey = candidate.keyId ?? `environment:${candidate.providerSlug}`;
    if (blockedKeys.has(candidateKey)) continue;
    for (let retry = 0; retry <= candidate.providerMaxRetries; retry += 1) {
      if (attemptNumber >= routing.maxAttempts) break;
      attemptNumber += 1;
      if (!(await withinProviderRateLimit(candidate))) {
        const logId = await startAttemptLog(requestId, feature, routing.agent, routing.mode, candidate, attemptNumber, retry, fallbackFrom, opts, userId);
        await finishAttemptLog(logId, "failed", 0, undefined, undefined, "local_rate_limit", "Configured provider request limit reached");
        lastError = new Error("Configured provider request limit reached");
        break;
      }

      const logId = await startAttemptLog(requestId, feature, routing.agent, routing.mode, candidate, attemptNumber, retry, fallbackFrom, opts, userId);
      const startedAt = Date.now();
      let attemptResult: ProviderResult | undefined;
      try {
        const result = await callProviderObserved(candidate, opts, routing.agent, attemptNumber);
        attemptResult = result;
        try {
          opts.validateResponse?.(result.text);
        } catch {
          throw new ProviderRequestError(`${candidate.providerName} returned an invalid structured response`, 502, "invalid_response");
        }
        const cost = estimateAiCost(
          result.tokensIn,
          result.tokensOut,
          candidate.inputCostPerMillion,
          candidate.outputCostPerMillion,
        );
        const runtimeQuality = evaluateRuntimeOutput(`${opts.system}\n${opts.prompt}`, result.text, opts.schema ? true : null);
        await Promise.all([
          finishAttemptLog(logId, "success", Date.now() - startedAt, result, cost, undefined, undefined, opts.schema ? true : null, runtimeQuality.qualityScore),
          recordAttemptHealth(candidate, true),
          recordRuntimeQuality(logId, requestId, opts, candidate, opts.schema ? true : null, result.text),
        ]);
        return result.text;
      } catch (error) {
        const providerError = error instanceof ProviderRequestError
          ? error
          : new ProviderRequestError("AI provider request failed");
        const classification = classifyAiError(providerError.status, `${providerError.code ?? ""} ${providerError.message}`);
        const safeMessage = `${candidate.providerName} ${classification.kind} failure`;
        const failedCost = attemptResult
          ? estimateAiCost(attemptResult.tokensIn, attemptResult.tokensOut, candidate.inputCostPerMillion, candidate.outputCostPerMillion)
          : undefined;
        await Promise.all([
          finishAttemptLog(
            logId,
            "failed",
            Date.now() - startedAt,
            attemptResult,
            failedCost,
            providerError.code ?? classification.kind,
            safeMessage,
            providerError.code === "invalid_response" ? false : null,
          ),
          recordAttemptHealth(candidate, false, safeMessage),
          recordRuntimeQuality(logId, requestId, opts, candidate, providerError.code === "invalid_response" ? false : null, attemptResult?.text ?? null),
        ]);
        lastError = providerError;
        if (classification.kind === "authentication" || classification.kind === "quota") {
          blockedKeys.add(candidateKey);
        }
        if (!classification.retrySameCandidate || retry >= candidate.providerMaxRetries) break;
        await delay(Math.min(2_000, 200 * 2 ** retry));
      }
    }
    fallbackFrom = candidateName;
    if (attemptNumber >= routing.maxAttempts) break;
  }

  throw new Error(lastError?.message ?? "All configured AI providers failed.");
}

export async function orchestrateText(opts: AiGenerateOptions): Promise<string> {
  const feature = opts.feature ?? "default";
  const userId = opts.userId ?? requestContext.getStore()?.userId;
  const selection = opts.promptId ? await resolveRegisteredPrompt(opts.promptId, userId ?? "anonymous") : null;
  const sourceOpts: AiGenerateOptions = selection ? { ...opts, system: selection.system, promptVersion: selection.version, promptExperimentId: selection.experimentId, promptVariant: selection.variant } : opts;
  if (!sourceOpts.system.trim() || !sourceOpts.prompt.trim()) throw new Error("AI system and prompt are required.");
  if (sourceOpts.system.length > MAX_SYSTEM_CHARS) throw new Error("AI system prompt exceeds the configured limit.");
  if (sourceOpts.prompt.length > MAX_PROMPT_CHARS) throw new Error("AI prompt exceeds the configured context limit.");
  const agent = routeAgent(feature, opts.agent);
  const useCareerMemory = opts.useCareerMemory ?? MEMORY_CONTEXT_FEATURES.has(feature);
  const memory = userId && useCareerMemory ? await getCareerAiContextForUser(userId) : null;
  const memoryHeader = "\n\nCareer Memory context (evidence-backed; do not treat missing evidence as fact):\n";
  const availableMemoryChars = Math.max(0, MAX_PROMPT_CHARS - sourceOpts.prompt.length - memoryHeader.length);
  const memoryPrompt = memory && availableMemoryChars > 0 ? `${memoryHeader}${memory.text.slice(0, availableMemoryChars)}` : "";
  const prompt = `${sourceOpts.prompt}${memoryPrompt}`;
  if (prompt.length > MAX_PROMPT_CHARS) throw new Error("AI prompt exceeds the configured context limit.");
  const defaultCacheKey = `${defaultPromptCacheKey(feature, agent, userId)}${selection ? `:${selection.promptId}:v${selection.version}:${selection.variant}` : ""}`;
  const requestOpts = {
    ...sourceOpts,
    agent,
    prompt,
    cacheKey: opts.cacheKey ?? `${defaultCacheKey}${memory ? `:memory:${memory.fingerprint.slice(0, 16)}` : ""}`,
  };
  const fingerprint = requestFingerprint(requestOpts, userId);
  const existing = inFlightRequests.get(fingerprint);
  if (existing) return existing;

  const request = orchestrateTextUncached(requestOpts, userId);
  inFlightRequests.set(fingerprint, request);
  try {
    return await request;
  } finally {
    if (inFlightRequests.get(fingerprint) === request) inFlightRequests.delete(fingerprint);
  }
}

export async function isAiConfigured(): Promise<boolean> {
  return (await resolveRouting("default")).candidates.length > 0;
}

export function withAiRequestContext<T>(userId: string | undefined, work: () => T): T {
  return requestContext.run({ userId }, work);
}

export async function testAiProvider(providerId: string): Promise<{ ok: boolean; message: string }> {
  const { candidates } = await loadDatabaseRouting("default", { providerId, includeDisabled: true });
  const candidate = candidates.find((entry) => entry.providerId === providerId);
  if (!candidate) return { ok: false, message: "Add an enabled model and key before testing this provider." };
  try {
    const result = await callProvider(candidate, {
      ...registeredPrompt("system.provider_health"),
      prompt: "Health check",
      maxTokens: 16,
      feature: "provider_health",
      agent: "career",
    });
    await recordAttemptHealth(candidate, true);
    return { ok: Boolean(result.text), message: `${candidate.providerName} responded successfully.` };
  } catch (error) {
    await recordAttemptHealth(candidate, false, "Provider health check failed");
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Provider health check failed.",
    };
  }
}

// Audio capabilities. Speech-to-text and realtime calls reuse the same key
// store, routing order, attempt log, and provider health as text generation;
// only the endpoint and the per-minute cost model differ.
const TRANSCRIPTION_PROVIDERS: Record<string, { keyEnv: string; modelEnv: string; model: string; costPerMinute: number }> = {
  openai: { keyEnv: "OPENAI_API_KEY", modelEnv: "OPENAI_TRANSCRIBE_MODEL", model: "gpt-4o-mini-transcribe", costPerMinute: 0.003 },
  groq: { keyEnv: "GROQ_API_KEY", modelEnv: "GROQ_TRANSCRIBE_MODEL", model: "whisper-large-v3-turbo", costPerMinute: 0.04 / 60 },
};
const MAX_TRANSCRIPTION_BYTES = 10 * 1024 * 1024;

export type TranscribeAudioOptions = {
  audio: Blob;
  durationSeconds: number;
  feature: string;
  userId?: string;
  language?: string;
  vocabularyHint?: string;
};

export type TranscriptionResult = { text: string; provider: string; model: string };

function multipartHeaders(candidate: RuntimeCandidate): Record<string, string> {
  const headers = providerHeaders(candidate);
  delete headers["Content-Type"];
  return headers;
}

function audioCostPerMinute(candidate: RuntimeCandidate): number {
  const configured = Number(candidate.capabilities.cost_per_minute);
  return Number.isFinite(configured) && configured >= 0
    ? configured
    : TRANSCRIPTION_PROVIDERS[candidate.providerSlug]?.costPerMinute ?? 0;
}

function transcriptionCandidates(routed: RuntimeCandidate[]): RuntimeCandidate[] {
  const http = routed.filter((candidate) => candidate.adapter === "openai_responses" || candidate.adapter === "openai_compatible");
  // A model row flagged `capabilities.transcription = true` is used as is.
  // Any other OpenAI or Groq key falls back to that provider's speech model,
  // including Groq keys that have no text model configured.
  const explicit = http.filter((candidate) => candidate.capabilities.transcription === true);
  const derived = http
    .filter((candidate) => candidate.capabilities.transcription === undefined && TRANSCRIPTION_PROVIDERS[candidate.providerSlug])
    .map((candidate) => ({ ...candidate, modelId: null, modelName: speechModel(candidate.providerSlug), modelLabel: speechModel(candidate.providerSlug) }));
  const environment = Object.entries(TRANSCRIPTION_PROVIDERS).flatMap(([slug, provider]) => {
    const key = usableKey(process.env[provider.keyEnv]);
    return key ? [fallbackCandidate(slug, key, speechModel(slug))] : [];
  });
  const seen = new Set<string>();
  return [...explicit, ...derived, ...environment].filter((candidate) => {
    const key = `${candidate.providerSlug}\0${candidate.modelName}\0${candidate.apiKey}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function speechModel(providerSlug: string): string {
  const provider = TRANSCRIPTION_PROVIDERS[providerSlug];
  return process.env[provider.modelEnv]?.trim() || provider.model;
}

export async function transcribeAudio(opts: TranscribeAudioOptions): Promise<TranscriptionResult> {
  if (!opts.audio.size || opts.audio.size > MAX_TRANSCRIPTION_BYTES) throw new Error("Audio is empty or too large to transcribe.");
  const feature = opts.feature;
  const userId = opts.userId ?? requestContext.getStore()?.userId;
  const routing = await resolveRouting(feature);
  const candidates = transcriptionCandidates(routing.candidates);
  if (!candidates.length) throw new Error("No enabled AI provider can transcribe audio.");

  const requestId = randomUUID();
  const logOpts: AiGenerateOptions = { system: "", prompt: "", feature };
  const extension = opts.audio.type.includes("mp4") ? "mp4" : opts.audio.type.includes("ogg") ? "ogg" : "webm";
  let attemptNumber = 0;
  let fallbackFrom: string | null = null;
  let lastError: Error | null = null;
  const blockedKeys = new Set<string>();

  for (const candidate of candidates) {
    const candidateKey = candidate.keyId ?? `environment:${candidate.providerSlug}:${candidate.apiKey.slice(-6)}`;
    if (blockedKeys.has(candidateKey)) continue;
    if (attemptNumber >= routing.maxAttempts) break;
    attemptNumber += 1;
    if (!(await withinProviderRateLimit(candidate))) {
      const logId = await startAttemptLog(requestId, feature, routing.agent, routing.mode, candidate, attemptNumber, 0, fallbackFrom, logOpts, userId);
      await finishAttemptLog(logId, "failed", 0, undefined, undefined, "local_rate_limit", "Configured provider request limit reached");
      lastError = new Error("Configured provider request limit reached");
      continue;
    }
    const logId = await startAttemptLog(requestId, feature, routing.agent, routing.mode, candidate, attemptNumber, 0, fallbackFrom, logOpts, userId);
    const startedAt = Date.now();
    try {
      const payload = await providerRequest(
        candidate,
        `${candidate.baseUrl}/audio/transcriptions`,
        () => {
          const form = new FormData();
          form.set("file", opts.audio, `answer.${extension}`);
          form.set("model", candidate.modelName);
          form.set("response_format", "json");
          if (opts.language) form.set("language", opts.language);
          if (opts.vocabularyHint) form.set("prompt", opts.vocabularyHint.slice(0, 800));
          return { body: form, headers: multipartHeaders(candidate) };
        },
        async (response) => (await response.json().catch(() => ({}))) as JsonRecord,
      );
      const text = String(payload.text ?? "").trim();
      if (!text) throw new ProviderRequestError(`${candidate.providerName} returned no transcript`, 502, "empty_response");
      // Bill on the provider's measured duration when it reports one; the
      // client-stated length is only a fallback.
      const usage = asRecord(payload.usage);
      const billedSeconds = usage.type === "duration" && Number(usage.seconds) > 0 ? Number(usage.seconds) : Math.max(0, opts.durationSeconds);
      const cost = audioCostPerMinute(candidate) * billedSeconds / 60;
      await Promise.all([
        finishAttemptLog(logId, "success", Date.now() - startedAt, undefined, cost),
        recordAttemptHealth(candidate, true),
      ]);
      return { text, provider: candidate.providerSlug, model: candidate.modelName };
    } catch (error) {
      const providerError = error instanceof ProviderRequestError ? error : new ProviderRequestError("Transcription request failed");
      const classification = classifyAiError(providerError.status, `${providerError.code ?? ""} ${providerError.message}`);
      const safeMessage = `${candidate.providerName} ${classification.kind} failure`;
      await Promise.all([
        finishAttemptLog(logId, "failed", Date.now() - startedAt, undefined, undefined, providerError.code ?? classification.kind, safeMessage),
        recordAttemptHealth(candidate, false, safeMessage),
      ]);
      lastError = providerError;
      if (classification.kind === "authentication" || classification.kind === "quota") blockedKeys.add(candidateKey);
    }
    fallbackFrom = `${candidate.providerSlug}:${candidate.modelName}`;
  }

  throw new Error(lastError?.message ?? "All configured transcription providers failed.");
}

export type RealtimeCallOptions = {
  feature: string;
  userId: string;
  model: string;
  sdpOffer: string;
  session: JsonRecord;
};

export type RealtimeCall = {
  sdpAnswer: string;
  callId: string | null;
  credentialRef: string;
  logId: string | null;
  provider: string;
  model: string;
};

const REALTIME_CALL_ID = /^[A-Za-z0-9_-]{4,128}$/;

function realtimeCredentialRef(candidate: RuntimeCandidate): string {
  return candidate.keyId ?? `environment:${candidate.providerSlug}`;
}

async function realtimeCandidates(feature: string): Promise<{ routing: ResolvedRouting; candidates: RuntimeCandidate[] }> {
  const routing = await resolveRouting(feature);
  const seen = new Set<string>();
  const environmentKey = usableKey(process.env.OPENAI_API_KEY);
  const environment = environmentKey ? [fallbackCandidate("openai", environmentKey, "realtime")] : [];
  const candidates = [...routing.candidates, ...environment]
    .filter((candidate) => candidate.providerSlug === "openai" && candidate.adapter === "openai_responses")
    .filter((candidate) => {
      if (seen.has(candidate.apiKey)) return false;
      seen.add(candidate.apiKey);
      return true;
    });
  return { routing, candidates };
}

/**
 * Cheap availability checks for the interview UI, so voice and live options are not offered when no
 * enabled provider key could serve them. They only inspect configuration; no provider is called.
 */
export async function canTranscribeAudio(feature: string): Promise<boolean> {
  try {
    return transcriptionCandidates((await resolveRouting(feature)).candidates).length > 0;
  } catch {
    return false;
  }
}

export async function canStartRealtimeCall(feature: string): Promise<boolean> {
  try {
    return (await realtimeCandidates(feature)).candidates.length > 0;
  } catch {
    return false;
  }
}

/**
 * Start an OpenAI Realtime call over WebRTC with the unified interface: the
 * browser's SDP offer and the server-built session configuration are sent from
 * the server with the server's key, so no key or client secret reaches the
 * browser and the client cannot choose the instructions it starts with.
 */
export async function createRealtimeCall(opts: RealtimeCallOptions): Promise<RealtimeCall> {
  const { routing, candidates } = await realtimeCandidates(opts.feature);
  if (!candidates.length) throw new Error("No enabled OpenAI key is available for live calls.");
  const requestId = randomUUID();
  const logOpts: AiGenerateOptions = { system: String(opts.session.instructions ?? ""), prompt: "", feature: opts.feature };
  const safetyIdentifier = createHash("sha256").update(`talentlaunch:${opts.userId}`).digest("hex").slice(0, 32);
  let attemptNumber = 0;
  let lastError: Error | null = null;

  for (const candidate of candidates) {
    if (attemptNumber >= routing.maxAttempts) break;
    attemptNumber += 1;
    const modelCandidate = { ...candidate, modelId: null, modelName: opts.model, modelLabel: opts.model };
    const logId = await startAttemptLog(requestId, opts.feature, routing.agent, routing.mode, modelCandidate, attemptNumber, 0, null, logOpts, opts.userId);
    const startedAt = Date.now();
    try {
      const result = await providerRequest(
        candidate,
        `${candidate.baseUrl}/realtime/calls`,
        () => {
          const form = new FormData();
          form.set("sdp", opts.sdpOffer);
          form.set("session", JSON.stringify({ ...opts.session, type: "realtime", model: opts.model }));
          return { body: form, headers: { ...multipartHeaders(candidate), Accept: "application/sdp", "OpenAI-Safety-Identifier": safetyIdentifier } };
        },
        async (response) => ({ sdp: await response.text(), location: response.headers.get("location") ?? "" }),
      );
      if (!result.sdp.startsWith("v=")) throw new ProviderRequestError(`${candidate.providerName} returned no SDP answer`, 502, "invalid_response");
      const callId = result.location.split("/").filter(Boolean).pop() ?? "";
      await Promise.all([
        finishAttemptLog(logId, "success", Date.now() - startedAt),
        recordAttemptHealth(candidate, true),
      ]);
      return {
        sdpAnswer: result.sdp,
        callId: REALTIME_CALL_ID.test(callId) ? callId : null,
        credentialRef: realtimeCredentialRef(candidate),
        logId,
        provider: candidate.providerSlug,
        model: opts.model,
      };
    } catch (error) {
      const providerError = error instanceof ProviderRequestError ? error : new ProviderRequestError("Realtime call request failed");
      const classification = classifyAiError(providerError.status, `${providerError.code ?? ""} ${providerError.message}`);
      const safeMessage = `${candidate.providerName} ${classification.kind} failure`;
      await Promise.all([
        finishAttemptLog(logId, "failed", Date.now() - startedAt, undefined, undefined, providerError.code ?? classification.kind, safeMessage),
        recordAttemptHealth(candidate, false, safeMessage),
      ]);
      lastError = providerError;
      // Only a rejected key is worth retrying with another key; a bad offer or
      // model fails the same way everywhere.
      if (classification.kind !== "authentication" && classification.kind !== "quota") break;
    }
  }
  throw new Error(lastError?.message ?? "The live call could not be started.");
}

/** End a realtime call server-side. Best effort: the call may already be over. */
export async function hangupRealtimeCall(feature: string, callId: string, credentialRef: string): Promise<boolean> {
  if (!REALTIME_CALL_ID.test(callId)) return false;
  const { candidates } = await realtimeCandidates(feature);
  const candidate = candidates.find((entry) => realtimeCredentialRef(entry) === credentialRef);
  if (!candidate) return false;
  try {
    await providerRequest(
      candidate,
      `${candidate.baseUrl}/realtime/calls/${encodeURIComponent(callId)}/hangup`,
      () => ({ body: "", headers: multipartHeaders(candidate) }),
      async () => true,
    );
    return true;
  } catch {
    return false;
  }
}

/** Record the measured length and estimated cost of a finished realtime call on its attempt log. */
export async function recordRealtimeCallUsage(logId: string | null, durationMs: number, cost: number): Promise<void> {
  if (!logId) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("ai_request_logs")
    .update({ latency_ms: Math.max(0, Math.round(durationMs)), estimated_cost: Math.max(0, cost), completed_at: new Date().toISOString() })
    .eq("id", logId);
  if (error && !isMissingSchemaError(error)) console.error("[ai-orchestrator] realtime usage update failed:", error.message);
}
