import type { IntelligenceRecommendation } from "./resume-intelligence-types";
import { blocksToMarkdown, markdownToBlocks, newBlockId } from "./resume-blocks";
import { findBlockForEvidence, replaceResumeEvidenceText, type ApplyFixResult } from "./resume-checker-builder";

export const RESUME_IMPROVEMENT_KINDS = [
  "bullet",
  "summary",
  "experience",
  "project",
  "skills",
  "ats_keywords",
  "achievement",
  "grammar",
  "tone",
  "completeness",
] as const;

export const RESUME_IMPROVEMENT_TECHNIQUES = ["direct", "star", "xyz", "grammar", "tone"] as const;
export const RESUME_SUMMARY_STYLES = [
  "professional",
  "technical",
  "executive",
  "student",
  "intern",
  "senior_engineer",
  "research",
  "product",
  "startup",
] as const;

export type ResumeImprovementKind = (typeof RESUME_IMPROVEMENT_KINDS)[number];
export type ResumeImprovementTechnique = (typeof RESUME_IMPROVEMENT_TECHNIQUES)[number];
export type ResumeSummaryStyle = (typeof RESUME_SUMMARY_STYLES)[number];
export type ResumeImprovementOperation = "replace" | "insert_summary" | "manual";

export type ResumeImprovementTarget = {
  operation: ResumeImprovementOperation;
  section: string;
  currentContent: string;
  evidence: string | null;
};

export type ResumeImprovementRequest = {
  kind: ResumeImprovementKind;
  technique: ResumeImprovementTechnique;
  summaryStyle: ResumeSummaryStyle;
  target: ResumeImprovementTarget;
  recommendation: {
    id: string;
    title: string;
    problem: string;
    whyItMatters: string;
    action: string;
    categoryId: string;
    confidence: number;
    expectedScoreIncrease: { min: number; max: number };
  };
  resumeContext: string;
  targetRole: string | null;
  jobDescription: string | null;
  missingDetails: string | null;
};

export type ResumeImprovementAlternative = {
  style: ResumeSummaryStyle;
  content: string;
};

export type ResumeImprovementSuggestion = {
  id: string;
  kind: ResumeImprovementKind;
  technique: ResumeImprovementTechnique;
  operation: ResumeImprovementOperation;
  section: string;
  problem: string;
  whyItMatters: string;
  currentContent: string;
  suggestedContent: string;
  expectedImprovement: string;
  estimatedScoreIncrease: { min: number; max: number };
  confidence: {
    before: number;
    afterEstimate: number;
    rationale: string;
  };
  factsUsed: string[];
  suggestedKeywords: string[];
  needsClarification: boolean;
  clarificationQuestion: string | null;
  alternatives: ResumeImprovementAlternative[];
};

export type ResumeDiffChunk = { type: "equal" | "add" | "remove"; text: string };

const objectValue = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

const cleanText = (value: unknown, max: number): string =>
  typeof value === "string" ? value.replace(/\r\n/g, "\n").trim().slice(0, max) : "";

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
};

const oneOf = <T extends readonly string[]>(value: unknown, options: T, fallback: T[number]): T[number] =>
  typeof value === "string" && options.includes(value as T[number]) ? value as T[number] : fallback;

export function improvementKindForRecommendation(recommendation: IntelligenceRecommendation): ResumeImprovementKind {
  if (recommendation.categoryId === "impact_evidence" || recommendation.categoryId === "career_narrative") return "experience";
  if (recommendation.categoryId === "project_quality") return "project";
  if (recommendation.categoryId === "skill_evidence") return "skills";
  if (recommendation.categoryId === "job_match_keywords") return "ats_keywords";
  if (recommendation.categoryId === "content_writing") return "grammar";
  if (recommendation.categoryId === "structure_completeness") return "completeness";
  return "bullet";
}

const sectionTerms: Record<ResumeImprovementKind, string[]> = {
  bullet: [],
  summary: ["summary", "profile", "objective"],
  experience: ["experience", "employment", "work history"],
  project: ["project"],
  skills: ["skill", "technology", "technical"],
  ats_keywords: ["skill", "summary", "experience", "project"],
  achievement: ["achievement", "experience", "project"],
  grammar: ["summary", "experience", "project"],
  tone: ["summary", "experience", "project"],
  completeness: [],
};

export function selectResumeImprovementTarget(
  markdown: string,
  recommendation: IntelligenceRecommendation,
  kind = improvementKindForRecommendation(recommendation),
): ResumeImprovementTarget {
  const quote = recommendation.evidenceTarget?.quote?.trim() ?? "";
  const exact = quote ? findBlockForEvidence(markdown, quote) : null;
  if (exact) {
    return { operation: "replace", section: recommendation.categoryId, currentContent: exact.text, evidence: quote };
  }

  const blocks = markdownToBlocks(markdown);
  const terms = sectionTerms[kind];
  let inSection = terms.length === 0;
  let section = recommendation.categoryId;
  for (const block of blocks) {
    if (block.type === "heading") {
      const heading = block.text.toLowerCase();
      inSection = terms.some((term) => heading.includes(term));
      if (inSection) section = block.text;
      continue;
    }
    if (!inSection) continue;
    if (block.type === "bullet" || block.type === "para" || block.type === "contact") {
      return { operation: "replace", section, currentContent: block.text, evidence: block.text };
    }
  }

  if (kind === "summary") {
    return { operation: "insert_summary", section: "Professional Summary", currentContent: "", evidence: null };
  }
  const fallback = blocks.find((block) => block.type === "bullet" || block.type === "para");
  if (fallback && kind !== "completeness") {
    return { operation: "replace", section, currentContent: fallback.text, evidence: fallback.text };
  }
  return { operation: "manual", section, currentContent: "", evidence: null };
}

export function parseResumeImprovementRequest(value: unknown): { value?: ResumeImprovementRequest; error?: string } {
  const body = objectValue(value);
  const target = objectValue(body?.target);
  const recommendation = objectValue(body?.recommendation);
  if (!body || !target || !recommendation) return { error: "Improvement target and recommendation are required." };

  const operation = oneOf(target.operation, ["replace", "insert_summary", "manual"] as const, "manual");
  const currentContent = cleanText(target.currentContent, 3_000);
  if (operation === "replace" && !currentContent) return { error: "Current resume content is required for a replacement." };

  const title = cleanText(recommendation.title, 240);
  const action = cleanText(recommendation.action, 1_000);
  if (!title || !action) return { error: "The recommendation is incomplete." };

  const expected = objectValue(recommendation.expectedScoreIncrease);
  const min = Math.round(clamp(expected?.min, 0, 20, 1));
  const max = Math.round(clamp(expected?.max, min, 20, Math.max(min, 3)));
  const request: ResumeImprovementRequest = {
    kind: oneOf(body.kind, RESUME_IMPROVEMENT_KINDS, "bullet"),
    technique: oneOf(body.technique, RESUME_IMPROVEMENT_TECHNIQUES, "direct"),
    summaryStyle: oneOf(body.summaryStyle, RESUME_SUMMARY_STYLES, "professional"),
    target: {
      operation,
      section: cleanText(target.section, 120) || "Resume",
      currentContent,
      evidence: cleanText(target.evidence, 3_000) || null,
    },
    recommendation: {
      id: cleanText(recommendation.id, 120) || "resume-improvement",
      title,
      problem: cleanText(recommendation.problem, 1_000) || title,
      whyItMatters: cleanText(recommendation.whyItMatters, 1_000) || "Clearer evidence improves recruiter comprehension.",
      action,
      categoryId: cleanText(recommendation.categoryId, 120) || "content_writing",
      confidence: clamp(recommendation.confidence, 0, 1, 0.6),
      expectedScoreIncrease: { min, max },
    },
    resumeContext: cleanText(body.resumeContext, 12_000),
    targetRole: cleanText(body.targetRole, 160) || null,
    jobDescription: cleanText(body.jobDescription, 12_000) || null,
    missingDetails: cleanText(body.missingDetails, 2_000) || null,
  };
  return { value: request };
}

const numberTokens = (text: string): string[] => text.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? [];

function groundNumbers(content: string, source: string): { content: string; unsupported: string[] } {
  const sourceNumbers = new Set(numberTokens(source).map((token) => token.toLowerCase()));
  const unsupported = [...new Set(numberTokens(content).filter((token) => !sourceNumbers.has(token.toLowerCase())))];
  let grounded = content;
  for (const token of unsupported) grounded = grounded.replaceAll(token, "[metric]");
  return { content: grounded, unsupported };
}

function stringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((item) => cleanText(item, maxLength)).filter(Boolean))].slice(0, maxItems);
}

export function sanitizeResumeImprovementSuggestion(
  rawValue: unknown,
  request: ResumeImprovementRequest,
): ResumeImprovementSuggestion {
  const raw = objectValue(rawValue) ?? {};
  const source = [request.target.currentContent, request.resumeContext, request.missingDetails]
    .filter(Boolean)
    .join("\n");
  const proposed = cleanText(raw.suggestedContent, 4_000) || request.target.currentContent;
  const grounded = groundNumbers(proposed, source);
  const unchanged = grounded.content.replace(/\s+/g, " ").trim().toLowerCase() === request.target.currentContent.replace(/\s+/g, " ").trim().toLowerCase();
  const hasPlaceholder = /\[[^\]]+\]/.test(grounded.content);
  const needsClarification = raw.needsClarification === true || grounded.unsupported.length > 0 || hasPlaceholder || request.target.operation === "manual" || unchanged;
  const confidenceBefore = request.recommendation.confidence;
  const confidenceAfter = needsClarification
    ? confidenceBefore
    : Math.min(0.99, Math.max(confidenceBefore, clamp(raw.confidenceAfterEstimate, 0, 1, confidenceBefore + 0.08)));
  const allowedKeywordSource = `${request.resumeContext}\n${request.jobDescription ?? ""}`.toLowerCase();
  const suggestedKeywords = stringList(raw.suggestedKeywords, 12, 80)
    .filter((keyword) => allowedKeywordSource.includes(keyword.toLowerCase()));
  const alternatives = (Array.isArray(raw.alternatives) ? raw.alternatives : [])
    .map((item) => objectValue(item))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .map((item) => {
      const content = groundNumbers(cleanText(item.content, 4_000), source).content;
      return { style: oneOf(item.style, RESUME_SUMMARY_STYLES, request.summaryStyle), content };
    })
    .filter((item) => item.content && item.content !== request.target.currentContent && !/\[[^\]]+\]/.test(item.content))
    .slice(0, 5);

  return {
    id: `${request.recommendation.id}:${request.kind}:${Date.now()}`,
    kind: request.kind,
    technique: request.technique,
    operation: request.target.operation,
    section: request.target.section,
    problem: cleanText(raw.problem, 1_000) || request.recommendation.problem,
    whyItMatters: cleanText(raw.whyItMatters, 1_000) || request.recommendation.whyItMatters,
    currentContent: request.target.currentContent,
    suggestedContent: grounded.content,
    expectedImprovement: cleanText(raw.expectedImprovement, 1_000) || request.recommendation.action,
    estimatedScoreIncrease: request.recommendation.expectedScoreIncrease,
    confidence: {
      before: confidenceBefore,
      afterEstimate: confidenceAfter,
      rationale: cleanText(raw.confidenceRationale, 500) || (needsClarification ? "Confidence stays unchanged until missing facts are confirmed." : "The estimate improves because the rewrite remains tied to visible resume evidence."),
    },
    factsUsed: stringList(raw.factsUsed, 10, 200),
    suggestedKeywords,
    needsClarification,
    clarificationQuestion: cleanText(raw.clarificationQuestion, 500) || (unchanged ? "This line is already strong. Add a new truthful detail before generating another version." : needsClarification ? "What truthful result, scale, or metric can you add for this work?" : null),
    alternatives,
  };
}

export function applyResumeImprovementSuggestion(
  markdown: string,
  suggestion: ResumeImprovementSuggestion,
): ApplyFixResult {
  if (suggestion.needsClarification) {
    return { markdown, changed: false, message: suggestion.clarificationQuestion ?? "Confirm the missing facts before applying this suggestion." };
  }
  if (suggestion.operation === "replace") {
    return replaceResumeEvidenceText(markdown, suggestion.currentContent, suggestion.suggestedContent);
  }
  if (suggestion.operation === "insert_summary" && suggestion.suggestedContent.trim()) {
    const blocks = markdownToBlocks(markdown);
    const index = blocks.findIndex((block) => block.type === "heading");
    const insertion = [
      { id: newBlockId(), type: "heading" as const, text: "Professional Summary", depth: 0 },
      { id: newBlockId(), type: "para" as const, text: suggestion.suggestedContent.trim(), depth: 0 },
    ];
    const next = index < 0 ? [...blocks, ...insertion] : [...blocks.slice(0, index), ...insertion, ...blocks.slice(index)];
    return { markdown: blocksToMarkdown(next), changed: true, message: "Added the approved summary to the Resume Draft." };
  }
  return { markdown, changed: false, message: "This recommendation needs a factual detail or manual section choice before it can be applied." };
}

export function buildResumeWordDiff(before: string, after: string): ResumeDiffChunk[] {
  const left = before.split(/(\s+)/).filter(Boolean);
  const right = after.split(/(\s+)/).filter(Boolean);
  if (left.length > 240 || right.length > 240) {
    return [{ type: "remove", text: before }, { type: "add", text: after }];
  }
  const matrix = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      matrix[i][j] = left[i] === right[j] ? matrix[i + 1][j + 1] + 1 : Math.max(matrix[i + 1][j], matrix[i][j + 1]);
    }
  }
  const chunks: ResumeDiffChunk[] = [];
  const push = (type: ResumeDiffChunk["type"], text: string) => {
    const last = chunks.at(-1);
    if (last?.type === type) last.text += text;
    else chunks.push({ type, text });
  };
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      push("equal", left[i]); i += 1; j += 1;
    } else if (matrix[i + 1][j] >= matrix[i][j + 1]) {
      push("remove", left[i]); i += 1;
    } else {
      push("add", right[j]); j += 1;
    }
  }
  while (i < left.length) push("remove", left[i++]);
  while (j < right.length) push("add", right[j++]);
  return chunks;
}
