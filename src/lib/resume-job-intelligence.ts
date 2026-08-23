import type { MatchResult } from "./ai";
import type { CheckResult, ScoreConfidence } from "./resume-checker";
import { structureCanonicalResume, structureResume, ymOrdinal } from "./resume-structured";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { buildJobProfile, type NormalizedJobProfile } from "./job-profile";
import type { CareerEvidenceGraph } from "./career-evidence";
import type { ProfileSource, UnifiedCareerProfile, UnifiedSkill } from "./profile-sync";
import { textHasSkill } from "./skill-match";

export type JobSkillPriority = "required" | "preferred" | "optional";

export type JobSkillSignal = {
  skill: string;
  priority: JobSkillPriority;
  matched: boolean;
  evidence: string | null;
  evidenceSource: string | null;
  visibility: JobEvidenceVisibility;
  strength: JobEvidenceStrength;
  confidence: number;
  evidenceSources: JobEvidenceReference[];
  nextAction: string | null;
  potentialScoreImpact: number;
};

export type JobEvidenceStrength = "strong" | "supported" | "weak" | "missing";
export type JobEvidenceVisibility = "visible" | "hidden" | "missing";

export type JobEvidenceReference = {
  source: ProfileSource;
  label: string;
  detail: string;
};

export type JobRequirementMatch = {
  id: string;
  kind: "skill" | "responsibility" | "qualification" | "experience" | "education";
  requirement: string;
  priority: JobSkillPriority;
  status: JobEvidenceStrength;
  visibility: JobEvidenceVisibility;
  confidence: number;
  evidence: JobEvidenceReference[];
  why: string;
  nextAction: string | null;
  potentialScoreImpact: number;
};

export type JobMatchIntelligence = {
  score: number;
  confidence: ScoreConfidence;
  targetRole: string | null;
  breakdown: {
    skills: number;
    contextualLanguage: number;
    keywordCoverage: number;
    experience: number;
  };
  skills: JobSkillSignal[];
  requirements: JobRequirementMatch[];
  matchedSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  hiddenSkills: string[];
  unsupportedSkills: string[];
  keywordCoverage: {
    critical: string[];
    covered: string[];
    weak: string[];
    hidden: string[];
    missing: string[];
  };
  readiness: {
    match: number;
    technicalSkills: number;
    experience: number;
    projects: number;
    evidence: number;
    recruiterClarity: number;
    ats: number;
  };
  improvement: {
    currentScore: number;
    potentialScore: number;
    potentialGain: number;
    actions: string[];
  };
  roleFocus: string[];
  responsibilities: string[];
  requiredExperienceYears: number | null;
  resumeTimelineYears: number | null;
  degreeRequired: boolean;
  educationEvidenceFound: boolean;
};

type JobMatchInput = {
  jobDescription: string;
  targetRole?: string | null;
  jobProfile?: NormalizedJobProfile;
  evidenceGraph?: CareerEvidenceGraph | null;
  careerProfile?: UnifiedCareerProfile | null;
  match: MatchResult;
} & ({ document: CanonicalResumeDocument; resumeText?: string } | { document?: never; resumeText: string });

export function buildJobMatchIntelligence(input: JobMatchInput): JobMatchIntelligence {
  const profile = input.jobProfile ?? buildJobProfile({
    jobDescription: input.jobDescription,
    hints: { roleTitle: input.targetRole },
  });
  const structured = input.document ? structureCanonicalResume(input.document) : structureResume(input.resumeText);
  const graph = input.careerProfile?.evidenceGraph ?? input.evidenceGraph ?? null;
  const profileSkills = input.careerProfile?.skills ?? [];
  const candidates = evidenceCandidates(structured, graph, profileSkills);
  const skills = profile.skills.map((skill) => buildSkillSignal(structured, graph, profileSkills, skill.name, skill.priority));
  const requiredExperienceYears = profile.requiredExperienceYears;
  const resumeTimelineYears = timelineYears(structured);
  const degreeRequired = Boolean(profile.educationRequirement);
  const educationEvidenceFound = structured.educationText.trim().length > 10;
  const signalCount = skills.length + Number(requiredExperienceYears != null) + Number(degreeRequired);
  const confidence: ScoreConfidence = input.jobDescription.length >= 500 && signalCount >= 8
    ? "high"
    : input.jobDescription.length >= 180 && signalCount >= 4
      ? "medium"
      : "low";
  const requirements: JobRequirementMatch[] = [
    ...skills.map(skillRequirement),
    ...profile.responsibilities.slice(0, 6).map((requirement) => matchTextRequirement(requirement, "responsibility", "required", candidates, Boolean(graph))),
    ...profile.qualifications
      .filter((requirement) => requirement !== profile.educationRequirement)
      .slice(0, 5)
      .map((requirement) => matchTextRequirement(requirement, "qualification", "preferred", candidates, Boolean(graph))),
  ];
  if (requiredExperienceYears != null) requirements.push(experienceRequirement(requiredExperienceYears, resumeTimelineYears));
  if (profile.educationRequirement) requirements.push(educationRequirement(profile.educationRequirement, structured.educationText));
  const keywordCoverage = {
    critical: skills.filter((skill) => skill.priority === "required").map((skill) => skill.skill),
    covered: skills.filter((skill) => skill.visibility === "visible" && skill.strength !== "weak").map((skill) => skill.skill),
    weak: skills.filter((skill) => skill.visibility === "visible" && skill.strength === "weak").map((skill) => skill.skill),
    hidden: skills.filter((skill) => skill.visibility === "hidden").map((skill) => skill.skill),
    missing: skills.filter((skill) => skill.visibility === "missing").map((skill) => skill.skill),
  };
  const score = Math.round(input.match.total_score);
  const projectRequirements = requirements.filter((requirement) => requirement.evidence.some((item) => item.source === "github" || item.source === "project_library" || item.source === "portfolio" || /project/i.test(item.label)));
  const improvementCandidates = requirements
    .filter((requirement) => requirement.potentialScoreImpact > 0 && requirement.nextAction)
    .sort((left, right) => right.potentialScoreImpact - left.potentialScoreImpact || right.confidence - left.confidence);
  const potentialGain = Math.min(15, improvementCandidates.slice(0, 5).reduce((sum, requirement) => sum + requirement.potentialScoreImpact, 0));

  return {
    score,
    confidence,
    targetRole: input.targetRole?.trim() || null,
    breakdown: {
      skills: percent(input.match.breakdown.skill_match, 40),
      contextualLanguage: percent(input.match.breakdown.semantic_similarity, 30),
      keywordCoverage: percent(input.match.breakdown.keyword_coverage, 20),
      experience: percent(input.match.breakdown.experience_match, 10),
    },
    skills,
    requirements,
    matchedSkills: skills.filter((skill) => skill.matched).map((skill) => skill.skill),
    missingRequiredSkills: skills.filter((skill) => !skill.matched && skill.priority === "required").map((skill) => skill.skill),
    missingPreferredSkills: skills.filter((skill) => !skill.matched && skill.priority === "preferred").map((skill) => skill.skill),
    hiddenSkills: skills.filter((skill) => skill.visibility === "hidden").map((skill) => skill.skill),
    unsupportedSkills: skills.filter((skill) => skill.visibility === "missing").map((skill) => skill.skill),
    keywordCoverage,
    readiness: {
      match: score,
      technicalSkills: requirementCoverage(requirements.filter((requirement) => requirement.kind === "skill")),
      experience: percent(input.match.breakdown.experience_match, 10),
      projects: projectRequirements.length ? requirementCoverage(projectRequirements) : 0,
      evidence: requirementCoverage(requirements),
      recruiterClarity: percent(input.match.breakdown.semantic_similarity, 30),
      ats: score,
    },
    improvement: {
      currentScore: score,
      potentialScore: Math.min(100, score + potentialGain),
      potentialGain,
      actions: [...new Set(improvementCandidates.flatMap((requirement) => requirement.nextAction ? [requirement.nextAction] : []))].slice(0, 5),
    },
    roleFocus: [...new Set([
      ...skills.filter((skill) => skill.priority === "required").map((skill) => skill.skill),
      ...skills.filter((skill) => skill.priority === "preferred").map((skill) => skill.skill),
      ...profile.responsibilities.slice(0, 2).map((item) => item.slice(0, 100)),
    ])].slice(0, 8),
    responsibilities: profile.responsibilities.slice(0, 5),
    requiredExperienceYears,
    resumeTimelineYears,
    degreeRequired,
    educationEvidenceFound,
  };
}

export function buildJobMatchChecks(job: JobMatchIntelligence): CheckResult[] {
  const checks: CheckResult[] = [];
  const required = job.skills.filter((skill) => skill.priority === "required");
  const preferred = job.skills.filter((skill) => skill.priority === "preferred");
  const matchedRequired = required.filter((skill) => skill.matched);
  const matchedPreferred = preferred.filter((skill) => skill.matched);

  checks.push({
    id: "job_role_evidence",
    category: "job_match",
    title: "Role Evidence Coverage",
    status: job.score >= 75 ? "pass" : job.score >= 50 ? "warning" : "fail",
    engine: "rule",
    confidence: job.confidence,
    findingCount: job.score >= 75 ? 0 : job.missingRequiredSkills.length + job.missingPreferredSkills.length,
    summary: `${job.score}% role-fit evidence across skills, job language, keywords, and experience.`,
    detail: "This is an advisory comparison with the selected job description, not a prediction of whether an employer will interview or hire you.",
    evidence: [
      { text: job.matchedSkills.join(", ") || "No catalogued job skills matched", note: "supported by resume evidence" },
      { text: [...job.missingRequiredSkills, ...job.missingPreferredSkills].join(", ") || "No prioritized skill gaps", note: "not supported by resume evidence" },
    ],
    fix: [...job.missingRequiredSkills, ...job.missingPreferredSkills].length
      ? `Add truthful evidence for the highest-priority gaps: ${[...job.missingRequiredSkills, ...job.missingPreferredSkills].slice(0, 5).join(", ")}. Do not add skills you cannot defend.`
      : undefined,
    suggestedRewrite: job.missingRequiredSkills[0]
      ? `Built [specific project or outcome] using ${job.missingRequiredSkills[0]}, resulting in [verified metric or scope].`
      : undefined,
    faqs: [
      { q: "Is this a hiring probability?", a: "No. It measures visible resume evidence against this job description only." },
      { q: "Should I add every missing term?", a: "Only add a term when you have truthful experience, project work, or education that supports it." },
    ],
    weight: 5,
  });

  if (required.length) {
    const coverage = Math.round((matchedRequired.length / required.length) * 100);
    checks.push(skillPriorityCheck("job_required_skills", "Required Skill Evidence", "required", coverage, matchedRequired, required));
  }
  if (preferred.length) {
    const coverage = Math.round((matchedPreferred.length / preferred.length) * 100);
    checks.push(skillPriorityCheck("job_preferred_skills", "Preferred Skill Evidence", "preferred", coverage, matchedPreferred, preferred));
  }

  checks.push({
    id: "job_context_alignment",
    category: "job_match",
    title: "Contextual Language Alignment",
    status: job.breakdown.contextualLanguage >= 70 ? "pass" : job.breakdown.contextualLanguage >= 45 ? "warning" : "fail",
    engine: "rule",
    confidence: job.confidence,
    summary: `${job.breakdown.contextualLanguage}% contextual alignment with the job description's language.`,
    detail: "The score combines role-skill coverage and directional job-language recall. It rewards relevant evidence, not keyword repetition.",
    fix: job.breakdown.contextualLanguage < 70 ? "Use the employer's accurate terminology in the Summary and strongest evidence bullets, while keeping the wording natural." : undefined,
    faqs: [
      { q: "Should I copy the job description?", a: "No. Use matching terminology only where your real work supports it." },
      { q: "Is this an embedding model?", a: "The local fallback is transparent lexical-context scoring; a configured matching service may provide deeper semantic analysis." },
    ],
    weight: 3,
  });

  if (job.requiredExperienceYears != null) {
    const meets = (job.resumeTimelineYears ?? 0) >= job.requiredExperienceYears;
    checks.push({
      id: "job_experience_alignment",
      category: "job_match",
      title: "Experience Requirement",
      status: meets ? "pass" : "warning",
      engine: "rule",
      confidence: "medium",
      summary: `The job asks for ${job.requiredExperienceYears}+ years; the parsed resume timeline spans about ${job.resumeTimelineYears ?? 0} years.`,
      detail: "Timeline span is an approximation and can include gaps or overlapping roles, so it is never treated as a hard eligibility decision.",
      fix: meets ? undefined : "Lead with directly relevant internships, projects, and ownership evidence rather than implying experience you do not have.",
      faqs: [{ q: "Does project work count?", a: "It can strengthen evidence, but it should not be presented as paid employment unless it was." }],
      weight: 2,
    });
  }

  if (job.degreeRequired) {
    checks.push({
      id: "job_education_alignment",
      category: "job_match",
      title: "Education Requirement",
      status: job.educationEvidenceFound ? "pass" : "warning",
      engine: "rule",
      confidence: "medium",
      summary: job.educationEvidenceFound ? "The resume includes education evidence for a degree requirement." : "The job mentions a degree, but no clear Education section was parsed.",
      detail: "Talent Launch checks whether education evidence is visible; it does not infer degree equivalence or institutional quality.",
      fix: job.educationEvidenceFound ? undefined : "Add a standard Education section with the truthful degree, institution, and expected or completed year.",
      faqs: [{ q: "Does this judge my college?", a: "No. The check only verifies that relevant education evidence is present." }],
      weight: 1,
    });
  }

  return checks;
}

function skillPriorityCheck(
  id: string,
  title: string,
  priority: JobSkillPriority,
  coverage: number,
  matched: JobSkillSignal[],
  all: JobSkillSignal[],
): CheckResult {
  const missing = all.filter((skill) => !skill.matched);
  return {
    id,
    category: "job_match",
    title,
    status: coverage >= 80 ? "pass" : coverage >= 50 ? "warning" : "fail",
    engine: "rule",
    confidence: "high",
    findingCount: coverage >= 80 ? 0 : missing.length,
    summary: `${coverage}% of ${priority} skill signals have resume evidence.`,
    detail: `${priority === "required" ? "Required" : "Preferred"} signals are ranked from explicit wording in the job description, then checked against section-level resume evidence.`,
    evidence: [
      { text: matched.map((skill) => skill.skill).join(", ") || "No matched signals", note: "matched" },
      { text: missing.map((skill) => skill.skill).join(", ") || "No missing signals", note: "missing" },
    ],
    fix: missing.length ? `Add defensible evidence for ${missing.slice(0, 5).map((skill) => skill.skill).join(", ")}, or target a role closer to your current evidence.` : undefined,
    suggestedRewrite: missing[0] ? `Applied ${missing[0].skill} to [specific task], producing [verified outcome].` : undefined,
    faqs: [{ q: "How is priority decided?", a: "Explicit phrases such as required, must, preferred, and nice to have determine priority." }],
    weight: priority === "required" ? 4 : 2,
  };
}

type StructuredResume = ReturnType<typeof structureResume>;
type EvidenceCandidate = JobEvidenceReference & { text: string };
const INDEPENDENT_PROOF_SOURCES = new Set<ProfileSource>([
  "github",
  "project_library",
  "portfolio",
]);

function isIndependentProofSource(source: ProfileSource): boolean {
  return INDEPENDENT_PROOF_SOURCES.has(source);
}

function buildSkillSignal(
  structured: StructuredResume,
  graph: CareerEvidenceGraph | null,
  profileSkills: UnifiedSkill[],
  skill: string,
  priority: JobSkillPriority,
): JobSkillSignal {
  const resumeEvidence = findSkillEvidence(structured, skill);
  const claim = graph?.claims.find((item) => item.kind === "skill" && sameSkill(item.claim, skill)) ?? null;
  const graphEvidence = (claim?.sources ?? [])
    .filter((item) => item.status === "found" && isIndependentProofSource(item.source))
    .flatMap((item) => (item.evidence.length ? item.evidence : [item.summary]).slice(0, 2).map((detail) => ({
      source: item.source,
      label: sourceLabel(item.source),
      detail: detail.slice(0, 300),
    })));
  const unifiedEvidence = profileSkills
    .filter((item) => sameSkill(item.name, skill))
    .flatMap((item) => item.evidence
      .filter((evidence) => isIndependentProofSource(evidence.source))
      .map((evidence) => ({ source: evidence.source, label: evidence.label, detail: evidence.value.slice(0, 300) })));
  const external = dedupeEvidence([...graphEvidence, ...unifiedEvidence]);
  const evidenceSources: JobEvidenceReference[] = [
    ...(resumeEvidence ? [{ source: "resume" as const, label: `Resume / ${resumeEvidence.source}`, detail: resumeEvidence.text }] : []),
    ...dedupeEvidence(external),
  ].slice(0, 6);
  const independentSources = new Set(external.map((item) => item.source)).size;
  const contextualResume = Boolean(resumeEvidence && /experience|project/i.test(resumeEvidence.source));
  const visibility: JobEvidenceVisibility = resumeEvidence ? "visible" : external.length ? "hidden" : "missing";
  const strength: JobEvidenceStrength = resumeEvidence && (contextualResume || independentSources > 0)
    ? independentSources > 0 ? "strong" : "supported"
    : resumeEvidence
      ? "weak"
      : independentSources >= 2
        ? "supported"
        : independentSources === 1
          ? "weak"
          : "missing";
  const confidence = strength === "strong"
    ? Math.min(98, 88 + independentSources * 3)
    : strength === "supported"
      ? Math.min(88, 72 + independentSources * 4)
      : strength === "weak"
        ? Math.min(68, 48 + independentSources * 7)
        : graph ? 68 : 42;
  const nextAction = visibility === "hidden"
    ? `Review the connected ${skill} evidence and, if accurate, add it to the relevant Resume Project or Experience.`
    : strength === "weak"
      ? `Move ${skill} from a skills-only listing into a truthful Experience or Project bullet.`
      : strength === "missing"
        ? `Do not add ${skill} as a claim yet. Build or connect inspectable evidence first.`
        : null;
  return {
    skill,
    priority,
    matched: Boolean(resumeEvidence),
    evidence: resumeEvidence?.text ?? null,
    evidenceSource: resumeEvidence?.source ?? null,
    visibility,
    strength,
    confidence,
    evidenceSources,
    nextAction,
    potentialScoreImpact: potentialImpact(priority, strength, visibility),
  };
}

function skillRequirement(skill: JobSkillSignal): JobRequirementMatch {
  return {
    id: requirementId("skill", skill.skill),
    kind: "skill",
    requirement: skill.skill,
    priority: skill.priority,
    status: skill.strength,
    visibility: skill.visibility,
    confidence: skill.confidence,
    evidence: skill.evidenceSources,
    why: `${skill.priority === "required" ? "The job marks this as required" : skill.priority === "preferred" ? "The job marks this as preferred" : "The job mentions this capability"}; TalentLaunch checks visible Resume evidence separately from connected proof.`,
    nextAction: skill.nextAction,
    potentialScoreImpact: skill.potentialScoreImpact,
  };
}

function evidenceCandidates(structured: StructuredResume, graph: CareerEvidenceGraph | null, profileSkills: UnifiedSkill[]): EvidenceCandidate[] {
  const resume = structured.parsed.sections.flatMap((section) => section.lines
    .filter((line) => line.trim().length >= 12)
    .map((line) => ({ source: "resume" as const, label: `Resume / ${section.kind}`, detail: line.slice(0, 300), text: line })));
  const external = (graph?.claims ?? []).flatMap((claim) => claim.sources
    .filter((item) => item.status === "found" && isIndependentProofSource(item.source))
    .flatMap((item) => (item.evidence.length ? item.evidence : [item.summary]).slice(0, 3).map((detail) => ({
      source: item.source,
      label: `${sourceLabel(item.source)} / ${claim.kind}`,
      detail: detail.slice(0, 300),
      text: `${claim.claim} ${detail}`,
    }))));
  const unified = profileSkills.flatMap((skill) => skill.evidence
    .filter((item) => isIndependentProofSource(item.source))
    .map((item) => ({
      source: item.source,
      label: item.label,
      detail: item.value.slice(0, 300),
      text: `${skill.name} ${item.value}`,
    })));
  const seen = new Set<string>();
  return [...resume, ...external, ...unified].filter((item) => {
    const key = `${item.source}:${item.detail.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 400);
}

function matchTextRequirement(
  requirement: string,
  kind: "responsibility" | "qualification",
  priority: JobSkillPriority,
  candidates: EvidenceCandidate[],
  hasGraph: boolean,
): JobRequirementMatch {
  const requiredTerms = significantTerms(requirement);
  const ranked = candidates.map((candidate) => {
    const candidateTerms = new Set(significantTerms(candidate.text));
    const overlap = requiredTerms.filter((term) => candidateTerms.has(term)).length;
    return { candidate, overlap, coverage: overlap / Math.max(requiredTerms.length, 1) };
  }).filter((item) => item.overlap >= Math.min(2, Math.max(1, requiredTerms.length)) && item.coverage >= 0.16)
    .sort((left, right) => right.coverage - left.coverage || right.overlap - left.overlap);
  const top = ranked[0];
  const resume = ranked.filter((item) => item.candidate.source === "resume");
  const externalSources = new Set(ranked.filter((item) => item.candidate.source !== "resume").map((item) => item.candidate.source));
  const visibility: JobEvidenceVisibility = resume.length ? "visible" : externalSources.size ? "hidden" : "missing";
  const status: JobEvidenceStrength = (resume[0]?.coverage ?? 0) >= 0.55 || ((resume[0]?.coverage ?? 0) >= 0.3 && externalSources.size > 0)
    ? "strong"
    : (resume[0]?.coverage ?? 0) >= 0.25 || externalSources.size >= 2
      ? "supported"
      : top
        ? "weak"
        : "missing";
  const confidence = status === "strong"
    ? Math.min(96, 82 + Math.round((top?.coverage ?? 0) * 12) + externalSources.size * 2)
    : status === "supported"
      ? Math.min(86, 64 + Math.round((top?.coverage ?? 0) * 18) + externalSources.size * 3)
      : status === "weak"
        ? Math.min(66, 42 + Math.round((top?.coverage ?? 0) * 20))
        : hasGraph ? 66 : 40;
  const evidence = dedupeEvidence(ranked.slice(0, 5).map((item) => item.candidate));
  const nextAction = visibility === "hidden"
    ? "Review the connected evidence and surface the strongest truthful example in the Resume."
    : status === "weak"
      ? `Clarify one concrete example that demonstrates: ${requirement.slice(0, 120)}`
      : status === "missing"
        ? `Add factual evidence for this ${kind}, or treat it as a real career gap rather than inventing a claim.`
        : null;
  return {
    id: requirementId(kind, requirement),
    kind,
    requirement: requirement.slice(0, 300),
    priority,
    status,
    visibility,
    confidence,
    evidence,
    why: kind === "responsibility" ? "This responsibility describes work the selected role expects the candidate to perform." : "This qualification is an explicit candidate signal in the job description.",
    nextAction,
    potentialScoreImpact: potentialImpact(priority, status, visibility),
  };
}

function experienceRequirement(requiredYears: number, visibleYears: number | null): JobRequirementMatch {
  const meets = visibleYears != null && visibleYears >= requiredYears;
  const hasTimeline = visibleYears != null;
  return {
    id: requirementId("experience", `${requiredYears}`),
    kind: "experience",
    requirement: `${requiredYears}+ years of relevant experience`,
    priority: "required",
    status: meets ? "supported" : hasTimeline ? "weak" : "missing",
    visibility: hasTimeline ? "visible" : "missing",
    confidence: hasTimeline ? 76 : 52,
    evidence: hasTimeline ? [{ source: "resume", label: "Resume / experience timeline", detail: `Parsed timeline spans about ${visibleYears} years.` }] : [],
    why: "The job states a minimum experience duration. Timeline span is approximate and never treated as a hiring decision.",
    nextAction: meets ? null : "Lead with directly relevant ownership and project scope without inflating employment duration.",
    potentialScoreImpact: meets ? 0 : 3,
  };
}

function educationRequirement(requirement: string, educationText: string): JobRequirementMatch {
  const found = educationText.trim().length > 10;
  return {
    id: requirementId("education", requirement),
    kind: "education",
    requirement: requirement.slice(0, 300),
    priority: "required",
    status: found ? "supported" : "missing",
    visibility: found ? "visible" : "missing",
    confidence: found ? 78 : 62,
    evidence: found ? [{ source: "resume", label: "Resume / education", detail: educationText.slice(0, 300) }] : [],
    why: "TalentLaunch checks whether education evidence is visible; it does not infer equivalence or institutional quality.",
    nextAction: found ? null : "Add the truthful degree, institution, and expected or completed year in a standard Education section.",
    potentialScoreImpact: found ? 0 : 2,
  };
}

function requirementCoverage(requirements: JobRequirementMatch[]): number {
  if (!requirements.length) return 0;
  return Math.round(requirements.reduce((sum, item) => sum + strengthScore(item.status), 0) / requirements.length);
}

function strengthScore(strength: JobEvidenceStrength): number {
  return strength === "strong" ? 96 : strength === "supported" ? 78 : strength === "weak" ? 46 : 8;
}

function potentialImpact(priority: JobSkillPriority, strength: JobEvidenceStrength, visibility: JobEvidenceVisibility): number {
  if (strength === "strong" || strength === "supported" && visibility === "visible") return 0;
  const base = priority === "required" ? 3 : priority === "preferred" ? 2 : 1;
  return visibility === "hidden" ? base : strength === "missing" ? Math.min(4, base + 1) : base;
}

function significantTerms(value: string): string[] {
  const stop = new Set(["about", "after", "also", "and", "are", "build", "candidate", "company", "experience", "for", "from", "have", "into", "job", "must", "preferred", "required", "role", "that", "the", "their", "this", "using", "with", "will", "work", "years", "you", "your"]);
  return [...new Set(value.toLowerCase().match(/[a-z0-9+#.]{3,}/g)?.map(normalizeTerm).filter((term) => term.length >= 3 && !stop.has(term)) ?? [])];
}

function normalizeTerm(value: string): string {
  const irregular: Record<string, string> = { built: "build", led: "lead", wrote: "write", written: "write" };
  if (irregular[value]) return irregular[value];
  if (value.length > 6 && value.endsWith("ing")) return value.slice(0, -3);
  if (value.length > 5 && value.endsWith("ed")) return value.slice(0, -2);
  if (value.length > 5 && value.endsWith("s")) return value.slice(0, -1);
  return value;
}

function sameSkill(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase() || textHasSkill(left, right);
}

function dedupeEvidence<T extends JobEvidenceReference>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.source}:${item.detail.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sourceLabel(source: ProfileSource): string {
  return source === "project_library" ? "Projects" : source === "linkedin" ? "LinkedIn" : source === "github" ? "GitHub" : source === "portfolio" ? "Portfolio" : source === "applications" ? "Applications" : "Resume";
}

function requirementId(kind: JobRequirementMatch["kind"], value: string): string {
  let hash = 2166136261;
  for (const char of `${kind}:${value.toLowerCase()}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `job_requirement_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function findSkillEvidence(structured: ReturnType<typeof structureResume>, skill: string): { text: string; source: string } | null {
  for (const section of structured.parsed.sections) {
    const line = section.lines.find((item) => textHasSkill(item, skill));
    if (line) return { text: line.slice(0, 240), source: section.kind };
  }
  return null;
}

function timelineYears(structured: ReturnType<typeof structureResume>): number | null {
  const ranges = structured.experience.map((entry) => entry.range).filter((range): range is NonNullable<typeof range> => Boolean(range));
  if (!ranges.length) return null;
  const starts = ranges.map((range) => ymOrdinal(range.start));
  const ends = ranges.map((range) => range.end ? ymOrdinal(range.end) : new Date().getFullYear() * 12 + new Date().getMonth());
  return Math.max(0, Math.round(((Math.max(...ends) - Math.min(...starts)) / 12) * 10) / 10);
}

function percent(value: number, total: number): number {
  return Math.max(0, Math.min(100, Math.round((Number(value) / total) * 100)));
}
