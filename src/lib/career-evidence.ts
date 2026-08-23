import type { GithubPublicScan } from "./github-public-scan";
import type { LinkedInIntelligence } from "./linkedin-intelligence";
import { observedLinkedInIntelligence } from "./linkedin-source-policy";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import type { ProfileSource } from "./profile-sync";
import type { CanonicalExperience, CanonicalProject, CanonicalResumeDocument } from "./resume-foundation";
import { textHasSkill } from "./skill-match";
import {
  buildCareerSkillEvidenceClaims,
  isInspectableCareerProjectArtifact,
  normalizeCareerArtifactUrl,
} from "./career-skill-evidence";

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
  generatedProjects: { id: string; name: string; url: string | null; skills: string[]; mock?: boolean; commitSha?: string | null }[];
  portfolio?: PortfolioIntelligence | null;
  generatedAt?: string;
};

export function buildCareerEvidenceGraph(rawInput: CareerEvidenceInput): CareerEvidenceGraph {
  const input: CareerEvidenceInput = {
    ...rawInput,
    linkedin: observedLinkedInIntelligence(rawInput.linkedin),
  };
  const claims = [
    ...buildCareerSkillEvidenceClaims({
      document: input.document,
      github: input.github,
      linkedinSkills: input.linkedin?.profile.skills ?? null,
      applications: input.applications,
      generatedProjects: input.generatedProjects,
      portfolio: input.portfolio ?? null,
    }),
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

function experienceClaim(experience: CanonicalExperience, input: CareerEvidenceInput): CareerEvidenceClaim {
  const claim = [experience.role, experience.organization].filter(Boolean).join(" at ") || "Resume experience";
  const resume = source("resume", "found", 1, "Experience appears in the Base Resume.", [claim]);
  const linkedinText = input.linkedin?.profile.sections.experience?.evidence.join(" ") ?? "";
  const portfolioText = input.portfolio?.evidence.searchableText ?? "";
  const matchingParts = [experience.role, experience.organization].filter((value): value is string => value !== null && includesLoose(linkedinText, value));
  const linkedin = input.linkedin
    ? matchingParts.length ? source("linkedin", "found", 1, "Matching role or employer appears in LinkedIn evidence.", matchingParts) : source("linkedin", "not_found", 0, "No matching role or employer was found in the imported LinkedIn profile.")
    : source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  const portfolio = input.portfolio
    ? [experience.role, experience.organization].some((value) => value && includesLoose(portfolioText, value)) ? source("portfolio", "found", 1, "Matching role or employer appears in analyzed portfolio evidence.", [claim]) : source("portfolio", "not_found", 0, "No matching role or employer was found in analyzed portfolio evidence.")
    : portfolioConnection(input.document);
  const sources = [
    resume,
    source("github", input.github ? "unavailable" : "not_connected", 0, "GitHub is not used to verify employment history."),
    source("project_library", "unavailable", 0, "Project records cannot verify an employer or job title."),
    portfolio,
    source("applications", "unavailable", 0, "Applications describe target roles, not completed employment."),
    linkedin,
  ];
  const dateConflict = input.linkedin?.comparison.some((issue) => issue.kind === "date_mismatch" && (includesLoose(issue.resumeValue, experience.role ?? "") || includesLoose(issue.resumeValue, experience.organization ?? ""))) ?? false;
  const hasIndependentEvidence = portfolio.status === "found";
  const hasLinkedInConsistency = linkedin.status === "found";
  const status: CareerEvidenceClaim["status"] = dateConflict
    ? "conflict"
    : hasIndependentEvidence || hasLinkedInConsistency
      ? "supported"
      : "needs_evidence";
  return {
    id: careerEvidenceRecordClaimId("experience", experience.id), kind: "experience", claim, status,
    confidence: dateConflict ? 35 : claimConfidence(sources),
    sources,
    explanation: dateConflict
      ? "The Resume and LinkedIn evidence contain conflicting timeline details."
      : hasIndependentEvidence
        ? "This experience has one independent analyzed source beyond the Resume."
        : hasLinkedInConsistency
          ? "The authored LinkedIn profile is consistent with this Resume experience, but does not independently verify it."
          : "This experience currently relies only on the Resume claim.",
    nextAction: dateConflict
      ? "Confirm the correct employer, title, and dates before updating either profile."
      : !hasIndependentEvidence
        ? "Add an independent employment record or analyzed portfolio reference for this role."
        : null,
  };
}

function projectClaim(project: CanonicalProject, input: CareerEvidenceInput): CareerEvidenceClaim {
  const resume = source("resume", "found", 1, "Project appears in the Base Resume.", [project.name]);
  const matchingGithubRepos = [...(input.github?.featuredRepos ?? []), ...(input.github?.pinnedRepos ?? [])]
    .filter((repo) => sameProjectName(repo.name, project.name));
  const githubRepos = uniqueInspectableGithubRepos(matchingGithubRepos);
  const githubArtifacts = uniqueInspectableArtifacts(githubRepos.map((repo) => repo.url));
  const github = input.github
    ? githubArtifacts.length
      ? source("github", "found", githubArtifacts.length, `${githubArtifacts.length} matching inspectable GitHub repositor${githubArtifacts.length === 1 ? "y" : "ies"}.`, githubRepos.map(githubRepoEvidence))
      : matchingGithubRepos.length
        ? source("github", "unavailable", 0, "A matching GitHub repository record has no valid inspectable URL.")
        : source("github", "not_found", 0, "No matching GitHub repository was found.")
    : source("github", "not_connected", 0, "GitHub evidence is not connected.");
  const generated = input.generatedProjects.filter((candidate) => sameProjectName(candidate.name, project.name));
  const generatedArtifacts = uniqueInspectableArtifacts(generated
    .filter(isInspectableCareerProjectArtifact)
    .map((candidate) => candidate.url));
  const projectLibrary = generatedArtifacts.length
    ? source("project_library", "found", generatedArtifacts.length, `${generatedArtifacts.length} matching inspectable TalentLaunch project artifact${generatedArtifacts.length === 1 ? "" : "s"}.`, generatedArtifacts.map((artifact) => artifact.url))
    : generated.length
      ? source("project_library", "unavailable", 0, "Matching project records are simulated or have no valid inspectable URL.")
      : source("project_library", "not_found", 0, "No matching generated project record was found.");
  const linkedinText = input.linkedin?.profile.sections.projects?.evidence.join(" ") ?? "";
  const linkedin = input.linkedin
    ? textHasSkill(linkedinText, project.name) ? source("linkedin", "found", 1, "Project appears in imported LinkedIn evidence.", [project.name]) : source("linkedin", "not_found", 0, "Project was not found in imported LinkedIn evidence.")
    : source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  const portfolioMatches = input.portfolio?.evidence.projects.filter((item) => sameProjectName(item.name, project.name)) ?? [];
  const portfolioArtifacts = uniqueInspectableArtifacts(portfolioMatches.flatMap((item) => [item.repositoryUrl, item.liveUrl, item.sourceUrl]));
  const portfolio = input.portfolio
    ? portfolioArtifacts.length
      ? source("portfolio", "found", portfolioArtifacts.length, `${portfolioArtifacts.length} matching inspectable portfolio artifact${portfolioArtifacts.length === 1 ? "" : "s"}.`, portfolioArtifacts.map((artifact) => artifact.url))
      : portfolioMatches.length
        ? source("portfolio", "unavailable", 0, "A matching portfolio project has no valid inspectable artifact URL.")
        : source("portfolio", "not_found", 0, "Project was not found in analyzed portfolio evidence.")
    : project.links.some((link) => ["portfolio", "website"].includes(link.type))
      ? source("portfolio", "unavailable", 0, "A project portfolio link is present, but its content has not been analyzed as evidence.")
      : portfolioConnection(input.document);
  const applications = source("applications", "unavailable", 0, "Applications provide role context but do not verify a completed project.");
  const sources = [resume, github, projectLibrary, portfolio, applications, linkedin];
  const independent = new Set([
    ...githubArtifacts.map((artifact) => artifact.identity),
    ...generatedArtifacts.map((artifact) => artifact.identity),
    ...portfolioArtifacts.map((artifact) => artifact.identity),
  ]).size;
  const status = independent >= 2 ? "verified" : independent === 1 ? "supported" : "needs_evidence";
  return {
    id: careerEvidenceRecordClaimId("project", project.id), kind: "project", claim: project.name, status,
    confidence: claimConfidence(sources), sources,
    explanation: status === "verified" ? `${project.name} has ${independent} distinct inspectable artifacts beyond the Resume.` : status === "supported" ? `${project.name} has one distinct inspectable artifact beyond the Resume.` : `${project.name} currently has no inspectable evidence beyond the Resume.`,
    nextAction: status === "needs_evidence" ? "Publish an inspectable repository, demo, or generated project record and link it to this project." : null,
  };
}

function portfolioConnection(document: CanonicalResumeDocument): ClaimSourceEvidence {
  return hasPortfolio(document)
    ? source("portfolio", "unavailable", 0, "A portfolio is connected, but no structured evidence is available for this claim.")
    : source("portfolio", "not_connected", 0, "No portfolio is connected.");
}

function hasPortfolio(document: CanonicalResumeDocument): boolean {
  return (document.basics.links ?? []).some((link) => ["portfolio", "website"].includes(link.type));
}

function uniqueInspectableGithubRepos(repositories: GithubPublicScan["featuredRepos"]) {
  const seen = new Set<string>();
  return repositories.filter((repo) => {
    if (!isInspectableCareerProjectArtifact({ url: repo.url, mock: false })) return false;
    const artifact = normalizeCareerArtifactUrl(repo.url);
    if (!artifact || seen.has(artifact.identity)) return false;
    seen.add(artifact.identity);
    return true;
  });
}

function uniqueInspectableArtifacts(values: Array<string | null | undefined>): InspectableArtifact[] {
  const artifacts = new Map<string, InspectableArtifact>();
  for (const value of values) {
    const artifact = value == null ? null : normalizeCareerArtifactUrl(value);
    if (artifact && !artifacts.has(artifact.identity)) artifacts.set(artifact.identity, artifact);
  }
  return [...artifacts.values()];
}

type InspectableArtifact = {
  identity: string;
  url: string;
};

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

function sameProjectName(left: string, right: string): boolean {
  const leftTokens = projectNameTokens(left);
  const rightTokens = projectNameTokens(right);
  if (!leftTokens.length || !rightTokens.length) return false;
  if (leftTokens.join(" ") === rightTokens.join(" ")) return true;
  if (leftTokens.length < 2 || rightTokens.length < 2) return false;
  const [shorter, longer] = leftTokens.length <= rightTokens.length
    ? [leftTokens, rightTokens]
    : [rightTokens, leftTokens];
  return shorter.length / longer.length >= 0.6
    && shorter.every((token) => longer.includes(token));
}

function projectNameTokens(value: string): string[] {
  return normalize(value).split(" ").filter(Boolean);
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function evidenceId(value: string): string {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `evidence_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function careerEvidenceRecordClaimId(kind: "experience" | "project", recordId: string): string {
  return evidenceId(`${kind}:${recordId}`);
}

function claimRank(status: EvidenceClaimStatus): number {
  return status === "conflict" ? 4 : status === "needs_evidence" ? 3 : status === "supported" ? 2 : 1;
}
