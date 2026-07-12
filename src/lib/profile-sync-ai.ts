import "server-only";

import { generateJSON, isLlmConfigured } from "./llm";
import { registeredPrompt } from "./ai-prompt-registry";
import type { ProfileSyncSuggestion, UnifiedCareerProfile } from "./profile-sync";

type RefinedSuggestion = Pick<ProfileSyncSuggestion, "key" | "whatChanged" | "why" | "expectedImprovement">;

export async function refineProfileSyncSuggestions(userId: string, profile: UnifiedCareerProfile): Promise<UnifiedCareerProfile> {
  if (!profile.suggestions.length || !(await isLlmConfigured())) return profile;
  try {
    const source = profile.suggestions.slice(0, 24).map((suggestion) => ({
      key: suggestion.key,
      target: suggestion.targetSource,
      operation: suggestion.operation,
      whatChanged: suggestion.whatChanged,
      why: suggestion.why,
      evidence: suggestion.evidence.map((item) => `${item.source}: ${item.value}`).slice(0, 4),
      confidence: suggestion.confidence,
      expectedImprovement: suggestion.expectedImprovement,
    }));
    const result = await generateJSON<{ suggestions: RefinedSuggestion[] }>({
      userId,
      feature: "resume_optimize",
      agent: "resume",
      cacheKey: `profile-sync:${profile.sourceFingerprint}`,
      maxTokens: 1_600,
      ...registeredPrompt("profile_sync.suggestions"),
      prompt: `Refine the wording of these deterministic suggestions. Return only matching keys.\n${JSON.stringify(source)}`,
      schema: {
        type: "object",
        properties: {
          suggestions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                key: { type: "string" },
                whatChanged: { type: "string" },
                why: { type: "string" },
                expectedImprovement: { type: "string" },
              },
              required: ["key", "whatChanged", "why", "expectedImprovement"],
              additionalProperties: false,
            },
          },
        },
        required: ["suggestions"],
        additionalProperties: false,
      },
    });
    const refined = new Map(result.suggestions.map((suggestion) => [suggestion.key, suggestion]));
    return {
      ...profile,
      suggestions: profile.suggestions.map((suggestion) => {
        const wording = refined.get(suggestion.key);
        if (!wording) return suggestion;
        return {
          ...suggestion,
          whatChanged: clean(wording.whatChanged, 180) || suggestion.whatChanged,
          why: clean(wording.why, 500) || suggestion.why,
          expectedImprovement: clean(wording.expectedImprovement, 300) || suggestion.expectedImprovement,
        };
      }),
    };
  } catch (error) {
    console.error("[profile-sync] AI suggestion refinement failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return profile;
  }
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
