import type { MatchResult } from "./ai";
import type { CheckResult, ScoreConfidence } from "./resume-checker";
import { structureCanonicalResume, structureResume, ymOrdinal } from "./resume-structured";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { textHasSkill } from "./skill-match";

export type JobSkillPriority = "required" | "preferred" | "optional";

export type JobSkillSignal = {
  skill: string;
  priority: JobSkillPriority;
  matched: boolean;
  evidence: string | null;
  evidenceSource: string | null;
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
  matchedSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  responsibilities: string[];
  requiredExperienceYears: number | null;
  resumeTimelineYears: number | null;
  degreeRequired: boolean;
  educationEvidenceFound: boolean;
};

const REQUIRED = /\b(required|must|minimum|at least|proficien(?:t|cy)|strong experience|strong knowledge|hands-on)\b/i;
const PREFERRED = /\b(preferred|nice to have|bonus|desirable|a plus|good to have)\b/i;
const RESPONSIBILITY = /\b(responsibilit|you will|you'll|the role will|duties include|day.to.day)\b/i;

type JobMatchInput = {
  jobDescription: string;
  targetRole?: string | null;
  match: MatchResult;
} & ({ document: CanonicalResumeDocument; resumeText?: string } | { document?: never; resumeText: string });

export function buildJobMatchIntelligence(input: JobMatchInput): JobMatchIntelligence {
  const sentences = splitSentences(input.jobDescription);
  const allSkills = [...new Set([...input.match.matched_skills, ...input.match.missing_skills])];
  const structured = input.document ? structureCanonicalResume(input.document) : structureResume(input.resumeText);
  const skills = allSkills.map((skill) => {
    const sentence = sentences.find((item) => textHasSkill(item, skill)) ?? "";
    const priority: JobSkillPriority = REQUIRED.test(sentence) ? "required" : PREFERRED.test(sentence) ? "preferred" : "optional";
    const evidence = findSkillEvidence(structured, skill);
    return {
      skill,
      priority,
      matched: Boolean(evidence),
      evidence: evidence?.text ?? null,
      evidenceSource: evidence?.source ?? null,
    };
  });
  const requiredExperienceYears = readRequiredYears(input.jobDescription);
  const resumeTimelineYears = timelineYears(structured);
  const degreeRequired = /\b(bachelor'?s?|master'?s?|b\.?tech|m\.?tech|university degree|college degree)\b/i.test(input.jobDescription);
  const educationEvidenceFound = structured.educationText.trim().length > 10;
  const signalCount = skills.length + Number(requiredExperienceYears != null) + Number(degreeRequired);
  const confidence: ScoreConfidence = input.jobDescription.length >= 500 && signalCount >= 8
    ? "high"
    : input.jobDescription.length >= 180 && signalCount >= 4
      ? "medium"
      : "low";

  return {
    score: Math.round(input.match.total_score),
    confidence,
    targetRole: input.targetRole?.trim() || null,
    breakdown: {
      skills: percent(input.match.breakdown.skill_match, 40),
      contextualLanguage: percent(input.match.breakdown.semantic_similarity, 30),
      keywordCoverage: percent(input.match.breakdown.keyword_coverage, 20),
      experience: percent(input.match.breakdown.experience_match, 10),
    },
    skills,
    matchedSkills: skills.filter((skill) => skill.matched).map((skill) => skill.skill),
    missingRequiredSkills: skills.filter((skill) => !skill.matched && skill.priority === "required").map((skill) => skill.skill),
    missingPreferredSkills: skills.filter((skill) => !skill.matched && skill.priority === "preferred").map((skill) => skill.skill),
    responsibilities: sentences.filter((sentence) => RESPONSIBILITY.test(sentence)).slice(0, 5),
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

function splitSentences(value: string): string[] {
  return value.split(/\r?\n|(?<=[.!?;])\s+/).map((sentence) => sentence.replace(/\s+/g, " ").trim()).filter((sentence) => sentence.length >= 12);
}

function findSkillEvidence(structured: ReturnType<typeof structureResume>, skill: string): { text: string; source: string } | null {
  for (const section of structured.parsed.sections) {
    const line = section.lines.find((item) => textHasSkill(item, skill));
    if (line) return { text: line.slice(0, 240), source: section.kind };
  }
  return null;
}

function readRequiredYears(jobDescription: string): number | null {
  const values = [...jobDescription.matchAll(/\b(\d{1,2})\+?\s*(?:-|to\s+\d{1,2}\s*)?years?\b/gi)].map((match) => Number(match[1])).filter((value) => value <= 30);
  return values.length ? Math.max(...values) : null;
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
