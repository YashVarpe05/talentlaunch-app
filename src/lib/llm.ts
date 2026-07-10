import "server-only";

import {
  isAiConfigured,
  orchestrateText,
  testAiProvider,
  withAiRequestContext,
  type AiGenerateOptions,
} from "./ai-orchestrator";

export { testAiProvider, withAiRequestContext };

export async function isLlmConfigured(): Promise<boolean> {
  return isAiConfigured();
}

export async function generateText(opts: AiGenerateOptions): Promise<string> {
  return orchestrateText(opts);
}

function parseJsonResponse<T>(text: string): T {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(unfenced) as T;
}

export async function generateJSON<T>(
  opts: AiGenerateOptions & { schema: Record<string, unknown> },
): Promise<T> {
  return parseJsonResponse<T>(await orchestrateText(opts));
}
