import type { EvidenceClaimStatus, EvidenceSourceStatus } from "./career-evidence";
import type { ProfileSource, UnifiedCareerProfile } from "./profile-sync";
import type { CanonicalResumeDocument } from "./resume-foundation";
import type { IntelligenceRecommendation } from "./resume-intelligence-types";

export type ResumeBuilderEvidenceClaim = {
  id: string;
  kind: "skill" | "experience" | "project";
  claim: string;
  status: EvidenceClaimStatus;
  confidence: number;
  explanation: string;
  nextAction: string | null;
  sources: {
    source: ProfileSource;
    status: EvidenceSourceStatus;
    summary: string;
    evidence: string[];
  }[];
};

export type ResumeBuilderEvidenceContext = {
  profileVersionId: string;
  resumeVersionId: string;
  claims: ResumeBuilderEvidenceClaim[];
};

export type ResumeImprovementPlanStatus = "ready" | "needs_user_fact" | "needs_external_evidence" | "conflict";

export type ResumeImprovementPlanItem = {
  recommendationId: string;
  status: ResumeImprovementPlanStatus;
  rank: number;
  evidenceClaimIds: string[];
  evidence: ResumeBuilderEvidenceClaim[];
  question: string | null;
};

export type ResumeImprovementPlan = {
  items: ResumeImprovementPlanItem[];
  summary: Record<ResumeImprovementPlanStatus, number>;
};

export function buildResumeBuilderEvidenceContext(
  profileVersionId: string,
  profile: UnifiedCareerProfile,
): ResumeBuilderEvidenceContext {
  return {
    profileVersionId,
    resumeVersionId: profile.baseResume.versionId,
    claims: profile.evidenceGraph.claims.slice(0, 100).map((claim) => ({
      id: claim.id,
      kind: claim.kind,
      claim: claim.claim.slice(0, 200),
      status: claim.status,
      confidence: claim.confidence,
      explanation: claim.explanation.slice(0, 500),
      nextAction: claim.nextAction?.slice(0, 500) ?? null,
      sources: claim.sources.map((source) => ({
        source: source.source,
        status: source.status,
        summary: source.summary.slice(0, 300),
        evidence: source.evidence.slice(0, 3).map((item) => item.slice(0, 300)),
      })),
    })),
  };
}

export function buildResumeImprovementPlan(input: {
  document: CanonicalResumeDocument;
  recommendations: IntelligenceRecommendation[];
  evidenceContext: ResumeBuilderEvidenceContext | null;
}): ResumeImprovementPlan {
  const items = input.recommendations.map((recommendation) => {
    const evidence = findRecommendationEvidence(input.document, recommendation, input.evidenceContext?.claims ?? []);
    const status = planStatus(recommendation, evidence);
    return {
      recommendationId: recommendation.recommendationId,
      status,
      rank: recommendation.priority * 10
        + recommendation.expectedMechanicalDelta.max * 4
        + Math.round(recommendation.confidence * 10)
        + statusRank(status)
        - effortPenalty(recommendation.effort),
      evidenceClaimIds: evidence.map((claim) => claim.id),
      evidence,
      question: status === "needs_user_fact" ? clarificationQuestion(recommendation, evidence) : null,
    } satisfies ResumeImprovementPlanItem;
  }).sort((left, right) => right.rank - left.rank || left.recommendationId.localeCompare(right.recommendationId));

  const summary: ResumeImprovementPlan["summary"] = { ready: 0, needs_user_fact: 0, needs_external_evidence: 0, conflict: 0 };
  for (const item of items) summary[item.status] += 1;
  return { items, summary };
}

function findRecommendationEvidence(
  document: CanonicalResumeDocument,
  recommendation: IntelligenceRecommendation,
  claims: ResumeBuilderEvidenceClaim[],
): ResumeBuilderEvidenceClaim[] {
  const target = recommendation.evidenceTarget;
  const path = target?.canonicalPath ?? "";
  const [kind, index] = path.match(/^\/(skills|experience|projects)\/(\d+)/)?.slice(1) ?? [];
  let expectedKind: ResumeBuilderEvidenceClaim["kind"] | null = null;
  let value = "";
  const position = Number(index);
  if (kind === "skills" && Number.isInteger(position)) {
    expectedKind = "skill";
    value = document.skills?.[position]?.displayName ?? "";
  } else if (kind === "experience" && Number.isInteger(position)) {
    expectedKind = "experience";
    const entry = document.experience?.[position];
    value = entry ? [entry.role, entry.organization].filter(Boolean).join(" at ") : "";
  } else if (kind === "projects" && Number.isInteger(position)) {
    expectedKind = "project";
    value = document.projects?.[position]?.name ?? "";
  }

  const normalizedValue = normalize(value);
  const quote = normalize(target?.quote ?? "");
  const factorSkill = recommendation.factorIds
    .map((factor) => factor.match(/^job_skill_(?:placement|gap|hidden):(.+)$/)?.[1] ?? "")
    .find(Boolean);
  if (factorSkill) {
    const expected = normalize(factorSkill.replaceAll("-", " "));
    const factorEvidence = claims.filter((claim) => {
      if (claim.kind !== "skill") return false;
      const name = normalize(claim.claim);
      return name === expected || name.includes(expected) || expected.includes(name);
    });
    if (factorEvidence.length) return factorEvidence.slice(0, 4);
  }
  const direct = claims.filter((claim) => {
    if (expectedKind && claim.kind !== expectedKind) return false;
    const name = normalize(claim.claim);
    return Boolean(normalizedValue && (name === normalizedValue || name.includes(normalizedValue) || normalizedValue.includes(name)));
  });
  if (direct.length) return direct.slice(0, 4);
  if (!quote) return [];
  return claims.filter((claim) => {
    const name = normalize(claim.claim);
    return name.length >= 3 && (quote.includes(name) || name.includes(quote));
  }).slice(0, 4);
}

function planStatus(recommendation: IntelligenceRecommendation, evidence: ResumeBuilderEvidenceClaim[]): ResumeImprovementPlanStatus {
  if (evidence.some((claim) => claim.status === "conflict")) return "conflict";
  if (recommendation.difficulty === "new_work") return "needs_external_evidence";
  if (recommendation.difficulty === "evidence_gathering" && evidence.some((claim) => claim.status === "needs_evidence")) return "needs_external_evidence";
  if (recommendation.factorIds.some((factor) => factor.startsWith("github_project_evidence:"))
    && evidence.some((claim) => claim.status === "supported" || claim.status === "verified")) return "ready";
  const asksForFact = /achiev|evidence|impact|metric|quantif|result|scale|scope|outcome|beneficiar|adoption|improv/i.test(
    `${recommendation.title} ${recommendation.action} ${recommendation.truthConstraints.join(" ")}`,
  );
  const targetHasFact = /\b\d+(?:[.,]\d+)?%?\b|\b(?:shipped|launched|adopted|reduced|increased|improved|saved|resolved|supported)\b/i.test(
    recommendation.evidenceTarget?.quote ?? "",
  );
  if (asksForFact && !targetHasFact) return "needs_user_fact";
  return "ready";
}

function clarificationQuestion(recommendation: IntelligenceRecommendation, evidence: ResumeBuilderEvidenceClaim[]): string {
  if (recommendation.categoryId === "skill_evidence") {
    const claim = evidence.find((item) => item.kind === "skill")?.claim;
    return claim ? `Where did you use ${claim}, what did you build, and what changed because of it?` : "Which listed skill did you use, where did you use it, and what changed because of that work?";
  }
  if (recommendation.categoryId === "project_quality") return "What part did you personally build, what constraint did you handle, and what was the truthful outcome?";
  return "What truthful result, scale, audience, time saving, quality improvement, or completed outcome can support this line?";
}

function statusRank(status: ResumeImprovementPlanStatus): number {
  return status === "ready" ? 30 : status === "needs_user_fact" ? 22 : status === "conflict" ? 16 : 8;
}

function effortPenalty(effort: IntelligenceRecommendation["effort"]): number {
  return effort === "under_5_min" ? 0 : effort === "5_to_20_min" ? 4 : effort === "20_to_60_min" ? 8 : 14;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}
