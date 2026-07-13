import type { CanonicalResumeDocument } from "./resume-foundation";
import type { IntelligenceEvidence, IntelligenceRecommendation } from "./resume-intelligence-types";
import type { JobMatchIntelligence, JobSkillPriority } from "./resume-job-intelligence";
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

  return candidates
    .sort((left, right) => right.priority - left.priority || left.recommendationId.localeCompare(right.recommendationId))
    .slice(0, 6);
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

function evidence(canonicalPath: string, itemId: string | null, quote: string): IntelligenceEvidence {
  return { canonicalPath, itemId, sourceLineIds: [], quote: quote.trim() || null };
}

function recommendationId(kind: string, value: string): string {
  return `tailoring:${kind}:${token(value)}`.slice(0, 120);
}

function token(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, "-").replace(/^-+|-+$/g, "") || "signal";
}

function confidenceValue(value: JobMatchIntelligence["confidence"]): number {
  return value === "high" ? 0.9 : value === "medium" ? 0.72 : 0.55;
}
