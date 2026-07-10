import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  classifyAiError,
  estimateAiCost,
  sortAiCandidates,
  type AiRoutingCandidate,
} from "../src/lib/ai-routing";
import {
  validateAiFeatureRouteInput,
  validateAiModelInput,
  validateAiProviderInput,
} from "../src/lib/admin-ai";
import { orchestrateText } from "../src/lib/ai-orchestrator";

const base: AiRoutingCandidate = {
  providerSlug: "alpha",
  modelName: "model-a",
  providerPriority: 20,
  modelPriority: 10,
  keyPriority: 10,
  inputCostPerMillion: 2,
  outputCostPerMillion: 4,
  qualityScore: 80,
  latencyScore: 50,
};

const candidates = [
  base,
  { ...base, providerSlug: "cheap", modelName: "model-cheap", inputCostPerMillion: 0.1, outputCostPerMillion: 0.2, qualityScore: 40 },
  { ...base, providerSlug: "fast", modelName: "model-fast", latencyScore: 99, providerPriority: 40 },
  { ...base, providerSlug: "best", modelName: "model-best", qualityScore: 99, providerPriority: 50 },
];

assert.equal(sortAiCandidates(candidates, "cost")[0]?.providerSlug, "cheap");
assert.equal(sortAiCandidates(candidates, "latency")[0]?.providerSlug, "fast");
assert.equal(sortAiCandidates(candidates, "performance")[0]?.providerSlug, "best");
assert.equal(sortAiCandidates(candidates, "priority", ["fast:model-fast"])[0]?.providerSlug, "fast");
assert.deepEqual(sortAiCandidates(candidates, "manual", ["cheap"]).map((item) => item.providerSlug), ["cheap"]);

assert.deepEqual(classifyAiError(401), { kind: "authentication", retrySameCandidate: false });
assert.deepEqual(classifyAiError(429), { kind: "rate_limit", retrySameCandidate: true });
assert.deepEqual(classifyAiError(504), { kind: "timeout", retrySameCandidate: true });
assert.deepEqual(classifyAiError(503), { kind: "provider", retrySameCandidate: true });
assert.equal(estimateAiCost(1_000_000, 500_000, 2, 4), 4);

assert.equal(validateAiProviderInput({
  slug: "openai_compatible",
  name: "Compatible API",
  adapter: "openai_compatible",
  baseUrl: "https://api.example.com/v1",
  enabled: true,
  priority: 10,
  timeoutMs: 30_000,
  maxRetries: 1,
  rateLimitRpm: 100,
  circuitFailureThreshold: 3,
  circuitCooldownSeconds: 60,
}), null);
assert.match(validateAiProviderInput({
  slug: "Bad Slug",
  name: "Bad",
  adapter: "unknown",
  enabled: true,
  priority: 10,
  timeoutMs: 30_000,
  maxRetries: 1,
  circuitFailureThreshold: 3,
  circuitCooldownSeconds: 60,
}) ?? "", /slug/i);

assert.equal(validateAiModelInput({
  providerId: "provider",
  modelId: "model/v1",
  name: "Model",
  enabled: true,
  isDefault: true,
  priority: 10,
  inputCostPerMillion: 1,
  outputCostPerMillion: 2,
  qualityScore: 80,
  latencyScore: 70,
  supportsJson: true,
  supportsStreaming: true,
  supportsVision: false,
}), null);
assert.match(validateAiFeatureRouteInput({
  feature: "resume_check",
  agent: "resume",
  mode: "manual",
  modelChain: [],
  enabled: true,
  maxAttempts: 3,
}) ?? "", /requires at least one/i);

const migration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20260709204154_ai_orchestration.sql"),
  "utf8",
);
for (const table of ["ai_providers", "ai_provider_keys", "ai_models", "ai_feature_routes", "ai_request_logs"]) {
  assert.ok(migration.includes(`create table if not exists public.${table}`), `${table} migration exists`);
  assert.ok(migration.includes(`alter table public.${table} enable row level security`), `${table} enables RLS`);
  assert.ok(migration.includes(`revoke all on table public.${table} from anon, authenticated`), `${table} revokes browser roles`);
  assert.ok(migration.includes(`grant select, insert, update, delete on table public.${table} to service_role`), `${table} grants service role`);
}
assert.ok(!/ai_request_logs[\s\S]{0,800}\b(prompt|system_prompt|response_text)\b/i.test(migration), "request logs omit prompt and response content");
for (const slug of ["openai", "gemini", "anthropic", "xai", "mistral", "groq", "together", "openrouter", "cohere", "deepseek", "ollama", "azure_openai", "aws_bedrock", "vertex_ai"]) {
  assert.ok(migration.includes(`('${slug}'`), `${slug} provider is seeded`);
}

async function checkFailover() {
  const savedEnv = { ...process.env };
  const originalFetch = globalThis.fetch;
  try {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.GEMINI_API_KEY;
  process.env.OPENAI_API_KEY = "test-openai-key";
  process.env.OPENAI_MODEL = "test-openai-model";
  process.env.GROQ_API_KEY = "test-groq-key";
  process.env.GROQ_MODEL = "test-groq-model";

  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("api.openai.com")) {
      return new Response(JSON.stringify({ error: { type: "rate_limit_error" } }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: "fallback complete" } }],
      usage: { prompt_tokens: 12, completion_tokens: 3 },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

    const text = await orchestrateText({
    system: "Test system",
    prompt: "Test prompt",
    feature: "github_readme",
    agent: "github",
    maxTokens: 32,
  });
    assert.equal(text, "fallback complete");
    assert.equal(calls.filter((url) => url.includes("api.openai.com")).length, 2, "transient error retries the primary once");
    assert.equal(calls.filter((url) => url.includes("api.groq.com")).length, 1, "fallback provider completes the request");
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }
}

checkFailover()
  .then(() => console.log("AI orchestration tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
