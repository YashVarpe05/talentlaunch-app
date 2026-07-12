import { matchResumeDeterministic } from "./ai";
import type { CandidateShareScopes } from "./recruiter-contract";
import { buildJobMatchIntelligence } from "./resume-job-intelligence";
import type { CanonicalResumeDocument } from "./resume-foundation";
import type { UnifiedCareerProfile } from "./profile-sync";

export const RECRUITER_INTELLIGENCE_SCHEMA_VERSION = "1.0";
export const RECRUITER_INTELLIGENCE_ENGINE_VERSION = "1.0.0";

export type RecruiterJobInput = { id: string; title: string; company: string; description: string; skills: string[]; experienceMin: number | null };
export type RecruiterMatchScoreId = "resume" | "github" | "portfolio" | "linkedin" | "interview" | "skills" | "evidence" | "projects" | "culture_indicators" | "applications" | "overall";
export type RecruiterMatchScore = { id: RecruiterMatchScoreId; label: string; score: number; available: boolean; why: string; evidence: string[]; confidence: number; limitations: string[] };
export type RecruiterCandidateMatch = {
  schemaVersion: typeof RECRUITER_INTELLIGENCE_SCHEMA_VERSION;
  engineVersion: typeof RECRUITER_INTELLIGENCE_ENGINE_VERSION;
  generatedAt: string;
  jobId: string;
  candidateProfileVersionId: string;
  consentScopes: CandidateShareScopes;
  scores: RecruiterMatchScore[];
  overallScore: number;
  confidence: number;
  strengths: string[];
  hiddenStrengths: string[];
  potentialRisks: string[];
  missingSkills: string[];
  transferableSkills: string[];
  projectHighlights: string[];
  interviewRecommendations: string[];
  evidenceSummary: string[];
  disclaimer: string;
};

export function buildRecruiterCandidateMatch(input: { job: RecruiterJobInput; document: CanonicalResumeDocument; resumeText: string; profile: UnifiedCareerProfile; profileVersionId: string; scopes: CandidateShareScopes; interviewReadiness: number | null; applicationRoles: string[] }): RecruiterCandidateMatch {
  const { job, profile, scopes } = input;
  const baseMatch = matchResumeDeterministic({ resumeText: scopes.resume ? input.resumeText : "", jdText: job.description });
  const resumeMatch = buildJobMatchIntelligence({ document: input.document, jobDescription: job.description, targetRole: job.title, match: baseMatch });
  const targetSkills = unique([...job.skills, ...baseMatch.matched_skills, ...baseMatch.missing_skills]).slice(0, 40);
  const sharedSources = new Set(Object.entries(scopes).filter(([, enabled]) => enabled).map(([scope]) => scope));
  const sharedSkills = profile.skills.filter((skill) => skill.sources.some((source) => sharedSources.has(source === "project_library" ? "portfolio" : source)));
  const sharedProjects = profile.projects.filter((project) => project.evidence.some((evidence) => sharedSources.has(evidence.source === "project_library" ? "portfolio" : evidence.source))).map((project) => ({ ...project, technologies: project.technologies.filter((technology) => sharedSkills.some((skill) => includesLoose(skill.name, technology))) }));
  const matchedSharedSkills = targetSkills.filter((skill) => sharedSkills.some((candidate) => includesLoose(candidate.name, skill)));
  const verifiedSharedSkills = sharedSkills.filter((skill) => skill.status === "verified" || skill.status === "partially_verified");
  const sourceSkills = (source: "github" | "portfolio" | "linkedin") => scopes[source] ? profile.skills.filter((skill) => skill.sources.includes(source)) : [];
  const sourceSkillScore = (source: "github" | "portfolio" | "linkedin") => skillCoverage(targetSkills, sourceSkills(source));
  const projectMatches = sharedProjects.filter((project) => project.technologies.some((technology) => targetSkills.some((skill) => includesLoose(technology, skill))));
  const applicationMatches = input.applicationRoles.filter((role) => includesLoose(role, job.title));
  const evidenceClaims = profile.evidenceGraph.claims.filter((claim) => claim.sources.some((source) => source.status === "found" && sharedSources.has(source.source === "project_library" ? "portfolio" : source.source)));
  const evidenceScore = evidenceClaims.length ? average(evidenceClaims.map((claim) => claim.confidence)) : 0;
  const skillScore = targetSkills.length ? Math.round(matchedSharedSkills.length / targetSkills.length * 100) : 50;
  const projectScore = sharedProjects.length ? Math.round(projectMatches.length / sharedProjects.length * 100) : 0;
  const applicationScore = scopes.applications ? (input.applicationRoles.length ? Math.min(100, 40 + applicationMatches.length * 25) : 35) : 0;
  const scores: RecruiterMatchScore[] = [
    score("resume", "Resume match", scopes.resume ? resumeMatch.score : 0, scopes.resume, "How closely shared Resume evidence aligns with the job description.", scopes.resume ? [`${resumeMatch.matchedSkills.length} matched skills`, `${resumeMatch.missingRequiredSkills.length} missing required skills`] : [], confidenceFor(resumeMatch.confidence), ["Resume parsing and job language can be incomplete."]),
    score("github", "GitHub match", sourceSkillScore("github"), scopes.github && Boolean(profile.sourceFreshness.github), "Role-relevant skills supported by shared public GitHub evidence.", sourceSkills("github").slice(0, 6).map((skill) => skill.name), 78, ["Repository metadata cannot prove authorship or production proficiency by itself."]),
    score("portfolio", "Portfolio match", sourceSkillScore("portfolio"), scopes.portfolio && profile.portfolio.analyzed, "Role-relevant projects and skills in the shared analyzed portfolio.", scopes.portfolio ? profile.projects.filter((project) => project.evidence.some((evidence) => evidence.source === "portfolio")).slice(0, 6).map((project) => project.name) : [], 76, ["Public portfolio content is candidate-curated and may omit private work."]),
    score("linkedin", "LinkedIn match", sourceSkillScore("linkedin"), scopes.linkedin && Boolean(profile.sourceFreshness.linkedin), "Role-relevant professional evidence in the candidate-imported LinkedIn profile.", sourceSkills("linkedin").slice(0, 6).map((skill) => skill.name), 70, ["Talent Launch uses candidate-imported data and does not scrape LinkedIn."]),
    score("interview", "Interview readiness", input.interviewReadiness ?? 0, scopes.interviews && input.interviewReadiness != null, "Readiness from explicitly shared Talent Launch interview practice.", scopes.interviews && input.interviewReadiness != null ? [`${input.interviewReadiness}% latest completed readiness score`] : [], 72, ["Practice performance is not equivalent to a live hiring interview."]),
    score("skills", "Skill match", skillScore, sharedSkills.length > 0, "Coverage of job skills across candidate-approved evidence sources.", matchedSharedSkills.slice(0, 8), 82, ["Skills are matched lexically and should be validated in context."]),
    score("evidence", "Evidence score", evidenceScore, evidenceClaims.length > 0, "Independent support behind shared candidate claims.", evidenceClaims.slice(0, 6).map((claim) => `${claim.claim}: ${claim.status}`), 84, ["Evidence strength measures visible support, not employment verification."]),
    score("projects", "Project match", projectScore, sharedProjects.length > 0, "Role alignment of shared projects and their technologies.", projectMatches.slice(0, 6).map((project) => project.name), 78, ["Project relevance does not establish project scope or individual contribution."]),
    score("culture_indicators", "Work indicators", input.interviewReadiness ?? 0, scopes.interviews && input.interviewReadiness != null, "Explicit job-relevant communication and ownership signals from shared interview practice.", scopes.interviews && input.interviewReadiness != null ? ["Candidate-approved interview evaluation"] : [], 55, ["This is not a personality or culture-fit prediction and excludes protected traits."]),
    score("applications", "Application alignment", applicationScore, scopes.applications, "Alignment between this job and candidate-approved application targets.", scopes.applications ? applicationMatches.slice(0, 6) : [], 55, ["Past application targets do not prove interest in this employer."]),
  ];
  const available = scores.filter((item) => item.available);
  const overallScore = weighted(available.map((item) => [item.score, weight(item.id)]));
  scores.push(score("overall", "Overall match", overallScore, available.length > 0, "Weighted preparation evidence across only candidate-approved sources.", [`${available.length} shared dimensions available`, `${matchedSharedSkills.length} target skills supported`], Math.min(92, 40 + available.length * 6), ["This score assists recruiter review and must never trigger automatic rejection."]));
  const missingSkills = targetSkills.filter((skill) => !matchedSharedSkills.some((matched) => includesLoose(matched, skill))).slice(0, 12);
  const transferableSkills = verifiedSharedSkills.filter((skill) => !targetSkills.some((target) => includesLoose(skill.name, target))).map((skill) => skill.name).slice(0, 10);
  const strengths = unique([...matchedSharedSkills, ...projectMatches.map((project) => project.name)]).slice(0, 10);
  return {
    schemaVersion: RECRUITER_INTELLIGENCE_SCHEMA_VERSION, engineVersion: RECRUITER_INTELLIGENCE_ENGINE_VERSION,
    generatedAt: new Date().toISOString(), jobId: job.id, candidateProfileVersionId: input.profileVersionId, consentScopes: scopes,
    scores, overallScore, confidence: Math.min(92, 40 + available.length * 6), strengths,
    hiddenStrengths: transferableSkills.slice(0, 6),
    potentialRisks: [missingSkills.length ? `${missingSkills.length} visible job-skill gaps require recruiter review.` : "No major visible skill gaps in shared evidence.", available.length < 4 ? "Few evidence sources were shared, so confidence is limited." : "Shared evidence breadth is sufficient for an initial review."],
    missingSkills, transferableSkills,
    projectHighlights: projectMatches.slice(0, 6).map((project) => `${project.name}: ${project.technologies.slice(0, 5).join(", ") || "project evidence"}`),
    interviewRecommendations: [...missingSkills.slice(0, 3).map((skill) => `Ask for a concrete example demonstrating ${skill}.`), ...projectMatches.slice(0, 2).map((project) => `Review ownership, trade-offs, and measurable outcomes for ${project.name}.`)].slice(0, 6),
    evidenceSummary: evidenceClaims.slice(0, 8).map((claim) => `${claim.claim}: ${claim.status} (${claim.confidence}%)`),
    disclaimer: "Talent Launch measures candidate-approved visible evidence. It does not predict hiring success and must not automatically reject or advance a candidate.",
  };
}

export function extractRecruiterJobRequirements(description: string, providedSkills: string[]): { skills: string[]; responsibilities: string[]; experienceYears: number | null; source: "deterministic" } {
  const skills = unique([...providedSkills, ...(description.match(/\b(?:JavaScript|TypeScript|Python|Java|C\+\+|C#|Go|Rust|React|Next\.js|Node\.js|Express|FastAPI|Django|Spring|PostgreSQL|MySQL|MongoDB|Redis|Docker|Kubernetes|AWS|Azure|GCP|Terraform|Git|REST|GraphQL|Machine Learning|TensorFlow|PyTorch|Figma)\b/gi) ?? [])]).slice(0, 40);
  const responsibilities = description.split(/(?<=[.!?])\s+|\n+/).map((item) => item.replace(/^[-*•\s]+/, "").trim()).filter((item) => item.length >= 20 && /responsib|build|design|develop|lead|manage|collaborate|deliver|maintain|implement/i.test(item)).slice(0, 12);
  const years = /(?:minimum|at least|requires?|experience(?: of)?)\s*(\d{1,2})(?:\+)?\s*years?/i.exec(description)?.[1] ?? /(\d{1,2})(?:\+)?\s*years?\s+(?:of\s+)?experience/i.exec(description)?.[1];
  return { skills, responsibilities, experienceYears: years ? Math.min(50, Number(years)) : null, source: "deterministic" };
}

function score(id: RecruiterMatchScoreId, label: string, value: number, available: boolean, why: string, evidence: string[], confidence: number, limitations: string[]): RecruiterMatchScore { return { id, label, score: available ? clamp(value) : 0, available, why, evidence: available ? evidence.filter(Boolean).slice(0, 8) : [], confidence: available ? clamp(confidence) : 0, limitations }; }
function skillCoverage(target: string[], skills: UnifiedCareerProfile["skills"]): number { return target.length ? Math.round(target.filter((item) => skills.some((skill) => includesLoose(skill.name, item))).length / target.length * 100) : skills.length ? 60 : 0; }
function confidenceFor(value: "low" | "medium" | "high"): number { return value === "high" ? 88 : value === "medium" ? 70 : 50; }
function weight(id: RecruiterMatchScoreId): number { return id === "resume" ? 22 : id === "skills" ? 18 : id === "evidence" ? 15 : id === "projects" ? 12 : id === "interview" ? 10 : id === "github" || id === "portfolio" ? 7 : id === "linkedin" ? 4 : id === "applications" ? 3 : id === "culture_indicators" ? 2 : 0; }
function weighted(values: Array<[number, number]>): number { const total = values.reduce((sum, item) => sum + item[1], 0); return total ? Math.round(values.reduce((sum, item) => sum + item[0] * item[1], 0) / total) : 0; }
function includesLoose(left: string, right: string): boolean { const a = normalize(left); const b = normalize(right); return Boolean(a && b && (a.includes(b) || b.includes(a))); }
function normalize(value: string): string { return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim(); }
function unique(values: string[]): string[] { const seen = new Set<string>(); return values.map((item) => item.replace(/\s+/g, " ").trim()).filter((item) => { const key = normalize(item); if (!key || seen.has(key)) return false; seen.add(key); return true; }); }
function average(values: number[]): number { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
function clamp(value: number): number { return Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0))); }
