import "server-only";

import { promptBlock } from "./ai-prompt";
import { registeredPrompt } from "./ai-prompt-registry";
import { generateJSON, isLlmConfigured } from "./llm";
import type { RecruiterCandidateMatch } from "./recruiter-intelligence";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

const REQUIREMENTS_SCHEMA = {
  type: "object",
  properties: {
    skills: { type: "array", maxItems: 40, items: { type: "string", maxLength: 80 } },
    responsibilities: { type: "array", maxItems: 12, items: { type: "string", maxLength: 240 } },
    interviewQuestions: { type: "array", maxItems: 10, items: { type: "string", maxLength: 300 } },
  },
  required: ["skills", "responsibilities", "interviewQuestions"],
  additionalProperties: false,
} as const;

const INSIGHTS_SCHEMA = {
  type: "object",
  properties: {
    strengths: { type: "array", maxItems: 8, items: { type: "string", maxLength: 180 } },
    risks: { type: "array", maxItems: 8, items: { type: "string", maxLength: 180 } },
    interviewQuestions: { type: "array", maxItems: 8, items: { type: "string", maxLength: 300 } },
    evidenceSummary: { type: "array", maxItems: 8, items: { type: "string", maxLength: 220 } },
  },
  required: ["strengths", "risks", "interviewQuestions", "evidenceSummary"],
  additionalProperties: false,
} as const;

export async function refineRecruiterJobRequirements(userId: string, input: { title: string; description: string; skills: string[]; responsibilities: string[] }): Promise<{ skills: string[]; responsibilities: string[]; interviewQuestions: string[]; source: "ai" | "deterministic" }> {
  const fallback = { skills: input.skills, responsibilities: input.responsibilities, interviewQuestions: input.skills.slice(0, 6).map((skill) => `Describe a real project where you used ${skill}, including your decisions and measurable outcome.`), source: "deterministic" as const };
  if (isLocalPlaywrightRuntime() || !(await isLlmConfigured())) return fallback;
  try {
    const value = await generateJSON<{ skills: string[]; responsibilities: string[]; interviewQuestions: string[] }>({
      feature: "recruiter_job_requirements", agent: "career", userId,
      ...registeredPrompt("recruiter.job_requirements"),
      prompt: [promptBlock("job_title", input.title, 200), promptBlock("job_description", input.description, 20_000), promptBlock("deterministic_signals", JSON.stringify({ skills: input.skills, responsibilities: input.responsibilities }), 5_000)].join("\n\n"),
      schema: REQUIREMENTS_SCHEMA, maxTokens: 1_500,
    });
    return { skills: unique([...input.skills, ...value.skills], 40), responsibilities: unique([...input.responsibilities, ...value.responsibilities], 12), interviewQuestions: unique(value.interviewQuestions, 10), source: "ai" };
  } catch { return fallback; }
}

export async function refineRecruiterCandidateInsights(userId: string, job: { title: string; description: string }, match: RecruiterCandidateMatch): Promise<RecruiterCandidateMatch> {
  if (isLocalPlaywrightRuntime() || !(await isLlmConfigured())) return match;
  try {
    const value = await generateJSON<{ strengths: string[]; risks: string[]; interviewQuestions: string[]; evidenceSummary: string[] }>({
      feature: "recruiter_candidate_match", agent: "career", userId,
      ...registeredPrompt("recruiter.candidate_insights"),
      prompt: [promptBlock("job", JSON.stringify(job), 12_000), promptBlock("deterministic_match", JSON.stringify({ scores: match.scores, strengths: match.strengths, risks: match.potentialRisks, missingSkills: match.missingSkills, projects: match.projectHighlights, evidence: match.evidenceSummary }), 16_000)].join("\n\n"),
      schema: INSIGHTS_SCHEMA, maxTokens: 1_500,
    });
    return { ...match, strengths: unique([...match.strengths, ...value.strengths], 10), potentialRisks: unique([...match.potentialRisks, ...value.risks], 10), interviewRecommendations: unique([...match.interviewRecommendations, ...value.interviewQuestions], 10), evidenceSummary: unique([...match.evidenceSummary, ...value.evidenceSummary], 10) };
  } catch { return match; }
}

function unique(values: string[], limit: number): string[] { const seen = new Set<string>(); return values.map((item) => item.replace(/\s+/g, " ").trim().slice(0, 300)).filter((item) => { const key = item.toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; }).slice(0, limit); }
