import type { CanonicalDateRange, CanonicalResumeDocument } from "./resume-foundation";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import type { ResumeParseEnvelope } from "./resume-parser-types";

export type ResumeReportSnapshot = {
  schemaVersion: "1.0.0";
  candidateName: string | null;
  skills: Array<{
    id: string;
    name: string;
    category: string;
    evidenceCount: number;
  }>;
  experience: Array<{
    id: string;
    role: string;
    organization: string | null;
    location: string | null;
    period: string | null;
    bulletCount: number;
    skills: string[];
  }>;
  education: Array<{
    id: string;
    institution: string | null;
    credential: string | null;
    fieldOfStudy: string | null;
    location: string | null;
    period: string | null;
    grade: string | null;
    honors: string[];
    coursework: string[];
    bulletCount: number;
  }>;
  projects: Array<{
    id: string;
    name: string;
    role: string | null;
    period: string | null;
    bulletCount: number;
    technologies: string[];
    hasEvidenceLink: boolean;
  }>;
  timeline: Array<{
    id: string;
    type: "experience" | "education" | "project" | "certification";
    label: string;
    start: string | null;
    end: string | null;
    isCurrent: boolean;
    confidence: number;
  }>;
};

export type ResumeKeywordAnalysis = {
  required: string[];
  matched: string[];
  evidenced: string[];
  missing: string[];
};

export type ResumeScoreComparison = {
  overallDelta: number | null;
  categories: Array<{
    categoryId: string;
    name: string;
    current: number | null;
    previous: number | null;
    delta: number | null;
  }>;
};

function dateRangeLabel(range: CanonicalDateRange | null): string | null {
  if (!range) return null;
  if (range.display) return range.display;
  const start = range.start?.value ?? null;
  const end = range.isCurrent ? "Present" : range.end?.value ?? null;
  if (start && end) return `${start} - ${end}`;
  return start ?? end;
}

export function buildResumeReportSnapshot(
  parserResult: ResumeParseEnvelope<CanonicalResumeDocument>,
): ResumeReportSnapshot {
  const document = parserResult.document;
  return {
    schemaVersion: "1.0.0",
    candidateName: document.basics.name,
    skills: (document.skills ?? []).map((skill) => ({
      id: skill.id,
      name: skill.displayName,
      category: skill.category,
      evidenceCount: skill.evidenceRefs.length,
    })),
    experience: (document.experience ?? []).map((entry) => ({
      id: entry.id,
      role: entry.role ?? "Experience entry",
      organization: entry.organization,
      location: entry.location,
      period: dateRangeLabel(entry.dateRange),
      bulletCount: entry.bullets.length,
      skills: entry.skills,
    })),
    education: (document.education ?? []).map((entry) => ({
      id: entry.id,
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      location: entry.location,
      period: dateRangeLabel(entry.dateRange),
      grade: entry.grade,
      honors: entry.honors,
      coursework: entry.coursework,
      bulletCount: entry.bullets.length,
    })),
    projects: (document.projects ?? []).map((project) => ({
      id: project.id,
      name: project.name || "Project",
      role: project.role,
      period: dateRangeLabel(project.dateRange),
      bulletCount: project.bullets.length,
      technologies: project.technologies,
      hasEvidenceLink: project.links.length > 0,
    })),
    timeline: parserResult.timeline.map((item) => ({
      id: item.id,
      type: item.type,
      label: item.label,
      start: item.start,
      end: item.end,
      isCurrent: item.isCurrent,
      confidence: item.confidence,
    })),
  };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
}

export function getResumeKeywordAnalysis(report: ResumeIntelligenceReport): ResumeKeywordAnalysis {
  const coverage = report.factors.find((factor) => factor.factorId === "keyword.coverage");
  const evidence = report.factors.find((factor) => factor.factorId === "keyword.evidence");
  const required = stringList(coverage?.rawObservation.requiredTerms);
  const matched = stringList(coverage?.rawObservation.matchedTerms);
  const evidenced = stringList(evidence?.rawObservation.evidencedTerms);
  const matchedKeys = new Set(matched.map((term) => term.toLocaleLowerCase()));
  return {
    required,
    matched,
    evidenced,
    missing: required.filter((term) => !matchedKeys.has(term.toLocaleLowerCase())),
  };
}

export function compareResumeIntelligence(
  current: ResumeIntelligenceReport,
  previous: ResumeIntelligenceReport,
): ResumeScoreComparison {
  const previousCategories = new Map(previous.categoryScores.map((category) => [category.categoryId, category]));
  const currentOverall = current.overallScore.value;
  const previousOverall = previous.overallScore.value;
  return {
    overallDelta: currentOverall == null || previousOverall == null ? null : Math.round(currentOverall - previousOverall),
    categories: current.categoryScores.map((category) => {
      const old = previousCategories.get(category.categoryId);
      const delta = category.score == null || old?.score == null ? null : Math.round(category.score - old.score);
      return {
        categoryId: category.categoryId,
        name: category.name,
        current: category.score == null ? null : Math.round(category.score),
        previous: old?.score == null ? null : Math.round(old.score),
        delta,
      };
    }),
  };
}
