import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getIntegrationRuntimeConfig } from "./admin-config";

type LlmRuntimeConfig = {
  anthropicKey: string;
  geminiKey: string;
  model: string;
  provider: "anthropic" | "gemini" | null;
  configured: boolean;
};

async function getLlmRuntimeConfig(): Promise<LlmRuntimeConfig> {
  const config = await getIntegrationRuntimeConfig("llm");
  const anthropicKey = config.anthropic_api_key || "";
  const geminiKey = config.gemini_api_key || "";
  const provider: LlmRuntimeConfig["provider"] = anthropicKey ? "anthropic" : geminiKey ? "gemini" : null;
  const model = config.model || (anthropicKey ? "claude-opus-4-8" : "gemini-2.5-flash");
  return {
    anthropicKey,
    geminiKey,
    model,
    provider,
    configured: Boolean(provider),
  };
}

export async function isLlmConfigured(): Promise<boolean> {
  return (await getLlmRuntimeConfig()).configured;
}

let client: { key: string; instance: Anthropic } | null = null;

function getClient(apiKey: string): Anthropic {
  if (!client || client.key !== apiKey) {
    client = { key: apiKey, instance: new Anthropic({ apiKey }) };
  }
  return client.instance;
}

async function claudeText(
  opts: { system: string; prompt: string; maxTokens?: number },
  config: LlmRuntimeConfig,
): Promise<string> {
  const response = await getClient(config.anthropicKey).messages.create({
    model: config.model,
    max_tokens: opts.maxTokens ?? 8192,
    thinking: { type: "adaptive" },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  });
  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
}

async function claudeJSON(
  opts: {
    system: string;
    prompt: string;
    schema: Record<string, unknown>;
    maxTokens?: number;
  },
  config: LlmRuntimeConfig,
): Promise<string> {
  const response = await getClient(config.anthropicKey).messages.create({
    model: config.model,
    max_tokens: opts.maxTokens ?? 8192,
    thinking: { type: "adaptive" },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    output_config: { format: { type: "json_schema", schema: opts.schema } },
  });
  return response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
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

async function geminiGenerate(
  opts: {
    system: string;
    prompt: string;
    maxTokens?: number;
    schema?: Record<string, unknown>;
    thinkingBudget?: number;
  },
  config: LlmRuntimeConfig,
): Promise<string> {
  const thinkingBudget = opts.thinkingBudget ?? (opts.maxTokens && opts.maxTokens <= 2048 ? 0 : -1);
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
        generationConfig: {
          maxOutputTokens: opts.maxTokens ?? 8192,
          thinkingConfig: { thinkingBudget },
          ...(opts.schema
            ? { responseMimeType: "application/json", responseSchema: toGeminiSchema(opts.schema) }
            : {}),
        },
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini API ${res.status}: ${detail.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) {
    throw new Error(
      `Gemini returned no text (finishReason: ${data.candidates?.[0]?.finishReason ?? "unknown"})`,
    );
  }
  return text;
}

export async function generateText(opts: {
  system: string;
  prompt: string;
  maxTokens?: number;
  thinkingBudget?: number;
}): Promise<string> {
  const config = await getLlmRuntimeConfig();
  if (config.anthropicKey) return claudeText(opts, config);
  if (config.geminiKey) return geminiGenerate(opts, config);
  throw new Error("No LLM configured - set GEMINI_API_KEY or ANTHROPIC_API_KEY.");
}

export async function generateJSON<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  thinkingBudget?: number;
}): Promise<T> {
  const config = await getLlmRuntimeConfig();
  if (config.anthropicKey) return JSON.parse(await claudeJSON(opts, config)) as T;
  if (config.geminiKey) return JSON.parse(await geminiGenerate(opts, config)) as T;
  throw new Error("No LLM configured - set GEMINI_API_KEY or ANTHROPIC_API_KEY.");
}
