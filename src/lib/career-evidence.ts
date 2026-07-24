import type { GithubPublicScan } from "./github-public-scan";
import type { LinkedInIntelligence } from "./linkedin-intelligence";
import { observedLinkedInIntelligence } from "./linkedin-source-policy";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import type { ProfileSource } from "./profile-sync";
import type { CanonicalExperience, CanonicalProject, CanonicalResumeDocument } from "./resume-foundation";

export const CAREER_EVIDENCE_SCHEMA_VERSION = "1.0";

export type EvidenceSourceStatus = "found" | "not_found" | "not_connected" | "unavailable";
export type EvidenceClaimStatus = "verified" | "supported" | "needs_evidence" | "conflict";

export type ClaimSourceEvidence = {
  source: ProfileSource;
  status: EvidenceSourceStatus;
  count: number;
  summary: string;
  evidence: string[];
};

export type CareerEvidenceClaim = {
  id: string;
  kind: "skill" | "experience" | "project";
  claim: string;
  status: EvidenceClaimStatus;
  confidence: number;
  sources: ClaimSourceEvidence[];
  explanation: string;
  nextAction: string | null;
};

export type CareerEvidenceGraph = {
  schemaVersion: typeof CAREER_EVIDENCE_SCHEMA_VERSION;
  generatedAt: string;
  claims: CareerEvidenceClaim[];
  summary: {
    totalClaims: number;
    verifiedClaims: number;
    supportedClaims: number;
    needsEvidenceClaims: number;
    conflictingClaims: number;
    averageConfidence: number;
  };
};

export type CareerEvidenceInput = {
  document: CanonicalResumeDocument;
  github: GithubPublicScan | null;
  linkedin: LinkedInIntelligence | null;
  applications: { id: string; company: string; role_title: string; jd_text: string; status: string }[];
  generatedProjects: { id: string; name: string; url: string | null; skills: string[] }[];
  portfolio?: PortfolioIntelligence | null;
  generatedAt?: string;
};

export function buildCareerEvidenceGraph(rawInput: CareerEvidenceInput): CareerEvidenceGraph {
  const input: CareerEvidenceInput = {
    ...rawInput,
    linkedin: observedLinkedInIntelligence(rawInput.linkedin),
  };
  const skills = uniqueSkillNames([
    ...(input.document.skills ?? []).map((skill) => skill.displayName),
    ...(input.github?.topLanguages.flatMap((language) => [language.name, language.lang]) ?? []),
    ...(input.linkedin?.profile.skills ?? []),
    ...input.generatedProjects.flatMap((project) => project.skills),
    ...(input.portfolio?.evidence.skills ?? []),
  ]);
  const claims = [
    ...skills.map((skill) => skillClaim(skill, input)),
    ...(input.document.experience ?? []).map((experience) => experienceClaim(experience, input)),
    ...(input.document.projects ?? []).map((project) => projectClaim(project, input)),
  ].sort((left, right) => claimRank(right.status) - claimRank(left.status) || right.confidence - left.confidence || left.claim.localeCompare(right.claim));
  const confidence = claims.map((claim) => claim.confidence);
  return {
    schemaVersion: CAREER_EVIDENCE_SCHEMA_VERSION,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    claims,
    summary: {
      totalClaims: claims.length,
      verifiedClaims: claims.filter((claim) => claim.status === "verified").length,
      supportedClaims: claims.filter((claim) => claim.status === "supported").length,
      needsEvidenceClaims: claims.filter((claim) => claim.status === "needs_evidence").length,
      conflictingClaims: claims.filter((claim) => claim.status === "conflict").length,
      averageConfidence: confidence.length ? Math.round(confidence.reduce((sum, value) => sum + value, 0) / confidence.length) : 0,
    },
  };
}

function skillClaim(skill: string, input: CareerEvidenceInput): CareerEvidenceClaim {
  const resumeEvidence = resumeSkillEvidence(skill, input.document);
  const githubEvidence = githubSkillEvidence(skill, input.github);
  const projectEvidence = generatedProjectSkillEvidence(skill, input.generatedProjects);
  const linkedinEvidence = linkedinSkillEvidence(skill, input.linkedin);
  const applicationEvidence = applicationSkillEvidence(skill, input.applications);
  const portfolioEvidence = portfolioSkillEvidence(skill, input.document, input.portfolio ?? null);
  const sources = [resumeEvidence, githubEvidence, projectEvidence, portfolioEvidence, applicationEvidence, linkedinEvidence];
  // A member-provided LinkedIn skill is useful consistency evidence, but listing
  // the same claim on another profile is not independent proof of the work.
  const inspectable = [githubEvidence, projectEvidence, portfolioEvidence].filter((source) => source.status === "found").length;
  const status: CareerEvidenceClaim["status"] = inspectable >= 2 ? "verified" : inspectable === 1 ? "supported" : "needs_evidence";
  const confidence = claimConfidence(sources);
  return {
    id: evidenceId(`skill:${normalize(skill)}`),
    kind: "skill",
    claim: skill,
    status,
    confidence,
    sources,
    explanation: status === "verified"
      ? `${skill} is supported by ${inspectable} inspectable evidence sources beyond the Resume.`
      : status === "supported"
        ? `${skill} has one inspectable source of evidence beyond the Resume.`
        : `${skill} has no inspectable project, GitHub, or analyzed portfolio evidence.`,
    nextAction: status === "needs_evidence" ? `Build or connect one inspectable project that demonstrates ${skill}, then refresh the profile.` : null,
  };
}

function experienceClaim(experience: CanonicalExperience, input: CareerEvidenceInput): CareerEvidenceClaim {
  const claim = [experience.role, experience.organization].filter(Boolean).join(" at ") || "Resume experience";
  const resume = source("resume", "found", 1, "Experience appears in the Base Resume.", [claim]);
  const linkedinText = input.linkedin?.profile.sections.experience?.evidence.join(" ") ?? "";
  const portfolioText = input.portfolio?.evidence.searchableText ?? "";
  const matchingParts = [experience.role, experience.organization].filter((value): value is string => value !== null && includesLoose(linkedinText, value));
  const linkedin = input.linkedin
    ? matchingParts.length ? source("linkedin", "found", 1, "Matching role or employer appears in LinkedIn evidence.", matchingParts) : source("linkedin", "not_found", 0, "No matching role or employer was found in the imported LinkedIn profile.")
    : source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  const sources = [
    resume,
    source("github", input.github ? "unavailable" : "not_connected", 0, "GitHub is not used to verify employment history."),
    source("project_library", "unavailable", 0, "Project records cannot verify an employer or job title."),
    input.portfolio
      ? [experience.role, experience.organization].some((value) => value && includesLoose(portfolioText, value)) ? source("portfolio", "found", 1, "Matching role or employer appears in analyzed portfolio evidence.", [claim]) : source("portfolio", "not_found", 0, "No matching role or employer was found in analyzed portfolio evidence.")
      : portfolioConnection(input.document),
    source("applications", "unavailable", 0, "Applications describe target roles, not completed employment."),
    linkedin,
  ];
  const dateConflict = input.linkedin?.comparison.some((issue) => issue.kind === "date_mismatch" && (includesLoose(issue.resumeValue, experience.role ?? "") || includesLoose(issue.resumeValue, experience.organization ?? ""))) ?? false;
  const status: CareerEvidenceClaim["status"] = dateConflict ? "conflict" : matchingParts.length >= 2 ? "verified" : matchingParts.length ? "supported" : "needs_evidence";
  return {
    id: evidenceId(`experience:${experience.id}`), kind: "experience", claim, status,
    confidence: dateConflict ? 35 : matchingParts.length >= 2 ? 92 : matchingParts.length ? 72 : 40,
    sources,
    explanation: dateConflict ? "The Resume and LinkedIn evidence contain conflicting timeline details." : matchingParts.length ? "The imported LinkedIn profile supports this Resume experience." : "This experience currently relies only on the Resume claim.",
    nextAction: dateConflict ? "Confirm the correct employer, title, and dates before updating either profile." : matchingParts.length ? null : "Add the matching role, employer, and dates to a user-controlled professional profile or supporting record.",
  };
}

function projectClaim(project: CanonicalProject, input: CareerEvidenceInput): CareerEvidenceClaim {
  const resume = source("resume", "found", 1, "Project appears in the Base Resume.", [project.name]);
  const githubRepos = uniqueGithubRepos(input.github).filter((repo) => includesLoose(repo.name, project.name) || includesLoose(project.name, repo.name));
  const github = input.github
    ? githubRepos.length ? source("github", "found", githubRepos.length, `${githubRepos.length} matching GitHub repository record${githubRepos.length === 1 ? "" : "s"}.`, githubRepos.map(githubRepoEvidence)) : source("github", "not_found", 0, "No matching GitHub repository was found.")
    : source("github", "not_connected", 0, "GitHub evidence is not connected.");
  const generated = input.generatedProjects.filter((candidate) => includesLoose(candidate.name, project.name) || includesLoose(project.name, candidate.name));
  const projectLibrary = generated.length ? source("project_library", "found", generated.length, `${generated.length} matching Talent Launch project record${generated.length === 1 ? "" : "s"}.`, generated.map((candidate) => candidate.url ?? candidate.name)) : source("project_library", "not_found", 0, "No matching generated project record was found.");
  const linkedinText = input.linkedin?.profile.sections.projects?.evidence.join(" ") ?? "";
  const linkedin = input.linkedin
    ? includesLoose(linkedinText, project.name) ? source("linkedin", "found", 1, "Project appears in imported LinkedIn evidence.", [project.name]) : source("linkedin", "not_found", 0, "Project was not found in imported LinkedIn evidence.")
    : source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  const portfolioMatches = input.portfolio?.evidence.projects.filter((item) => includesLoose(item.name, project.name) || includesLoose(project.name, item.name)) ?? [];
  const portfolio = input.portfolio
    ? portfolioMatches.length ? source("portfolio", "found", portfolioMatches.length, `${portfolioMatches.length} matching analyzed portfolio project${portfolioMatches.length === 1 ? "" : "s"}.`, portfolioMatches.map((item) => item.sourceUrl)) : source("portfolio", "not_found", 0, "Project was not found in analyzed portfolio evidence.")
    : project.links.some((link) => ["portfolio", "website"].includes(link.type))
      ? source("portfolio", "unavailable", 0, "A project portfolio link is present, but its content has not been analyzed as evidence.")
      : portfolioConnection(input.document);
  const applications = source("applications", "unavailable", 0, "Applications provide role context but do not verify a completed project.");
  const sources = [resume, github, projectLibrary, portfolio, applications, linkedin];
  const independent = [github, projectLibrary, portfolio, linkedin].filter((item) => item.status === "found").length;
  const status = independent >= 2 ? "verified" : independent === 1 ? "supported" : "needs_evidence";
  return {
    id: evidenceId(`project:${project.id}`), kind: "project", claim: project.name, status,
    confidence: claimConfidence(sources), sources,
    explanation: status === "verified" ? `${project.name} has evidence in ${independent} sources beyond the Resume.` : status === "supported" ? `${project.name} has one inspectable source beyond the Resume.` : `${project.name} currently has no inspectable evidence beyond the Resume.`,
    nextAction: status === "needs_evidence" ? "Publish an inspectable repository, demo, or generated project record and link it to this project." : null,
  };
}

function resumeSkillEvidence(skill: string, document: CanonicalResumeDocument): ClaimSourceEvidence {
  const evidence = [
    ...(document.skills ?? []).filter((item) => includesLoose(item.displayName, skill)).map((item) => item.displayName),
    ...(document.experience ?? []).flatMap((item) => item.bullets.filter((bullet) => includesLoose(bullet.text, skill)).map((bullet) => bullet.text)),
    ...(document.projects ?? []).flatMap((item) => [...item.technologies, ...item.bullets.map((bullet) => bullet.text)].filter((value) => includesLoose(value, skill))),
  ];
  return evidence.length
    ? source("resume", "found", evidence.length, `${skill} appears in ${evidence.length} Resume location${evidence.length === 1 ? "" : "s"}.`, evidence.slice(0, 5))
    : source("resume", "not_found", 0, `${skill} was not found in the current Resume.`);
}

function githubSkillEvidence(skill: string, github: GithubPublicScan | null): ClaimSourceEvidence {
  if (!github) return source("github", "not_connected", 0, "GitHub evidence is not connected.");
  const language = github.topLanguages.find((item) => includesLoose(item.name, skill) || includesLoose(item.lang, skill));
  const repos = uniqueGithubRepos(github).filter((repo) => [repo.language, repo.name, repo.description].some((value) => value && includesLoose(value, skill)));
  const count = Math.max(language?.repos ?? 0, repos.length);
  return count
    ? source("github", "found", count, `${skill} appears across ${count} visible GitHub repositor${count === 1 ? "y" : "ies"}.`, repos.map(githubRepoEvidence).slice(0, 5))
    : source("github", "not_found", 0, `${skill} was not found in visible GitHub language or repository evidence.`);
}

function generatedProjectSkillEvidence(skill: string, projects: CareerEvidenceInput["generatedProjects"]): ClaimSourceEvidence {
  const matches = projects.filter((project) => project.skills.some((value) => includesLoose(value, skill)));
  return matches.length
    ? source("project_library", "found", matches.length, `${skill} appears in ${matches.length} Talent Launch project record${matches.length === 1 ? "" : "s"}.`, matches.map((project) => project.url ?? project.name).slice(0, 5))
    : source("project_library", "not_found", 0, `${skill} was not found in generated project records.`);
}

function linkedinSkillEvidence(skill: string, linkedin: LinkedInIntelligence | null): ClaimSourceEvidence {
  if (!linkedin) return source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  const matches = linkedin.profile.skills.filter((value) => includesLoose(value, skill));
  return matches.length ? source("linkedin", "found", matches.length, `${skill} is listed in imported LinkedIn evidence.`, matches) : source("linkedin", "not_found", 0, `${skill} was not found in imported LinkedIn skills.`);
}

function applicationSkillEvidence(skill: string, applications: CareerEvidenceInput["applications"]): ClaimSourceEvidence {
  const matches = applications.filter((application) => includesLoose(`${application.role_title}\n${application.jd_text}`, skill));
  return matches.length
    ? source("applications", "found", matches.length, `${skill} appears in ${matches.length} saved application target${matches.length === 1 ? "" : "s"}.`, matches.map((application) => `${application.role_title} at ${application.company}`).slice(0, 5))
    : source("applications", "not_found", 0, `${skill} was not found in saved application roles or job descriptions.`);
}

function portfolioSkillEvidence(skill: string, document: CanonicalResumeDocument, portfolio: PortfolioIntelligence | null): ClaimSourceEvidence {
  if (portfolio) {
    const matches = portfolio.evidence.skills.filter((value) => includesLoose(value, skill));
    return matches.length ? source("portfolio", "found", matches.length, `${skill} appears in analyzed portfolio content.`, matches) : source("portfolio", "not_found", 0, `${skill} was not found in analyzed portfolio evidence.`);
  }
  return hasPortfolio(document) ? source("portfolio", "unavailable", 0, "A portfolio is linked, but its content has not been analyzed as evidence.") : source("portfolio", "not_connected", 0, "No portfolio is connected.");
}

function portfolioConnection(document: CanonicalResumeDocument): ClaimSourceEvidence {
  return hasPortfolio(document)
    ? source("portfolio", "unavailable", 0, "A portfolio is connected, but no structured evidence is available for this claim.")
    : source("portfolio", "not_connected", 0, "No portfolio is connected.");
}

function hasPortfolio(document: CanonicalResumeDocument): boolean {
  return (document.basics.links ?? []).some((link) => ["portfolio", "website"].includes(link.type));
}

function uniqueGithubRepos(github: GithubPublicScan | null) {
  const seen = new Set<string>();
  return [...(github?.featuredRepos ?? []), ...(github?.pinnedRepos ?? [])].filter((repo) => { const key = repo.url.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
}

function githubRepoEvidence(repo: GithubPublicScan["featuredRepos"][number]): string {
  return [
    `Repository: ${repo.name}`,
    repo.language ? `Language: ${repo.language}` : null,
    repo.description ? `Description: ${repo.description}` : null,
    `URL: ${repo.url}`,
  ].filter(Boolean).join(" | ");
}

function source(sourceName: ProfileSource, status: EvidenceSourceStatus, count: number, summary: string, evidence: string[] = []): ClaimSourceEvidence {
  return { source: sourceName, status, count, summary, evidence: evidence.map((item) => item.replace(/\s+/g, " ").trim().slice(0, 300)).filter(Boolean).slice(0, 5) };
}

function claimConfidence(sources: ClaimSourceEvidence[]): number {
  const weights: Record<ProfileSource, number> = { resume: 35, github: 25, project_library: 20, linkedin: 15, portfolio: 10, applications: 5 };
  return Math.min(99, sources.reduce((score, item) => score + (item.status === "found" ? weights[item.source] : 0), 0));
}

function includesLoose(container: string, value: string): boolean {
  const left = normalize(container);
  const right = normalize(value);
  return Boolean(left && right) && (left.includes(right) || right.includes(left));
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function uniqueSkillNames(values: string[]): string[] {
  const unique = new Map<string, string>();
  for (const value of values) {
    const key = normalize(value);
    if (key && key.length <= 80 && !unique.has(key)) unique.set(key, value.trim());
  }
  return [...unique.values()];
}

function evidenceId(value: string): string {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `evidence_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function claimRank(status: EvidenceClaimStatus): number {
  return status === "conflict" ? 4 : status === "needs_evidence" ? 3 : status === "supported" ? 2 : 1;
}
