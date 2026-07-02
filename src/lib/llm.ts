import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// ─────────────────────────────────────────────────────────────────────
// In-house LLM layer (Phase 6). One thin wrapper the whole AI seam uses.
// Activates when ANTHROPIC_API_KEY is set; until then callers fall back
// to their deterministic mocks (zero cost, product still works).
//
// Provider notes (per current Claude API guidance):
//  - adaptive thinking on; no temperature/top_p/top_k (rejected on 4.7+)
//  - structured outputs via output_config.format => guaranteed-valid JSON
//  - model env-configurable; swap without code changes
// ─────────────────────────────────────────────────────────────────────

export const llmConfigured = Boolean(process.env.ANTHROPIC_API_KEY);

const MODEL = process.env.LLM_MODEL || "claude-opus-4-8";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

export async function generateText(opts: {
  system: string;
  prompt: string;
  maxTokens?: number;
}): Promise<string> {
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

/** JSON-schema-constrained generation — the API guarantees the shape. */
export async function generateJSON<T>(opts: {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8192,
    thinking: { type: "adaptive" },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    output_config: { format: { type: "json_schema", schema: opts.schema } },
  });
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return JSON.parse(text) as T;
}
