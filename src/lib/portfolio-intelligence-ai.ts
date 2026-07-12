import "server-only";

import { generateJSON, isLlmConfigured } from "./llm";
import { registeredPrompt } from "./ai-prompt-registry";
import type { PortfolioIntelligence, PortfolioRecommendation } from "./portfolio-intelligence";

type Refined = Pick<PortfolioRecommendation, "key" | "title" | "why" | "expectedImpact">;

export async function refinePortfolioRecommendations(userId: string, intelligence: PortfolioIntelligence): Promise<PortfolioIntelligence> {
  if (!intelligence.recommendations.length || !(await isLlmConfigured())) return intelligence;
  try {
    const source = intelligence.recommendations.slice(0, 20).map((item) => ({ key: item.key, category: item.category, priority: item.priority, title: item.title, why: item.why, evidence: item.evidence, expectedImpact: item.expectedImpact, difficulty: item.difficulty, estimatedTime: item.estimatedTime }));
    const result = await generateJSON<{ recommendations: Refined[] }>({
      userId,
      feature: "resume_optimize",
      agent: "career",
      cacheKey: `portfolio-intelligence:${intelligence.sourceFingerprint}`,
      maxTokens: 1_600,
      ...registeredPrompt("portfolio.recommendations"),
      prompt: `Refine only the title, why, and expectedImpact for matching keys.\n${JSON.stringify(source)}`,
      schema: { type: "object", properties: { recommendations: { type: "array", items: { type: "object", properties: { key: { type: "string" }, title: { type: "string" }, why: { type: "string" }, expectedImpact: { type: "string" } }, required: ["key", "title", "why", "expectedImpact"], additionalProperties: false } } }, required: ["recommendations"], additionalProperties: false },
    });
    const refined = new Map(result.recommendations.map((item) => [item.key, item]));
    return { ...intelligence, recommendations: intelligence.recommendations.map((item) => { const value = refined.get(item.key); return value ? { ...item, title: clean(value.title, 180) || item.title, why: clean(value.why, 500) || item.why, expectedImpact: clean(value.expectedImpact, 300) || item.expectedImpact } : item; }) };
  } catch (error) {
    console.error("[portfolio-intelligence] AI recommendation refinement failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return intelligence;
  }
}

function clean(value: unknown, max: number): string { return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : ""; }
