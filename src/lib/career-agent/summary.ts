import "server-only";

import { registeredPrompt } from "../ai-prompt-registry";
import { generateJSON, isLlmConfigured } from "../llm";
import type { AgentOutput, PlanStep } from "./types";

/**
 * One model call per run, given only the agents' structured facts. Returns null when no provider is
 * configured or the call fails; the caller then uses the deterministic template. The caller also
 * rejects any text that states a number the agents did not produce.
 */
export async function writePlanSummary(userId: string, outputs: readonly AgentOutput[], nextStep: PlanStep | null, fingerprint: string): Promise<string | null> {
  if (!(await isLlmConfigured())) return null;
  try {
    const result = await generateJSON<{ summary: string }>({
      userId,
      feature: "profile_sync",
      agent: "career",
      cacheKey: `career-agent:${fingerprint}`,
      maxTokens: 400,
      ...registeredPrompt("career_agent.plan_summary"),
      prompt: `Agent facts:\n${JSON.stringify(outputs.map((output) => ({ agent: output.agent, headline: output.headline, facts: output.facts })))}\nNext step: ${nextStep?.label ?? "none"}`,
      schema: { type: "object", properties: { summary: { type: "string" } }, required: ["summary"] },
    });
    const summary = typeof result.summary === "string" ? result.summary.trim() : "";
    return summary.length >= 20 && summary.length <= 600 ? summary : null;
  } catch {
    return null;
  }
}
