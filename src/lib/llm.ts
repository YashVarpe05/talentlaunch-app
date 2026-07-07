import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// ─────────────────────────────────────────────────────────────────────
// In-house LLM layer. One thin wrapper the whole AI seam uses.
//
// Providers (first configured key wins):
//   ANTHROPIC_API_KEY → Claude (production choice — best writing quality)
//   GEMINI_API_KEY    → Google Gemini (free tier: aistudio.google.com/apikey
//                       — zero-cost starting phase, rate-limited ~10 req/min)
// Until a key is set, callers fall back to their deterministic mocks
// (zero cost, product still works).
//
// Provider notes:
//  - Claude: adaptive thinking on; no temperature/top_p/top_k (rejected on
//    4.7+); structured outputs via output_config.format.
//  - Gemini: REST generateContent; structured outputs via responseSchema
//    (OpenAPI subset — additionalProperties must be stripped).
//  - model env-configurable via LLM_MODEL; swap without code changes.
// ─────────────────────────────────────────────────────────────────────

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;

export const llmConfigured = Boolean(ANTHROPIC_KEY || GEMINI_KEY);
export const llmProvider: "anthropic" | "gemini" | null = ANTHROPIC_KEY
  ? "anthropic"
  : GEMINI_KEY
    ? "gemini"
    : null;

const MODEL = process.env.LLM_MODEL || (ANTHROPIC_KEY ? "claude-opus-4-8" : "gemini-2.5-flash");

// ── Claude ───────────────────────────────────────────────────────────
let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

async function claudeText(opts: { system: string; prompt: string; maxTokens?: number }): Promise<string> {
  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8192,
    thinking: { type: "adaptive" },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  });
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function claudeJSON(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<string> {
  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8192,
    thinking: { type: "adaptive" },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    output_config: { format: { type: "json_schema", schema: opts.schema } },
  });
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

// ── Gemini ───────────────────────────────────────────────────────────

/** Gemini's responseSchema is an OpenAPI subset — unknown JSON-Schema
 *  keywords like additionalProperties/$schema make the request 400. */
function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (schema && typeof schema === "object") {
    return Object.fromEntries(
      Object.entries(schema)
        .filter(([k]) => k !== "additionalProperties" && k !== "$schema")
        .map(([k, v]) => [k, toGeminiSchema(v)]),
    );
  }
  return schema;
}

async function geminiGenerate(opts: {
  system: string;
  prompt: string;
  maxTokens?: number;
  schema?: Record<string, unknown>;
  thinkingBudget?: number;
}): Promise<string> {
  // Gemini 2.5 "thinking" is ON by default and silently consumes the output
  // token budget — a small maxOutputTokens truncates the JSON. Disable it for
  // short structured calls (thinkingBudget: 0); leave dynamic (-1) otherwise.
  const thinkingBudget = opts.thinkingBudget ?? (opts.maxTokens && opts.maxTokens <= 2048 ? 0 : -1);
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY! },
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
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) {
    throw new Error(
      `Gemini returned no text (finishReason: ${data.candidates?.[0]?.finishReason ?? "unknown"})`,
    );
  }
  return text;
}

// ── Public wrappers (provider-agnostic) ──────────────────────────────

export async function generateText(opts: {
  system: string;
  prompt: string;
  maxTokens?: number;
  thinkingBudget?: number;
}): Promise<string> {
  if (ANTHROPIC_KEY) return claudeText(opts);
  if (GEMINI_KEY) return geminiGenerate(opts);
  throw new Error("No LLM configured — set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY.");
}

/** JSON-schema-constrained generation — the provider guarantees the shape. */
export async function generateJSON<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  thinkingBudget?: number;
}): Promise<T> {
  if (ANTHROPIC_KEY) return JSON.parse(await claudeJSON(opts)) as T;
  if (GEMINI_KEY) return JSON.parse(await geminiGenerate(opts)) as T;
  throw new Error("No LLM configured — set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY.");
}
