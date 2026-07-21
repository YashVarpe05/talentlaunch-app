import type { GithubResumeReviewDecision, ResumeBuilderJourneyContext } from "./resume-builder-contract";
import type { ResumeBuilderEvidenceContext, ResumeBuilderEvidenceClaim } from "./resume-improvement-plan";
import type { CanonicalProject, CanonicalResumeDocument } from "./resume-foundation";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import type { IntelligenceRecommendation } from "./resume-intelligence-types";

export type GithubResumeReviewOpportunity = {
  recommendationId: string;
  projectName: string;
  targetLabel: string;
  currentContent: string;
  what: string;
  why: string;
  evidence: string[];
  confidence: number;
  expectedImpact: string;
  effort: "Under 5 min";
};

export type GithubResumeReviewState = {
  sourceAvailable: boolean;
  opportunities: GithubResumeReviewOpportunity[];
  reviewed: (GithubResumeReviewOpportunity & { decision: GithubResumeReviewDecision })[];
};

export type GithubResumeReviewCandidate = {
  opportunity: GithubResumeReviewOpportunity;
  recommendation: IntelligenceRecommendation;
  rank: number;
};

export function buildGithubResumeReviewCandidates(input: {
  document: CanonicalResumeDocument;
  baseVersionId: string;
  evidenceContext: ResumeBuilderEvidenceContext | null;
}): GithubResumeReviewCandidate[] {
  const context = input.evidenceContext?.resumeVersionId === input.baseVersionId
    ? input.evidenceContext
    : null;
  if (!context) return [];

  return context.claims
    .map((claim) => githubProjectCandidate(input.document, claim))
    .filter((candidate): candidate is GithubResumeReviewCandidate => candidate !== null)
    .sort((left, right) => right.rank - left.rank || left.opportunity.projectName.localeCompare(right.opportunity.projectName))
    .slice(0, 3);
}

export function buildGithubResumeReviewState(input: {
  document: CanonicalResumeDocument;
  baseVersionId: string;
  evidenceContext: ResumeBuilderEvidenceContext | null;
  decisions?: GithubResumeReviewDecision[];
}): GithubResumeReviewState {
  const context = input.evidenceContext?.resumeVersionId === input.baseVersionId
    ? input.evidenceContext
    : null;
  const candidates = buildGithubResumeReviewCandidates(input);
  const decisions = new Map((input.decisions ?? []).map((decision) => [decision.recommendationId, decision]));
  return {
    sourceAvailable: Boolean(context?.claims.some(hasGithubEvidence)),
    opportunities: candidates
      .filter((candidate) => !decisions.has(candidate.opportunity.recommendationId))
      .map((candidate) => candidate.opportunity),
    reviewed: candidates.flatMap((candidate) => {
      const decision = decisions.get(candidate.opportunity.recommendationId);
      return decision ? [{ ...candidate.opportunity, decision }] : [];
    }),
  };
}

export function githubResumeReviewDecisionId(input: {
  baseVersionId: string;
  profileVersionId: string;
  recommendationId: string;
}): string {
  return `github-review:${sha256Hex(stableResumeJson(input))}`;
}

export function buildGithubResumeBuilderJourney(input: {
  document: CanonicalResumeDocument;
  baseVersionId: string;
  evidenceContext: ResumeBuilderEvidenceContext | null;
  recommendationId: string;
  scoreBefore: number | null;
  targetRole: string | null;
}): ResumeBuilderJourneyContext | null {
  const candidate = buildGithubResumeReviewCandidates(input)
    .find((item) => item.recommendation.recommendationId === input.recommendationId);
  if (!candidate) return null;
  return {
    source: "github",
    baseVersionId: input.baseVersionId,
    scoreBefore: input.scoreBefore,
    targetRole: input.targetRole,
    recommendation: candidate.recommendation,
  };
}

function githubProjectCandidate(
  document: CanonicalResumeDocument,
  claim: ResumeBuilderEvidenceClaim,
): GithubResumeReviewCandidate | null {
  if (claim.kind !== "project" || claim.status === "needs_evidence" || claim.status === "conflict") return null;
  const github = claim.sources.find((source) => source.source === "github" && source.status === "found");
  if (!github?.evidence.length) return null;

  const projectIndex = (document.projects ?? []).findIndex((project) => sameProject(project.name, claim.claim));
  if (projectIndex < 0) return null;
  const project = document.projects?.[projectIndex];
  if (!project) return null;
  const target = projectTarget(project, projectIndex);
  if (!target) return null;

  const recommendationId = `github:${claim.id}`;
  const confidence = Math.max(0.35, Math.min(0.99, claim.confidence / 100));
  const recommendation: IntelligenceRecommendation = {
    recommendationId,
    version: "github-evidence-v1",
    priority: claim.status === "verified" ? 5 : 4,
    severity: "medium",
    title: `Strengthen ${project.name} with verified GitHub evidence`,
    action: `Review a clearer ${target.label.toLowerCase()} using only evidence from the matched public repository.`,
    categoryId: "project_quality",
    factorIds: [`github_project_evidence:${claim.id}`],
    evidenceTarget: {
      canonicalPath: target.canonicalPath,
      itemId: target.itemId,
      sourceLineIds: [],
      quote: target.currentContent,
    },
    expectedMechanicalDelta: { min: 0, max: 0 },
    expectedUserValue: "Make existing public proof visible in the Resume without adding an unsupported claim.",
    confidence,
    effort: "under_5_min",
    difficulty: "simple_edit",
    truthConstraints: [
      "Use only facts present in the selected GitHub evidence or explicitly confirmed by the user.",
      "Do not invent metrics, users, outcomes, technologies, dates, or responsibilities.",
      "Keep the project identity and canonical Resume target unchanged.",
    ],
    resolutionTest: "The revised project line contains only defensible details from the matched public repository and the current Resume.",
  };

  return {
    recommendation,
    rank: (claim.status === "verified" ? 1_000 : 700) + claim.confidence,
    opportunity: {
      recommendationId,
      projectName: project.name,
      targetLabel: target.label,
      currentContent: target.currentContent,
      what: recommendation.title,
      why: recommendation.expectedUserValue,
      evidence: github.evidence.slice(0, 3),
      confidence: Math.round(confidence * 100),
      expectedImpact: "Clearer recruiter-visible project evidence; Resume Quality is measured again only after approval.",
      effort: "Under 5 min",
    },
  };
}

function projectTarget(project: CanonicalProject, projectIndex: number) {
  if (project.description?.trim()) {
    return {
      label: "Project description",
      currentContent: project.description.trim(),
      canonicalPath: `/projects/${projectIndex}/description`,
      itemId: project.id,
    };
  }
  const bulletIndex = project.bullets.findIndex((bullet) => bullet.text.trim());
  if (bulletIndex < 0) return null;
  const bullet = project.bullets[bulletIndex];
  return {
    label: "Project bullet",
    currentContent: bullet.text.trim(),
    canonicalPath: `/projects/${projectIndex}/bullets/${bulletIndex}`,
    itemId: bullet.id,
  };
}

function hasGithubEvidence(claim: ResumeBuilderEvidenceClaim): boolean {
  return claim.sources.some((source) => source.source === "github" && source.status === "found" && source.evidence.length > 0);
}

function sameProject(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  return Boolean(a && b) && (a === b || a.includes(b) || b.includes(a));
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}
