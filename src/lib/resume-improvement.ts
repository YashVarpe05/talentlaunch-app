import type { IntelligenceRecommendation } from "./resume-intelligence-types";
import type { ResumeBuilderEvidenceClaim } from "./resume-improvement-plan";
import { blocksToMarkdown, markdownToBlocks, newBlockId } from "./resume-blocks";
import { reconcileBuilderDocument, synchronizeBuilderSections } from "./resume-builder-document";
import { findBlockForEvidence, replaceResumeEvidenceText, type ApplyFixResult } from "./resume-checker-builder";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";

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
  canonicalPath: string | null;
  itemId: string | null;
};

export type ResumeImprovementFocusTarget = {
  text: string;
  section: string | null;
  occurrence: number;
};

export type ResumeImprovementConfirmedFact = { label: string; value: string };

export const RESUME_IMPROVEMENT_FACT_LABELS = ["Outcome", "Scope", "Ownership", "Method", "Quality"] as const;
export type ResumeImprovementFactLabel = (typeof RESUME_IMPROVEMENT_FACT_LABELS)[number];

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
  confirmedFacts: ResumeImprovementConfirmedFact[];
  profileVersionId: string | null;
  resumeVersionId: string | null;
  evidenceClaimIds: string[];
  evidence: ResumeBuilderEvidenceClaim[];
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
  canonicalPath: string | null;
  itemId: string | null;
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
  evidence: ResumeBuilderEvidenceClaim[];
  groundingIssues: string[];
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

export function buildResumeImprovementFocusTarget(
  document: CanonicalResumeDocument,
  target: Pick<ResumeImprovementTarget, "currentContent" | "canonicalPath" | "itemId" | "section">,
): ResumeImprovementFocusTarget | null {
  const text = target.currentContent.replace(/\s+/g, " ").trim();
  if (!text) return null;
  const sectionType = target.canonicalPath?.startsWith("/summary")
    ? "summary"
    : target.canonicalPath?.match(/^\/(experience|projects|education|volunteering|skills)/)?.[1] ?? null;
  const section = sectionType
    ? synchronizeBuilderSections(document).sections.find((entry) => entry.type === sectionType)
    : null;
  if (!section) return { text, section: target.section || null, occurrence: 0 };

  const needle = normalizeFocusText(text);
  let targetIndex = target.itemId
    ? section.items.findIndex((item) => item.id === target.itemId && normalizeFocusText(item.text).includes(needle))
    : -1;
  if (targetIndex < 0) targetIndex = section.items.findIndex((item) => normalizeFocusText(item.text).includes(needle));
  const occurrence = targetIndex <= 0
    ? 0
    : section.items.slice(0, targetIndex).reduce((total, item) => total + countTextOccurrences(normalizeFocusText(item.text), needle), 0);
  return { text, section: section.heading, occurrence };
}

function normalizeFocusText(value: string): string {
  return value.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

function countTextOccurrences(value: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let offset = 0;
  while ((offset = value.indexOf(needle, offset)) >= 0) {
    count += 1;
    offset += needle.length;
  }
  return count;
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
  document?: CanonicalResumeDocument | null,
): ResumeImprovementTarget {
  const canonical = document ? selectCanonicalTarget(document, recommendation, kind) : null;
  if (canonical) return canonical;

  const quote = recommendation.evidenceTarget?.quote?.trim() ?? "";
  const exact = quote ? findBlockForEvidence(markdown, quote) : null;
  if (exact) {
    return {
      operation: "replace",
      section: recommendation.categoryId,
      currentContent: exact.text,
      evidence: quote,
      canonicalPath: recommendation.evidenceTarget?.canonicalPath ?? null,
      itemId: recommendation.evidenceTarget?.itemId ?? null,
    };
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
      return { operation: "replace", section, currentContent: block.text, evidence: block.text, canonicalPath: null, itemId: null };
    }
  }

  if (kind === "summary") {
    return { operation: "insert_summary", section: "Professional Summary", currentContent: "", evidence: null, canonicalPath: "/summary/text", itemId: null };
  }
  const fallback = blocks.find((block) => block.type === "bullet" || block.type === "para");
  if (fallback && kind !== "completeness") {
    return { operation: "replace", section, currentContent: fallback.text, evidence: fallback.text, canonicalPath: null, itemId: null };
  }
  return { operation: "manual", section, currentContent: "", evidence: null, canonicalPath: null, itemId: null };
}

function selectCanonicalTarget(
  document: CanonicalResumeDocument,
  recommendation: IntelligenceRecommendation,
  kind: ResumeImprovementKind,
): ResumeImprovementTarget | null {
  const evidence = recommendation.evidenceTarget;
  const path = evidence?.canonicalPath ?? "";
  const base = { evidence: evidence?.quote?.trim() || null, itemId: evidence?.itemId ?? null };
  const bullet = path.match(/^\/(experience|projects|education|volunteering)\/(\d+)\/bullets\/(\d+)$/);
  if (bullet) {
    const [, collection, rawEntry, rawBullet] = bullet;
    const entryIndex = Number(rawEntry);
    const bulletIndex = Number(rawBullet);
    const entry = collection === "experience" ? document.experience?.[entryIndex]
      : collection === "projects" ? document.projects?.[entryIndex]
      : collection === "education" ? document.education?.[entryIndex]
      : document.volunteering?.[entryIndex];
    const target = entry?.bullets[bulletIndex];
    if (target?.text.trim()) {
      return {
        operation: "replace",
        section: collection === "projects" ? "Projects" : collection === "education" ? "Education" : collection === "volunteering" ? "Volunteering" : "Experience",
        currentContent: target.text,
        canonicalPath: path,
        itemId: target.id,
        evidence: base.evidence,
      };
    }
  }

  const entry = path.match(/^\/(experience|projects)\/(\d+)$/);
  if (entry) {
    const [, collection, rawIndex] = entry;
    const index = Number(rawIndex);
    if (collection === "experience") {
      const target = document.experience?.[index];
      if (target?.summary?.trim()) return { operation: "replace", section: "Experience", currentContent: target.summary, canonicalPath: `/experience/${index}/summary`, itemId: target.id, evidence: base.evidence };
      const firstBullet = target?.bullets.find((value) => value.text.trim());
      if (target && firstBullet) return { operation: "replace", section: "Experience", currentContent: firstBullet.text, canonicalPath: `/experience/${index}/bullets/${target.bullets.indexOf(firstBullet)}`, itemId: firstBullet.id, evidence: base.evidence };
    } else {
      const target = document.projects?.[index];
      if (target?.description?.trim()) return { operation: "replace", section: "Projects", currentContent: target.description, canonicalPath: `/projects/${index}/description`, itemId: target.id, evidence: base.evidence };
      const firstBullet = target?.bullets.find((value) => value.text.trim());
      if (target && firstBullet) return { operation: "replace", section: "Projects", currentContent: firstBullet.text, canonicalPath: `/projects/${index}/bullets/${target.bullets.indexOf(firstBullet)}`, itemId: firstBullet.id, evidence: base.evidence };
    }
  }

  if (path === "/summary" || path === "/summary/text") {
    if (document.summary?.text.trim()) return { operation: "replace", section: "Professional Summary", currentContent: document.summary.text, canonicalPath: "/summary/text", itemId: document.summary.id, evidence: base.evidence };
    return { operation: "insert_summary", section: "Professional Summary", currentContent: "", canonicalPath: "/summary/text", itemId: null, evidence: base.evidence };
  }

  // Skill and section-level findings need the user to choose the evidence line
  // they want to strengthen; rewriting a skill label or heading would be unsafe.
  if (/^\/(skills|sections)\//.test(path) && kind !== "summary") {
    return { operation: "manual", section: recommendation.categoryId, currentContent: evidence?.quote ?? "", canonicalPath: path, itemId: base.itemId, evidence: base.evidence };
  }
  return null;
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
      canonicalPath: parseCanonicalPath(target.canonicalPath),
      itemId: cleanText(target.itemId, 160) || null,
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
    confirmedFacts: parseConfirmedFacts(body.confirmedFacts),
    profileVersionId: uuid(body.profileVersionId),
    resumeVersionId: uuid(body.resumeVersionId),
    evidenceClaimIds: stringList(body.evidenceClaimIds, 12, 40).filter((id) => /^evidence_[0-9a-f]{8}$/.test(id)),
    evidence: [],
  };
  return { value: request };
}

function parseCanonicalPath(value: unknown): string | null {
  const path = cleanText(value, 240);
  return /^\/(?:summary(?:\/text)?|(?:experience|projects|education|volunteering)\/\d+(?:\/(?:summary|description|bullets\/\d+))?|(?:skills|sections)\/\d+)$/.test(path)
    ? path
    : null;
}

const numberTokens = (text: string): string[] => text.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? [];

function groundNumbers(content: string, source: string): { content: string; unsupported: string[] } {
  const sourceNumbers = new Set(numberTokens(source).map((token) => token.toLowerCase()));
  const unsupported = [...new Set(numberTokens(content).filter((token) => !sourceNumbers.has(token.toLowerCase())))];
  let grounded = content;
  for (const token of unsupported) grounded = grounded.replaceAll(token, "[metric]");
  return { content: grounded, unsupported };
}

function uuid(value: unknown): string | null {
  const text = cleanText(value, 36);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text) ? text : null;
}

function parseConfirmedFacts(value: unknown): ResumeImprovementConfirmedFact[] {
  if (!Array.isArray(value)) return [];
  const aliases = new Map<string, ResumeImprovementFactLabel>([
    ["outcome", "Outcome"],
    ["result", "Outcome"],
    ["scale", "Scope"],
    ["scope", "Scope"],
    ["audience", "Scope"],
    ["ownership", "Ownership"],
    ["method", "Method"],
    ["technology", "Method"],
    ["quality", "Quality"],
    ["validation", "Quality"],
  ]);
  const facts = new Map<ResumeImprovementFactLabel, string>();
  for (const raw of value) {
    const item = objectValue(raw);
    if (!item) continue;
    const label = aliases.get(cleanText(item.label, 80).toLowerCase());
    const fact = cleanText(item.value, 500);
    if (label && fact && !facts.has(label)) facts.set(label, fact);
  }
  return RESUME_IMPROVEMENT_FACT_LABELS
    .filter((label) => facts.has(label))
    .map((label) => ({ label, value: facts.get(label)! }));
}

function evidenceText(evidence: ResumeBuilderEvidenceClaim[]): string {
  return evidence.flatMap((claim) => [
    claim.claim,
    ...claim.sources.filter((source) => source.source !== "applications" && source.status === "found").flatMap((source) => [source.summary, ...source.evidence]),
  ]).join("\n");
}

function unsupportedGroundingFacts(content: string, source: string): string[] {
  const normalizedSource = source.toLowerCase();
  const urls = content.match(/https?:\/\/[^\s)\]}>,]+/gi) ?? [];
  const dates = content.match(/\b(?:19|20)\d{2}\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(?:19|20)?\d{2}\b/gi) ?? [];
  const organizations = [...content.matchAll(/\bat\s+([A-Z][\w&.+-]+(?:\s+[A-Z][\w&.+-]+){0,4})/g)].map((match) => match[1]);
  const skills = findKnownResumeSkills(content);
  return [...new Set([...urls, ...dates, ...organizations, ...skills].filter((fact) => !normalizedSource.includes(fact.toLowerCase())))].slice(0, 12);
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
  const confirmed = request.confirmedFacts.map((fact) => `${fact.label}: ${fact.value}`).join("\n");
  const source = [request.target.currentContent, request.resumeContext, request.missingDetails, confirmed, evidenceText(request.evidence)]
    .filter(Boolean)
    .join("\n");
  const proposed = cleanText(raw.suggestedContent, 4_000) || request.target.currentContent;
  const grounded = groundNumbers(proposed, source);
  const groundingIssues = [...new Set([...grounded.unsupported, ...unsupportedGroundingFacts(grounded.content, source)])];
  const unchanged = grounded.content.replace(/\s+/g, " ").trim().toLowerCase() === request.target.currentContent.replace(/\s+/g, " ").trim().toLowerCase();
  const hasPlaceholder = /\[[^\]]+\]/.test(grounded.content);
  const needsClarification = raw.needsClarification === true || groundingIssues.length > 0 || hasPlaceholder || request.target.operation === "manual" || unchanged;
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
    canonicalPath: request.target.canonicalPath,
    itemId: request.target.itemId,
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
    evidence: request.evidence,
    groundingIssues,
  };
}

export function reviewResumeImprovementSuggestionEdit(
  suggestion: ResumeImprovementSuggestion,
  editedContent: string,
  confirmedFacts: ResumeImprovementConfirmedFact[],
): ResumeImprovementSuggestion {
  const content = cleanText(editedContent, 4_000);
  const confirmed = confirmedFacts.map((fact) => `${fact.label}: ${fact.value}`).join("\n");
  const trustedOriginal = suggestion.needsClarification ? "" : suggestion.suggestedContent;
  const source = [
    suggestion.currentContent,
    trustedOriginal,
    confirmed,
    evidenceText(suggestion.evidence),
    suggestion.suggestedKeywords.join("\n"),
  ].filter(Boolean).join("\n");
  const grounded = groundNumbers(content, source);
  const groundingIssues = [...new Set([
    ...grounded.unsupported,
    ...unsupportedGroundingFacts(grounded.content, source),
  ])];
  const unchanged = normalizeComparable(grounded.content) === normalizeComparable(suggestion.currentContent);
  const hasPlaceholder = /\[[^\]]+\]/.test(grounded.content);
  const needsClarification = !grounded.content || unchanged || hasPlaceholder || groundingIssues.length > 0;
  const clarificationQuestion = !grounded.content
    ? "Enter a factual rewrite before applying this suggestion."
    : unchanged
      ? "The edited suggestion still matches the current Resume line. Add one truthful improvement."
      : hasPlaceholder
        ? "Replace every placeholder with a fact you can defend, or remove it."
        : groundingIssues.length > 0
          ? `Confirm or remove the unsupported detail${groundingIssues.length === 1 ? "" : "s"}: ${groundingIssues.join(", ")}.`
          : null;

  return {
    ...suggestion,
    suggestedContent: grounded.content,
    factsUsed: [...new Set([
      ...suggestion.factsUsed,
      ...confirmedFacts.map((fact) => `${fact.label}: ${fact.value}`),
    ])],
    groundingIssues,
    needsClarification,
    clarificationQuestion,
    confidence: {
      ...suggestion.confidence,
      afterEstimate: needsClarification ? suggestion.confidence.before : suggestion.confidence.afterEstimate,
      rationale: needsClarification
        ? "The edited version remains provisional until every new claim is supported."
        : suggestion.confidence.rationale,
    },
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

export type ApplyResumeDocumentResult = ApplyFixResult & {
  document: CanonicalResumeDocument;
  focusText: string | null;
};

export function applyResumeImprovementSuggestionToDocument(
  document: CanonicalResumeDocument,
  suggestion: ResumeImprovementSuggestion,
): ApplyResumeDocumentResult {
  const unchanged = (message: string): ApplyResumeDocumentResult => ({ document, markdown: "", changed: false, message, focusText: null });
  if (suggestion.needsClarification) return unchanged(suggestion.clarificationQuestion ?? "Confirm the missing facts before applying this suggestion.");
  const nextText = suggestion.suggestedContent.replace(/\s+/g, " ").trim();
  if (!nextText) return unchanged("The suggestion is empty and was not applied.");

  if (suggestion.operation === "insert_summary") {
    if (document.summary?.text.trim()) return unchanged("The summary changed after this suggestion was generated. Review it again before applying.");
    const next = reconcileBuilderDocument(document, {
      ...document,
      summary: { id: suggestion.itemId ?? globalThis.crypto.randomUUID(), text: nextText, evidenceRefs: [], sourceRefs: [] },
    });
    return { document: next, markdown: "", changed: true, message: "Added the approved summary to the exact Resume section.", focusText: nextText };
  }

  if (suggestion.operation !== "replace" || !suggestion.canonicalPath) {
    return unchanged("This suggestion does not have a safe canonical target. Locate the line and edit it manually.");
  }

  const resolved = resolveDocumentTarget(document, suggestion.canonicalPath);
  if (!resolved) return unchanged("The target line no longer exists. Refresh the recommendation before applying it.");
  if (suggestion.itemId && resolved.itemId !== suggestion.itemId) return unchanged("The target item changed after this suggestion was generated. Refresh it before applying.");
  if (normalizeComparable(resolved.text) !== normalizeComparable(suggestion.currentContent)) {
    return unchanged("The target text changed after this suggestion was generated. Refresh it before applying.");
  }
  if (normalizeComparable(resolved.text) === normalizeComparable(nextText)) return unchanged("The suggested text already matches the Resume Draft.");

  const next = reconcileBuilderDocument(document, resolved.replace(nextText));
  return { document: next, markdown: "", changed: true, message: `Applied the approved change to ${resumeImprovementLocationLabel(suggestion)}.`, focusText: nextText };
}

type ResolvedDocumentTarget = {
  itemId: string;
  text: string;
  replace: (text: string) => CanonicalResumeDocument;
};

function resolveDocumentTarget(document: CanonicalResumeDocument, path: string): ResolvedDocumentTarget | null {
  if (path === "/summary" || path === "/summary/text") {
    const summary = document.summary;
    return summary ? { itemId: summary.id, text: summary.text, replace: (text) => ({ ...document, summary: { ...summary, text } }) } : null;
  }

  const field = path.match(/^\/(experience|projects)\/(\d+)\/(summary|description)$/);
  if (field) {
    const [, collection, rawIndex, key] = field;
    const index = Number(rawIndex);
    if (collection === "experience" && key === "summary") {
      const entries = [...(document.experience ?? [])];
      const entry = entries[index];
      if (!entry?.summary) return null;
      return { itemId: entry.id, text: entry.summary, replace: (text) => { entries[index] = { ...entry, summary: text }; return { ...document, experience: entries }; } };
    }
    if (collection === "projects" && key === "description") {
      const entries = [...(document.projects ?? [])];
      const entry = entries[index];
      if (!entry?.description) return null;
      return { itemId: entry.id, text: entry.description, replace: (text) => { entries[index] = { ...entry, description: text }; return { ...document, projects: entries }; } };
    }
  }

  const bullet = path.match(/^\/(experience|projects|education|volunteering)\/(\d+)\/bullets\/(\d+)$/);
  if (!bullet) return null;
  const [, collection, rawEntry, rawBullet] = bullet;
  const entryIndex = Number(rawEntry);
  const bulletIndex = Number(rawBullet);
  if (collection === "experience" || collection === "volunteering") {
    const entries = [...(collection === "experience" ? document.experience ?? [] : document.volunteering ?? [])];
    const entry = entries[entryIndex];
    const target = entry?.bullets[bulletIndex];
    if (!entry || !target) return null;
    return { itemId: target.id, text: target.text, replace: (text) => {
      const bullets = [...entry.bullets]; bullets[bulletIndex] = { ...target, text }; entries[entryIndex] = { ...entry, bullets };
      return collection === "experience" ? { ...document, experience: entries } : { ...document, volunteering: entries };
    } };
  }
  if (collection === "projects") {
    const entries = [...(document.projects ?? [])];
    const entry = entries[entryIndex];
    const target = entry?.bullets[bulletIndex];
    if (!entry || !target) return null;
    return { itemId: target.id, text: target.text, replace: (text) => { const bullets = [...entry.bullets]; bullets[bulletIndex] = { ...target, text }; entries[entryIndex] = { ...entry, bullets }; return { ...document, projects: entries }; } };
  }
  const entries = [...(document.education ?? [])];
  const entry = entries[entryIndex];
  const target = entry?.bullets[bulletIndex];
  if (!entry || !target) return null;
  return { itemId: target.id, text: target.text, replace: (text) => { const bullets = [...entry.bullets]; bullets[bulletIndex] = { ...target, text }; entries[entryIndex] = { ...entry, bullets }; return { ...document, education: entries }; } };
}

function normalizeComparable(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function resumeImprovementLocationLabel(value: Pick<ResumeImprovementSuggestion, "canonicalPath" | "section">): string {
  const path = value.canonicalPath ?? "";
  const match = path.match(/^\/(experience|projects|education|volunteering)\/(\d+)(?:\/(summary|description|bullets)\/?(\d+)?)?$/);
  if (!match) return value.section || "the selected Resume line";
  const [, collection, rawIndex, field, rawBullet] = match;
  const section = collection === "projects" ? "Project" : collection === "education" ? "Education" : collection === "volunteering" ? "Volunteering" : "Experience";
  const entry = Number(rawIndex) + 1;
  return field === "bullets" && rawBullet != null ? `${section} ${entry}, bullet ${Number(rawBullet) + 1}` : `${section} ${entry}`;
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
