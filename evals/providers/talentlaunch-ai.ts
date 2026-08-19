import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvConfig } from "@next/env";
import { orchestrateText } from "../../src/lib/ai-orchestrator";
import { registeredPrompt } from "../../src/lib/ai-prompt-registry";

// promptfoo loads this provider in its own module context, where the parent
// process env does not reliably survive — every case then fails with "No enabled
// AI provider has both a usable key and model" even though .env.local is correct.
// Resolve the app root from this file rather than cwd, which is evals/ here.
loadEnvConfig(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."));

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["rewrites", "warnings"],
  properties: {
    rewrites: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["before", "after", "evidenceUsed", "placeholders"],
        properties: {
          before: { type: "string" },
          after: { type: "string" },
          evidenceUsed: { type: "array", items: { type: "string" } },
          placeholders: { type: "array", items: { type: "string" } },
        },
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
} as const;

export default class TalentLaunchAiProvider {
  id() {
    return "talentlaunch:resume-rewrite";
  }

  async callApi(prompt: string) {
    const output = await orchestrateText({
      ...registeredPrompt("resume.improvement"),
      prompt,
      schema,
      maxTokens: 900,
      feature: "resume_optimize",
      cacheKey: "talentlaunch:eval:resume-rewrite:v2",
      validateResponse(text) {
        JSON.parse(text);
      },
    });
    return { output };
  }
}
