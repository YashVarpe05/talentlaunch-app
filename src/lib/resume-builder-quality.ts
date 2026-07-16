import { DEFAULT_BUILDER_SETTINGS, type ResumeBuilderSettings } from "./resume-templates";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import { joinResumeMarkdown, splitResumeMarkdown } from "./resume-variants";

export type AtsFormatCheck = {
  id: string;
  label: string;
  passed: boolean;
  guidance: string;
};

export type ResumeDocumentQualityMarker = {
  blockId: string;
  recommendationId: string | null;
  tone: "strong" | "watch" | "issue";
  severity: "critical" | "high" | "medium" | "low" | null;
  categoryId: string;
  label: string;
  message: string;
  expectedUserValue: string | null;
  evidence: string | null;
  confidence: number;
  scoreImpact: { min: number; max: number } | null;
};

export function buildResumeDocumentQualityMarkers(
  report: Pick<ResumeIntelligenceReport, "sectionScores" | "recommendations"> | null,
): ResumeDocumentQualityMarker[] {
  if (!report) return [];
  const markers = new Map<string, { rank: number; marker: ResumeDocumentQualityMarker }>();

  for (const section of report.sectionScores) {
    const tone = section.score >= 80 ? "strong" : section.score < 60 ? "issue" : "watch";
    markers.set(section.sectionId, {
      rank: tone === "issue" ? 2 : tone === "watch" ? 1 : 0,
      marker: {
        blockId: section.sectionId,
        recommendationId: null,
        tone,
        severity: null,
        categoryId: "section_quality",
        label: `${section.heading || "Section"}: ${Math.round(section.score)}/100`,
        message: section.issueCount > 0
          ? `${section.issueCount} open ${section.issueCount === 1 ? "issue" : "issues"} in this section.`
          : "This section currently meets the report's quality checks.",
        expectedUserValue: null,
        evidence: null,
        confidence: section.confidence,
        scoreImpact: null,
      },
    });
  }

  const severityRank = { critical: 6, high: 5, medium: 4, low: 3 } as const;
  for (const recommendation of report.recommendations) {
    const blockId = recommendation.evidenceTarget?.itemId;
    if (!blockId) continue;
    const rank = severityRank[recommendation.severity];
    if ((markers.get(blockId)?.rank ?? -1) > rank) continue;
    markers.set(blockId, {
      rank,
      marker: {
        blockId,
        recommendationId: recommendation.recommendationId,
        tone: recommendation.severity === "critical" || recommendation.severity === "high" ? "issue" : "watch",
        severity: recommendation.severity,
        categoryId: recommendation.categoryId,
        label: recommendation.title,
        message: recommendation.action,
        expectedUserValue: recommendation.expectedUserValue,
        evidence: recommendation.evidenceTarget?.quote ?? null,
        confidence: recommendation.confidence,
        scoreImpact: recommendation.expectedMechanicalDelta,
      },
    });
  }

  return [...markers.values()].map((entry) => entry.marker);
}

export function nextResumeQualityBlockId(
  orderedBlockIds: string[],
  markers: Array<Pick<ResumeDocumentQualityMarker, "blockId">>,
  currentBlockId: string | null,
  direction: 1 | -1,
): string | null {
  const markerIds = new Set(markers.map((marker) => marker.blockId));
  const candidates = orderedBlockIds.filter((blockId) => markerIds.has(blockId));
  if (!candidates.length) return null;

  const selectedIndex = currentBlockId ? candidates.indexOf(currentBlockId) : -1;
  if (selectedIndex >= 0) return candidates[(selectedIndex + direction + candidates.length) % candidates.length];

  const currentIndex = currentBlockId ? orderedBlockIds.indexOf(currentBlockId) : -1;
  if (currentIndex < 0) return direction === 1 ? candidates[0] : candidates.at(-1) ?? null;
  if (direction === 1) {
    return candidates.find((blockId) => orderedBlockIds.indexOf(blockId) > currentIndex) ?? candidates[0];
  }
  return [...candidates].reverse().find((blockId) => orderedBlockIds.indexOf(blockId) < currentIndex) ?? candidates.at(-1) ?? null;
}

const SECTION_PRIORITY: Array<[RegExp, number]> = [
  [/summary|profile|objective/i, 0],
  [/skills|technologies|competencies/i, 1],
  [/experience|employment|work history/i, 2],
  [/projects|portfolio/i, 3],
  [/education|academics/i, 4],
  [/certifications|licenses/i, 5],
  [/awards|achievements/i, 6],
  [/publications|research/i, 7],
  [/volunteer|leadership/i, 8],
  [/languages/i, 9],
];

function sectionPriority(heading: string): number {
  return SECTION_PRIORITY.find(([pattern]) => pattern.test(heading))?.[1] ?? 100;
}

export function orderResumeSectionsForAts(markdown: string): string {
  const parts = splitResumeMarkdown(markdown);
  const sections = parts.sections
    .map((section, index) => ({ section, index }))
    .sort((left, right) => sectionPriority(left.section.heading) - sectionPriority(right.section.heading) || left.index - right.index)
    .map(({ section }) => section);
  return joinResumeMarkdown({ ...parts, sections });
}

export function atsSafeBuilderSettings(): ResumeBuilderSettings {
  return { ...DEFAULT_BUILDER_SETTINGS };
}

export function evaluateAtsFormat(markdown: string, settings: ResumeBuilderSettings, pages?: number | null): AtsFormatCheck[] {
  const parts = splitResumeMarkdown(markdown);
  const headings = parts.sections.map((section) => section.heading);
  const header = parts.header;
  const recognizedSections = headings.filter((heading) => SECTION_PRIORITY.some(([pattern]) => pattern.test(heading))).length;
  const hasPrimaryEvidence = headings.some((heading) => /experience|employment|projects|portfolio/i.test(heading));
  const evidenceBeforeEducation = (() => {
    const evidence = headings.findIndex((heading) => /experience|employment|projects|portfolio/i.test(heading));
    const education = headings.findIndex((heading) => /education|academics/i.test(heading));
    return evidence >= 0 && (education < 0 || evidence < education);
  })();
  return [
    { id: "contact", label: "Searchable contact block", passed: /[^\s@]+@[^\s@]+\.[^\s@]+/.test(header) && /\+?[\d() .-]{7,}/.test(header), guidance: "Keep email and phone as selectable text at the top." },
    { id: "sections", label: "Standard section headings", passed: recognizedSections >= 3 && hasPrimaryEvidence, guidance: "Use standard headings and include Experience or Projects." },
    { id: "order", label: "Recruiter-first section order", passed: evidenceBeforeEducation, guidance: "Place Experience or Projects before supporting sections." },
    { id: "layout", label: "Single-column layout", passed: true, guidance: "TalentLaunch exports Builder templates as a linear single column." },
    { id: "headings", label: "Simple ruled headings", passed: settings.headingStyle === "ruled", guidance: "Ruled text headings are the safest visual treatment for parsing." },
    { id: "typography", label: "Readable typography", passed: settings.fontSize !== "large" && settings.lineHeight !== "relaxed", guidance: "Use normal or small text with compact or normal line spacing." },
    { id: "bullets", label: "Standard bullets", passed: settings.bulletStyle === "dot" || settings.bulletStyle === "dash", guidance: "Use standard dots or dashes instead of decorative markers." },
    { id: "length", label: "Practical page length", passed: pages == null || (pages >= 1 && pages <= 2), guidance: "Keep most resumes to one or two pages and prioritize relevant evidence." },
  ];
}

export function estimateScorePath(currentScore: number | null, recommendations: Array<{ expectedMechanicalDelta: { max: number } }>, target = 90) {
  if (currentScore == null) return { gap: null, projectedScore: null, targetReached: false };
  const projectedGain = recommendations.reduce((sum, item) => sum + Math.max(0, item.expectedMechanicalDelta.max), 0);
  const projectedScore = Math.min(100, Math.round(currentScore + projectedGain));
  return {
    gap: Math.max(0, Math.ceil(target - currentScore)),
    projectedScore,
    targetReached: currentScore >= target,
  };
}
