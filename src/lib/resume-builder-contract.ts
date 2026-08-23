import type { BuilderJobTarget } from "./role-discovery-contract";
import type { LinkedInEvidenceFreshness } from "./linkedin-evidence-freshness";
import type { LinkedInComparisonIssue } from "./linkedin-intelligence";
import type { CanonicalResumeDocument } from "./resume-foundation";
import type { ResumeBuilderEvidenceContext } from "./resume-improvement-plan";
import type { IntelligenceRecommendation } from "./resume-intelligence-types";
import type { ResumeBuilderSettings } from "./resume-templates";
import type { ResumeVariantFreshness } from "./resume-variants";
import type { ResumeTailoringPlan } from "./resume-tailoring-plan";
import type { TailoringRejectionReason, TailoringReviewDecision, TailoringReviewOutcome } from "./application-tailoring-review-contract";

export const MAX_RESUME_BUILDER_HIDDEN_SECTIONS = 30;

export type ResumeVariantType =
  | "master"
  | "frontend"
  | "backend"
  | "ai"
  | "internship"
  | "research"
  | "company"
  | "role"
  | "custom";

export type ResumeBuilderDraft = {
  id: string;
  baseResumeId: string;
  baseVersionId: string;
  title: string;
  markdown: string;
  document: CanonicalResumeDocument;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  revision: number;
  activeVariantId: string | null;
  targetRole: string | null;
  updatedAt: string;
};

export type ResumeBuilderIdentitySection = {
  id: string;
  heading: string;
  itemIds: string[];
};

export type ResumeBuilderIdentitySnapshot = {
  version: "1.0";
  documentId: string;
  headerIds: string[];
  sections: ResumeBuilderIdentitySection[];
};

const BUILDER_ID_PATTERN = /^[a-z0-9:_-]{3,180}$/i;

export function isResumeBuilderIdentitySnapshot(
  value: unknown,
  expectedDocumentId?: string,
): value is ResumeBuilderIdentitySnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<ResumeBuilderIdentitySnapshot>;
  if (candidate.version !== "1.0"
    || typeof candidate.documentId !== "string"
    || !BUILDER_ID_PATTERN.test(candidate.documentId)
    || (expectedDocumentId !== undefined && candidate.documentId !== expectedDocumentId)
    || !Array.isArray(candidate.headerIds)
    || candidate.headerIds.length > 20
    || !Array.isArray(candidate.sections)
    || candidate.sections.length > 50) return false;

  const ids: string[] = [];
  for (const id of candidate.headerIds) {
    if (typeof id !== "string" || !BUILDER_ID_PATTERN.test(id)) return false;
    ids.push(id);
  }
  for (const section of candidate.sections) {
    if (!section
      || typeof section !== "object"
      || typeof section.id !== "string"
      || !BUILDER_ID_PATTERN.test(section.id)
      || typeof section.heading !== "string"
      || section.heading.length > 80
      || !Array.isArray(section.itemIds)
      || section.itemIds.length > 1_000) return false;
    ids.push(section.id);
    for (const id of section.itemIds) {
      if (typeof id !== "string" || !BUILDER_ID_PATTERN.test(id)) return false;
      ids.push(id);
    }
  }
  return new Set(ids).size === ids.length;
}

export type ResumeVariantSummary = {
  id: string;
  name: string;
  type: ResumeVariantType;
  targetRole: string | null;
  company: string | null;
  baseVersionId: string;
  applicationId: string | null;
  status: "draft" | "ready" | "archived";
  resumeQualityScore: number | null;
  jobFitScore: number | null;
  exportCertified: boolean;
  verified90Plus: boolean;
  freshness: ResumeVariantFreshness;
  updatedAt: string;
};

export type ResumeBuilderVersionSummary = {
  id: string;
  versionNumber: number;
  creationReason: string;
  createdAt: string;
  readyAt: string | null;
  contentHash: string;
};

export type ResumeBuilderProfileSuggestionSummary = {
  id: string;
  status: "pending" | "approved" | "rejected";
  whatChanged: string;
  why: string;
  expectedImprovement: string;
  confidence: number;
};

export type GithubResumeReviewDecision = {
  recommendationId: string;
  outcome: TailoringReviewOutcome;
  reasonCode: TailoringRejectionReason | null;
  resumeQualityScore: number | null;
};

export type ResumeBuilderJourneyContext = {
  source?: "resume_check" | "job_tailoring" | "github";
  baseVersionId: string | null;
  scoreBefore: number | null;
  targetRole: string | null;
  recommendation: IntelligenceRecommendation;
  tailoring?: {
    applicationId: string;
    variantId: string;
    company: string;
    roleTitle: string;
    planFingerprint: string;
    plan: ResumeTailoringPlan;
    decisions: TailoringReviewDecision[];
  };
  github?: {
    profileVersionId: string;
    decision: GithubResumeReviewDecision | null;
  };
};

export type LinkedInResumeReviewContext = {
  analysisId: string;
  generatedAt: string;
  evidenceFreshness: LinkedInEvidenceFreshness;
  targetRole: string | null;
  stepId: "resume-match";
  stepTitle: string;
  stepSummary: string;
  issues: LinkedInComparisonIssue[];
};

function normalizedJourneyEvidence(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function resolveResumeBuilderJourneyRecommendation(
  context: ResumeBuilderJourneyContext,
  recommendations: IntelligenceRecommendation[],
): IntelligenceRecommendation | null {
  const direct = recommendations.find(
    (recommendation) => recommendation.recommendationId === context.recommendation.recommendationId,
  );
  if (direct) return direct;

  const sourceTarget = context.recommendation.evidenceTarget;
  if (!sourceTarget) return null;
  return recommendations.find((recommendation) => {
    if (recommendation.categoryId !== context.recommendation.categoryId) return false;
    const target = recommendation.evidenceTarget;
    if (!target) return false;
    if (sourceTarget.itemId && target.itemId) return sourceTarget.itemId === target.itemId;
    const sourceQuote = normalizedJourneyEvidence(sourceTarget.quote);
    return sourceQuote.length >= 12 && sourceQuote === normalizedJourneyEvidence(target.quote);
  }) ?? null;
}

export type ResumeBuilderState = {
  baseResumeId: string;
  baseVersionId: string;
  baseVersionNumber: number;
  baseMarkdown: string;
  baseDocument: CanonicalResumeDocument;
  baseContentHash: string;
  draft: ResumeBuilderDraft | null;
  staleDraft: boolean;
  variants: ResumeVariantSummary[];
  versions: ResumeBuilderVersionSummary[];
  profileSuggestions: ResumeBuilderProfileSuggestionSummary[];
  evidenceContext: ResumeBuilderEvidenceContext | null;
  jobTargets: BuilderJobTarget[];
  /** Opaque compare-and-swap precondition for the stored row, including a stale hidden draft. */
  revision: number;
  targetRole: string | null;
};
