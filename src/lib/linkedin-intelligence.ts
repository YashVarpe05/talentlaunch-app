import type { GithubPublicScan } from "./github-public-scan";
import {
  buildCareerSkillEvidenceClaims,
  type CareerSkillEvidenceInput,
} from "./career-skill-evidence";
import type { CareerEvidenceClaim, EvidenceSourceStatus } from "./career-evidence";
import { getCareerRoleProfile, listCareerRoleProfiles } from "./career-roles";
import { auditLinkedIn, findHeadlineFiller, parseLinkedIn, type LinkedInBreakdownRow, type LinkedInCheck } from "./linkedin-parse";
import { LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES } from "./linkedin-coach-checklist";
import type { CheckResult } from "./resume-checker";
import type { CanonicalDateRange, CanonicalPartialDate, CanonicalResumeDocument } from "./resume-foundation";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import type { LinkedInMediaAssessment } from "./linkedin-media";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import type { ProfileSource } from "./profile-sync";
import { extractDateRanges, type DateRange, type YearMonth } from "./resume-structured";
import { textHasSkill } from "./skill-match";
export {
  LINKEDIN_COACH_STEP_DECISIONS,
  type LinkedInCoachStepDecision,
  type LinkedInCoachStepProgress,
} from "./linkedin-coach-progress";

export const LINKEDIN_INTELLIGENCE_SCHEMA_VERSION = "1.1";

export type LinkedInImportSource = "manual" | "data_export" | "pdf" | "official_api" | "base_resume_draft";

export type LinkedInProfileSection = {
  present: boolean;
  count: number;
  evidence: string[];
};

export type LinkedInProfileSnapshot = {
  schemaVersion: typeof LINKEDIN_INTELLIGENCE_SCHEMA_VERSION;
  source: LinkedInImportSource;
  profileUrl: string | null;
  importedAt: string;
  name: string | null;
  headline: string | null;
  about: string | null;
  customUrl: boolean;
  accessibility: "unknown";
  publicInformationAvailable: boolean;
  skills: string[];
  sections: Record<LinkedInSectionId, LinkedInProfileSection>;
  mediaEvidence?: {
    profilePhoto: LinkedInMediaAssessment | null;
    banner: LinkedInMediaAssessment | null;
    retention: "technical_metadata_only";
  };
  signals: {
    profilePicture: "present" | "missing" | "unknown";
    banner: "present" | "missing" | "unknown";
    openToWork: boolean | null;
    creatorMode: boolean | null;
  };
};

export type LinkedInCoachStep = {
  id:
    | "custom-url"
    | "target-position"
    | "competencies"
    | "headline"
    | "profile-photo"
    | "banner"
    | "achievements"
    | "spelling-grammar"
    | "resume-match"
    | "about"
    | "experience"
    | "skills"
    | "recommendations"
    | "age-bias";
  label: string;
  status: "pass" | "warning" | "info" | "unknown";
  title: string;
  summary: string;
  why: string;
  evidence: string[];
  action: string | null;
  suggestion: string | null;
  reasoning?: LinkedInCoachReasoning;
  findings?: LinkedInCoachFinding[];
  presentation?: LinkedInCoachPresentation;
};

export type LinkedInCoachReasoningSource = {
  source: ProfileSource | "target_context" | "member_media";
  label: string;
  role:
    | "profile_observation"
    | "authored_context"
    | "inspectable_support"
    | "relevance_context"
    | "technical_evidence";
  status: EvidenceSourceStatus;
  summary: string;
};

export type LinkedInCoachReasoning = {
  conclusion: string;
  sources: LinkedInCoachReasoningSource[];
};

export type LinkedInCoachPresentation =
  | {
      kind: "profile-value";
      label: string;
      value: string | null;
    }
  | {
      kind: "context-tags";
      values: string[];
      emptyLabel: string;
    }
  | {
      kind: "copy-comparison";
      currentLabel: string;
      current: string | null;
      suggestedLabel: string;
      suggested: string | null;
      options: LinkedInCoachCopyOption[];
    }
  | {
      kind: "media-diagnostic";
      media: "profile_photo" | "banner";
      source: LinkedInMediaAssessment["source"] | null;
      importedSignal: "present" | "missing" | "unknown";
      findings: LinkedInMediaAssessment["findings"];
    }
  | {
      kind: "rewrite-pairs";
      items: Array<{
        id: string;
        before: string;
        after: string;
        reason: string;
        roleLabel?: string | null;
        dateRange?: string | null;
        requiresClarification?: boolean;
        clarification?: string | null;
      }>;
    }
  | {
      kind: "writing-issues";
      items: Array<{
        id: string;
        evidence: string;
        suggestion: string;
      }>;
    }
  | {
      kind: "resume-comparison";
      comparisonAvailable: boolean;
      items: LinkedInComparisonIssue[];
    }
  | {
      kind: "experience-entries";
      decisionMode?: "role-reminders";
      entries: LinkedInCoachExperienceEntry[];
    }
  | {
      kind: "skills-evidence";
      current: string[];
      independentlySupported: string[];
      suggested: string[];
      items?: LinkedInCoachSkillEvidenceItem[];
    }
  | {
      kind: "recommendation-templates";
      templates: Array<{
        relationship: "Manager" | "Peer" | "Client";
        message: string;
      }>;
    }
  | {
      kind: "age-proxy-checks";
      items: string[];
    };

export type LinkedInCoachCopyOption = {
  id: string;
  label: string;
  text: string;
  recommended: boolean;
};

export type LinkedInCoachFinding = {
  id: string;
  status: "pass" | "warning" | "info" | "unknown";
  title: string;
  evidence: string;
  action: string | null;
};

export type LinkedInCoachExperienceIssue =
  | "missing_role_scope"
  | "missing_description"
  | "date_mismatch";

export type LinkedInCoachExperienceEntry = LinkedInCoachFinding & {
  roleLabel?: string | null;
  dateRange?: string | null;
  currentDescription?: string | null;
  issueCodes?: LinkedInCoachExperienceIssue[];
  requiresClarification?: boolean;
};

export type LinkedInCoachSkillEvidenceItem = CareerEvidenceClaim & {
  onProfile: boolean;
  recommendation: "keep" | "add" | "confirm" | "verify";
};

export type LinkedInCoachReport = {
  targetPosition: string | null;
  competencies: string[];
  resumeComparisonAvailable: boolean;
  steps: LinkedInCoachStep[];
  methodology: string;
  disclaimer: string;
};

export type LinkedInSectionId =
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "featured"
  | "certifications"
  | "volunteer"
  | "organizations"
  | "recommendations"
  | "publications"
  | "languages";

export type LinkedInScore = {
  id: "strength" | "branding" | "seo" | "consistency" | "completeness" | "visibility";
  label: string;
  score: number;
  what: string;
  why: string;
  evidence: string;
  expectedImprovement: string;
};

export type LinkedInComparisonIssue = {
  id: string;
  kind: "missing_experience" | "missing_project" | "missing_skill" | "missing_certification" | "date_mismatch" | "title_mismatch" | "company_mismatch" | "broken_link";
  severity: "high" | "medium" | "low";
  resumeValue: string;
  linkedinValue: string | null;
  explanation: string;
  suggestedAction: string;
};

export type LinkedInRecommendation = {
  id: string;
  priority: "high" | "medium" | "low";
  title: string;
  what: string;
  why: string;
  how: string;
  evidence: string;
  scoreImpact: number;
  requiresClarification: boolean;
};

export type LinkedInReportSummary = {
  tier: "foundation" | "developing" | "strong" | "standout";
  label: string;
  explanation: string;
  projectedScore: number;
  projectedGain: number;
  passedSignals: number;
  totalSignals: number;
  strengths: string[];
  priorities: string[];
  targetScore: number;
  pointsNeeded: number;
  targetReached: boolean;
  targetPlan: Array<{
    checkId: string;
    section: LinkedInCheck["section"];
    title: string;
    action: string;
    evidence: string;
    points: number;
    projectedScore: number;
    verification: string;
  }>;
  methodology: string;
  disclaimer: string;
};

export type LinkedInCorroborationSource = "resume" | "github" | "project_library" | "portfolio";

export type LinkedInCorroboration = {
  /** Share of imported profile skills backed by inspectable work evidence. */
  score: number;
  availableSources: LinkedInCorroborationSource[];
  supportedProfileSkills: number;
  profileSkillsCompared: number;
  resumeCompared: boolean;
  resumeComparisonIssues: number;
};

export type LinkedInIntelligence = {
  schemaVersion: typeof LINKEDIN_INTELLIGENCE_SCHEMA_VERSION;
  generatedAt: string;
  profile: LinkedInProfileSnapshot;
  overallScore: number;
  confidence: number;
  corroboration?: LinkedInCorroboration;
  scores: LinkedInScore[];
  sectionScores?: LinkedInBreakdownRow[];
  reportSummary?: LinkedInReportSummary;
  comparison: LinkedInComparisonIssue[];
  skills: {
    verified: string[];
    partiallyVerified: string[];
    resumeOnly: string[];
    linkedinOnly: string[];
    githubSupported: string[];
  };
  missingSections: LinkedInSectionId[];
  targetKeywords: { present: string[]; missing: string[] };
  recommendations: LinkedInRecommendation[];
  coach?: LinkedInCoachReport;
  syncPolicy: "review_required";
};

export type LinkedInIntelligenceProjection = Pick<
  LinkedInIntelligence,
  "schemaVersion" | "generatedAt" | "overallScore" | "confidence" | "corroboration" | "scores" | "sectionScores" | "reportSummary" | "skills" | "missingSections" | "targetKeywords"
> & {
  source: LinkedInImportSource;
  profileUrl: string | null;
  profileSkills: string[];
};

type IntelligenceInput = {
  profileText: string;
  profileUrl?: string | null;
  source: LinkedInImportSource;
  resumeDocument?: CanonicalResumeDocument | null;
  githubScan?: GithubPublicScan | null;
  generatedProjects?: CareerSkillEvidenceInput["generatedProjects"];
  applications?: CareerSkillEvidenceInput["applications"];
  portfolio?: PortfolioIntelligence | null;
  targetPosition?: string | null;
  competencies?: string[];
  mediaEvidence?: {
    profilePhoto: LinkedInMediaAssessment | null;
    banner: LinkedInMediaAssessment | null;
  };
  now?: Date;
};

const SECTION_ALIASES: Record<LinkedInSectionId, RegExp> = {
  experience: /^(experience|positions)$/i,
  education: /^education$/i,
  skills: /^(top skills|skills)$/i,
  projects: /^projects$/i,
  featured: /^(featured|rich media)$/i,
  certifications: /^(certifications|licenses(?: and certifications)?)$/i,
  volunteer: /^(volunteer|volunteering|volunteer experience)$/i,
  organizations: /^organizations$/i,
  recommendations: /^recommendations(?: received)?$/i,
  publications: /^publications$/i,
  languages: /^languages$/i,
};

const SCORE_WEIGHTS: Record<LinkedInScore["id"], number> = {
  strength: 0.2,
  branding: 0.2,
  seo: 0.18,
  consistency: 0.2,
  completeness: 0.12,
  visibility: 0.1,
};

const SOURCE_CONFIDENCE: Record<LinkedInImportSource, number> = {
  manual: 0.55,
  data_export: 0.7,
  pdf: 0.6,
  official_api: 0.85,
  base_resume_draft: 0.45,
};

export function linkedInSourceConfidence(source: LinkedInImportSource): number {
  return SOURCE_CONFIDENCE[source];
}

export function normalizeLinkedInSourceConfidence(
  source: LinkedInImportSource,
  _value: unknown,
): number {
  void _value;
  return linkedInSourceConfidence(source);
}

export function normalizeLinkedInCorroboration(value: unknown): LinkedInCorroboration | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<LinkedInCorroboration>;
  const score = candidate.score;
  const supportedProfileSkills = candidate.supportedProfileSkills;
  const profileSkillsCompared = candidate.profileSkillsCompared;
  const resumeCompared = candidate.resumeCompared;
  const resumeComparisonIssues = candidate.resumeComparisonIssues;
  const availableSources = candidate.availableSources;
  if (
    typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1 ||
    !Array.isArray(availableSources) ||
    availableSources.some((source) => !["resume", "github", "project_library", "portfolio"].includes(source)) ||
    typeof supportedProfileSkills !== "number" || !Number.isInteger(supportedProfileSkills) || supportedProfileSkills < 0 ||
    typeof profileSkillsCompared !== "number" || !Number.isInteger(profileSkillsCompared) || profileSkillsCompared < 0 ||
    supportedProfileSkills > profileSkillsCompared ||
    typeof resumeCompared !== "boolean" ||
    typeof resumeComparisonIssues !== "number" || !Number.isInteger(resumeComparisonIssues) || resumeComparisonIssues < 0
  ) return null;
  return {
    score,
    availableSources: [...new Set(availableSources)],
    supportedProfileSkills,
    profileSkillsCompared,
    resumeCompared,
    resumeComparisonIssues,
  };
}

export function normalizeLinkedInEvidenceMetrics(
  intelligence: LinkedInIntelligence,
): LinkedInIntelligence {
  return {
    ...intelligence,
    confidence: normalizeLinkedInSourceConfidence(
      intelligence.profile.source,
      intelligence.confidence,
    ),
    corroboration: normalizeLinkedInCorroboration(intelligence.corroboration) ?? undefined,
  };
}

export function buildLinkedInIntelligence(input: IntelligenceInput): LinkedInIntelligence {
  const now = input.now ?? new Date();
  const profile = buildProfileSnapshot(input.profileText, input.profileUrl ?? null, input.source, now, input.mediaEvidence);
  const isBaseResumeDraft = input.source === "base_resume_draft";
  const linkedinSkills = isBaseResumeDraft ? [] : profile.skills;
  const skillEvidenceClaims = buildCareerSkillEvidenceClaims({
    document: input.resumeDocument ?? null,
    github: input.githubScan ?? null,
    linkedinSkills: isBaseResumeDraft ? null : profile.skills,
    generatedProjects: input.generatedProjects,
    applications: input.applications,
    portfolio: input.portfolio ?? null,
  });
  const targetKeywords = unique(skillEvidenceClaims
    .filter((claim) => claim.status === "verified" || claim.status === "supported")
    .map((claim) => claim.claim))
    .slice(0, 30);
  const comparisons = isBaseResumeDraft
    ? []
    : compareWithResume(profile, input.profileText, input.resumeDocument ?? null);
  const skills = projectSkillDiagnostics(skillEvidenceClaims, linkedinSkills);
  const missingSections = (Object.entries(profile.sections) as [LinkedInSectionId, LinkedInProfileSection][])
    .filter(([, section]) => !section.present)
    .map(([id]) => id);
  const presentKeywords = isBaseResumeDraft
    ? []
    : targetKeywords.filter((keyword) => textHasSkill(input.profileText, keyword));
  const missingKeywords = targetKeywords.filter((keyword) => !presentKeywords.includes(keyword));
  const audit = auditLinkedIn(input.profileText, targetKeywords);
  const inspectableWorkPresent = skillEvidenceClaims.some(
    (claim) => claim.status === "verified" || claim.status === "supported",
  );
  const scores = buildScores({
    profile,
    profileText: input.profileText,
    resumePresent: Boolean(input.resumeDocument) && !isBaseResumeDraft,
    inspectableWorkPresent,
    comparisons,
    targetKeywords,
    presentKeywords,
    audit,
  });
  const overallScore = audit.score;
  const confidence = linkedInSourceConfidence(input.source);
  const corroboration = buildLinkedInCorroboration({
    isBaseResumeDraft,
    resumeAvailable: Boolean(input.resumeDocument),
    linkedinSkills,
    skillEvidenceClaims,
    comparisons,
  });

  const recommendations = buildRecommendations(profile, comparisons, skills.resumeOnly, missingKeywords, audit);
  const intelligence: LinkedInIntelligence = {
    schemaVersion: LINKEDIN_INTELLIGENCE_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    profile,
    overallScore,
    confidence,
    corroboration,
    scores,
    sectionScores: audit.breakdown,
    reportSummary: buildReportSummary(audit, recommendations),
    comparison: comparisons,
    skills,
    missingSections,
    targetKeywords: { present: presentKeywords, missing: missingKeywords },
    recommendations,
    syncPolicy: "review_required",
  };
  intelligence.coach = buildLinkedInCoachReport({
    intelligence,
    profileText: input.profileText,
    targetPosition: input.targetPosition ?? null,
    competencies: input.competencies ?? [],
    resumeComparisonAvailable: Boolean(input.resumeDocument) && !isBaseResumeDraft,
    skillEvidenceClaims,
  });
  return intelligence;
}

export function buildLinkedInScoreBreakdown(intelligence: LinkedInIntelligence) {
  if (intelligence.sectionScores?.length) return intelligence.sectionScores;
  const rows = intelligence.scores.map((item) => {
    const weighted = item.score * SCORE_WEIGHTS[item.id];
    return {
      section: item.label,
      score: Math.floor(weighted),
      max: Math.round(SCORE_WEIGHTS[item.id] * 100),
      fraction: weighted % 1,
    };
  });
  let remaining = intelligence.overallScore - rows.reduce((sum, row) => sum + row.score, 0);
  for (const row of [...rows].sort((left, right) => right.fraction - left.fraction)) {
    if (remaining <= 0) break;
    if (row.score < row.max) {
      row.score += 1;
      remaining -= 1;
    }
  }
  return rows.map(({ section, score, max }) => ({ section, score, max }));
}

export function toLinkedInIntelligenceProjection(intelligence: LinkedInIntelligence): LinkedInIntelligenceProjection {
  return {
    schemaVersion: intelligence.schemaVersion,
    generatedAt: intelligence.generatedAt,
    overallScore: intelligence.overallScore,
    confidence: intelligence.confidence,
    corroboration: intelligence.corroboration,
    scores: intelligence.scores,
    sectionScores: intelligence.sectionScores,
    reportSummary: intelligence.reportSummary,
    skills: intelligence.skills,
    missingSections: intelligence.missingSections,
    targetKeywords: intelligence.targetKeywords,
    source: intelligence.profile.source,
    profileUrl: intelligence.profile.profileUrl,
    profileSkills: intelligence.profile.source === "base_resume_draft"
      ? []
      : intelligence.profile.skills.slice(0, 100),
  };
}

export function normalizeLinkedInIntelligenceProjection(value: unknown): LinkedInIntelligenceProjection | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<LinkedInIntelligenceProjection>;
  const source = candidate.source;
  const sources: LinkedInImportSource[] = ["manual", "data_export", "pdf", "official_api", "base_resume_draft"];
  if (candidate.schemaVersion !== LINKEDIN_INTELLIGENCE_SCHEMA_VERSION || !source || !sources.includes(source) || !Array.isArray(candidate.scores) || !candidate.skills) return null;
  const overallScore = Number(candidate.overallScore);
  const confidence = candidate.confidence;
  const corroboration = candidate.corroboration == null
    ? undefined
    : normalizeLinkedInCorroboration(candidate.corroboration);
  const skills = candidate.skills;
  const targetKeywords = candidate.targetKeywords;
  if (
    !Number.isFinite(overallScore) || overallScore < 0 || overallScore > 100 ||
    typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
    (candidate.corroboration != null && !corroboration) ||
    !Array.isArray(skills.verified) || !Array.isArray(skills.partiallyVerified) ||
    !Array.isArray(skills.resumeOnly) || !Array.isArray(skills.linkedinOnly) || !Array.isArray(skills.githubSupported) ||
    !Array.isArray(candidate.profileSkills) || candidate.profileSkills.length > 100 ||
    candidate.profileSkills.some((skill) => typeof skill !== "string" || !skill.trim() || skill.length > 80) ||
    !Array.isArray(candidate.missingSections) || !targetKeywords ||
    !Array.isArray(targetKeywords.present) || !Array.isArray(targetKeywords.missing) ||
    candidate.scores.some((score) => !score || typeof score !== "object" || !Number.isFinite(Number(score.score)) || Number(score.score) < 0 || Number(score.score) > 100) ||
    (candidate.sectionScores != null && (!Array.isArray(candidate.sectionScores) || candidate.sectionScores.some((score) => !score || !Number.isFinite(Number(score.score)) || !Number.isFinite(Number(score.max)))))
  ) return null;
  return {
    ...candidate,
    confidence: normalizeLinkedInSourceConfidence(source, confidence),
    corroboration,
  } as LinkedInIntelligenceProjection;
}

export function buildLinkedInReportChecks(value: unknown, comparisonNeedsRefresh = false): CheckResult[] {
  const intelligence = normalizeLinkedInIntelligenceProjection(value);
  if (!intelligence) return [];
  const branding = intelligence.scores.find((score) => score.id === "branding")?.score ?? 0;
  const seo = intelligence.scores.find((score) => score.id === "seo")?.score ?? 0;
  const consistency = intelligence.scores.find((score) => score.id === "consistency")?.score ?? 0;
  const verified = intelligence.skills.verified;
  const corroborationConfidence = intelligence.corroboration?.score ?? 0;
  const crossSourceConfidence = corroborationConfidence >= 0.8
    ? "high"
    : corroborationConfidence >= 0.5
      ? "medium"
      : "low";
  const resumeConsistencyConfidence = !comparisonNeedsRefresh
    && intelligence.corroboration?.resumeCompared
    ? intelligence.confidence >= 0.6 ? "high" : "medium"
    : "low";
  return [
    {
      id: "linkedin_intelligence_strength",
      category: "linkedin_compat",
      title: "LinkedIn Professional Profile",
      status: intelligence.overallScore >= 75 ? "pass" : intelligence.overallScore >= 50 ? "warning" : "fail",
      engine: "rule",
      findingCount: intelligence.overallScore >= 75 ? 0 : [branding, seo].filter((score) => score < 75).length,
      summary: `Latest LinkedIn intelligence score: ${intelligence.overallScore}/100.`,
      detail: "This external branding score enriches the report but never changes the Base Resume automatically.",
      evidence: [
        { text: `Branding ${branding}/100`, note: "professional positioning" },
        { text: `SEO ${seo}/100`, note: "recruiter keyword visibility" },
      ],
      items: [
        { title: "Professional positioning", evidence: `${branding}/100`, status: branding >= 75 ? "pass" : branding >= 50 ? "warning" : "fail" },
        { title: "Recruiter keyword visibility", evidence: `${seo}/100`, status: seo >= 75 ? "pass" : seo >= 50 ? "warning" : "fail" },
      ],
      fix: intelligence.overallScore >= 75 ? undefined : "Open LinkedIn Intelligence and complete the highest-impact evidence-backed recommendations.",
      faqs: [
        { q: "Does this change my Resume?", a: "No. LinkedIn remains an external evidence and branding layer." },
        { q: "Where does this score come from?", a: "It uses your imported profile structure, Base Resume consistency, and separately connected inspectable GitHub, real project, and analyzed portfolio evidence." },
      ],
      weight: 2,
      confidence: intelligence.confidence >= 0.8 ? "high" : intelligence.confidence >= 0.6 ? "medium" : "low",
    },
    {
      id: "linkedin_intelligence_consistency",
      category: "linkedin_compat",
      title: "LinkedIn Resume Consistency",
      status: comparisonNeedsRefresh ? "info" : consistency >= 80 ? "pass" : consistency >= 55 ? "warning" : "fail",
      engine: "rule",
      findingCount: comparisonNeedsRefresh || consistency >= 80 ? 0 : intelligence.missingSections.length,
      summary: comparisonNeedsRefresh
        ? "Refresh LinkedIn Intelligence to compare it with this Resume version."
        : `LinkedIn and the Base Resume are ${consistency}% consistent in the latest analysis.`,
      detail: "Titles, employers, dates, projects, skills, certifications, and the public profile URL should not contradict each other.",
      evidence: [{ text: `${intelligence.missingSections.length} profile section(s) missing`, note: "latest import" }],
      items: intelligence.missingSections.length
        ? intelligence.missingSections.slice(0, 8).map((section) => ({
            title: section,
            evidence: "Missing from the latest LinkedIn import",
            status: "warning" as const,
          }))
        : [{ title: "Profile sections", evidence: "No required sections missing", status: "pass" as const }],
      fix: comparisonNeedsRefresh
        ? "Open LinkedIn Intelligence and rerun the profile analysis against the current Base Resume."
        : consistency >= 80 ? undefined : "Review each difference and confirm the correct value before editing LinkedIn or the Resume.",
      faqs: [
        { q: "Will Talent Launch sync differences?", a: "Only after explicit review; this workflow never overwrites either source automatically." },
        { q: "Can LinkedIn contain more detail?", a: "Yes. Additional detail is fine when core titles, employers, dates, and claims remain consistent." },
      ],
      weight: 2,
      confidence: resumeConsistencyConfidence,
    },
    {
      id: "linkedin_verified_skills",
      category: "linkedin_compat",
      title: "Inspectable Skill Evidence",
      status: verified.length >= 3 ? "pass" : intelligence.skills.partiallyVerified.length > 0 ? "warning" : "info",
      engine: "rule",
      summary: verified.length
        ? `${verified.length} LinkedIn skill${verified.length === 1 ? " has" : "s have"} at least two distinct inspectable work artifacts.`
        : "No LinkedIn skill currently has two distinct inspectable work artifacts.",
      detail: "Inspectable GitHub, real project, and analyzed portfolio artifacts are stronger than repeated authored keyword lists.",
      evidence: [{ text: verified.join(", ") || intelligence.skills.partiallyVerified.join(", ") || "No inspectable skill proof", note: verified.length ? "verified" : "supported" }],
      items: [
        ...verified.slice(0, 8).map((skill) => ({
          title: skill,
          evidence: "Two or more distinct inspectable artifacts",
          status: "pass" as const,
        })),
        ...intelligence.skills.partiallyVerified.slice(0, Math.max(0, 8 - verified.length)).map((skill) => ({
          title: skill,
          evidence: "One inspectable artifact",
          status: "warning" as const,
        })),
      ],
      fix: verified.length >= 3 ? undefined : "Strengthen one role-relevant project and mirror only its proven skills across Resume and LinkedIn.",
      faqs: [
        { q: "Is GitHub proof required for every skill?", a: "No. A real project artifact or analyzed portfolio can also provide inspectable support." },
        { q: "Can I add a missing keyword anyway?", a: "Only when a real project, role, course, or certification supports it." },
      ],
      weight: 1,
      confidence: crossSourceConfidence,
    },
  ];
}

export function buildProfileSnapshot(
  profileText: string,
  profileUrl: string | null,
  source: LinkedInImportSource,
  now = new Date(),
  mediaEvidence?: {
    profilePhoto: LinkedInMediaAssessment | null;
    banner: LinkedInMediaAssessment | null;
  },
): LinkedInProfileSnapshot {
  const parsed = parseLinkedIn(profileText);
  const resolvedProfileUrl = profileUrl ?? (parsed.profileSlug ? `linkedin.com/in/${parsed.profileSlug}` : null);
  const sectionLines = splitSections(profileText);
  const sections = Object.fromEntries(
    (Object.keys(SECTION_ALIASES) as LinkedInSectionId[]).map((id) => {
      const evidence = sectionLines.get(id) ?? [];
      const count = id === "experience"
        ? parsed.experienceCount
        : id === "skills"
          ? parsed.skills.length
          : evidence.filter((line) => line.length > 2).length;
      return [id, { present: count > 0, count, evidence: evidence.slice(0, 3) }];
    }),
  ) as Record<LinkedInSectionId, LinkedInProfileSection>;
  const skills = unique([...parsed.skills, ...findKnownResumeSkills(profileText)]);
  const importedProfilePhotoSignal = signal(
    profileText,
    /profile picture\s*:\s*(present|yes)/i,
    /profile picture\s*:\s*(missing|no)/i,
  );

  return {
    schemaVersion: LINKEDIN_INTELLIGENCE_SCHEMA_VERSION,
    source,
    profileUrl: resolvedProfileUrl,
    importedAt: now.toISOString(),
    name: parsed.name ?? null,
    headline: parsed.headline ?? null,
    about: parsed.summary || null,
    customUrl: parsed.hasCustomUrl,
    accessibility: "unknown",
    publicInformationAvailable: profileText.replace(/\s/g, "").length >= 50,
    skills,
    sections,
    ...(mediaEvidence ? {
      mediaEvidence: {
        profilePhoto: mediaEvidence.profilePhoto,
        banner: mediaEvidence.banner,
        retention: "technical_metadata_only" as const,
      },
    } : {}),
    signals: {
      profilePicture: mediaEvidence?.profilePhoto?.source === "official_api" ? "present" : importedProfilePhotoSignal,
      banner: signal(profileText, /banner\s*:\s*(present|yes)/i, /banner\s*:\s*(missing|no)/i),
      openToWork: booleanSignal(profileText, /open to work\s*:\s*(yes|true)/i, /open to work\s*:\s*(no|false)/i),
      creatorMode: booleanSignal(profileText, /creator mode\s*:\s*(yes|true)/i, /creator mode\s*:\s*(no|false)/i),
    },
  };
}

function splitSections(text: string): Map<LinkedInSectionId, string[]> {
  const result = new Map<LinkedInSectionId, string[]>();
  let current: LinkedInSectionId | null = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const heading = (Object.entries(SECTION_ALIASES) as [LinkedInSectionId, RegExp][]).find(([, pattern]) => pattern.test(line));
    if (heading) {
      current = heading[0];
      if (!result.has(current)) result.set(current, []);
      continue;
    }
    if (current) result.get(current)!.push(line.slice(0, 500));
  }
  return result;
}

type LinkedInExperienceTuple = {
  header: string;
  range: DateRange;
  descriptionLines: string[];
};

function linkedInExperienceTuples(profileText: string): {
  lines: string[];
  tuples: LinkedInExperienceTuple[];
} {
  const lines = splitSections(profileText).get("experience") ?? [];
  const drafts: Array<{
    header: string;
    range: DateRange;
    dateIndex: number;
    headerStart: number;
  }> = [];
  let previousDateIndex = -1;

  for (let index = 0; index < lines.length; index += 1) {
    const range = extractDateRanges(lines[index])[0];
    if (!range) continue;
    const headerLines: string[] = [];
    let headerStart = index;
    for (let cursor = index - 1; cursor > previousDateIndex && headerLines.length < 3; cursor -= 1) {
      const line = lines[cursor];
      if (headerLines.length > 0 && looksLikeExperienceDescriptionLine(line)) break;
      headerLines.unshift(line);
      headerStart = cursor;
    }
    const sameLineHeader = lines[index].replace(range.raw, "").replace(/\([^)]*\)\s*$/, "").trim();
    if (sameLineHeader) headerLines.push(sameLineHeader);
    drafts.push({ header: headerLines.join(" ").trim(), range, dateIndex: index, headerStart });
    previousDateIndex = index;
  }

  const tuples = drafts.map((draft, index) => ({
    header: draft.header,
    range: draft.range,
    descriptionLines: lines.slice(draft.dateIndex + 1, drafts[index + 1]?.headerStart ?? lines.length),
  }));

  return { lines, tuples };
}

function looksLikeExperienceDescriptionLine(line: string): boolean {
  const value = line.trim();
  return value.length > 180
    || /[.!?]$/.test(value)
    || /^(?:[-*•]\s*)?(?:built|created|designed|developed|implemented|improved|increased|reduced|launched|led|owned|automated|optimized|delivered|shipped|managed|responsible|collaborated|supported|worked)\b/i.test(value);
}

function canonicalYearMonth(value: CanonicalPartialDate | null | undefined): YearMonth | null {
  if (!value) return null;
  const match = /^(\d{4})(?:-(\d{1,2}))?/.exec(value.value.trim());
  if (!match) return null;
  const month = value.precision === "year" || !match[2] ? null : Number(match[2]);
  return {
    year: Number(match[1]),
    month: month && month >= 1 && month <= 12 ? month : null,
  };
}

function sameYearMonth(expected: YearMonth, actual: YearMonth): boolean {
  return expected.year === actual.year
    && (expected.month === null || actual.month === null || expected.month === actual.month);
}

function matchingDateRange(expected: CanonicalDateRange | null | undefined, actual: DateRange): boolean {
  if (!expected) return true;
  const expectedStart = canonicalYearMonth(expected.start);
  if (expectedStart && !sameYearMonth(expectedStart, actual.start)) return false;
  if (expected.isCurrent !== actual.isPresent) return false;
  if (expected.isCurrent) return true;
  const expectedEnd = canonicalYearMonth(expected.end);
  return !expectedEnd || Boolean(actual.end && sameYearMonth(expectedEnd, actual.end));
}

function compareWithResume(
  profile: LinkedInProfileSnapshot,
  profileText: string,
  resume: CanonicalResumeDocument | null,
): LinkedInComparisonIssue[] {
  if (!resume) return [];
  const issues: LinkedInComparisonIssue[] = [];
  const linkedinExperience = linkedInExperienceTuples(profileText);
  for (const experience of resume.experience ?? []) {
    const role = experience.role?.trim() ?? "";
    const company = experience.organization?.trim() ?? "";
    const resumeValue = [role, company].filter(Boolean).join(" at ");
    const roleMatches = linkedinExperience.tuples.filter((entry) => !role || includesLoose(entry.header, role));
    const companyMatches = linkedinExperience.tuples.filter((entry) => !company || includesLoose(entry.header, company));
    const exactMatch = linkedinExperience.tuples.find((entry) =>
      (!role || includesLoose(entry.header, role))
      && (!company || includesLoose(entry.header, company)));
    const undatedTuple = linkedinExperience.lines.some((line) =>
      (!role || includesLoose(line, role))
      && (!company || includesLoose(line, company)));

    if (exactMatch) {
      if (!matchingDateRange(experience.dateRange, exactMatch.range)) {
        const expectedDates = experience.dateRange?.display
          ?? [experience.dateRange?.start?.value, experience.dateRange?.end?.value].filter(Boolean).join(" - ");
        issues.push(issue(
          "date_mismatch",
          "medium",
          [resumeValue, expectedDates].filter(Boolean).join(" | "),
          [exactMatch.header, exactMatch.range.raw].filter(Boolean).join(" | "),
          "The LinkedIn date range for this matching role and company differs from the Base Resume.",
          "Compare the start and end month and year before editing either source.",
        ));
      }
    } else if (undatedTuple && experience.dateRange) {
      const expectedDates = experience.dateRange.display
        ?? [experience.dateRange.start?.value, experience.dateRange.end?.value].filter(Boolean).join(" - ");
      issues.push(issue(
        "date_mismatch",
        "medium",
        [resumeValue, expectedDates].filter(Boolean).join(" | "),
        resumeValue || null,
        "The matching LinkedIn role and company did not have a locally verifiable date range.",
        "Add or confirm the role's start and end dates before editing either source.",
      ));
    } else if (roleMatches.length && companyMatches.length && resumeValue) {
      issues.push(issue("missing_experience", "high", resumeValue, null, "The Resume role and employer appear in different LinkedIn experience entries, not as one matching record.", "Confirm which title, employer, and dates belong together before updating LinkedIn."));
    } else if (roleMatches.length && company) {
      issues.push(issue("company_mismatch", "medium", company, role || null, "The Resume role appears in a LinkedIn entry with a different employer.", "Use the employer's official name consistently on the matching role."));
    } else if (companyMatches.length && role) {
      issues.push(issue("title_mismatch", "medium", role, company || null, "The Resume employer appears in a LinkedIn entry with a different role title.", "Review both titles and choose consistent wording without changing the underlying responsibility."));
    } else if (resumeValue) {
      issues.push(issue("missing_experience", "high", resumeValue, null, "This Base Resume role was not found in the imported LinkedIn profile.", "Confirm the role, company, and dates, then add it to LinkedIn if it is accurate."));
    }
  }
  for (const project of resume.projects ?? []) {
    if (project.name && !includesLoose(profileText, project.name)) {
      issues.push(issue("missing_project", "low", project.name, null, "This Resume project was not found in LinkedIn.", "Add it to Projects or Featured if it is one of your strongest role-relevant examples."));
    }
  }
  for (const certification of resume.certifications ?? []) {
    if (certification.name && !includesLoose(profileText, certification.name)) {
      issues.push(issue("missing_certification", "low", certification.name, null, "This Resume certification was not found in LinkedIn.", "Add the certification only if it is current and verifiable."));
    }
  }
  for (const skill of resume.skills ?? []) {
    if (!profile.skills.some((candidate) => sameSkill(candidate, skill.displayName))) {
      issues.push(issue("missing_skill", "low", skill.displayName, null, "This Resume skill was not found in LinkedIn Skills or profile text.", "Add it only when your experience, projects, or GitHub provide supporting evidence."));
    }
  }
  if (resume.basics.linkedin && profile.profileUrl && normalize(profile.profileUrl) !== normalize(resume.basics.linkedin)) {
    issues.push(issue("broken_link", "high", resume.basics.linkedin, profile.profileUrl, "The Base Resume and imported profile use different LinkedIn URLs.", "Confirm the current public profile URL before changing the Resume link."));
  }
  return issues.slice(0, 40).map((item, index) => ({ ...item, id: `${item.id}:${index}` }));
}

function buildLinkedInCorroboration(input: {
  isBaseResumeDraft: boolean;
  resumeAvailable: boolean;
  linkedinSkills: string[];
  skillEvidenceClaims: CareerEvidenceClaim[];
  comparisons: LinkedInComparisonIssue[];
}): LinkedInCorroboration {
  if (input.isBaseResumeDraft) {
    return {
      score: 0,
      availableSources: [],
      supportedProfileSkills: 0,
      profileSkillsCompared: 0,
      resumeCompared: false,
      resumeComparisonIssues: 0,
    };
  }
  const inspectableSources = ["github", "project_library", "portfolio"] as const;
  const availableSources = inspectableSources.filter((sourceName) =>
    input.skillEvidenceClaims.some((claim) => claim.sources.some(
      (source) => source.source === sourceName && source.status === "found",
    )),
  );
  const supportedProfileSkills = input.linkedinSkills.filter((skill) => {
    const claim = input.skillEvidenceClaims.find((candidate) =>
      candidate.kind === "skill" && sameSkill(candidate.claim, skill));
    return claim?.status === "verified" || claim?.status === "supported";
  }).length;
  const profileSkillsCompared = input.linkedinSkills.length;
  return {
    score: profileSkillsCompared
      ? Math.round(supportedProfileSkills / profileSkillsCompared * 1_000) / 1_000
      : 0,
    availableSources,
    supportedProfileSkills,
    profileSkillsCompared,
    resumeCompared: input.resumeAvailable,
    resumeComparisonIssues: input.resumeAvailable ? input.comparisons.length : 0,
  };
}

function projectSkillDiagnostics(
  claims: CareerEvidenceClaim[],
  linkedinSkills: string[],
): LinkedInIntelligence["skills"] {
  const skillClaims = claims.filter((claim) => claim.kind === "skill");
  const hasSource = (claim: CareerEvidenceClaim, sourceName: ProfileSource) =>
    claim.sources.some((source) => source.source === sourceName && source.status === "found");
  const onLinkedIn = (claim: CareerEvidenceClaim) =>
    linkedinSkills.some((skill) => sameSkill(skill, claim.claim));
  return {
    verified: unique(skillClaims
      .filter((claim) => onLinkedIn(claim) && claim.status === "verified")
      .map((claim) => claim.claim)),
    partiallyVerified: unique(skillClaims
      .filter((claim) => onLinkedIn(claim) && claim.status === "supported")
      .map((claim) => claim.claim)),
    resumeOnly: unique(skillClaims
      .filter((claim) => hasSource(claim, "resume") && !onLinkedIn(claim))
      .map((claim) => claim.claim)),
    linkedinOnly: unique(skillClaims
      .filter((claim) => onLinkedIn(claim)
        && !hasSource(claim, "resume")
        && !hasSource(claim, "github")
        && !hasSource(claim, "project_library")
        && !hasSource(claim, "portfolio"))
      .map((claim) => claim.claim)),
    githubSupported: unique(skillClaims
      .filter((claim) => hasSource(claim, "github")
        && (onLinkedIn(claim) || hasSource(claim, "resume")))
      .map((claim) => claim.claim)),
  };
}

const reasoningSourceLabels: Record<LinkedInCoachReasoningSource["source"], string> = {
  linkedin: "LinkedIn evidence",
  resume: "Base Resume",
  github: "GitHub",
  project_library: "Project Library",
  portfolio: "Portfolio",
  applications: "Saved applications",
  target_context: "Target context",
  member_media: "Member-provided image",
};

function coachReasoningSource(
  source: LinkedInCoachReasoningSource["source"],
  role: LinkedInCoachReasoningSource["role"],
  status: EvidenceSourceStatus,
  summary: string,
): LinkedInCoachReasoningSource {
  return { source, label: reasoningSourceLabels[source], role, status, summary };
}

function aggregateCoachClaimSource(
  claims: CareerEvidenceClaim[],
  sourceName: ProfileSource,
  role: LinkedInCoachReasoningSource["role"],
): LinkedInCoachReasoningSource {
  const matches = claims.flatMap((claim) => claim.sources.filter((source) => source.source === sourceName));
  const status: EvidenceSourceStatus = matches.some((source) => source.status === "found")
    ? "found"
    : matches.some((source) => source.status === "unavailable")
      ? "unavailable"
      : matches.some((source) => source.status === "not_found")
        ? "not_found"
        : "not_connected";
  const foundClaims = claims.filter((claim) => claim.sources.some(
    (source) => source.source === sourceName && source.status === "found",
  ));
  const summaries: Record<ProfileSource, Record<EvidenceSourceStatus, string>> = {
    linkedin: {
      found: "Member-supplied LinkedIn fields were used as the current authored profile state.",
      not_found: "The analyzed LinkedIn evidence did not contain a matching profile signal.",
      not_connected: "A current LinkedIn profile was not imported.",
      unavailable: "LinkedIn evidence was present but unavailable for this check.",
    },
    resume: {
      found: "The Base Resume supplied authored comparison context; repetition is not independent proof.",
      not_found: "The current Base Resume did not contain a matching claim.",
      not_connected: "A Base Resume was not available for comparison.",
      unavailable: "The Base Resume could not be used for this check.",
    },
    github: {
      found: `${foundClaims.length} analyzed skill claim${foundClaims.length === 1 ? " has" : "s have"} inspectable GitHub support.`,
      not_found: "Connected GitHub evidence had no matching inspectable support for the analyzed claims.",
      not_connected: "GitHub evidence is not connected.",
      unavailable: "GitHub was connected, but no inspectable artifact was available for this check.",
    },
    project_library: {
      found: `${foundClaims.length} analyzed skill claim${foundClaims.length === 1 ? " has" : "s have"} inspectable Project Library support.`,
      not_found: "No matching inspectable Project Library support was found.",
      not_connected: "Project Library evidence is not connected.",
      unavailable: "A project record exists, but it is simulated or has no inspectable artifact.",
    },
    portfolio: {
      found: `${foundClaims.length} analyzed skill claim${foundClaims.length === 1 ? " has" : "s have"} analyzed portfolio support.`,
      not_found: "The analyzed portfolio had no matching support for the analyzed claims.",
      not_connected: "An analyzed portfolio is not connected.",
      unavailable: "A portfolio link exists, but its content has not been analyzed as evidence.",
    },
    applications: {
      found: `${foundClaims.length} analyzed skill claim${foundClaims.length === 1 ? " appears" : "s appear"} in saved role demand. This affects relevance only.`,
      not_found: "No matching demand was found in the saved roles and job descriptions checked.",
      not_connected: "No saved application context is available.",
      unavailable: "Saved applications are unavailable for this check.",
    },
  };
  return coachReasoningSource(sourceName, role, status, summaries[sourceName][status]);
}

function buildCoachStepReasoning(input: {
  step: LinkedInCoachStep;
  intelligence: LinkedInIntelligence;
  targetPosition: string | null;
  competencies: string[];
  resumeComparisonAvailable: boolean;
  skillEvidenceClaims: CareerEvidenceClaim[];
}): LinkedInCoachReasoning {
  const { step, intelligence, targetPosition, competencies, resumeComparisonAvailable, skillEvidenceClaims } = input;
  const planningDraft = intelligence.profile.source === "base_resume_draft";
  const linkedin = coachReasoningSource(
    "linkedin",
    "profile_observation",
    planningDraft ? "not_connected" : "found",
    planningDraft
      ? "No current LinkedIn field was imported; this report started from a Base Resume planning draft."
      : "Member-supplied LinkedIn fields were analyzed as the current authored profile state, not independent proof.",
  );
  const resume = coachReasoningSource(
    "resume",
    "authored_context",
    resumeComparisonAvailable || planningDraft ? "found" : "not_connected",
    resumeComparisonAvailable || planningDraft
      ? "The Base Resume supplied authored comparison context; matching text is not independent proof."
      : "A Base Resume was not available for comparison.",
  );
  const targetSupplied = step.id === "target-position"
    ? Boolean(targetPosition)
    : step.id === "competencies"
      ? competencies.length > 0
      : Boolean(targetPosition || competencies.length);
  const target = coachReasoningSource(
    "target_context",
    "relevance_context",
    targetSupplied ? "found" : "not_found",
    targetSupplied
      ? "The target role and competencies can rank eligible suggestions, but cannot create or verify a claim."
      : "No target role or competency context was supplied.",
  );
  const github = aggregateCoachClaimSource(skillEvidenceClaims, "github", "inspectable_support");
  const projects = aggregateCoachClaimSource(skillEvidenceClaims, "project_library", "inspectable_support");
  const portfolio = aggregateCoachClaimSource(skillEvidenceClaims, "portfolio", "inspectable_support");
  const applications = aggregateCoachClaimSource(skillEvidenceClaims, "applications", "relevance_context");
  const inspectableFound = [github, projects, portfolio].some((source) => source.status === "found");

  if (step.presentation?.kind === "media-diagnostic") {
    const suppliedByLinkedIn = step.presentation.source === "official_api";
    const status: EvidenceSourceStatus = step.presentation.source
      ? "found"
      : step.presentation.importedSignal === "missing"
        ? "not_found"
        : step.presentation.importedSignal === "present"
          ? "unavailable"
          : "not_connected";
    return {
      conclusion: "This result uses technical image metadata only. TalentLaunch did not analyze identity, appearance, emotion, personality, or any protected trait.",
      sources: [coachReasoningSource(
        suppliedByLinkedIn ? "linkedin" : "member_media",
        "technical_evidence",
        status,
        suppliedByLinkedIn
          ? "LinkedIn supplied a member-authorized profile-photo rendition for presence and crop checks only."
          : status === "found"
            ? "The member provided this image for dimensions, format, and crop-readiness checks only."
            : status === "not_found"
              ? "The supplied profile evidence reported that the image is missing."
              : status === "unavailable"
                ? "Image presence was reported, but no image file was available for technical inspection."
                : "No image file or reliable image-presence signal was available.",
      )],
    };
  }

  if (step.id === "target-position" || step.id === "competencies") {
    return {
      conclusion: "This finding records relevance context only. It can order otherwise eligible suggestions, but it cannot verify a profile claim.",
      sources: [target],
    };
  }

  if (step.id === "resume-match") {
    return {
      conclusion: planningDraft
        ? "No current LinkedIn field was imported, so no cross-source fact comparison was possible."
        : "TalentLaunch compared two authored sources. A difference becomes a review task; it does not prove that either source is correct.",
      sources: [linkedin, resume],
    };
  }

  if (step.id === "skills") {
    return {
      conclusion: inspectableFound
        ? "Authored profile claims established what to check; inspectable work evidence determined support. Target and saved-role demand ranked suggestions only after evidence strength."
        : "Authored sources supplied candidate claims, but no inspectable work source supported them. TalentLaunch therefore asks for confirmation or proof instead of treating them as verified.",
      sources: [linkedin, resume, github, projects, portfolio, applications, target],
    };
  }

  const suggestionSources = [linkedin];
  if (["headline", "about", "achievements", "experience"].includes(step.id)) {
    suggestionSources.push(resume);
    if (github.status === "found") suggestionSources.push(github);
    if (projects.status === "found") suggestionSources.push(projects);
    if (portfolio.status === "found") suggestionSources.push(portfolio);
    if (applications.status === "found") suggestionSources.push(applications);
    if (target.status === "found") suggestionSources.push(target);
  }
  return {
    conclusion: planningDraft
      ? "No current LinkedIn field was imported. This is a Base Resume-derived proposal and must be checked against LinkedIn before use."
      : step.status === "pass"
        ? "The supplied LinkedIn evidence met this deterministic check, so no change is recommended unless a fresh import changes the result."
        : step.status === "warning"
          ? "The supplied LinkedIn evidence triggered this check. Other sources can shape the recommendation, but they do not override or independently verify the profile field."
          : "The supplied evidence was insufficient for a verified conclusion, so TalentLaunch keeps this as a review item rather than assuming the missing fact.",
    sources: suggestionSources,
  };
}

function rankSkillSuggestions(
  missingSkills: string[],
  claims: CareerEvidenceClaim[],
  competencies: string[],
  targetPosition: string | null,
): string[] {
  const claimFor = (skill: string) => claims.find(
    (claim) => claim.kind === "skill" && sameSkill(claim.claim, skill),
  );
  const statusRank: Record<CareerEvidenceClaim["status"], number> = {
    verified: 0,
    supported: 1,
    needs_evidence: 2,
    conflict: 3,
  };
  const normalizedTarget = normalize(targetPosition ?? "").replaceAll("-", " ");
  const roleProfile = getCareerRoleProfile(targetPosition)
    ?? listCareerRoleProfiles().find((profile) => {
      const role = normalize(profile.label).replaceAll("-", " ");
      return Boolean(role && normalizedTarget)
        && (normalizedTarget.includes(role) || role.includes(normalizedTarget));
    })
    ?? null;
  const roleRank = (skill: string) => {
    const matched = roleProfile?.skills.find((item) => sameSkill(item.name, skill));
    if (matched?.priority === "core") return 0;
    if (matched?.priority === "supporting") return 1;
    if (matched?.priority === "emerging") return 2;
    return targetPosition && textHasSkill(targetPosition, skill) ? 2 : 3;
  };

  return missingSkills
    .map((skill, index) => ({ skill, index, claim: claimFor(skill) }))
    .filter((item): item is typeof item & { claim: CareerEvidenceClaim } => Boolean(item.claim))
    .sort((left, right) => {
      const statusDifference = statusRank[left.claim.status] - statusRank[right.claim.status];
      if (statusDifference) return statusDifference;
      const leftTargetRank = competencies.some((value) => sameSkill(value, left.skill)) ? 0 : 1;
      const rightTargetRank = competencies.some((value) => sameSkill(value, right.skill)) ? 0 : 1;
      if (leftTargetRank !== rightTargetRank) return leftTargetRank - rightTargetRank;
      const roleDifference = roleRank(left.skill) - roleRank(right.skill);
      if (roleDifference) return roleDifference;
      const leftDemand = left.claim.sources.some(
        (source) => source.source === "applications" && source.status === "found",
      );
      const rightDemand = right.claim.sources.some(
        (source) => source.source === "applications" && source.status === "found",
      );
      if (leftDemand !== rightDemand) return leftDemand ? -1 : 1;
      const leftGithub = left.claim.sources.some(
        (source) => source.source === "github" && source.status === "found",
      );
      const rightGithub = right.claim.sources.some(
        (source) => source.source === "github" && source.status === "found",
      );
      if (leftGithub !== rightGithub) return leftGithub ? -1 : 1;
      return left.index - right.index;
    })
    .map((item) => item.skill)
    .slice(0, 12);
}

function buildCoachSkillEvidenceItems(
  claims: CareerEvidenceClaim[],
  currentSkills: string[],
  suggestedSkills: string[],
): LinkedInCoachSkillEvidenceItem[] {
  return unique([...suggestedSkills, ...currentSkills]).flatMap((skill) => {
    const claim = claims.find(
      (candidate) => candidate.kind === "skill" && sameSkill(candidate.claim, skill),
    );
    if (!claim) return [];
    const onProfile = currentSkills.some((candidate) => sameSkill(candidate, skill));
    const hasResumeClaim = claim.sources.some(
      (source) => source.source === "resume" && source.status === "found",
    );
    const hasInspectableProof = claim.status === "verified" || claim.status === "supported";
    const recommendation: LinkedInCoachSkillEvidenceItem["recommendation"] = onProfile
      ? hasInspectableProof ? "keep" : "verify"
      : hasInspectableProof ? "add" : hasResumeClaim ? "confirm" : "verify";
    return [{ ...claim, onProfile, recommendation }];
  }).slice(0, 42);
}

function buildReportSummary(
  audit: { score: number; breakdown: LinkedInBreakdownRow[]; checks: LinkedInCheck[] },
  recommendations: LinkedInRecommendation[],
): LinkedInReportSummary {
  const tier = audit.score >= 85 ? "standout" : audit.score >= 70 ? "strong" : audit.score >= 55 ? "developing" : "foundation";
  const labels: Record<LinkedInReportSummary["tier"], string> = {
    foundation: "Profile foundation needs work",
    developing: "Developing recruiter readiness",
    strong: "Strong recruiter-ready profile",
    standout: "Standout professional profile",
  };
  const explanations: Record<LinkedInReportSummary["tier"], string> = {
    foundation: "Several core sections are missing, generic, or too thin to communicate credible professional value.",
    developing: "The main profile structure is present, but important sections still need clearer evidence and positioning.",
    strong: "The profile is clear and searchable, with a short list of evidence or completeness gaps remaining.",
    standout: "The profile is complete, specific, and supported by strong professional evidence.",
  };
  const gaps = audit.checks
    .map((check) => ({ ...check, gap: check.max - check.earned }))
    .filter((check) => check.gap > 0)
    .sort((left, right) => right.gap - left.gap);
  const projectedGain = Math.min(100 - audit.score, gaps.slice(0, 3).reduce((sum, check) => sum + check.gap, 0));
  const targetScore = 90;
  const pointsNeeded = Math.max(0, targetScore - audit.score);
  let runningScore = audit.score;
  const targetPlan: LinkedInReportSummary["targetPlan"] = [];
  for (const check of gaps) {
    if (runningScore >= targetScore) break;
    runningScore = Math.min(100, runningScore + check.gap);
    targetPlan.push({
      checkId: check.id,
      section: check.section,
      title: check.label,
      action: check.detail ?? `Improve the ${check.section} evidence described in this check.`,
      evidence: check.evidence,
      points: check.gap,
      projectedScore: runningScore,
      verification: targetVerification(check.id),
    });
  }
  const strengths = audit.breakdown
    .filter((section) => section.max > 0 && section.score / section.max >= 0.8)
    .sort((left, right) => right.score / right.max - left.score / left.max)
    .map((section) => section.section)
    .slice(0, 3);

  return {
    tier,
    label: labels[tier],
    explanation: explanations[tier],
    projectedScore: audit.score + projectedGain,
    projectedGain,
    passedSignals: audit.checks.filter((check) => check.passed).length,
    totalSignals: audit.checks.length,
    strengths,
    priorities: recommendations.slice(0, 3).map((item) => item.title),
    targetScore,
    pointsNeeded,
    targetReached: audit.score >= targetScore,
    targetPlan,
    methodology: "100 points across Headline, About, Experience, Skills, Credentials, and Completeness. Cross-platform evidence is reported separately.",
    disclaimer: "This is a TalentLaunch diagnostic, not an official LinkedIn score or a guarantee of search position.",
  };
}

function targetVerification(checkId: string): string {
  if (checkId === "skills-depth" || checkId === "skills-match" || checkId === "skills") {
    return "Provide a fresh LinkedIn data-export ZIP or guided copy so the complete Skills section can be re-measured.";
  }
  if (checkId === "visible-proof") {
    return "Add the project or work sample to Projects or Featured, then upload a fresh PDF or data-export ZIP.";
  }
  return "Update LinkedIn, export a fresh PDF or data ZIP, and run the analysis again.";
}

function buildScores(input: {
  profile: LinkedInProfileSnapshot;
  profileText: string;
  resumePresent: boolean;
  inspectableWorkPresent: boolean;
  comparisons: LinkedInComparisonIssue[];
  targetKeywords: string[];
  presentKeywords: string[];
  audit: ReturnType<typeof auditLinkedIn>;
}): LinkedInScore[] {
  const headline = input.profile.headline ?? "";
  const about = input.profile.about ?? "";
  const branding = clamp(
    (headline.length >= 20 ? 30 : headline ? 15 : 0) +
    (about.length >= 150 ? 30 : about ? 15 : 0) +
    (/\b(built|led|improved|launched|designed|engineered|owned)\b/i.test(input.profileText) ? 20 : 0) +
    (input.targetKeywords.filter((keyword) => includesLoose(`${headline}\n${about}`, keyword)).length >= 3 ? 20 : 0),
  );
  const hasIndependentSkillEvidence = input.targetKeywords.length > 0;
  const seo = hasIndependentSkillEvidence
    ? clamp(Math.round(input.presentKeywords.length / input.targetKeywords.length * 100))
    : clamp(Math.min(49, input.profile.skills.length * 6 + (headline ? 8 : 0) + (about ? 8 : 0)));
  const consistency = input.resumePresent
    ? clamp(100 - input.comparisons.reduce((sum, item) => sum + (item.severity === "high" ? 18 : item.severity === "medium" ? 10 : 4), 0))
    : 50;
  const complete = [
    Boolean(headline),
    Boolean(about),
    input.profile.sections.experience.present,
    input.profile.sections.education.present,
    input.profile.sections.skills.count >= 5,
    input.profile.sections.projects.present,
    input.profile.sections.featured.present,
    input.profile.sections.certifications.present,
    input.profile.sections.recommendations.present,
    input.profile.customUrl,
  ].filter(Boolean).length * 10;
  const visibility = clamp(
    (headline ? 25 : 0) +
    (input.profile.customUrl ? 15 : 0) +
    (input.profile.sections.skills.count >= 5 ? 20 : 0) +
    (input.profile.sections.featured.present || input.profile.sections.projects.present ? 20 : 0) +
    (input.inspectableWorkPresent ? 20 : 0),
  );
  return [
    score("strength", "Profile readiness", input.audit.score, "Section quality and completeness of the imported profile.", "A complete, specific profile gives recruiters enough context to evaluate you.", `${input.audit.checks.filter((check) => check.passed).length}/${input.audit.checks.length} scoring signals fully passed.`, "Resolve the highest-point failed signals first."),
    score("branding", "Professional branding", branding, "Clarity, specificity, evidence, and technical positioning.", "Headline and About shape the recruiter's first interpretation.", headline || "No headline detected.", "A specific headline and evidence-led About can add up to 30 points."),
    score(
      "seo",
      "Recruiter search visibility",
      seo,
      hasIndependentSkillEvidence
        ? "Coverage of skills backed by inspectable GitHub, project, or analyzed portfolio evidence in the imported LinkedIn profile."
        : "Profile-only keyword inventory; this is a searchability audit, not skill verification.",
      "Recruiter searches rely on clear titles, skills, and consistent professional vocabulary.",
      hasIndependentSkillEvidence
        ? `${input.presentKeywords.length}/${input.targetKeywords.length} inspectably supported skills present.`
        : `${input.profile.skills.length} profile keyword(s) detected; no inspectable GitHub, project, or analyzed portfolio skill evidence was available, so this signal cannot pass.`,
      hasIndependentSkillEvidence
        ? "Place supported missing terms in Headline, About, Skills, and Experience."
        : "Connect inspectable GitHub, project, or analyzed portfolio evidence before treating profile skill coverage as independently supported.",
    ),
    score("consistency", "Resume consistency", consistency, "Agreement between imported LinkedIn evidence and the Base Resume.", "Contradicting titles, companies, and dates reduce trust.", input.resumePresent ? `${input.comparisons.length} difference(s) require review.` : "No Base Resume was available for comparison.", "Review high-severity differences; never sync automatically."),
    score("completeness", "Professional completeness", complete, "Coverage of the profile sections and trust signals recruiters expect.", "Complete profiles support both search discovery and recruiter conversion.", `${complete / 10}/10 profile signals present.`, "Add only relevant missing sections with real evidence."),
    score("visibility", "Recruiter visibility", visibility, "How easy the profile is to find, scan, and validate.", "Strong keywords need visible proof and clean public links.", `${input.profile.sections.skills.count} skills and ${input.profile.sections.projects.count} project lines detected.`, "Feature one strong project and keep the public profile URL clean."),
  ];
}

function buildRecommendations(
  profile: LinkedInProfileSnapshot,
  comparisons: LinkedInComparisonIssue[],
  resumeOnlySkills: string[],
  missingKeywords: string[],
  audit: ReturnType<typeof auditLinkedIn>,
): LinkedInRecommendation[] {
  const result: LinkedInRecommendation[] = [];
  const headlineGap = scoringGap(audit, "Headline");
  const aboutGap = scoringGap(audit, "About");
  const experienceGap = scoringGap(audit, "Experience");
  const credentialsGap = scoringGap(audit, "Credentials");
  if (headlineGap > 0) result.push(recommendation("headline", "high", "Strengthen the headline", "State your current professional identity and strongest supported skills.", "The headline appears throughout LinkedIn and helps recruiters interpret your profile quickly.", "Use: professional identity | 2-3 proven skills | credible specialization. Remove repeated keywords and generic availability wording.", profile.headline ?? "No headline detected.", headlineGap));
  if (aboutGap > 0) result.push(recommendation("about", "high", "Build an evidence-led About section", "Summarize your value, proof, and current focus in 3-5 sentences.", "A thin About section leaves professional context and supported vocabulary unused.", "Use the Resume for authored facts and inspectable GitHub, real project, or analyzed portfolio artifacts for work support; ask for missing metrics instead of inventing them.", profile.about ?? "No About section detected.", aboutGap, true));
  if (!profile.sections.experience.present) {
    result.push(recommendation("experience", "high", "Add credible experience evidence", "Document internships, employment, freelance work, leadership, or substantial project responsibility.", "Recruiters need dated evidence of where your skills were applied.", "Use the same documented role, organization, dates, and outcomes as the Base Resume, then confirm every fact before editing LinkedIn.", "No dated LinkedIn experience was detected.", experienceGap, true));
  } else if (experienceGap > 0) {
    const missingSignals = audit.checks.filter((check) => check.section === "Experience" && !check.passed).map((check) => check.label);
    result.push(recommendation("experience-quality", "high", "Turn experience duties into evidence", "Improve the most recent role descriptions with ownership, context, and truthful outcomes.", "Clear evidence helps a recruiter understand contribution rather than seeing only job titles or responsibilities.", "For each role, state the action, the work or scope, and the supported result. Keep official titles and dates unchanged.", missingSignals.join("; ") || "Experience quality signals need work.", experienceGap, true));
  }
  if (missingKeywords.length) result.push(recommendation("seo", "medium", "Close supported keyword gaps", `Review these missing evidence-backed skills: ${missingKeywords.slice(0, 8).join(", ")}.`, "Consistent professional vocabulary improves search visibility.", "Add each term only where the existing inspectable work proves it.", `${missingKeywords.length} supported keyword(s) missing.`, Math.min(10, missingKeywords.length * 2), true));
  if (resumeOnlySkills.length) result.push(recommendation("skills", "medium", "Review Resume skill claims", `Confirm these Resume-only skills before adding them: ${resumeOnlySkills.slice(0, 8).join(", ")}.`, "A Resume listing is an authored claim, not independent proof that the skill belongs on LinkedIn.", "Confirm where each skill was used and connect an experience, project, certification, or repository when available.", `${resumeOnlySkills.length} Resume-only skill claim(s).`, Math.min(8, resumeOnlySkills.length)));
  if (profile.sections.skills.count < 5) result.push(recommendation("skills-depth", "medium", "Build a focused skills list", "Add the strongest supported skills that describe your actual work.", "A focused skills section improves search coverage without becoming keyword stuffing.", "Use the Resume and LinkedIn for consistency context; prioritize skills supported by inspectable GitHub, real project, or analyzed portfolio artifacts.", `${profile.sections.skills.count} LinkedIn skill(s) detected.`, 6));
  const consistencyDifferences = comparisons.filter((item) =>
    ["date_mismatch", "title_mismatch", "company_mismatch", "broken_link"].includes(item.kind));
  if (consistencyDifferences.length) result.push(recommendation("consistency", "high", "Resolve profile contradictions first", "Review conflicting values before generating or applying new profile copy.", "Conflicting titles, employers, dates, or profile links create credibility risk and make either authored source unsafe to reuse automatically.", "Confirm the correct value, then manually update the outdated source and re-run the analysis.", `${consistencyDifferences.length} direct contradiction${consistencyDifferences.length === 1 ? "" : "s"} require review.`, Math.min(15, consistencyDifferences.length * 5), true));
  if (!profile.sections.featured.present && !profile.sections.projects.present) result.push(recommendation("featured", "medium", "Feature verifiable work", "Add one or two role-relevant projects, publications, or portfolio links.", "Visible work turns technical claims into recruiter-checkable proof.", "Choose existing work with a clear outcome and public artifact.", "No Projects or Featured evidence detected.", 8));
  if (!profile.sections.education.present && credentialsGap > 0) result.push(recommendation("credentials", "medium", "Complete education and credentials", "Add accurate education details and relevant current certifications.", "Recruiter filters and profile review rely on accurate education and credential context.", "Include degree, field, institution, dates, and only credentials you can verify.", "Education details were not detected.", credentialsGap, true));
  if (!profile.sections.recommendations.present) result.push(recommendation("recommendations", "low", "Add relevant social proof", "Request one recommendation from someone who directly observed your work.", "Specific third-party evidence can strengthen trust after the profile earns attention.", "Ask for concrete context about the work, collaboration, and outcome rather than generic praise.", "No received recommendations were detected.", 4));
  if (!profile.customUrl) result.push(recommendation("custom-url", "low", "Claim a clean profile URL", "Replace an auto-generated profile slug with a recognizable public URL.", "A clean URL is easier to share and reduces link inconsistency.", "Use LinkedIn public profile settings and then update the Base Resume link after verification.", profile.profileUrl ?? "No LinkedIn profile URL detected.", 3));
  return result.sort((left, right) => {
    const blockerDifference = Number(right.id === "consistency") - Number(left.id === "consistency");
    if (blockerDifference) return blockerDifference;
    return priorityRank(left.priority) - priorityRank(right.priority) || right.scoreImpact - left.scoreImpact;
  }).slice(0, 10);
}

function buildExperienceCoachFindings(
  profileText: string,
  comparisons: LinkedInComparisonIssue[],
  comparisonAvailable: boolean,
): LinkedInCoachExperienceEntry[] {
  const tuples = linkedInExperienceTuples(profileText).tuples;
  return tuples.map((tuple, index) => {
    const exactLinkedInEvidence = [tuple.header, tuple.range.raw].filter(Boolean).join(" | ");
    const dateMismatch = comparisons.find((item) =>
      item.kind === "date_mismatch"
      && item.linkedinValue != null
      && normalize(item.linkedinValue) === normalize(exactLinkedInEvidence));
    const descriptions = tuple.descriptionLines.filter(isSubstantiveExperienceDescription);
    const roleCompany = tuple.header || "Role/company header not locally resolved";
    const issueCodes: LinkedInCoachExperienceIssue[] = [
      ...(!tuple.header ? ["missing_role_scope" as const] : []),
      ...(!descriptions.length ? ["missing_description" as const] : []),
      ...(dateMismatch ? ["date_mismatch" as const] : []),
    ];
    const requiresClarification = issueCodes.some((issue) =>
      issue === "missing_role_scope" || issue === "date_mismatch");
    const evidenceParts = [
      `Role/company: ${roleCompany}`,
      `Dates: ${tuple.range.raw}`,
      descriptions.length
        ? `Description evidence: ${descriptions.join(" ").slice(0, 500)}`
        : "Description evidence: no substantive role description was detected",
      dateMismatch
        ? `Date consistency: Base Resume ${dateMismatch.resumeValue}; LinkedIn ${dateMismatch.linkedinValue}.`
        : comparisonAvailable
          ? "Date consistency: no tuple-local date mismatch was deterministically matched to this entry."
          : "Date consistency: not compared because no Base Resume was available.",
    ];
    const actions = [
      !tuple.header ? "Confirm the exact role and company that belong with this date range." : null,
      !descriptions.length ? "Add 2–3 evidence-led bullets for this exact role without changing its title, company, or dates." : null,
      dateMismatch?.suggestedAction ?? null,
    ].filter((item): item is string => Boolean(item));
    const hasWarning = actions.length > 0;

    return {
      id: `experience-role-${index + 1}`,
      status: hasWarning ? "warning" : "pass",
      title: `${roleCompany} · ${tuple.range.raw}`,
      evidence: evidenceParts.join(" "),
      action: actions.length ? actions.join(" ") : null,
      roleLabel: tuple.header || null,
      dateRange: tuple.range.raw,
      currentDescription: descriptions.length ? descriptions.join("\n").slice(0, 1_500) : null,
      issueCodes,
      requiresClarification,
    };
  });
}

function isSubstantiveExperienceDescription(line: string): boolean {
  const value = line.replace(/\s+/g, " ").trim();
  if (value.length < 8) return false;
  if (looksLikeExperienceDescriptionLine(value)) return true;

  const metadataParts = value
    .split(/\s+(?:\u00b7|\u2022|\|)\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return !metadataParts.every(isLinkedInExperienceMetadataPart);
}

function isLinkedInExperienceMetadataPart(value: string): boolean {
  if (/^(?:full[- ]?time|part[- ]?time|contract|freelance|internship|apprenticeship|self-employed|remote|hybrid|on[- ]?site)$/i.test(value)) {
    return true;
  }
  if (/^\d+\s*(?:yrs?|years?|mos?|months?|wks?|weeks?)(?:\s+\d+\s*(?:yrs?|years?|mos?|months?|wks?|weeks?))*$/i.test(value)) {
    return true;
  }

  const locationSegments = value.split(/\s*,\s*/).filter(Boolean);
  const hasLocationShape = locationSegments.length >= 2
    || /\b(?:area|region|metropolitan area)$/i.test(value);
  if (!hasLocationShape) return false;
  const locationWords = locationSegments.flatMap((segment) => segment.split(/\s+/).filter(Boolean));
  if (!locationWords.length || locationWords.length > 10) return false;
  return locationWords.every((word) =>
    /^(?:\p{Lu}[\p{L}\p{M}.'’()-]*|[A-Z]{2,}|and|of|the)$/u.test(word));
}

function buildExperienceRewriteItems(
  profileText: string,
  rewrites: Array<{ source: string; rewrite: string; reason: string }>,
): Extract<LinkedInCoachPresentation, { kind: "rewrite-pairs" }>["items"] {
  const tuples = linkedInExperienceTuples(profileText).tuples;
  return rewrites.map((item, index) => {
    const sourceKey = normalize(item.source);
    const matchingTuples = tuples.filter((tuple) => tuple.descriptionLines.some(
      (line) => normalize(line) === sourceKey,
    ));
    const scopedTuple = matchingTuples.length === 1 ? matchingTuples[0] : null;
    const roleResolved = Boolean(scopedTuple?.header && scopedTuple.range.raw);
    const placeholder = /(?:\[(?:metric|number|count|time|users?|customers?|percentage|x%?|n)\]|\{(?:metric|number|count|time|users?|customers?|percentage|x+%?|n)\}|<(?:metric|number|count|time|users?|customers?|percentage|x%?|n)>|\bX{2,}%)/i.test(item.rewrite);
    const requiresClarification = !roleResolved || placeholder;
    const clarification = !roleResolved
      ? "Confirm the exact role and date range for this source line before using the rewrite."
      : placeholder
        ? "Replace the placeholder with a metric you can verify, or keep the current wording."
        : null;

    return {
      id: `achievement-rewrite-${index + 1}`,
      before: item.source,
      after: item.rewrite,
      reason: item.reason,
      roleLabel: scopedTuple?.header || null,
      dateRange: scopedTuple?.range.raw || null,
      requiresClarification,
      clarification,
    };
  });
}

export function buildLinkedInCoachReport(input: {
  intelligence: LinkedInIntelligence;
  profileText: string;
  targetPosition?: string | null;
  competencies?: string[];
  resumeComparisonAvailable?: boolean;
  skillEvidenceClaims?: CareerEvidenceClaim[];
  suggestions?: {
    headline?: string | null;
    about?: string | null;
    headlineOptions?: Array<{ id?: string; label: string; text: string }>;
    aboutOptions?: Array<{ id?: string; label: string; text: string }>;
    experienceRewrites?: Array<{ source: string; rewrite: string; reason: string }>;
  };
}): LinkedInCoachReport {
  const { intelligence, profileText } = input;
  const profile = intelligence.profile;
  const isPlanningDraft = profile.source === "base_resume_draft";
  const targetPosition = cleanCoachText(input.targetPosition ?? intelligence.coach?.targetPosition ?? "", 120) || null;
  const competencies = unique(input.competencies ?? intelligence.coach?.competencies ?? [])
    .map((item) => cleanCoachText(item, 60))
    .filter(Boolean)
    .slice(0, 12);
  const audit = auditLinkedIn(profileText, [...intelligence.targetKeywords.present, ...intelligence.targetKeywords.missing]);
  const check = (id: string) => audit.checks.find((item) => item.id === id);
  const headlineFiller = findHeadlineFiller(profile.headline ?? "");
  const sectionStatus = (section: LinkedInCheck["section"]): LinkedInCoachStep["status"] =>
    audit.checks.filter((item) => item.section === section).every((item) => item.passed) ? "pass" : "warning";
  const profilePhoto = profile.mediaEvidence?.profilePhoto ?? null;
  const banner = profile.mediaEvidence?.banner ?? null;
  const grammarFindings = basicProfileWritingFindings(profileText);
  const ageBiasFindings = profileAgeBiasFindings(profileText, new Date(intelligence.generatedAt));
  const comparisonAvailable = input.resumeComparisonAvailable
    ?? intelligence.coach?.resumeComparisonAvailable
    ?? !/no base resume was available/i.test(intelligence.scores.find((item) => item.id === "consistency")?.evidence ?? "");
  const experienceRewrites = input.suggestions?.experienceRewrites ?? [];
  const experienceRewriteItems = buildExperienceRewriteItems(profileText, experienceRewrites);
  const experienceFindings = buildExperienceCoachFindings(profileText, intelligence.comparison, comparisonAvailable);
  const experienceWarningCount = experienceFindings.filter((finding) => finding.status === "warning").length;
  const experienceStatus: LinkedInCoachStep["status"] = experienceWarningCount || !experienceFindings.length
    ? "warning"
    : "pass";
  const priorSkillPresentation = intelligence.coach?.steps
    .find((step) => step.id === "skills")?.presentation;
  const priorSkills = priorSkillPresentation?.kind === "skills-evidence"
    ? priorSkillPresentation
    : null;
  const reasoningClaims: CareerEvidenceClaim[] = input.skillEvidenceClaims ?? priorSkills?.items ?? [];
  const observedProfileSkills = isPlanningDraft
    ? []
    : profile.skills.slice(0, 30);
  const eligibleMissingSkills = input.skillEvidenceClaims
    ?.filter((claim) => claim.kind === "skill" && !claim.sources.some(
      (source) => source.source === "linkedin" && source.status === "found",
    ))
    .map((claim) => claim.claim)
    ?? [];
  const suggestedSkills = input.skillEvidenceClaims
    ? rankSkillSuggestions(
        eligibleMissingSkills,
        input.skillEvidenceClaims,
        competencies,
        targetPosition,
      )
    : priorSkills?.suggested ?? intelligence.targetKeywords.missing.slice(0, 12);
  const skillEvidenceItems = input.skillEvidenceClaims
    ? buildCoachSkillEvidenceItems(
        input.skillEvidenceClaims,
        observedProfileSkills,
        suggestedSkills,
      )
    : priorSkills?.items ?? [];
  const skillCount = observedProfileSkills.length;
  const independentSkillMatch = check("skills-match");
  const independentlySupported = skillEvidenceItems
    .filter((item) => item.status === "verified" || item.status === "supported")
    .map((item) => item.claim);
  const hasIndependentSkillEvidence = independentlySupported.length > 0;
  const skillStatus: LinkedInCoachStep["status"] =
    !hasIndependentSkillEvidence
      ? "unknown"
      : !independentSkillMatch?.passed || skillCount < 5
        ? "warning"
        : skillCount >= 15 && skillCount <= 30
          ? "pass"
          : "info";

  const steps: LinkedInCoachStep[] = [
    {
      id: "custom-url",
      label: "Custom URL",
      status: profile.customUrl ? "pass" : profile.profileUrl ? "warning" : "unknown",
      title: profile.customUrl ? "Your public profile URL is clean" : profile.profileUrl ? "Your profile URL needs a quick review" : "Profile URL could not be verified",
      summary: profile.customUrl
        ? "The supplied URL uses a recognizable linkedin.com/in/ profile path."
        : "A clean public URL is easier to share and compare with your Base Resume.",
      why: "A stable vanity URL reduces broken links and identity mismatches across applications.",
      evidence: [profile.profileUrl ?? "No LinkedIn URL was supplied or detected."],
      action: profile.customUrl ? null : "Claim a clean public URL in LinkedIn settings, then update the Base Resume only after verifying it.",
      suggestion: profile.customUrl ? null : "Prefer linkedin.com/in/your-name over an auto-generated or missing link.",
      presentation: {
        kind: "profile-value",
        label: "Public profile URL",
        value: profile.profileUrl,
      },
    },
    {
      id: "target-position",
      label: "Target position",
      status: targetPosition ? "info" : "unknown",
      title: targetPosition ? `${targetPosition} is saved as review context` : "Add a target position for optional AI context",
      summary: targetPosition
        ? "AI-assisted rewrites may use this target for relevance when available. Deterministic findings and scoring do not change."
        : "TalentLaunch audits the current profile evidence without assuming a target role.",
      why: "Keeping target context separate from profile evidence prevents desired roles from becoming unsupported claims.",
      evidence: [targetPosition ? `User-supplied target: ${targetPosition}` : "No target position supplied."],
      action: targetPosition ? null : "Enter one realistic target position before the next analysis.",
      suggestion: targetPosition ? `Keep the current professional identity factual while emphasizing evidence most relevant to ${targetPosition}.` : null,
      presentation: {
        kind: "context-tags",
        values: targetPosition ? [targetPosition] : [],
        emptyLabel: "No target position supplied",
      },
    },
    {
      id: "competencies",
      label: "Competencies",
      status: competencies.length ? "info" : "unknown",
      title: competencies.length ? `${competencies.length} target competencies are saved as context` : "No target competencies were supplied",
      summary: competencies.length
        ? "These terms help organize the report, but TalentLaunch recommends them only when Resume, profile, project, or GitHub evidence supports them."
        : "The audit relies on skills already supported by your connected career evidence.",
      why: "Separating desired competencies from proven skills prevents keyword stuffing and unsupported claims.",
      evidence: [competencies.length ? competencies.join(", ") : "No relevance-only competency list supplied."],
      action: competencies.length ? "Verify every target competency against real work before adding it to LinkedIn." : "Optionally add 3–8 target competencies for the role you want.",
      suggestion: null,
      presentation: {
        kind: "context-tags",
        values: competencies,
        emptyLabel: "No target competencies supplied",
      },
    },
    {
      id: "headline",
      label: "Headline",
      status: sectionStatus("Headline"),
      title: sectionStatus("Headline") === "pass" ? "Your headline carries a clear professional signal" : "Your headline can communicate value faster",
      summary: check("headline-specific")?.passed
        ? "The current headline is specific and readable."
        : "Use a recognizable identity, supported skills, and one credible proof or specialization angle.",
      why: "The headline is one of the first fields recruiters see and a major source of professional vocabulary.",
      evidence: [profile.headline ?? "No headline detected.", ...audit.checks.filter((item) => item.section === "Headline" && !item.passed).map((item) => item.evidence)].slice(0, 4),
      action: sectionStatus("Headline") === "pass"
        ? null
        // Name the phrases when we know them. "Replace generic wording" leaves
        // the member guessing which words we mean in their own headline.
        : headlineFiller.length
          ? `Delete ${headlineFiller.map((phrase) => `"${phrase}"`).join(", ")} and spend the characters on your role, supported skills, and specialization.`
          : "Replace generic availability wording and repeated keywords.",
      suggestion: input.suggestions?.headline ?? null,
      presentation: {
        kind: "copy-comparison",
        currentLabel: isPlanningDraft ? "Resume-derived draft headline" : "Current LinkedIn headline",
        current: profile.headline,
        suggestedLabel: "Recommended headline",
        suggested: input.suggestions?.headline ?? null,
        options: coachCopyOptions(
          "headline",
          input.suggestions?.headline ?? null,
          input.suggestions?.headlineOptions,
          3,
        ),
      },
    },
    mediaCoachStep("profile-photo", "Profile photo", profilePhoto, profile.signals.profilePicture),
    mediaCoachStep("banner", "Banner", banner, profile.signals.banner),
    {
      id: "achievements",
      label: "Achievements",
      status: check("experience-outcomes")?.passed ? "pass" : "warning",
      title: check("experience-outcomes")?.passed ? "Concrete outcomes are visible" : "Experience needs stronger outcome evidence",
      summary: check("experience-outcomes")?.passed
        ? "At least one truthful measure of scale, speed, quality, adoption, or delivery was detected."
        : "The imported experience describes work without enough measurable context.",
      why: "Specific scope and outcomes help a reviewer distinguish contribution from a list of duties.",
      evidence: [check("experience-outcomes")?.evidence ?? "No outcome check available.", ...experienceRewrites.map((item) => item.source)].slice(0, 4),
      action: check("experience-outcomes")?.passed ? null : "Add real numbers when known; otherwise state concrete scope or use a placeholder until you verify the metric.",
      suggestion: experienceRewrites[0]?.rewrite ?? "Use: action + work/scope + truthful outcome. Never invent a percentage.",
      presentation: {
        kind: "rewrite-pairs",
        items: experienceRewriteItems,
      },
    },
    {
      id: "spelling-grammar",
      label: "Spelling & grammar",
      status: grammarFindings.length ? "warning" : "pass",
      title: grammarFindings.length ? `${grammarFindings.length} writing issue${grammarFindings.length === 1 ? "" : "s"} need review` : "No basic writing-pattern issue was detected",
      summary: grammarFindings.length
        ? "TalentLaunch found deterministic typo or formatting patterns in the extracted profile text."
        : "The basic scan passed; this is not a claim that every sentence is grammatically perfect.",
      why: "Clean writing protects credibility and makes dense profile sections easier to scan.",
      evidence: grammarFindings.length ? grammarFindings.map((item) => item.evidence) : ["Checked repeated words, common typos, spacing, and punctuation patterns."],
      action: grammarFindings.length ? "Review each quoted pattern in the original LinkedIn section before editing." : null,
      suggestion: grammarFindings.map((item) => item.suggestion).join(" "),
      presentation: {
        kind: "writing-issues",
        items: grammarFindings.map((item, index) => ({
          id: `writing-issue-${index + 1}`,
          evidence: item.evidence,
          suggestion: item.suggestion,
        })),
      },
    },
    {
      id: "resume-match",
      label: "Resume match",
      status: !comparisonAvailable ? "unknown" : intelligence.comparison.length ? "warning" : "pass",
      title: !comparisonAvailable
        ? "A Base Resume was not available for comparison"
        : intelligence.comparison.length
          ? `${intelligence.comparison.length} Resume difference${intelligence.comparison.length === 1 ? "" : "s"} need review`
          : "LinkedIn and the Base Resume are aligned",
      summary: "TalentLaunch compares roles, employers, dates, projects, credentials, skills, and the public profile URL.",
      why: "Contradictory career facts create avoidable credibility questions during screening.",
      evidence: comparisonAvailable
        ? intelligence.comparison.slice(0, 4).map((item) => `${item.kind.replaceAll("_", " ")}: ${item.resumeValue}`)
        : ["No canonical Base Resume was available during this analysis."],
      action: intelligence.comparison.length ? "Confirm the correct fact, then manually update only the outdated source." : null,
      suggestion: null,
      presentation: {
        kind: "resume-comparison",
        comparisonAvailable,
        items: intelligence.comparison,
      },
    },
    {
      id: "about",
      label: "About / Summary",
      status: sectionStatus("About"),
      title: sectionStatus("About") === "pass" ? "Your About section is evidence-led" : "Your About section needs more depth and proof",
      summary: profile.about
        ? `${profile.about.length} characters were extracted from the current About section.`
        : "No About section was detected in the supplied profile evidence.",
      why: "A focused About section connects professional identity, proof, supported skills, and current direction.",
      evidence: [profile.about?.slice(0, 420) ?? "No About text detected.", ...audit.checks.filter((item) => item.section === "About" && !item.passed).map((item) => item.evidence)].slice(0, 4),
      action: sectionStatus("About") === "pass" ? null : "Use 3–5 short first-person sentences; include one supported example and avoid hype.",
      suggestion: input.suggestions?.about ?? null,
      presentation: {
        kind: "copy-comparison",
        currentLabel: isPlanningDraft ? "Resume-derived draft About" : "Current LinkedIn About",
        current: profile.about,
        suggestedLabel: "Recommended About section",
        suggested: input.suggestions?.about ?? null,
        options: coachCopyOptions(
          "about",
          input.suggestions?.about ?? null,
          input.suggestions?.aboutOptions,
          2,
        ),
      },
    },
    {
      id: "experience",
      label: "Experience",
      status: experienceStatus,
      title: !experienceFindings.length
        ? "No dated experience entries were detected"
        : experienceWarningCount
          ? `${experienceWarningCount} experience entr${experienceWarningCount === 1 ? "y needs" : "ies need"} attention`
          : "Experience entries include the core details",
      summary: experienceFindings.length
        ? `${experienceFindings.length} dated role${experienceFindings.length === 1 ? "" : "s"} detected. ${experienceWarningCount ? `${experienceWarningCount} need${experienceWarningCount === 1 ? "s" : ""} missing details or fact verification.` : "No role-level completeness issue was detected."}`
        : "The supplied profile evidence did not contain a dated role that could be separated safely.",
      why: "Role titles alone do not show ownership, technical depth, or outcomes.",
      evidence: experienceFindings.length
        ? experienceFindings.flatMap((finding) => [
            finding.evidence,
            ...(finding.action ? [`Action: ${finding.action}`] : []),
          ])
        : audit.checks.filter((item) => item.section === "Experience").map((item) => item.evidence).slice(0, 5),
      action: experienceWarningCount
        ? "Resolve the role-specific description and date findings below while preserving each exact title/company/date pairing."
        : experienceFindings.length
          ? null
          : "Add each important role with its exact title, organization, dates, and a truthful description.",
      suggestion: null,
      findings: experienceFindings,
      presentation: {
        kind: "experience-entries",
        decisionMode: "role-reminders",
        entries: experienceFindings,
      },
    },
    {
      id: "skills",
      label: "Skills",
      status: skillStatus,
      title: profile.source === "base_resume_draft"
        ? "Choose which evidence-backed skills belong on LinkedIn"
        : !hasIndependentSkillEvidence
          ? "Profile skills are inventoried but still need inspectable proof"
          : skillCount < 5
            ? "Your skills section needs more supported depth"
            : skillCount > 40
              ? "Your skills list may be too broad"
              : "Your skills list has a useful foundation",
      summary: `${skillCount} profile skill${skillCount === 1 ? "" : "s"} detected. A focused 15-30 is a TalentLaunch review target, not a LinkedIn limit or proof of ability.`,
      why: "TalentLaunch compares the imported LinkedIn list with authored Resume claims and inspectable GitHub, project, and analyzed portfolio proof. Target-role context can rank an eligible suggestion, but it cannot create evidence.",
      evidence: [
        observedProfileSkills.slice(0, 20).join(", ") || "No observed LinkedIn skills were supplied.",
        hasIndependentSkillEvidence
          ? `${independentlySupported.length} skill${independentlySupported.length === 1 ? " has" : "s have"} inspectable GitHub, project, or portfolio evidence.`
          : "No inspectable GitHub, project, or analyzed portfolio evidence is connected; Resume and LinkedIn listings remain consistency signals, not verification.",
      ],
      action: !hasIndependentSkillEvidence
        ? "Confirm Resume-backed additions yourself and connect GitHub, project, or analyzed portfolio proof before treating any profile skill as verified."
        : skillCount < 15
          ? "Add the strongest supported missing skills first."
          : skillCount > 40
            ? "Remove weak or obsolete skills that are not supported by current work."
            : null,
      suggestion: suggestedSkills.length
        ? `Review these evidence-linked additions: ${suggestedSkills.slice(0, 8).join(", ")}.`
        : null,
      presentation: {
        kind: "skills-evidence",
        current: observedProfileSkills,
        independentlySupported: unique(independentlySupported).slice(0, 30),
        suggested: suggestedSkills,
        items: skillEvidenceItems,
      },
    },
    {
      id: "recommendations",
      label: "Recommendations",
      status: profile.sections.recommendations.present ? "pass" : "warning",
      title: profile.sections.recommendations.present ? "Professional recommendations were detected" : "Add specific third-party proof",
      summary: profile.sections.recommendations.present
        ? `${profile.sections.recommendations.count} recommendation line${profile.sections.recommendations.count === 1 ? "" : "s"} detected.`
        : "No received recommendation was found in the supplied evidence.",
      why: "Specific feedback from someone who observed the work can strengthen trust after the profile earns attention.",
      evidence: profile.sections.recommendations.evidence.length ? profile.sections.recommendations.evidence : ["Recommendations section not detected."],
      action: profile.sections.recommendations.present ? null : "Ask a manager, peer, or client to describe the work context, your contribution, and the observed outcome.",
      suggestion: profile.sections.recommendations.present
        ? null
        : `Manager:\n${LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager}\n\nPeer:\n${LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer}\n\nClient:\n${LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client}`,
      presentation: {
        kind: "recommendation-templates",
        templates: [
          { relationship: "Manager", message: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.manager },
          { relationship: "Peer", message: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.peer },
          { relationship: "Client", message: LINKEDIN_RECOMMENDATION_REQUEST_TEMPLATES.client },
        ],
      },
    },
    {
      id: "age-bias",
      label: "Age discrimination",
      status: ageBiasFindings.length ? "warning" : "pass",
      title: ageBiasFindings.length ? "Review details that may expose unnecessary age proxies" : "No obvious age-proxy wording was detected",
      summary: "This check looks only for explicit long-tenure wording and older dates; it does not infer or score your age.",
      why: "Optional historical detail can sometimes distract from recent, role-relevant evidence.",
      evidence: ageBiasFindings.length ? ageBiasFindings : ["No explicit 20+ years-of-experience claim or profile date older than 20 years was found."],
      action: ageBiasFindings.length ? "Keep required dates accurate. Consider omitting only optional old details when they add no role-relevant value." : null,
      suggestion: null,
      presentation: {
        kind: "age-proxy-checks",
        items: ageBiasFindings,
      },
    },
  ];

  return {
    targetPosition,
    competencies,
    resumeComparisonAvailable: comparisonAvailable,
    steps: steps.map((step) => ({
      ...step,
      reasoning: intelligence.coach?.steps.find((candidate) => candidate.id === step.id)?.reasoning
        ?? buildCoachStepReasoning({
          step,
          intelligence,
          targetPosition,
          competencies,
          resumeComparisonAvailable: comparisonAvailable,
          skillEvidenceClaims: reasoningClaims,
        }),
    })),
    methodology: "A guided presentation of the deterministic profile audit, cross-source comparison, technical image metadata, and grounded wording suggestions.",
    disclaimer: "This is not an official LinkedIn score. Photo checks use either a member-authorized LinkedIn rendition or an uploaded file; banner checks use only an uploaded file. TalentLaunch does not infer identity, attractiveness, age, gender, ethnicity, emotion, disability, or personality. Raw images and LinkedIn asset URLs are not saved with the report.",
  };
}

export function withLinkedInCoachSuggestions(
  intelligence: LinkedInIntelligence,
  profileText: string,
  suggestions: {
    headline?: string | null;
    about?: string | null;
    headlineOptions?: Array<{ id?: string; label: string; text: string }>;
    aboutOptions?: Array<{ id?: string; label: string; text: string }>;
    experienceRewrites?: Array<{ source: string; rewrite: string; reason: string }>;
  },
): LinkedInIntelligence {
  return {
    ...intelligence,
    coach: buildLinkedInCoachReport({
      intelligence,
      profileText,
      targetPosition: intelligence.coach?.targetPosition,
      competencies: intelligence.coach?.competencies,
      resumeComparisonAvailable: intelligence.coach?.resumeComparisonAvailable,
      suggestions,
    }),
  };
}

function coachCopyOptions(
  kind: "headline" | "about",
  primary: string | null,
  candidates: Array<{ id?: string; label: string; text: string }> | undefined,
  maxItems: number,
): LinkedInCoachCopyOption[] {
  const seen = new Set<string>();
  return [
    ...(primary ? [{ id: `${kind}-recommended`, label: "Recommended", text: primary }] : []),
    ...(candidates ?? []),
  ].flatMap((candidate) => {
    const text = cleanCoachText(candidate.text, kind === "headline" ? 220 : 1_500);
    const key = normalize(text);
    if (!text || seen.has(key)) return [];
    seen.add(key);
    const rawId = candidate.id?.trim() ?? "";
    const id = rawId && rawId.length <= 120 && /^[A-Za-z0-9._:-]+$/.test(rawId)
      ? rawId
      : `${kind}-option-${seen.size}`;
    return [{
      id,
      label: cleanCoachText(candidate.label, 48) || `Option ${seen.size}`,
      text,
      recommended: seen.size === 1,
    }];
  }).slice(0, maxItems);
}

function mediaCoachStep(
  id: "profile-photo" | "banner",
  label: "Profile photo" | "Banner",
  assessment: LinkedInMediaAssessment | null,
  importedSignal: "present" | "missing" | "unknown",
): LinkedInCoachStep {
  const isPhoto = id === "profile-photo";
  if (assessment) {
    const warnings = assessment.findings.filter((item) => item.status === "warning");
    const connectedPhoto = isPhoto && assessment.source === "official_api";
    return {
      id,
      label,
      status: assessment.overall,
      title: connectedPhoto
        ? warnings.length ? "Connected profile photo crop needs review" : "Profile photo detected on connected LinkedIn"
        : warnings.length ? `${label} needs a technical adjustment` : `${label} meets the technical checks`,
      summary: connectedPhoto
        ? `LinkedIn supplied a current ${assessment.width} × ${assessment.height}px ${assessment.mimeType} rendition. This connection does not expose the original upload.`
        : `${assessment.width} × ${assessment.height}px, ${assessment.mimeType}, ${formatFileSize(assessment.sizeBytes)}.`,
      why: connectedPhoto
        ? "This confirms that the authorized LinkedIn account currently exposes a profile photo. TalentLaunch checks only the returned rendition's technical crop."
        : isPhoto
          ? "A correctly sized, crop-friendly source avoids blur or accidental clipping across devices."
          : "A wide, correctly sized source reduces blur and awkward cropping behind the profile header.",
      evidence: assessment.findings.map((item) => item.evidence).slice(0, 5),
      action: warnings[0]?.recommendation ?? null,
      suggestion: warnings.slice(1).map((item) => item.recommendation).join(" ") || null,
      presentation: {
        kind: "media-diagnostic",
        media: id === "profile-photo" ? "profile_photo" : "banner",
        source: assessment.source,
        importedSignal,
        findings: assessment.findings,
      },
    };
  }
  const missing = importedSignal === "missing";
  return {
    id,
    label,
    status: missing ? "warning" : importedSignal === "present" ? "info" : "unknown",
    title: missing ? `${label} is missing` : importedSignal === "present" ? `${label} presence was reported` : `${label} could not be verified`,
    summary: missing
      ? `The supplied profile evidence explicitly reports that no ${label.toLowerCase()} is present.`
      : importedSignal === "present"
        ? `The supplied text reports a ${label.toLowerCase()}, but no image file was available for technical inspection.`
        : `PDF text and standard data exports do not reliably expose the ${label.toLowerCase()} image.`,
    why: isPhoto
      ? "A clear profile image can help people recognize the member, but TalentLaunch evaluates only file quality and crop readiness."
      : "The banner supports visual context; TalentLaunch evaluates only dimensions and crop readiness.",
    evidence: [`Imported signal: ${importedSignal}. No raw image was provided to the analyzer.`],
    action: importedSignal === "present" ? "Upload the image separately if you want its dimensions and aspect ratio verified." : `Upload your own ${label.toLowerCase()} image for a technical check.`,
    suggestion: isPhoto ? "Use a PNG or JPEG with at least 400 × 400 pixels." : "Use a PNG or JPEG near 1584 × 396 pixels (about 4:1).",
    presentation: {
      kind: "media-diagnostic",
      media: id === "profile-photo" ? "profile_photo" : "banner",
      source: null,
      importedSignal,
      findings: [],
    },
  };
}

function basicProfileWritingFindings(profileText: string): Array<{ evidence: string; suggestion: string }> {
  const findings: Array<{ evidence: string; suggestion: string }> = [];
  const commonTypos: Record<string, string> = {
    teh: "the",
    recieve: "receive",
    seperate: "separate",
    experiance: "experience",
    developement: "development",
    managment: "management",
  };
  for (const [typo, correction] of Object.entries(commonTypos)) {
    if (new RegExp(`\\b${typo}\\b`, "i").test(profileText)) {
      findings.push({ evidence: `Possible typo: “${typo}”`, suggestion: `Review “${typo}” and replace it with “${correction}” where appropriate.` });
    }
  }
  const repeatedWord = profileText.match(/\b([a-z]{3,})\s+\1\b/i);
  if (repeatedWord) findings.push({ evidence: `Repeated word: “${repeatedWord[0]}”`, suggestion: `Remove the repeated “${repeatedWord[1]}”.` });
  if (/[!?.,]{3,}/.test(profileText)) findings.push({ evidence: "Repeated punctuation was detected.", suggestion: "Replace repeated punctuation with one appropriate mark." });
  return findings.slice(0, 6);
}

function profileAgeBiasFindings(profileText: string, now = new Date()): string[] {
  const findings: string[] = [];
  const tenure = [...profileText.matchAll(/\b(\d{2})\+?\s+years?(?:\s+of)?\s+experience\b/gi)]
    .map((match) => Number(match[1]))
    .filter((years) => years >= 20);
  if (tenure.length) findings.push(`Explicit long-tenure claim detected: ${Math.max(...tenure)} years of experience.`);
  const cutoff = now.getUTCFullYear() - 20;
  const dateRange = /\b(?:19\d{2}|20\d{2})\b\s*(?:[-–—]|to)\s*(?:present|current|\b(?:19\d{2}|20\d{2})\b)/i;
  const educationDate = /(?:graduat|degree|diploma|university|college|school|bachelor|master|ph\.?d)[^\n]{0,80}\b(?:19\d{2}|20\d{2})\b|\b(?:19\d{2}|20\d{2})\b[^\n]{0,80}(?:graduat|degree|diploma|university|college|school|bachelor|master|ph\.?d)/i;
  const standaloneDate = /^(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+)?(?:19\d{2}|20\d{2})(?:\s*(?:[-–—]|to)\s*(?:present|current|(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+)?(?:19\d{2}|20\d{2})))?$/i;
  const relevantDateText = profileText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => dateRange.test(line) || educationDate.test(line) || standaloneDate.test(line))
    .join("\n");
  const olderYears = [...relevantDateText.matchAll(/\b(?:19\d{2}|20\d{2})\b/g)]
    .map((match) => Number(match[0]))
    .filter((year) => year >= 1950 && year < cutoff);
  if (olderYears.length) findings.push(`Date older than ${cutoff} detected: ${Math.min(...olderYears)}.`);
  return findings;
}

function cleanCoachText(value: string, maxLength: number): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function scoringGap(audit: ReturnType<typeof auditLinkedIn>, section: LinkedInCheck["section"]): number {
  return audit.checks
    .filter((check) => check.section === section)
    .reduce((sum, check) => sum + check.max - check.earned, 0);
}

function score(id: LinkedInScore["id"], label: string, value: number, what: string, why: string, evidence: string, expectedImprovement: string): LinkedInScore {
  return { id, label, score: clamp(value), what, why, evidence, expectedImprovement };
}

function issue(kind: LinkedInComparisonIssue["kind"], severity: LinkedInComparisonIssue["severity"], resumeValue: string, linkedinValue: string | null, explanation: string, suggestedAction: string): LinkedInComparisonIssue {
  return { id: `${kind}:${normalize(resumeValue).slice(0, 50)}`, kind, severity, resumeValue, linkedinValue, explanation, suggestedAction };
}

function recommendation(id: string, priority: LinkedInRecommendation["priority"], title: string, what: string, why: string, how: string, evidence: string, scoreImpact: number, requiresClarification = false): LinkedInRecommendation {
  return { id, priority, title, what, why, how, evidence, scoreImpact, requiresClarification };
}

function priorityRank(priority: LinkedInRecommendation["priority"]): number {
  return priority === "high" ? 0 : priority === "medium" ? 1 : 2;
}

function signal(text: string, present: RegExp, missing: RegExp): "present" | "missing" | "unknown" {
  return present.test(text) ? "present" : missing.test(text) ? "missing" : "unknown";
}

function booleanSignal(text: string, yes: RegExp, no: RegExp): boolean | null {
  return yes.test(text) ? true : no.test(text) ? false : null;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.map((value) => value.replace(/\s+/g, " ").trim()).filter((value) => {
    const key = normalize(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sameSkill(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  return a === b || textHasSkill(left, right) || textHasSkill(right, left);
}

function includesLoose(text: string, value: string): boolean {
  const haystack = normalize(text);
  const needle = normalize(value);
  if (!needle) return false;
  if (haystack.includes(needle)) return true;
  const words = needle.split(" ").filter((word) => word.length > 2);
  return words.length >= 2 && words.every((word) => haystack.includes(word));
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}
