import "server-only";

import { promptBlock } from "./ai-prompt";
import { registeredPrompt } from "./ai-prompt-registry";
import { generateJSON, isLlmConfigured } from "./llm";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import type { ResumeInterviewAnswer, ResumeInterviewQuestion } from "./resume-interview";

const FEEDBACK_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "integer", minimum: 0, maximum: 100 },
    feedback: { type: "string", maxLength: 600 },
    strengths: { type: "array", maxItems: 5, items: { type: "string", maxLength: 180 } },
    risks: { type: "array", maxItems: 5, items: { type: "string", maxLength: 180 } },
    missingKnowledge: { type: "array", maxItems: 5, items: { type: "string", maxLength: 120 } },
    communicationFeedback: { type: "string", maxLength: 300 },
    confidenceFeedback: { type: "string", maxLength: 300 },
    recommendedLearning: { type: "array", maxItems: 5, items: { type: "string", maxLength: 120 } },
    followUpQuestion: { type: ["string", "null"], maxLength: 300 },
  },
  required: ["score", "feedback", "strengths", "risks", "missingKnowledge", "communicationFeedback", "confidenceFeedback", "recommendedLearning", "followUpQuestion"],
  additionalProperties: false,
} as const;

type AiFeedback = { score: number; feedback: string; strengths: string[]; risks: string[]; missingKnowledge: string[]; communicationFeedback: string; confidenceFeedback: string; recommendedLearning: string[]; followUpQuestion: string | null };

export async function refineInterviewAnswerFeedback(userId: string, question: ResumeInterviewQuestion, base: ResumeInterviewAnswer): Promise<ResumeInterviewAnswer> {
  if (isLocalPlaywrightRuntime() || !(await isLlmConfigured())) return base;
  try {
    const result = await generateJSON<AiFeedback>({
      feature: "interview_prep",
      agent: "career",
      userId,
      useCareerMemory: true,
      ...registeredPrompt("interview.answer_evaluate"),
      prompt: [
        promptBlock("question", `${question.question}\nWhy asked: ${question.whyAsked}\nExpected signals: ${(question.expectedSignals ?? []).join(", ") || "not specified"}`, 2_000),
        promptBlock("grounded_evidence", question.evidence ?? "No external evidence supplied", 800),
        promptBlock("candidate_answer", base.answer, 8_000),
        promptBlock("deterministic_rubric", `Baseline score: ${base.score}\nStrengths: ${base.strengths.join("; ") || "none"}\nRisks: ${base.risks.join("; ") || "none"}`, 1_500),
      ].join("\n\n"),
      schema: FEEDBACK_SCHEMA,
      maxTokens: 1_200,
    });
    return {
      ...base,
      score: clamp(Math.round(base.score * 0.65 + result.score * 0.35)),
      feedback: clean(result.feedback, 600) || base.feedback,
      strengths: unique([...base.strengths, ...result.strengths], 6),
      risks: unique([...base.risks, ...result.risks], 6),
      missingKnowledge: unique(result.missingKnowledge, 6),
      communicationFeedback: clean(result.communicationFeedback, 300) || base.communicationFeedback,
      confidenceFeedback: clean(result.confidenceFeedback, 300) || base.confidenceFeedback,
      recommendedLearning: unique(result.recommendedLearning, 6),
      followUpQuestion: clean(result.followUpQuestion, 300) ?? base.followUpQuestion,
    };
  } catch {
    return base;
  }
}

function clean(value: unknown, max: number): string | null { return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) || null : null; }
function unique(values: string[], limit: number): string[] { const seen = new Set<string>(); return values.map((item) => clean(item, 180)).filter((item): item is string => Boolean(item)).filter((item) => { const key = item.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, limit); }
function clamp(value: number): number { return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)); }
