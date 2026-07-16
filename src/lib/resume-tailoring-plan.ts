import type { CanonicalResumeDocument } from "./resume-foundation";
import {
  buildResumeImprovementPlan,
  type ResumeBuilderEvidenceContext,
  type ResumeImprovementPlanItem,
  type ResumeImprovementPlanStatus,
} from "./resume-improvement-plan";
import type { IntelligenceEvidence, IntelligenceRecommendation } from "./resume-intelligence-types";
import type {
  JobEvidenceReference,
  JobMatchIntelligence,
  JobRequirementMatch,
  JobSkillPriority,
} from "./resume-job-intelligence";
import { textHasSkill } from "./skill-match";

type SkillEvidence = {
  strength: "contextual" | "listed";
  target: IntelligenceEvidence;
};

const TRUTH_CONSTRAINTS = [
  "Use only skills, work, and outcomes the candidate can defend in an interview.",
  "Do not invent employers, titles, dates, years of experience, technologies, metrics, or outcomes.",
  "Do not copy job-description claims that are not supported by candidate evidence.",
];

export type ResumeTailoringPlanRisk = "low" | "medium" | "high";
export type ResumeTailoringPlanSection = "summary" | "experience" | "projects" | "skills" | "other";

export type ResumeTailoringPlanItem = {
  recommendation: IntelligenceRecommendation;
  review: ResumeImprovementPlanItem;
  requirement: JobRequirementMatch | null;
  section: ResumeTailoringPlanSection;
  currentText: string | null;
  supportingEvidence: JobEvidenceReference[];
  time: { label: string; minMinutes: number; maxMinutes: number | null };
  risk: { level: ResumeTailoringPlanRisk; reason: string };
  returnOnEffort: number;
};

export type ResumeTailoringPlan = {
  schemaVersion: "1.0";
  currentScore: number;
  potentialScore: number;
  potentialGain: number;
  items: ResumeTailoringPlanItem[];
  sectionOpportunities: Array<{
    section: ResumeTailoringPlanSection;
    label: string;
    currentScore: number;
    potentialGain: number;
    itemCount: number;
  }>;
  effortBuckets: {
    quickWins: string[];
    focusedWork: string[];
    majorWork: string[];
  };
  verification: { valid: boolean; issues: string[] };
};

export function buildResumeTailoringRecommendations(
  document: CanonicalResumeDocument,
  jobMatch: JobMatchIntelligence | null,
): IntelligenceRecommendation[] {
  if (!jobMatch) return [];

  const confidence = confidenceValue(jobMatch.confidence);
  const candidates: IntelligenceRecommendation[] = [];

  for (const signal of jobMatch.skills) {
    if (signal.priority === "optional") continue;
    const evidence = findSkillEvidence(document, signal.skill);
    if (evidence?.strength === "contextual") continue;

    if (signal.visibility === "hidden") {
      candidates.push(hiddenSkillRecommendation(signal.skill, signal.priority, confidence));
      continue;
    }
    if (signal.matched && evidence) {
      candidates.push(listedSkillRecommendation(signal.skill, signal.priority, evidence.target, confidence));
      continue;
    }
    if (!signal.matched) candidates.push(missingSkillRecommendation(signal.skill, signal.priority, confidence));
  }

  if (jobMatch.breakdown.contextualLanguage < 70 && document.summary?.text.trim()) {
    candidates.push(summaryAlignmentRecommendation(document, jobMatch, confidence));
  }

  if (
    jobMatch.requiredExperienceYears != null
    && (jobMatch.resumeTimelineYears ?? 0) < jobMatch.requiredExperienceYears
  ) {
    const target = firstCareerEvidence(document);
    if (target) candidates.push(experienceGapRecommendation(jobMatch, target, confidence));
  }

  for (const requirement of jobMatch.requirements) {
    if (candidates.filter((item) => item.factorIds.some((factor) => factor.startsWith("job_requirement:"))).length >= 2) break;
    if (requirement.kind !== "responsibility" || requirement.visibility !== "visible" || requirement.status === "strong") continue;
    const target = findRequirementTarget(document, requirement);
    if (target && !hasOutcomeSignal(target.quote ?? "")) candidates.push(requirementEvidenceRecommendation(requirement, target, confidence));
  }

  return candidates
    .sort((left, right) => right.priority - left.priority || left.recommendationId.localeCompare(right.recommendationId))
    .slice(0, 8);
}

export function buildResumeTailoringPlan(input: {
  document: CanonicalResumeDocument;
  jobMatch: JobMatchIntelligence;
  evidenceContext: ResumeBuilderEvidenceContext | null;
}): ResumeTailoringPlan {
  const recommendations = buildResumeTailoringRecommendations(input.document, input.jobMatch);
  const reviewPlan = buildResumeImprovementPlan({
    document: input.document,
    recommendations,
    evidenceContext: input.evidenceContext,
  });
  const reviews = new Map(reviewPlan.items.map((item) => [item.recommendationId, item]));
  const items = recommendations.map((recommendation) => {
    const review = reviews.get(recommendation.recommendationId);
    if (!review) throw new Error(`Missing review plan item for ${recommendation.recommendationId}`);
    const requirement = requirementForRecommendation(recommendation, input.jobMatch.requirements);
    const time = effortTime(recommendation.effort);
    return {
      recommendation,
      review,
      requirement,
      section: recommendationSection(recommendation),
      currentText: recommendation.evidenceTarget?.quote ?? null,
      supportingEvidence: supportingEvidence(requirement, review),
      time,
      risk: planRisk(review.status),
      returnOnEffort: Math.round((recommendation.expectedMechanicalDelta.max * recommendation.confidence * 100) / time.minMinutes),
    } satisfies ResumeTailoringPlanItem;
  }).sort((left, right) => {
    const status = actionabilityRank(left.review.status) - actionabilityRank(right.review.status);
    return status || right.returnOnEffort - left.returnOnEffort || right.review.rank - left.review.rank || left.recommendation.recommendationId.localeCompare(right.recommendation.recommendationId);
  });
  const currentScore = input.jobMatch.improvement.currentScore;
  const potentialScore = items.length
    ? Math.max(currentScore, Math.min(100, input.jobMatch.improvement.potentialScore))
    : currentScore;
  const potentialGain = potentialScore - currentScore;
  const plan: ResumeTailoringPlan = {
    schemaVersion: "1.0",
    currentScore,
    potentialScore,
    potentialGain,
    items,
    sectionOpportunities: buildSectionOpportunities(items, input.jobMatch, potentialGain),
    effortBuckets: {
      quickWins: items.filter((item) => item.recommendation.effort === "under_5_min" && isActionable(item.review.status)).map((item) => item.recommendation.recommendationId),
      focusedWork: items.filter((item) => ["5_to_20_min", "20_to_60_min"].includes(item.recommendation.effort) && isActionable(item.review.status)).map((item) => item.recommendation.recommendationId),
      majorWork: items.filter((item) => item.recommendation.effort === "multi_session" || !isActionable(item.review.status)).map((item) => item.recommendation.recommendationId),
    },
    verification: { valid: true, issues: [] },
  };
  const issues = verifyTailoringPlan(plan);
  return { ...plan, verification: { valid: issues.length === 0, issues } };
}

function listedSkillRecommendation(
  skill: string,
  priority: Exclude<JobSkillPriority, "optional">,
  target: IntelligenceEvidence,
  confidence: number,
): IntelligenceRecommendation {
  const required = priority === "required";
  return {
    recommendationId: recommendationId("place", skill),
    version: "1.0.0",
    priority: required ? 96 : 72,
    severity: required ? "high" : "medium",
    title: `Show how you used ${skill}`,
    action: `Add one truthful ${skill} example to the most relevant Experience or Project bullet, including your contribution and a defensible outcome or scope.`,
    categoryId: "job_match_keywords",
    factorIds: [`job_skill_placement:${token(skill)}`],
    evidenceTarget: target,
    expectedMechanicalDelta: required ? { min: 4, max: 8 } : { min: 2, max: 5 },
    expectedUserValue: `${skill} is visible as a list item, but contextual evidence is more useful to recruiters and role-matching systems.`,
    confidence,
    effort: "5_to_20_min",
    difficulty: "evidence_gathering",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: `Re-run job-fit analysis and confirm ${skill} is supported by an Experience or Project statement, not only a list.`,
  };
}

function missingSkillRecommendation(
  skill: string,
  priority: Exclude<JobSkillPriority, "optional">,
  confidence: number,
): IntelligenceRecommendation {
  const required = priority === "required";
  return {
    recommendationId: recommendationId("evidence", skill),
    version: "1.0.0",
    priority: required ? 84 : 48,
    severity: required ? "high" : "low",
    title: `${skill} needs real evidence`,
    action: `Do not add ${skill} as a keyword yet. First confirm relevant coursework or complete real work using it, then describe that evidence truthfully.`,
    categoryId: "job_match_keywords",
    factorIds: [`job_skill_gap:${token(skill)}`],
    evidenceTarget: null,
    expectedMechanicalDelta: required ? { min: 3, max: 7 } : { min: 1, max: 3 },
    expectedUserValue: `This ${priority} signal is absent from the current resume. Closing the evidence gap can improve role fit; keyword-only insertion cannot.`,
    confidence,
    effort: "multi_session",
    difficulty: "new_work",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: `Re-run job-fit analysis only after verifiable ${skill} evidence has been added to a real Experience, Project, or Education entry.`,
  };
}

function hiddenSkillRecommendation(
  skill: string,
  priority: Exclude<JobSkillPriority, "optional">,
  confidence: number,
): IntelligenceRecommendation {
  const required = priority === "required";
  return {
    recommendationId: recommendationId("surface", skill),
    version: "1.0.0",
    priority: required ? 92 : 66,
    severity: required ? "high" : "medium",
    title: `Surface verified ${skill} evidence`,
    action: `Review the connected ${skill} proof, then add the real project, contribution, or outcome to the most relevant Resume section.`,
    categoryId: "job_match_keywords",
    factorIds: [`job_skill_hidden:${token(skill)}`],
    evidenceTarget: null,
    expectedMechanicalDelta: required ? { min: 2, max: 5 } : { min: 1, max: 3 },
    expectedUserValue: `${skill} is supported by connected evidence but is not visible to the ATS or recruiter in the current Resume.`,
    confidence,
    effort: "5_to_20_min",
    difficulty: "evidence_gathering",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: `Confirm the reviewed Resume statement points to defensible ${skill} work and re-run job-fit analysis.`,
  };
}

function summaryAlignmentRecommendation(
  document: CanonicalResumeDocument,
  jobMatch: JobMatchIntelligence,
  confidence: number,
): IntelligenceRecommendation {
  const role = jobMatch.targetRole?.trim() || "the selected role";
  return {
    recommendationId: recommendationId("summary", role),
    version: "1.0.0",
    priority: jobMatch.breakdown.contextualLanguage < 45 ? 88 : 68,
    severity: jobMatch.breakdown.contextualLanguage < 45 ? "high" : "medium",
    title: `Align the summary with ${role}`,
    action: "Rephrase the existing summary with role-relevant terminology already supported by the resume. Keep unsupported JD requirements out.",
    categoryId: "job_match_keywords",
    factorIds: ["job_context_alignment"],
    evidenceTarget: evidence("/summary/text", document.summary?.id ?? null, document.summary?.text ?? ""),
    expectedMechanicalDelta: { min: 3, max: 6 },
    expectedUserValue: "A concise, evidence-backed summary helps the reader understand the resume's relevance without keyword repetition.",
    confidence,
    effort: "under_5_min",
    difficulty: "simple_edit",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: "Re-run job-fit analysis and confirm contextual alignment improves without adding unsupported skills, titles, or experience.",
  };
}

function experienceGapRecommendation(
  jobMatch: JobMatchIntelligence,
  target: IntelligenceEvidence,
  confidence: number,
): IntelligenceRecommendation {
  return {
    recommendationId: "tailoring:experience-gap",
    version: "1.0.0",
    priority: 62,
    severity: "medium",
    title: "Address the experience gap honestly",
    action: "Lead with the most relevant internship, project, or ownership evidence. Keep dates and employment types unchanged and do not present project work as paid experience.",
    categoryId: "job_match_keywords",
    factorIds: ["job_experience_alignment"],
    evidenceTarget: target,
    expectedMechanicalDelta: { min: 1, max: 4 },
    expectedUserValue: `The role asks for ${jobMatch.requiredExperienceYears}+ years while the parsed timeline shows about ${jobMatch.resumeTimelineYears ?? 0}. Relevant evidence can improve fit, but cannot erase the requirement.`,
    confidence: Math.min(confidence, 0.72),
    effort: "5_to_20_min",
    difficulty: "evidence_gathering",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: "Confirm the strongest relevant work is easy to find while all dates, titles, and employment types remain accurate.",
  };
}

function requirementEvidenceRecommendation(
  requirement: JobRequirementMatch,
  target: IntelligenceEvidence,
  confidence: number,
): IntelligenceRecommendation {
  const label = requirement.requirement.length > 64 ? `${requirement.requirement.slice(0, 61)}...` : requirement.requirement;
  return {
    recommendationId: `tailoring:requirement:${requirement.id}`.slice(0, 120),
    version: "1.0.0",
    priority: requirement.priority === "required" ? 78 : 56,
    severity: requirement.priority === "required" ? "high" : "medium",
    title: `Strengthen proof for ${label}`,
    action: "Add one truthful result, scale, audience, reliability improvement, or completed outcome to the matched Resume statement.",
    categoryId: "job_match_keywords",
    factorIds: [`job_requirement:${requirement.id}`],
    evidenceTarget: target,
    expectedMechanicalDelta: requirement.priority === "required" ? { min: 2, max: 4 } : { min: 1, max: 2 },
    expectedUserValue: "The responsibility is mentioned, but a concrete outcome makes the evidence easier to trust and defend.",
    confidence: Math.min(confidence, requirement.confidence / 100),
    effort: "5_to_20_min",
    difficulty: "evidence_gathering",
    truthConstraints: TRUTH_CONSTRAINTS,
    resolutionTest: "Confirm the revised statement includes a user-provided, defensible result and still matches the original work.",
  };
}

function findSkillEvidence(document: CanonicalResumeDocument, skill: string): SkillEvidence | null {
  for (const [entryIndex, entry] of (document.experience ?? []).entries()) {
    if (entry.summary && textHasSkill(entry.summary, skill)) {
      return { strength: "contextual", target: evidence(`/experience/${entryIndex}/summary`, entry.id, entry.summary) };
    }
    for (const [bulletIndex, bullet] of entry.bullets.entries()) {
      if (textHasSkill(bullet.text, skill)) {
        return { strength: "contextual", target: evidence(`/experience/${entryIndex}/bullets/${bulletIndex}`, bullet.id, bullet.text) };
      }
    }
  }

  for (const [entryIndex, entry] of (document.projects ?? []).entries()) {
    if (entry.description && textHasSkill(entry.description, skill)) {
      return { strength: "contextual", target: evidence(`/projects/${entryIndex}/description`, entry.id, entry.description) };
    }
    for (const [bulletIndex, bullet] of entry.bullets.entries()) {
      if (textHasSkill(bullet.text, skill)) {
        return { strength: "contextual", target: evidence(`/projects/${entryIndex}/bullets/${bulletIndex}`, bullet.id, bullet.text) };
      }
    }
  }

  const experienceIndex = (document.experience ?? []).findIndex((entry) => entry.skills.some((value) => textHasSkill(value, skill)));
  if (experienceIndex >= 0) {
    const entry = document.experience![experienceIndex];
    return { strength: "listed", target: evidence(`/experience/${experienceIndex}`, entry.id, skill) };
  }
  const projectIndex = (document.projects ?? []).findIndex((entry) => entry.technologies.some((value) => textHasSkill(value, skill)));
  if (projectIndex >= 0) {
    const entry = document.projects![projectIndex];
    return { strength: "listed", target: evidence(`/projects/${projectIndex}`, entry.id, skill) };
  }
  if (document.summary?.text && textHasSkill(document.summary.text, skill)) {
    return { strength: "listed", target: evidence("/summary/text", document.summary.id, document.summary.text) };
  }
  const skillIndex = (document.skills ?? []).findIndex((entry) => textHasSkill(entry.displayName, skill) || textHasSkill(entry.canonicalName, skill));
  if (skillIndex >= 0) {
    const entry = document.skills![skillIndex];
    return { strength: "listed", target: evidence(`/skills/${skillIndex}`, entry.id, entry.displayName) };
  }
  return null;
}

function firstCareerEvidence(document: CanonicalResumeDocument): IntelligenceEvidence | null {
  for (const [entryIndex, entry] of (document.experience ?? []).entries()) {
    const bulletIndex = entry.bullets.findIndex((bullet) => bullet.text.trim());
    if (bulletIndex >= 0) return evidence(`/experience/${entryIndex}/bullets/${bulletIndex}`, entry.bullets[bulletIndex].id, entry.bullets[bulletIndex].text);
    if (entry.summary?.trim()) return evidence(`/experience/${entryIndex}/summary`, entry.id, entry.summary);
  }
  for (const [entryIndex, entry] of (document.projects ?? []).entries()) {
    const bulletIndex = entry.bullets.findIndex((bullet) => bullet.text.trim());
    if (bulletIndex >= 0) return evidence(`/projects/${entryIndex}/bullets/${bulletIndex}`, entry.bullets[bulletIndex].id, entry.bullets[bulletIndex].text);
    if (entry.description?.trim()) return evidence(`/projects/${entryIndex}/description`, entry.id, entry.description);
  }
  return null;
}

function findRequirementTarget(
  document: CanonicalResumeDocument,
  requirement: JobRequirementMatch,
): IntelligenceEvidence | null {
  const resumeEvidence = requirement.evidence.filter((item) => item.source === "resume").map((item) => normalize(item.detail));
  if (!resumeEvidence.length) return null;
  const matches = (value: string) => {
    const candidate = normalize(value);
    return candidate.length >= 12 && resumeEvidence.some((source) => source.includes(candidate) || candidate.includes(source));
  };
  for (const [entryIndex, entry] of (document.experience ?? []).entries()) {
    if (entry.summary && matches(entry.summary)) return evidence(`/experience/${entryIndex}/summary`, entry.id, entry.summary);
    for (const [bulletIndex, bullet] of entry.bullets.entries()) {
      if (matches(bullet.text)) return evidence(`/experience/${entryIndex}/bullets/${bulletIndex}`, bullet.id, bullet.text);
    }
  }
  for (const [entryIndex, entry] of (document.projects ?? []).entries()) {
    if (entry.description && matches(entry.description)) return evidence(`/projects/${entryIndex}/description`, entry.id, entry.description);
    for (const [bulletIndex, bullet] of entry.bullets.entries()) {
      if (matches(bullet.text)) return evidence(`/projects/${entryIndex}/bullets/${bulletIndex}`, bullet.id, bullet.text);
    }
  }
  return null;
}

function requirementForRecommendation(
  recommendation: IntelligenceRecommendation,
  requirements: JobRequirementMatch[],
): JobRequirementMatch | null {
  const requirementId = recommendation.factorIds.find((factor) => factor.startsWith("job_requirement:"))?.slice("job_requirement:".length);
  if (requirementId) return requirements.find((item) => item.id === requirementId) ?? null;
  const skillToken = recommendation.factorIds
    .map((factor) => factor.match(/^job_skill_(?:placement|gap|hidden):(.+)$/)?.[1] ?? "")
    .find(Boolean);
  return skillToken
    ? requirements.find((item) => item.kind === "skill" && token(item.requirement) === skillToken) ?? null
    : recommendation.factorIds.includes("job_experience_alignment")
      ? requirements.find((item) => item.kind === "experience") ?? null
      : null;
}

function supportingEvidence(
  requirement: JobRequirementMatch | null,
  review: ResumeImprovementPlanItem,
): JobEvidenceReference[] {
  const evidence: JobEvidenceReference[] = [...(requirement?.evidence ?? [])];
  for (const claim of review.evidence) {
    for (const source of claim.sources.filter((item) => item.status === "found")) {
      const values = source.evidence.length ? source.evidence : [source.summary];
      for (const detail of values.slice(0, 2)) evidence.push({ source: source.source, label: source.summary, detail });
    }
  }
  return [...new Map(evidence.map((item) => [`${item.source}:${item.label}:${item.detail}`, item])).values()].slice(0, 6);
}

function recommendationSection(recommendation: IntelligenceRecommendation): ResumeTailoringPlanSection {
  const path = recommendation.evidenceTarget?.canonicalPath ?? "";
  if (path.startsWith("/summary")) return "summary";
  if (path.startsWith("/experience") || recommendation.factorIds.includes("job_experience_alignment")) return "experience";
  if (path.startsWith("/projects")) return "projects";
  if (path.startsWith("/skills") || recommendation.factorIds.some((factor) => factor.startsWith("job_skill_"))) return "skills";
  return "other";
}

function effortTime(effort: IntelligenceRecommendation["effort"]): ResumeTailoringPlanItem["time"] {
  if (effort === "under_5_min") return { label: "Under 5 minutes", minMinutes: 3, maxMinutes: 5 };
  if (effort === "5_to_20_min") return { label: "5-20 minutes", minMinutes: 10, maxMinutes: 20 };
  if (effort === "20_to_60_min") return { label: "20-60 minutes", minMinutes: 35, maxMinutes: 60 };
  return { label: "Multi-session", minMinutes: 180, maxMinutes: null };
}

function planRisk(status: ResumeImprovementPlanStatus): ResumeTailoringPlanItem["risk"] {
  if (status === "conflict") return { level: "high", reason: "Connected sources conflict. Resolve the facts before editing the Resume." };
  if (status === "needs_external_evidence") return { level: "high", reason: "No defensible evidence is available yet. Adding the claim now would be misleading." };
  if (status === "needs_user_fact") return { level: "medium", reason: "A truthful result or scope detail must come from the user before AI can draft the change." };
  return { level: "low", reason: "The current evidence is sufficient for a reviewable wording or placement change." };
}

function actionabilityRank(status: ResumeImprovementPlanStatus): number {
  return status === "ready" ? 0 : status === "needs_user_fact" ? 1 : status === "conflict" ? 2 : 3;
}

function isActionable(status: ResumeImprovementPlanStatus): boolean {
  return status === "ready" || status === "needs_user_fact";
}

function buildSectionOpportunities(
  items: ResumeTailoringPlanItem[],
  jobMatch: JobMatchIntelligence,
  potentialGain: number,
): ResumeTailoringPlan["sectionOpportunities"] {
  const definitions: Array<[ResumeTailoringPlanSection, string, number]> = [
    ["summary", "Summary", jobMatch.breakdown.contextualLanguage],
    ["experience", "Experience", jobMatch.readiness.experience],
    ["projects", "Projects", jobMatch.readiness.projects],
    ["skills", "Skills", jobMatch.readiness.technicalSkills],
    ["other", "Other evidence", jobMatch.score],
  ];
  const active = definitions.map(([section, label, currentScore]) => {
    const sectionItems = items.filter((item) => item.section === section);
    return { section, label, currentScore, itemCount: sectionItems.length, weight: sectionItems.reduce((sum, item) => sum + item.recommendation.expectedMechanicalDelta.max, 0) };
  }).filter((item) => item.itemCount > 0);
  const totalWeight = active.reduce((sum, item) => sum + item.weight, 0);
  let remaining = potentialGain;
  return active.map((item, index) => {
    const gain = index === active.length - 1
      ? remaining
      : Math.min(remaining, totalWeight ? Math.floor((potentialGain * item.weight) / totalWeight) : 0);
    remaining -= gain;
    return { section: item.section, label: item.label, currentScore: item.currentScore, potentialGain: gain, itemCount: item.itemCount };
  });
}

function verifyTailoringPlan(plan: ResumeTailoringPlan): string[] {
  const issues: string[] = [];
  const ids = plan.items.map((item) => item.recommendation.recommendationId);
  if (new Set(ids).size !== ids.length) issues.push("Recommendation IDs must be unique.");
  if (plan.potentialScore < plan.currentScore || plan.potentialScore > 100) issues.push("Potential score must be bounded between the current score and 100.");
  for (const item of plan.items) {
    const recommendation = item.recommendation;
    if (!recommendation.action || !recommendation.expectedUserValue) issues.push(`${recommendation.recommendationId} is missing what or why.`);
    if (!recommendation.truthConstraints.length || !recommendation.resolutionTest) issues.push(`${recommendation.recommendationId} is missing truth or verification rules.`);
    if (recommendation.difficulty === "new_work" && item.review.status !== "needs_external_evidence") issues.push(`${recommendation.recommendationId} must remain blocked until evidence exists.`);
    if (recommendation.factorIds.some((factor) => factor.startsWith("job_skill_hidden:")) && item.supportingEvidence.length === 0) issues.push(`${recommendation.recommendationId} has no connected evidence to surface.`);
  }
  return issues;
}

function hasOutcomeSignal(value: string): boolean {
  return /\b\d+(?:[.,]\d+)?%?\b|\b(?:shipped|launched|adopted|reduced|increased|improved|saved|resolved|supported)\b/i.test(value);
}

function evidence(canonicalPath: string, itemId: string | null, quote: string): IntelligenceEvidence {
  return { canonicalPath, itemId, sourceLineIds: [], quote: quote.trim() || null };
}

function recommendationId(kind: string, value: string): string {
  return `tailoring:${kind}:${token(value)}`.slice(0, 120);
}

function token(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, "-").replace(/^-+|-+$/g, "") || "signal";
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function confidenceValue(value: JobMatchIntelligence["confidence"]): number {
  return value === "high" ? 0.9 : value === "medium" ? 0.72 : 0.55;
}
