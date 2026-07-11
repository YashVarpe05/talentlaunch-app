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
  aggregateAiUsageRows,
  normalizeAiUsageAnalytics,
  validateAiFeatureRouteInput,
  validateAiModelInput,
  validateAiProviderInput,
} from "../src/lib/admin-ai";
import { orchestrateText } from "../src/lib/ai-orchestrator";
import { generateJSON } from "../src/lib/llm";
import { isStrictJsonSchema, parseStructuredAiResponse } from "../src/lib/ai-json";
import { compactAiContext, promptBlock, talentLaunchSystem } from "../src/lib/ai-prompt";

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

const strictSchema = {
  type: "object",
  properties: { value: { type: "string" } },
  required: ["value"],
  additionalProperties: false,
};
assert.deepEqual(parseStructuredAiResponse('{"value":"ok"}', strictSchema), { value: "ok" });
assert.throws(() => parseStructuredAiResponse("{}", strictSchema), /required/);
assert.throws(() => parseStructuredAiResponse('{"value":"ok","extra":true}', strictSchema), /not allowed/);
assert.equal(isStrictJsonSchema(strictSchema), true);
assert.equal(isStrictJsonSchema({ ...strictSchema, required: [] }), false);

const compacted = compactAiContext(`START${"x".repeat(2_000)}END`, 300);
assert.ok(compacted.length <= 300, "AI context respects its character budget");
assert.ok(compacted.startsWith("START") && compacted.endsWith("END"), "context compaction preserves both ends");
assert.match(compacted, /context truncated/);
assert.match(promptBlock("resume", "Evidence", 100), /^<resume>[\s\S]*<\/resume>$/);
assert.match(talentLaunchSystem("Do the task."), /^You are TalentLaunch AI\./);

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

const usage = normalizeAiUsageAnalytics({
  summary: { requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, estimated_cost: 0.002, active_users: 1, product_events: 8, product_active_users: 2 },
  users: [{ user_id: "user_1", name: "One", email: "one@example.com", current_plan: "full_package", requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, total_tokens: 150, estimated_cost: 0.002, avg_latency_ms: 400, features_used: 2, last_request_at: "2026-07-10T10:00:00Z" }],
  product_users: [{ user_id: "user_1", name: "One", events: 5, features_used: 2 }, { user_id: "user_2", name: "Two", events: 3, features_used: 1 }],
  features: [{ feature: "resume_check", requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, estimated_cost: 0.002 }],
  providers: [{ provider_slug: "openai", requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, estimated_cost: 0.002 }],
  models: [{ provider_slug: "openai", model_name: "model", requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, estimated_cost: 0.002 }],
  timeline: [{ bucket: "2026-07-10T10:00:00Z", requests: 3, attempts: 4, successes: 3, failures: 1, tokens_in: 120, tokens_out: 30, estimated_cost: 0.002 }],
  product_features: [{ feature: "resume_check", events: 5, users: 1 }],
});
assert.equal(usage.metrics.tokensIn + usage.metrics.tokensOut, 150);
assert.equal(usage.users.find((user) => user.userId === "user_1")?.productEvents, 5, "AI and product usage merge by user id");
assert.equal(usage.users.find((user) => user.userId === "user_2")?.totalTokens, 0, "product-only users remain visible");
assert.equal(usage.models[0]?.model_name, "model");
assert.equal(usage.timeline[0]?.tokensOut, 30);

const fallbackUsage = aggregateAiUsageRows({
  window: "30d",
  logs: [
    { request_id: "request_1", user_id: "user_1", feature: "resume_check", provider_slug: "gemini", model_name: "flash", status: "failed", latency_ms: 200, tokens_in: 10, tokens_out: 0, estimated_cost: 0, fallback_from: null, created_at: "2026-07-10T10:00:00Z" },
    { request_id: "request_1", user_id: "user_1", feature: "resume_check", provider_slug: "openai", model_name: "mini", status: "success", latency_ms: 400, tokens_in: 20, tokens_out: 30, estimated_cost: 0.002, fallback_from: "gemini:flash", created_at: "2026-07-10T10:00:01Z" },
    { request_id: "request_2", user_id: "user_2", feature: "github_readme", provider_slug: "gemini", model_name: "flash", status: "success", latency_ms: 100, tokens_in: 5, tokens_out: 15, estimated_cost: 0.001, fallback_from: null, created_at: "2026-07-10T11:00:00Z" },
  ],
  productEvents: [
    { user_id: "user_1", feature: "resume_check", created_at: "2026-07-10T10:00:00Z" },
    { user_id: "user_1", feature: "resume_export", created_at: "2026-07-10T10:10:00Z" },
  ],
  profiles: [
    { id: "user_1", name: "One", email: "one@example.com", current_plan: "full_package" },
    { id: "user_2", name: "Two", email: "two@example.com", current_plan: "free" },
  ],
});
assert.equal(fallbackUsage.metrics.requests, 2, "fallback deduplicates provider attempts into requests");
assert.equal(fallbackUsage.metrics.attempts, 3);
assert.equal(fallbackUsage.metrics.fallbacks, 1);
assert.equal(fallbackUsage.users.find((user) => user.userId === "user_1")?.totalTokens, 60);
assert.equal(fallbackUsage.users.find((user) => user.userId === "user_1")?.productEvents, 2);
assert.equal(fallbackUsage.models.length, 2);

const aiAdminPage = fs.readFileSync(
  path.join(process.cwd(), "src/app/dashboard/admin/ai/page.tsx"),
  "utf8",
);
assert.ok(
  !/formAction=\{[^}]+\}[^>]*\bname=/.test(aiAdminPage),
  "server-action buttons do not override React's action name",
);

const aiSource = fs.readFileSync(path.join(process.cwd(), "src/lib/ai.ts"), "utf8");
const generationCalls = aiSource.match(/generate(?:JSON<[^>]+>|Text)\(/g) ?? [];
assert.equal((aiSource.match(/maxTokens:/g) ?? []).length, generationCalls.length, "every feature prompt has an explicit output budget");
assert.equal((aiSource.match(/system:\s*`/g) ?? []).length, 0, "feature prompts reuse the shared TalentLaunch system policy");
assert.ok(!aiSource.includes("HONESTY_RULES"), "duplicate honesty prompts were removed");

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
const usageMigration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/20260710165256_ai_usage_analytics.sql"),
  "utf8",
);
assert.ok(usageMigration.includes("create or replace function public.get_ai_usage_analytics"));
assert.ok(usageMigration.includes("security invoker"), "usage analytics does not bypass RLS");
assert.ok(usageMigration.includes("from public, anon, authenticated"), "usage analytics is unavailable to browser roles");
assert.ok(usageMigration.includes("to service_role"), "usage analytics is server-only");
assert.ok(!/\b(prompt|response_text|system_prompt)\b/i.test(usageMigration), "usage analytics never stores or returns AI content");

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

async function checkStructuredFallbackAndDeduplication() {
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
    const groqBodies: string[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("api.openai.com")) {
        return new Response(JSON.stringify({
          output: [{ content: [{ type: "output_text", text: "not-json" }] }],
          usage: { input_tokens: 10, output_tokens: 2 },
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      groqBodies.push(String(init?.body ?? ""));
      await new Promise((resolve) => setTimeout(resolve, 10));
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"value":"fallback"}' } }],
        usage: { prompt_tokens: 8, completion_tokens: 3 },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };

    const structured = await generateJSON<{ value: string }>({
      system: "Stable system",
      prompt: "Variable evidence",
      schema: strictSchema,
      feature: "project_metadata",
      agent: "project",
      maxTokens: 64,
    });
    assert.equal(structured.value, "fallback", "malformed primary output falls through to a valid provider");
    assert.equal(calls.filter((url) => url.includes("api.openai.com")).length, 2, "invalid structured output retries once");
    assert.match(groqBodies[0] ?? "", /\\\"value\\\"/, "compatible providers receive the output schema");

    delete process.env.OPENAI_API_KEY;
    calls.length = 0;
    const duplicateRequest = {
      system: "Stable system",
      prompt: "Same evidence",
      feature: "github_readme",
      agent: "github" as const,
      maxTokens: 32,
    };
    const [first, second] = await Promise.all([
      orchestrateText(duplicateRequest),
      orchestrateText(duplicateRequest),
    ]);
    assert.equal(first, second);
    assert.equal(calls.length, 1, "identical in-flight requests share one provider call");
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }
}

checkFailover()
  .then(checkStructuredFallbackAndDeduplication)
  .then(() => console.log("AI orchestration tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
