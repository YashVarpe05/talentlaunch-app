import "server-only";

import {
  isAiConfigured,
  orchestrateText,
  testAiProvider,
  withAiRequestContext,
  type AiGenerateOptions,
} from "./ai-orchestrator";
import { parseStructuredAiResponse } from "./ai-json";

export { testAiProvider, withAiRequestContext };

export async function isLlmConfigured(): Promise<boolean> {
  return isAiConfigured();
}

const TEXT_RESPONSE_SCHEMA = {
  type: "object",
  properties: { content: { type: "string" } },
  required: ["content"],
  additionalProperties: false,
} as const;

export async function generateText(opts: AiGenerateOptions): Promise<string> {
  const result = await generateJSON<{ content: string }>({ ...opts, schema: TEXT_RESPONSE_SCHEMA });
  return result.content.trim();
}

export async function generateJSON<T>(
  opts: AiGenerateOptions & { schema: Record<string, unknown> },
): Promise<T> {
  const text = await orchestrateText({
    ...opts,
    validateResponse: (response) => void parseStructuredAiResponse<T>(response, opts.schema),
  });
  return parseStructuredAiResponse<T>(text, opts.schema);
}
