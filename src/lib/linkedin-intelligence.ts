import type { GithubPublicScan } from "./github-public-scan";
import { auditLinkedIn, parseLinkedIn, type LinkedInBreakdownRow, type LinkedInCheck } from "./linkedin-parse";
import type { CheckResult } from "./resume-checker";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";

export const LINKEDIN_INTELLIGENCE_SCHEMA_VERSION = "1.0";

export type LinkedInImportSource = "manual" | "data_export" | "pdf" | "official_api";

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
  signals: {
    profilePicture: "present" | "missing" | "unknown";
    banner: "present" | "missing" | "unknown";
    openToWork: boolean | null;
    creatorMode: boolean | null;
  };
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

export type LinkedInIntelligence = {
  schemaVersion: typeof LINKEDIN_INTELLIGENCE_SCHEMA_VERSION;
  generatedAt: string;
  profile: LinkedInProfileSnapshot;
  overallScore: number;
  confidence: number;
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
  syncPolicy: "review_required";
};

export type LinkedInIntelligenceProjection = Pick<
  LinkedInIntelligence,
  "schemaVersion" | "generatedAt" | "overallScore" | "confidence" | "scores" | "sectionScores" | "reportSummary" | "skills" | "missingSections" | "targetKeywords"
> & {
  source: LinkedInImportSource;
  profileUrl: string | null;
};

type IntelligenceInput = {
  profileText: string;
  profileUrl?: string | null;
  source: LinkedInImportSource;
  resumeDocument?: CanonicalResumeDocument | null;
  githubScan?: GithubPublicScan | null;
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

export function buildLinkedInIntelligence(input: IntelligenceInput): LinkedInIntelligence {
  const now = input.now ?? new Date();
  const profile = buildProfileSnapshot(input.profileText, input.profileUrl ?? null, input.source, now);
  const resumeSkills = unique((input.resumeDocument?.skills ?? []).map((skill) => skill.displayName));
  const githubSkills = unique((input.githubScan?.topLanguages ?? []).flatMap((language) => [language.name, language.lang]));
  const linkedinSkills = profile.skills;
  const independentlySupportedKeywords = unique([...resumeSkills, ...githubSkills]);
  const targetKeywords = (independentlySupportedKeywords.length ? independentlySupportedKeywords : linkedinSkills).slice(0, 30);
  const comparisons = compareWithResume(profile, input.profileText, input.resumeDocument ?? null);
  const skills = verifySkills(resumeSkills, linkedinSkills, githubSkills);
  const missingSections = (Object.entries(profile.sections) as [LinkedInSectionId, LinkedInProfileSection][])
    .filter(([, section]) => !section.present)
    .map(([id]) => id);
  const presentKeywords = targetKeywords.filter((keyword) => includesLoose(input.profileText, keyword));
  const missingKeywords = targetKeywords.filter((keyword) => !presentKeywords.includes(keyword));
  const audit = auditLinkedIn(input.profileText, targetKeywords);
  const scores = buildScores({
    profile,
    profileText: input.profileText,
    resumePresent: Boolean(input.resumeDocument),
    githubPresent: Boolean(input.githubScan),
    comparisons,
    targetKeywords,
    presentKeywords,
    audit,
  });
  const overallScore = audit.score;
  const confidence = clamp(
    45 +
    (input.source === "data_export" ? 25 : input.source === "pdf" ? 15 : 10) +
    (input.resumeDocument ? 20 : 0) +
    (input.githubScan ? 10 : 0),
  ) / 100;

  const recommendations = buildRecommendations(profile, comparisons, skills.resumeOnly, missingKeywords, audit);
  return {
    schemaVersion: LINKEDIN_INTELLIGENCE_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    profile,
    overallScore,
    confidence,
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
    scores: intelligence.scores,
    sectionScores: intelligence.sectionScores,
    reportSummary: intelligence.reportSummary,
    skills: intelligence.skills,
    missingSections: intelligence.missingSections,
    targetKeywords: intelligence.targetKeywords,
    source: intelligence.profile.source,
    profileUrl: intelligence.profile.profileUrl,
  };
}

export function normalizeLinkedInIntelligenceProjection(value: unknown): LinkedInIntelligenceProjection | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<LinkedInIntelligenceProjection>;
  const source = candidate.source;
  const sources: LinkedInImportSource[] = ["manual", "data_export", "pdf", "official_api"];
  if (candidate.schemaVersion !== LINKEDIN_INTELLIGENCE_SCHEMA_VERSION || !source || !sources.includes(source) || !Array.isArray(candidate.scores) || !candidate.skills) return null;
  const overallScore = Number(candidate.overallScore);
  const confidence = Number(candidate.confidence);
  const skills = candidate.skills;
  const targetKeywords = candidate.targetKeywords;
  if (
    !Number.isFinite(overallScore) || overallScore < 0 || overallScore > 100 ||
    !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
    !Array.isArray(skills.verified) || !Array.isArray(skills.partiallyVerified) ||
    !Array.isArray(skills.resumeOnly) || !Array.isArray(skills.linkedinOnly) || !Array.isArray(skills.githubSupported) ||
    !Array.isArray(candidate.missingSections) || !targetKeywords ||
    !Array.isArray(targetKeywords.present) || !Array.isArray(targetKeywords.missing) ||
    candidate.scores.some((score) => !score || typeof score !== "object" || !Number.isFinite(Number(score.score)) || Number(score.score) < 0 || Number(score.score) > 100) ||
    (candidate.sectionScores != null && (!Array.isArray(candidate.sectionScores) || candidate.sectionScores.some((score) => !score || !Number.isFinite(Number(score.score)) || !Number.isFinite(Number(score.max)))))
  ) return null;
  return candidate as LinkedInIntelligenceProjection;
}

export function buildLinkedInReportChecks(value: unknown, comparisonNeedsRefresh = false): CheckResult[] {
  const intelligence = normalizeLinkedInIntelligenceProjection(value);
  if (!intelligence) return [];
  const branding = intelligence.scores.find((score) => score.id === "branding")?.score ?? 0;
  const seo = intelligence.scores.find((score) => score.id === "seo")?.score ?? 0;
  const consistency = intelligence.scores.find((score) => score.id === "consistency")?.score ?? 0;
  const verified = intelligence.skills.verified;
  return [
    {
      id: "linkedin_intelligence_strength",
      category: "linkedin_compat",
      title: "LinkedIn Professional Profile",
      status: intelligence.overallScore >= 75 ? "pass" : intelligence.overallScore >= 50 ? "warning" : "fail",
      engine: "rule",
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
        { q: "Where does this score come from?", a: "It uses your imported profile structure, Base Resume consistency, and stored GitHub evidence." },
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
      confidence: intelligence.confidence >= 0.8 ? "high" : intelligence.confidence >= 0.6 ? "medium" : "low",
    },
    {
      id: "linkedin_verified_skills",
      category: "linkedin_compat",
      title: "Cross-Profile Skill Evidence",
      status: verified.length >= 3 ? "pass" : intelligence.skills.partiallyVerified.length > 0 ? "warning" : "info",
      engine: "rule",
      summary: verified.length
        ? `${verified.length} skill${verified.length === 1 ? "" : "s"} appear in the Resume, LinkedIn, and GitHub evidence.`
        : "No skills currently have evidence across all three sources.",
      detail: "Repeated, verifiable technical signals are more credible than an unsupported keyword list.",
      evidence: [{ text: verified.join(", ") || intelligence.skills.partiallyVerified.join(", ") || "No cross-profile skills", note: verified.length ? "verified" : "partial" }],
      items: [
        ...verified.slice(0, 8).map((skill) => ({
          title: skill,
          evidence: "Resume + LinkedIn + GitHub",
          status: "pass" as const,
        })),
        ...intelligence.skills.partiallyVerified.slice(0, Math.max(0, 8 - verified.length)).map((skill) => ({
          title: skill,
          evidence: "Supported by two sources",
          status: "warning" as const,
        })),
      ],
      fix: verified.length >= 3 ? undefined : "Strengthen one role-relevant project and mirror only its proven skills across Resume and LinkedIn.",
      faqs: [
        { q: "Is GitHub proof required for every skill?", a: "No. It is most useful for technical skills that should be visible in public work." },
        { q: "Can I add a missing keyword anyway?", a: "Only when a real project, role, course, or certification supports it." },
      ],
      weight: 1,
      confidence: intelligence.confidence >= 0.8 ? "high" : intelligence.confidence >= 0.6 ? "medium" : "low",
    },
  ];
}

export function buildProfileSnapshot(
  profileText: string,
  profileUrl: string | null,
  source: LinkedInImportSource,
  now = new Date(),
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
    signals: {
      profilePicture: signal(profileText, /profile picture\s*:\s*(present|yes)/i, /profile picture\s*:\s*(missing|no)/i),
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

function compareWithResume(
  profile: LinkedInProfileSnapshot,
  profileText: string,
  resume: CanonicalResumeDocument | null,
): LinkedInComparisonIssue[] {
  if (!resume) return [];
  const issues: LinkedInComparisonIssue[] = [];
  for (const experience of resume.experience ?? []) {
    const role = experience.role?.trim() ?? "";
    const company = experience.organization?.trim() ?? "";
    const rolePresent = !role || includesLoose(profileText, role);
    const companyPresent = !company || includesLoose(profileText, company);
    const resumeValue = [role, company].filter(Boolean).join(" at ");
    if (!rolePresent && !companyPresent && resumeValue) {
      issues.push(issue("missing_experience", "high", resumeValue, null, "This Base Resume role was not found in the imported LinkedIn profile.", "Confirm the role, company, and dates, then add it to LinkedIn if it is accurate."));
    } else if (!rolePresent && role) {
      issues.push(issue("title_mismatch", "medium", role, company || null, "The company appears on LinkedIn, but the Resume role title does not.", "Review both titles and choose consistent wording without changing the underlying responsibility."));
    } else if (!companyPresent && company) {
      issues.push(issue("company_mismatch", "medium", company, role || null, "The role appears on LinkedIn, but the Resume company name does not.", "Use the employer's official name consistently on both profiles."));
    }
    const years = [experience.dateRange?.start?.value, experience.dateRange?.end?.value]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.slice(0, 4));
    if (rolePresent && companyPresent && years.some((year) => !profileText.includes(year))) {
      issues.push(issue("date_mismatch", "medium", experience.dateRange?.display ?? years.join(" - "), null, "At least one Resume year was not found in the imported LinkedIn evidence.", "Compare the start and end dates manually before editing either source."));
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

function verifySkills(resume: string[], linkedin: string[], github: string[]): LinkedInIntelligence["skills"] {
  const inLinkedIn = (skill: string) => linkedin.some((candidate) => sameSkill(candidate, skill));
  const inGithub = (skill: string) => github.some((candidate) => sameSkill(candidate, skill));
  const githubSupported = unique([...resume, ...linkedin].filter(inGithub));
  const verified = unique(resume.filter((skill) => inLinkedIn(skill) && inGithub(skill)));
  const partiallyVerified = unique(resume.filter((skill) => (inLinkedIn(skill) || inGithub(skill)) && !verified.includes(skill)));
  return {
    verified,
    partiallyVerified,
    resumeOnly: unique(resume.filter((skill) => !inLinkedIn(skill) && !inGithub(skill))),
    linkedinOnly: unique(linkedin.filter((skill) => !resume.some((candidate) => sameSkill(candidate, skill)))),
    githubSupported,
  };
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
    return "Upload a fresh LinkedIn data-export ZIP so the complete Skills section can be verified.";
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
  githubPresent: boolean;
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
    (findKnownResumeSkills(`${headline}\n${about}`).length >= 3 ? 20 : 0),
  );
  const seo = input.targetKeywords.length
    ? clamp(Math.round(input.presentKeywords.length / input.targetKeywords.length * 100))
    : clamp(Math.min(100, input.profile.skills.length * 8 + (headline ? 20 : 0) + (about ? 20 : 0)));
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
    (input.githubPresent ? 20 : 0),
  );
  return [
    score("strength", "Profile readiness", input.audit.score, "Section quality and completeness of the imported profile.", "A complete, specific profile gives recruiters enough context to evaluate you.", `${input.audit.checks.filter((check) => check.passed).length}/${input.audit.checks.length} scoring signals fully passed.`, "Resolve the highest-point failed signals first."),
    score("branding", "Professional branding", branding, "Clarity, specificity, evidence, and technical positioning.", "Headline and About shape the recruiter's first interpretation.", headline || "No headline detected.", "A specific headline and evidence-led About can add up to 30 points."),
    score("seo", "Recruiter search visibility", seo, "Coverage of skills supported by LinkedIn, Resume, and GitHub evidence.", "Recruiter searches rely on clear titles, skills, and consistent professional vocabulary.", input.targetKeywords.length ? `${input.presentKeywords.length}/${input.targetKeywords.length} evidence-backed skills present.` : `${input.profile.skills.length} known skills detected.`, "Place supported missing terms in Headline, About, Skills, and Experience."),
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
  if (aboutGap > 0) result.push(recommendation("about", "high", "Build an evidence-led About section", "Summarize your value, proof, and current focus in 3-5 sentences.", "A thin About section leaves professional context and supported vocabulary unused.", "Use only Resume, project, and GitHub evidence; ask for missing metrics instead of inventing them.", profile.about ?? "No About section detected.", aboutGap, true));
  if (!profile.sections.experience.present) {
    result.push(recommendation("experience", "high", "Add credible experience evidence", "Document internships, employment, freelance work, leadership, or substantial project responsibility.", "Recruiters need dated evidence of where your skills were applied.", "Use the same verified role, organization, dates, and outcomes as the Base Resume.", "No dated LinkedIn experience was detected.", experienceGap, true));
  } else if (experienceGap > 0) {
    const missingSignals = audit.checks.filter((check) => check.section === "Experience" && !check.passed).map((check) => check.label);
    result.push(recommendation("experience-quality", "high", "Turn experience duties into evidence", "Improve the most recent role descriptions with ownership, context, and truthful outcomes.", "Clear evidence helps a recruiter understand contribution rather than seeing only job titles or responsibilities.", "For each role, state the action, the work or scope, and the supported result. Keep official titles and dates unchanged.", missingSignals.join("; ") || "Experience quality signals need work.", experienceGap, true));
  }
  if (missingKeywords.length) result.push(recommendation("seo", "medium", "Close supported keyword gaps", `Review these missing evidence-backed skills: ${missingKeywords.slice(0, 8).join(", ")}.`, "Consistent professional vocabulary improves search visibility.", "Add each term only where the existing work proves it.", `${missingKeywords.length} supported keyword(s) missing.`, Math.min(10, missingKeywords.length * 2), true));
  if (resumeOnlySkills.length) result.push(recommendation("skills", "medium", "Align proven skills", `Review Resume-only skills: ${resumeOnlySkills.slice(0, 8).join(", ")}.`, "Skills repeated across Resume, LinkedIn, and GitHub are easier to trust.", "Add only skills supported by an experience, project, certification, or repository.", `${resumeOnlySkills.length} Resume-only skill(s).`, Math.min(8, resumeOnlySkills.length)));
  if (profile.sections.skills.count < 5) result.push(recommendation("skills-depth", "medium", "Build a focused skills list", "Add the strongest verified skills that describe your actual work.", "A focused skills section improves search coverage without becoming keyword stuffing.", "Prioritize skills repeated in experience, projects, the Base Resume, or public GitHub evidence.", `${profile.sections.skills.count} LinkedIn skill(s) detected.`, 6));
  const highDifferences = comparisons.filter((item) => item.severity === "high");
  if (highDifferences.length) result.push(recommendation("consistency", "high", "Resolve profile inconsistencies", "Review high-risk differences before changing either source.", "Recruiters notice conflicting experience, dates, and profile links.", "Confirm the correct value, then manually update the non-authoritative source.", `${highDifferences.length} high-severity difference(s).`, Math.min(15, highDifferences.length * 5), true));
  if (!profile.sections.featured.present && !profile.sections.projects.present) result.push(recommendation("featured", "medium", "Feature verifiable work", "Add one or two role-relevant projects, publications, or portfolio links.", "Visible work turns technical claims into recruiter-checkable proof.", "Choose existing work with a clear outcome and public artifact.", "No Projects or Featured evidence detected.", 8));
  if (!profile.sections.education.present && credentialsGap > 0) result.push(recommendation("credentials", "medium", "Complete education and credentials", "Add verified education details and relevant current certifications.", "Recruiter filters and profile review rely on accurate education and credential context.", "Include degree, field, institution, dates, and only credentials you can verify.", "Education details were not detected.", credentialsGap, true));
  if (!profile.sections.recommendations.present) result.push(recommendation("recommendations", "low", "Add relevant social proof", "Request one recommendation from someone who directly observed your work.", "Specific third-party evidence can strengthen trust after the profile earns attention.", "Ask for concrete context about the work, collaboration, and outcome rather than generic praise.", "No received recommendations were detected.", 4));
  if (!profile.customUrl) result.push(recommendation("custom-url", "low", "Claim a clean profile URL", "Replace an auto-generated profile slug with a recognizable public URL.", "A clean URL is easier to share and reduces link inconsistency.", "Use LinkedIn public profile settings and then update the Base Resume link after verification.", profile.profileUrl ?? "No LinkedIn profile URL detected.", 3));
  return result.sort((left, right) => priorityRank(left.priority) - priorityRank(right.priority) || right.scoreImpact - left.scoreImpact).slice(0, 10);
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
  return a === b || (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)));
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
