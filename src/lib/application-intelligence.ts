import type { GithubPublicScan } from "./github-public-scan";
import type { LinkedInIntelligence } from "./linkedin-intelligence";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { resumeDocumentToMarkdown } from "./resume-foundation";
import { matchResumeDeterministic } from "./ai";
import { buildJobMatchIntelligence, type JobMatchIntelligence } from "./resume-job-intelligence";
import { buildJobProfile, isCurrentJobProfileConfirmation, type NormalizedJobProfile } from "./job-profile";
import type { UnifiedCareerProfile } from "./profile-sync";
import { buildResumeBuilderEvidenceContext } from "./resume-improvement-plan";
import { textHasSkill } from "./skill-match";
import { buildResumeTailoringPlan, type ResumeTailoringPlan } from "./resume-tailoring-plan";

export const APPLICATION_INTELLIGENCE_SCHEMA_VERSION = "1.3";
export const APPLICATION_INTELLIGENCE_ENGINE_VERSION = "1.3.0";

export const DEFAULT_APPLICATION_STAGES = [
  { key: "wishlist", label: "Wishlist", position: 10, category: "active" },
  { key: "preparing", label: "Preparing", position: 20, category: "active" },
  { key: "resume_tailored", label: "Resume Tailored", position: 30, category: "active" },
  { key: "applied", label: "Applied", position: 40, category: "active" },
  { key: "application_viewed", label: "Application Viewed", position: 50, category: "active" },
  { key: "assessment", label: "Assessment", position: 60, category: "active" },
  { key: "recruiter_call", label: "Recruiter Call", position: 70, category: "active" },
  { key: "technical_interview", label: "Technical Interview", position: 80, category: "active" },
  { key: "manager_interview", label: "Manager Interview", position: 90, category: "active" },
  { key: "hr_interview", label: "HR Interview", position: 100, category: "active" },
  { key: "offer", label: "Offer", position: 110, category: "won" },
  { key: "accepted", label: "Accepted", position: 120, category: "won" },
  { key: "rejected", label: "Rejected", position: 130, category: "lost" },
  { key: "archived", label: "Archived", position: 140, category: "archived" },
] as const;

export type ApplicationStageCategory = "active" | "won" | "lost" | "archived";
export type ApplicationStage = { id: string | null; key: string; label: string; position: number; category: ApplicationStageCategory; custom: boolean };
export type ApplicationPriority = "low" | "normal" | "high" | "urgent";

export type ApplicationScoreId = "overall" | "resume_match" | "portfolio_match" | "github_match" | "linkedin_match" | "skill_match" | "experience_match" | "interview_readiness" | "application_confidence" | "success_readiness";
export type ApplicationScore = {
  id: ApplicationScoreId;
  label: string;
  score: number;
  available: boolean;
  what: string;
  why: string;
  how: string;
  evidence: string[];
  expectedImprovement: string;
};

export type ApplicationRecommendation = {
  key: string;
  category: "resume" | "cover_letter" | "interview" | "skill" | "project" | "timing" | "research" | "networking";
  priority: "critical" | "high" | "medium" | "low";
  title: string;
  why: string;
  evidence: string[];
  expectedImprovement: string;
  action: string;
};

export type ApplicationRisk = { key: string; severity: "critical" | "high" | "medium" | "low"; summary: string; evidence: string[]; mitigation: string };
export type ApplicationFollowUpSuggestion = { key: string; kind: "application_follow_up" | "interview_prep" | "deadline" | "offer_expiration" | "document_request"; dueAt: string; title: string; reason: string };

export type ApplicationIntelligence = {
  schemaVersion: typeof APPLICATION_INTELLIGENCE_SCHEMA_VERSION;
  engineVersion: typeof APPLICATION_INTELLIGENCE_ENGINE_VERSION;
  applicationId: string;
  generatedAt: string;
  sourceFingerprint: string;
  target: { company: string; role: string; department: string | null; location: string | null; employmentType: string | null };
  sourceVersions: { resumeVersionId: string | null; resumeVariantId: string | null; profileVersionId: string | null; portfolioAnalysisId: string | null; githubScannedAt: string | null; linkedinGeneratedAt: string | null };
  scores: ApplicationScore[];
  overallScore: number;
  confidence: number;
  jobProfile: NormalizedJobProfile;
  jobProfileConfirmed: boolean;
  jobMatch: JobMatchIntelligence;
  tailoringPlan: ResumeTailoringPlan;
  missingRequirements: string[];
  transferableSkills: string[];
  risks: ApplicationRisk[];
  recommendations: ApplicationRecommendation[];
  followUps: ApplicationFollowUpSuggestion[];
  disclaimer: string;
};

export type ApplicationAnalytics = {
  total: number;
  active: number;
  interviews: number;
  offers: number;
  accepted: number;
  rejected: number;
  followUpsDue: number;
  interviewRate: number;
  offerRate: number;
  successRate: number;
  averageMatchScore: number;
  averageResumeScore: number;
  averageAtsScore: number;
  applicationsByWeek: Array<{ period: string; count: number }>;
  applicationsByMonth: Array<{ period: string; count: number }>;
  topCompanies: Array<{ label: string; count: number }>;
  topRoles: Array<{ label: string; count: number }>;
  bestResumeVariant: { id: string; label: string; averageScore: number; applications: number } | null;
};

export function buildApplicationIntelligence(input: {
  application: { id: string; company: string; roleTitle: string; jdText: string; department?: string | null; location?: string | null; employmentType?: string | null; applicationSource?: string | null; metadata?: Record<string, unknown>; stageKey?: string | null; applicationDate?: string | null; deadline?: string | null; offerExpiresAt?: string | null };
  document: CanonicalResumeDocument;
  resumeVersionId: string | null;
  resumeVariantId: string | null;
  profileVersionId: string | null;
  portfolioAnalysisId: string | null;
  portfolio: PortfolioIntelligence | null;
  github: GithubPublicScan | null;
  linkedin: LinkedInIntelligence | null;
  careerProfile?: UnifiedCareerProfile | null;
  sourceFingerprint: string;
  generatedAt?: string;
}): ApplicationIntelligence {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const resumeText = resumeDocumentToMarkdown(input.document);
  const jobProfile = buildJobProfile({
    jobDescription: input.application.jdText,
    generatedAt,
    source: jobProfileSource(input.application.applicationSource),
    hints: {
      company: input.application.company,
      roleTitle: input.application.roleTitle,
      location: input.application.location,
      employmentType: input.application.employmentType,
    },
  });
  const match = matchResumeDeterministic({ resumeText, jdText: input.application.jdText });
  const jobMatch = buildJobMatchIntelligence({ document: input.document, jobDescription: input.application.jdText, targetRole: input.application.roleTitle, jobProfile, careerProfile: input.careerProfile ?? null, match });
  const tailoringPlan = buildResumeTailoringPlan({
    document: input.document,
    jobMatch,
    evidenceContext: input.careerProfile && input.profileVersionId
      ? buildResumeBuilderEvidenceContext(input.profileVersionId, input.careerProfile)
      : null,
  });
  const jobSkills = jobMatch.skills.map((item) => item.skill);
  const portfolioText = input.portfolio ? `${input.portfolio.evidence.skills.join(" ")} ${input.portfolio.evidence.searchableText}` : "";
  const githubText = input.github ? `${input.github.topLanguages.flatMap((item) => [item.name, item.lang]).join(" ")} ${[...input.github.featuredRepos, ...input.github.pinnedRepos].map((item) => `${item.name} ${item.description ?? ""} ${item.language ?? ""}`).join(" ")}` : "";
  const linkedinText = input.linkedin ? `${input.linkedin.profile.skills.join(" ")} ${Object.values(input.linkedin.profile.sections).flatMap((section) => section?.evidence ?? []).join(" ")}` : "";
  const sourceScore = (text: string) => jobSkills.length ? percent(jobSkills.filter((skill) => textHasSkill(text, skill)).length, jobSkills.length) : 50;
  const portfolioScore = input.portfolio ? sourceScore(portfolioText) : null;
  const githubScore = input.github ? sourceScore(githubText) : null;
  const linkedinScore = input.linkedin ? sourceScore(linkedinText) : null;
  const required = jobMatch.skills.filter((skill) => skill.priority === "required");
  const requiredCoverage = required.length ? percent(required.filter((skill) => skill.matched).length, required.length) : jobMatch.breakdown.skills;
  const availableExternal = [portfolioScore, githubScore, linkedinScore].filter((value): value is number => value != null);
  const externalScore = availableExternal.length ? average(availableExternal) : null;
  const overallScore = weightedAvailable([
    [jobMatch.score, 40], [jobMatch.breakdown.skills, 15], [jobMatch.breakdown.experience, 15],
    [portfolioScore, 10], [githubScore, 10], [linkedinScore, 10],
  ]);
  const confidence = clamp(45 + (input.application.jdText.length >= 500 ? 12 : 5) + (input.resumeVersionId ? 12 : 0) + availableExternal.length * 8 + (input.profileVersionId ? 5 : 0));
  const interviewReadiness = clamp(average([overallScore, requiredCoverage, jobMatch.breakdown.experience, externalScore ?? overallScore]));
  const successReadiness = clamp(average([overallScore, interviewReadiness, confidence]));
  const scores: ApplicationScore[] = [
    score("overall", "Application match", overallScore, true, "Combined role evidence across connected career sources.", "A strong application aligns truthful evidence with the role's explicit requirements.", "Weighted Resume, skill, experience, Portfolio, GitHub, and LinkedIn evidence when available.", [`${jobMatch.matchedSkills.length} matched job skills`, `${jobMatch.missingRequiredSkills.length} missing required skills`], "Close required evidence gaps before polishing optional keywords."),
    score("resume_match", "Resume match", jobMatch.score, true, "Resume evidence aligned with the selected job description.", "The Resume is the primary application document and ATS input.", "Existing deterministic Job Match combines skills, contextual language, keyword coverage, and experience.", [`${jobMatch.breakdown.skills}% skill alignment`, `${jobMatch.breakdown.contextualLanguage}% contextual alignment`], "Use the strongest relevant variant and add only defensible evidence."),
    score("portfolio_match", "Portfolio match", portfolioScore ?? 0, portfolioScore != null, "Public portfolio evidence relevant to this role.", "Project proof can validate claims that are brief on a Resume.", "Role skills are checked against analyzed portfolio pages and projects.", portfolioScore == null ? ["No Portfolio analysis available"] : [`${portfolioScore}% role-skill coverage`, `${input.portfolio?.verification.verifiedProjects.length ?? 0} portfolio projects checked`], "Show one role-relevant case study with decisions and outcomes."),
    score("github_match", "GitHub match", githubScore ?? 0, githubScore != null, "Public repository evidence relevant to this role.", "Technical hiring teams often inspect recent code and project depth.", "Role skills are checked against languages and public repository metadata.", githubScore == null ? ["No GitHub scan available"] : [`${githubScore}% role-skill coverage`, `${input.github?.repoCount ?? 0} public repositories`], "Pin and document the strongest role-relevant repositories."),
    score("linkedin_match", "LinkedIn match", linkedinScore ?? 0, linkedinScore != null, "Professional profile evidence relevant to this role.", "Recruiters use LinkedIn to validate positioning and discoverability.", "Role skills are checked against user-imported LinkedIn evidence only.", linkedinScore == null ? ["No imported LinkedIn analysis available"] : [`${linkedinScore}% role-skill coverage`], "Align the headline, About section, and supported skills with the target role."),
    score("skill_match", "Skill match", jobMatch.breakdown.skills, true, "Coverage of explicit role skills.", "Missing required skills create the clearest screening risk.", "Required and preferred wording is parsed from the JD and checked against Resume sections.", [`${requiredCoverage}% required-skill evidence`, `${jobMatch.missingPreferredSkills.length} preferred gaps`], "Prioritize required skills and prove them with projects or experience."),
    score("experience_match", "Experience match", jobMatch.breakdown.experience, true, "Alignment between requested and visible experience.", "Relevant ownership can compensate for a shorter timeline better than keyword stuffing.", "The requested years and Resume timeline are compared conservatively.", [`Requested: ${jobMatch.requiredExperienceYears ?? "not specified"} years`, `Visible timeline: ${jobMatch.resumeTimelineYears ?? "unknown"} years`], "Lead with directly relevant scope, ownership, and outcomes."),
    score("interview_readiness", "Interview readiness", interviewReadiness, true, "Readiness to defend application claims in an interview.", "Every visible claim can become a follow-up question.", "Application fit, required evidence, experience, and external proof are combined.", [`${requiredCoverage}% required evidence coverage`, `${input.github?.featuredRepos.length ?? 0} featured repositories`], "Prepare STAR stories for the strongest evidence and honest answers for gaps."),
    score("application_confidence", "Analysis confidence", confidence, true, "Confidence in the available evidence, not in an employer outcome.", "Missing or stale sources reduce how strongly Talent Launch can interpret fit.", "JD depth, canonical Resume, profile version, and connected source availability determine confidence.", [`${availableExternal.length}/3 external evidence sources available`, input.profileVersionId ? "Unified Profile available" : "Unified Profile unavailable"], "Refresh connected evidence before relying on fine-grained recommendations."),
    score("success_readiness", "Outcome readiness", successReadiness, true, "A preparation indicator, not a hiring probability.", "Employer decisions depend on competition, timing, interviews, and factors Talent Launch cannot observe.", "Average application fit, interview readiness, and evidence confidence.", [`${overallScore}% application match`, `${interviewReadiness}% interview readiness`], "Use this as a preparation checklist, never as a prediction."),
  ];
  const risks = buildRisks(jobMatch, input);
  return {
    schemaVersion: APPLICATION_INTELLIGENCE_SCHEMA_VERSION,
    engineVersion: APPLICATION_INTELLIGENCE_ENGINE_VERSION,
    applicationId: input.application.id,
    generatedAt,
    sourceFingerprint: input.sourceFingerprint,
    target: { company: input.application.company, role: input.application.roleTitle, department: input.application.department ?? null, location: input.application.location ?? null, employmentType: input.application.employmentType ?? null },
    sourceVersions: { resumeVersionId: input.resumeVersionId, resumeVariantId: input.resumeVariantId, profileVersionId: input.profileVersionId, portfolioAnalysisId: input.portfolioAnalysisId, githubScannedAt: input.github?.lastScannedAt ?? null, linkedinGeneratedAt: input.linkedin?.generatedAt ?? null },
    scores,
    overallScore,
    confidence,
    jobProfile,
    jobProfileConfirmed: isCurrentJobProfileConfirmation(input.application.metadata ?? {}, jobProfile),
    jobMatch,
    tailoringPlan,
    missingRequirements: [...new Set([...jobMatch.missingRequiredSkills, ...jobMatch.missingPreferredSkills])],
    transferableSkills: transferableSkills(jobMatch, input.document),
    risks,
    recommendations: buildRecommendations(jobMatch, risks, { portfolioScore, githubScore, linkedinScore, resumeVariantId: input.resumeVariantId }),
    followUps: buildFollowUps(input.application, generatedAt),
    disclaimer: "Talent Launch measures visible evidence and preparation. It cannot predict interviews, offers, or hiring decisions.",
  };
}

function jobProfileSource(applicationSource: string | null | undefined): NormalizedJobProfile["source"] {
  const source = applicationSource?.trim() ?? "";
  if (/^https:\/\//i.test(source)) {
    try { const url = new URL(source); return { kind: "url", label: url.hostname, url: url.toString() }; } catch { /* fall through to text source */ }
  }
  if (/\.pdf$/i.test(source)) return { kind: "pdf", label: source.slice(0, 200), url: null };
  if (/\.docx$/i.test(source)) return { kind: "docx", label: source.slice(0, 200), url: null };
  return { kind: "text", label: "Saved job description", url: null };
}

export function calculateApplicationAnalytics(applications: Array<{ company: string; role_title: string; status: string; stage_key?: string | null; created_at: string; application_date?: string | null; match_score?: number | null; ats_score?: number | null; resume_variant_id?: string | null; resume_variant_name?: string | null }>, followUpsDue = 0): ApplicationAnalytics {
  const total = applications.length;
  const stage = (value: typeof applications[number]) => value.stage_key || value.status;
  const interviews = applications.filter((item) => /interview|recruiter_call|assessment/.test(stage(item))).length;
  const offers = applications.filter((item) => ["offer", "accepted"].includes(stage(item))).length;
  const accepted = applications.filter((item) => stage(item) === "accepted").length;
  const rejected = applications.filter((item) => stage(item) === "rejected" || item.status === "rejected").length;
  const active = applications.filter((item) => !["accepted", "rejected", "archived"].includes(stage(item))).length;
  const applied = applications.filter((item) => !["wishlist", "preparing", "resume_tailored", "saved"].includes(stage(item))).length;
  const matches = applications.map((item) => item.match_score).filter((value): value is number => Number.isFinite(value));
  const ats = applications.map((item) => item.ats_score).filter((value): value is number => Number.isFinite(value));
  const variants = new Map<string, { label: string; scores: number[]; count: number }>();
  for (const item of applications) if (item.resume_variant_id) {
    const current = variants.get(item.resume_variant_id) ?? { label: item.resume_variant_name || "Resume variant", scores: [], count: 0 };
    current.count += 1; if (Number.isFinite(item.match_score)) current.scores.push(Number(item.match_score)); variants.set(item.resume_variant_id, current);
  }
  const bestResumeVariant = [...variants].map(([id, value]) => ({ id, label: value.label, averageScore: average(value.scores), applications: value.count })).sort((a, b) => b.averageScore - a.averageScore || b.applications - a.applications)[0] ?? null;
  return {
    total, active, interviews, offers, accepted, rejected, followUpsDue,
    interviewRate: percent(interviews, Math.max(applied, 1)), offerRate: percent(offers, Math.max(applied, 1)), successRate: percent(accepted, Math.max(applied, 1)),
    averageMatchScore: average(matches), averageResumeScore: average(matches), averageAtsScore: average(ats),
    applicationsByWeek: timeSeries(applications, "week"), applicationsByMonth: timeSeries(applications, "month"),
    topCompanies: topCounts(applications.map((item) => item.company)), topRoles: topCounts(applications.map((item) => item.role_title)), bestResumeVariant,
  };
}

function buildRisks(job: JobMatchIntelligence, input: Parameters<typeof buildApplicationIntelligence>[0]): ApplicationRisk[] {
  const risks: ApplicationRisk[] = [];
  const hiddenRequired = job.skills.filter((skill) => skill.priority === "required" && skill.visibility === "hidden").map((skill) => skill.skill);
  const unsupportedRequired = job.skills.filter((skill) => skill.priority === "required" && skill.visibility === "missing").map((skill) => skill.skill);
  if (unsupportedRequired.length) risks.push({ key: "missing-required", severity: unsupportedRequired.length >= 3 ? "critical" : "high", summary: "Required skills have no supporting evidence.", evidence: unsupportedRequired.slice(0, 8), mitigation: "Build defensible evidence, document existing work, or target a closer role. Never add an unsupported claim." });
  if (hiddenRequired.length) risks.push({ key: "hidden-required", severity: "medium", summary: "Required evidence exists outside the Resume.", evidence: hiddenRequired.slice(0, 8), mitigation: "Review the connected proof, then surface only accurate evidence in a tailored Resume variant." });
  if (job.requiredExperienceYears != null && (job.resumeTimelineYears ?? 0) < job.requiredExperienceYears) risks.push({ key: "experience-gap", severity: "high", summary: "The visible experience timeline is shorter than requested.", evidence: [`Requested ${job.requiredExperienceYears}+ years`, `Visible timeline ${job.resumeTimelineYears ?? 0} years`], mitigation: "Lead with relevant ownership and project scope without inflating employment history." });
  if (!input.resumeVariantId) risks.push({ key: "base-resume", severity: "medium", summary: "No application-specific Resume variant is linked.", evidence: ["Application uses the current Base Resume"], mitigation: "Create and review a role-specific Resume variant before applying." });
  if (!input.portfolio && !input.github) risks.push({ key: "external-proof", severity: "medium", summary: "No Portfolio or GitHub analysis is available as external proof.", evidence: ["External technical evidence unavailable"], mitigation: "Connect public evidence that supports the strongest role claims." });
  return risks;
}

function buildRecommendations(job: JobMatchIntelligence, risks: ApplicationRisk[], sources: { portfolioScore: number | null; githubScore: number | null; linkedinScore: number | null; resumeVariantId: string | null }): ApplicationRecommendation[] {
  const rows: ApplicationRecommendation[] = [];
  const add = (category: ApplicationRecommendation["category"], priority: ApplicationRecommendation["priority"], title: string, why: string, evidence: string[], expectedImprovement: string, action: string) => rows.push({ key: key(`${category}:${title}`), category, priority, title, why, evidence, expectedImprovement, action });
  if (!sources.resumeVariantId) add("resume", "critical", "Create a role-specific Resume variant", "The current application is not linked to a tailored Resume version.", ["No Resume variant linked"], "Improves role-specific evidence ordering and traceability.", "Open Resume Builder, tailor from this JD, and link the reviewed variant.");
  const hiddenRequired = job.skills.filter((skill) => skill.priority === "required" && skill.visibility === "hidden").map((skill) => skill.skill);
  const unsupportedRequired = job.skills.filter((skill) => skill.priority === "required" && skill.visibility === "missing").map((skill) => skill.skill);
  if (unsupportedRequired.length) add("skill", "critical", "Resolve unsupported requirements", "These required JD signals are absent from the Resume and connected evidence.", unsupportedRequired.slice(0, 6), "Raises defensible required-skill coverage after real evidence exists.", "Build or document genuine evidence first. Do not add a skill solely to improve a score.");
  if (hiddenRequired.length) add("resume", "high", "Surface verified evidence in the Resume", "Connected proof exists, but recruiters and ATS tools cannot see it in the current Resume.", hiddenRequired.slice(0, 6), "Makes existing evidence visible without inventing new claims.", "Review the linked evidence and create a tailored variant that cites the real project or outcome.");
  if (job.breakdown.contextualLanguage < 65) add("resume", "high", "Align truthful role language", "The Resume describes relevant work differently from the employer's terminology.", [`${job.breakdown.contextualLanguage}% contextual alignment`], "Makes relevant evidence easier for recruiters and ATS tools to recognize.", "Rewrite the Summary and strongest bullets using accurate JD terminology without copying sentences.");
  if ((sources.githubScore ?? 100) < 60) add("project", "high", "Strengthen public technical proof", "The available GitHub evidence covers few target-role signals.", [`${sources.githubScore}% GitHub role coverage`], "Makes technical claims easier to verify.", "Document and pin one relevant repository with setup, architecture, and measurable outcomes.");
  if ((sources.portfolioScore ?? 100) < 60) add("project", "medium", "Publish one role-relevant case study", "The Portfolio does not clearly demonstrate the target role's strongest requirements.", [`${sources.portfolioScore}% Portfolio role coverage`], "Improves recruiter confidence in project depth.", "Show the problem, ownership, decisions, constraints, and verified result.");
  if ((sources.linkedinScore ?? 100) < 60) add("networking", "medium", "Align professional positioning", "The imported LinkedIn evidence has limited role overlap.", [`${sources.linkedinScore}% LinkedIn role coverage`], "Improves recruiter discovery and profile consistency.", "Update the headline and About section using supported role language.");
  add("interview", risks.some((item) => item.severity === "critical") ? "high" : "medium", "Prepare evidence-backed interview stories", "Interviewers will probe the strongest claims and visible gaps.", [...job.matchedSkills.slice(0, 3), ...job.missingRequiredSkills.slice(0, 2)], "Improves clarity and honesty under follow-up questions.", "Prepare three STAR stories and one honest ramp plan for each major gap.");
  add("research", "medium", "Complete company-specific research", "Generic applications are harder to defend in recruiter conversations.", ["Company-specific evidence is user-provided only"], "Improves motivation answers and questions for interviewers.", "Record one product, one recent company signal, and one role-specific question in Notes.");
  return rows.slice(0, 10);
}

function buildFollowUps(application: Parameters<typeof buildApplicationIntelligence>[0]["application"], generatedAt: string): ApplicationFollowUpSuggestion[] {
  const rows: ApplicationFollowUpSuggestion[] = [];
  const base = application.applicationDate ? new Date(application.applicationDate) : new Date(generatedAt);
  const stage = application.stageKey ?? "wishlist";
  if (["applied", "application_viewed"].includes(stage)) rows.push(followUp("application_follow_up", plusDays(base, 7), "Follow up on the application", "A concise follow-up is usually useful after one week without an update."));
  if (/interview|recruiter_call|assessment/.test(stage)) rows.push(followUp("interview_prep", plusDays(new Date(generatedAt), 1), "Prepare for the next interview step", "Review the JD, Resume claims, and role-specific questions before the next conversation."));
  if (application.deadline) rows.push(followUp("deadline", new Date(application.deadline), "Application deadline", "Complete required documents before the saved deadline."));
  if (application.offerExpiresAt) rows.push(followUp("offer_expiration", new Date(application.offerExpiresAt), "Offer response deadline", "Review compensation, conditions, and questions before the offer expires."));
  return rows.filter((item) => Number.isFinite(Date.parse(item.dueAt)));
}

function followUp(kind: ApplicationFollowUpSuggestion["kind"], date: Date, title: string, reason: string): ApplicationFollowUpSuggestion { return { key: `${kind}:${date.toISOString().slice(0, 10)}`, kind, dueAt: date.toISOString(), title, reason }; }
function plusDays(date: Date, days: number): Date { return new Date(date.getTime() + days * 86_400_000); }
function transferableSkills(job: JobMatchIntelligence, document: CanonicalResumeDocument): string[] { const resumeSkills = (document.skills ?? []).map((skill) => skill.displayName); return resumeSkills.filter((skill) => !job.matchedSkills.some((match) => match.toLowerCase() === skill.toLowerCase())).slice(0, 12); }
function score(id: ApplicationScoreId, label: string, value: number, available: boolean, what: string, why: string, how: string, evidence: string[], expectedImprovement: string): ApplicationScore { return { id, label, score: clamp(value), available, what, why, how, evidence: evidence.filter(Boolean).slice(0, 8), expectedImprovement }; }
function weightedAvailable(values: Array<[number | null, number]>): number { const available = values.filter((item): item is [number, number] => item[0] != null); const weight = available.reduce((sum, item) => sum + item[1], 0); return clamp(available.reduce((sum, item) => sum + item[0] * item[1], 0) / Math.max(weight, 1)); }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
function percent(value: number, total: number): number { return clamp(total ? value / total * 100 : 0); }
function clamp(value: number): number { return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0))); }
function key(value: string): string { let hash = 2166136261; for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619); return `application_${(hash >>> 0).toString(16).padStart(8, "0")}`; }
function topCounts(values: string[]): Array<{ label: string; count: number }> { const counts = new Map<string, { label: string; count: number }>(); for (const raw of values) { const label = raw.trim(); const normalized = label.toLowerCase(); if (!normalized) continue; const current = counts.get(normalized) ?? { label, count: 0 }; current.count += 1; counts.set(normalized, current); } return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 8); }
function timeSeries(applications: Array<{ created_at: string; application_date?: string | null }>, period: "week" | "month"): Array<{ period: string; count: number }> { const counts = new Map<string, number>(); for (const item of applications) { const date = new Date(item.application_date || item.created_at); if (!Number.isFinite(date.getTime())) continue; const label = period === "month" ? date.toISOString().slice(0, 7) : weekStart(date).toISOString().slice(0, 10); counts.set(label, (counts.get(label) ?? 0) + 1); } return [...counts].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([label, count]) => ({ period: label, count })); }
function weekStart(value: Date): Date { const date = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())); date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7)); return date; }
