import type {
  CareerEvidenceClaim,
  ClaimSourceEvidence,
  EvidenceSourceStatus,
} from "./career-evidence";
import type { GithubPublicScan } from "./github-public-scan";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import type { ProfileSource } from "./profile-sync";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { textHasSkill } from "./skill-match";

export type CareerSkillEvidenceInput = {
  document: CanonicalResumeDocument | null;
  github: GithubPublicScan | null;
  linkedinSkills: string[] | null;
  applications?: Array<{
    id: string;
    company: string;
    role_title: string;
    jd_text: string;
    status: string;
  }>;
  generatedProjects?: Array<{
    id: string;
    name: string;
    url: string | null;
    skills: string[];
    mock?: boolean;
    commitSha?: string | null;
  }>;
  portfolio?: PortfolioIntelligence | null;
};

export type CareerProjectArtifact = {
  url?: string | null;
  mock?: boolean;
};

/**
 * Shared proof boundary for generated project records. A planning/mock record
 * can inform recommendations, but it is evidence only when a user can inspect
 * a real HTTP(S) artifact.
 */
export function isInspectableCareerProjectArtifact(
  project: CareerProjectArtifact,
): boolean {
  if (project.mock === true || project.url == null) return false;
  try {
    const url = new URL(project.url);
    if (url.protocol !== "https:" || url.hostname.toLowerCase().replace(/^www\./, "") !== "github.com") return false;
    if (url.username || url.password) return false;
    const parts = url.pathname.replace(/\.git\/?$/i, "").split("/").filter(Boolean);
    return parts.length === 2 && parts.every((part) => /^[A-Za-z0-9_.-]+$/.test(part));
  } catch {
    return false;
  }
}

export function uniqueInspectableCareerProjectArtifacts<T extends CareerProjectArtifact>(
  projects: T[],
): T[] {
  const artifacts = new Map<string, T>();
  for (const project of projects) {
    if (!isInspectableCareerProjectArtifact(project) || !project.url) continue;
    const identity = normalizeCareerArtifactUrl(project.url)?.identity;
    if (identity && !artifacts.has(identity)) artifacts.set(identity, project);
  }
  return [...artifacts.values()];
}

export function normalizeCareerArtifactUrl(
  value: string,
): { identity: string; url: string } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    let pathname = url.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/g, "") || "/";
    if (hostname === "github.com") pathname = pathname.replace(/\.git$/i, "").toLowerCase() || "/";
    const port = url.port ? `:${url.port}` : "";
    return {
      identity: `${hostname}${port}${pathname}`,
      url: `${url.protocol}//${hostname}${port}${pathname}`,
    };
  } catch {
    return null;
  }
}

/**
 * Canonical deterministic skill evidence. LinkedIn and the Resume are authored
 * consistency signals; only inspectable GitHub, project, or analyzed portfolio
 * evidence can independently support a skill claim.
 */
export function buildCareerSkillEvidenceClaims(
  input: CareerSkillEvidenceInput,
): CareerEvidenceClaim[] {
  const projects = input.generatedProjects ?? [];
  const inspectableProjects = uniqueInspectableCareerProjectArtifacts(projects);
  const skills = uniqueSkillNames([
    ...(input.document?.skills ?? []).map((skill) => skill.displayName),
    ...(input.document?.projects ?? []).flatMap((project) => project.technologies),
    ...(input.github?.topLanguages.flatMap((language) => [language.name, language.lang]) ?? []),
    ...(input.linkedinSkills ?? []),
    ...inspectableProjects.flatMap((project) => project.skills),
    ...(input.portfolio?.evidence.skills ?? []),
  ]);

  return skills.map((skill) => skillClaim(skill, {
    ...input,
    applications: input.applications ?? [],
    generatedProjects: projects,
    portfolio: input.portfolio ?? null,
  }));
}

function skillClaim(
  skill: string,
  input: Required<Pick<CareerSkillEvidenceInput, "applications" | "generatedProjects">>
    & Omit<CareerSkillEvidenceInput, "applications" | "generatedProjects">,
): CareerEvidenceClaim {
  const resumeEvidence = resumeSkillEvidence(skill, input.document);
  const githubEvidence = githubSkillEvidence(skill, input.github);
  const projectEvidence = generatedProjectSkillEvidence(skill, input.generatedProjects);
  const portfolioEvidence = portfolioSkillEvidence(skill, input.document, input.portfolio ?? null);
  const applicationEvidence = applicationSkillEvidence(skill, input.applications);
  const linkedinEvidence = linkedinSkillEvidence(skill, input.linkedinSkills);
  const sources = [
    resumeEvidence,
    githubEvidence,
    projectEvidence,
    portfolioEvidence,
    applicationEvidence,
    linkedinEvidence,
  ];
  const inspectable = inspectableArtifactCount(
    skill,
    githubEvidence,
    projectEvidence,
    portfolioEvidence,
  );
  const status: CareerEvidenceClaim["status"] = inspectable >= 2
    ? "verified"
    : inspectable === 1
      ? "supported"
      : "needs_evidence";

  return {
    id: evidenceId(`skill:${normalize(skill)}`),
    kind: "skill",
    claim: skill,
    status,
    confidence: claimConfidence(sources),
    sources,
    explanation: status === "verified"
      ? `${skill} is supported by ${inspectable} inspectable evidence sources beyond the Resume.`
      : status === "supported"
        ? `${skill} has one inspectable source of evidence beyond the Resume.`
        : `${skill} has no inspectable project, GitHub, or analyzed portfolio evidence.`,
    nextAction: status === "needs_evidence"
      ? `Build or connect one inspectable project that demonstrates ${skill}, then refresh the profile.`
      : null,
  };
}

function resumeSkillEvidence(
  skill: string,
  document: CanonicalResumeDocument | null,
): ClaimSourceEvidence {
  if (!document) {
    return source("resume", "not_connected", 0, "A Base Resume is not connected.");
  }
  const evidence = [
    ...(document.skills ?? [])
      .filter((item) => sameSkillLabel(item.displayName, skill))
      .map((item) => item.displayName),
    ...(document.experience ?? []).flatMap((item) => item.bullets
      .filter((bullet) => textHasSkill(bullet.text, skill))
      .map((bullet) => bullet.text)),
    ...(document.projects ?? []).flatMap((item) => [
      ...item.technologies.filter((value) => sameSkillLabel(value, skill)),
      ...item.bullets
        .filter((bullet) => textHasSkill(bullet.text, skill))
        .map((bullet) => bullet.text),
    ]),
  ];
  return evidence.length
    ? source(
        "resume",
        "found",
        evidence.length,
        `${skill} appears in ${evidence.length} Resume location${evidence.length === 1 ? "" : "s"}.`,
        evidence,
      )
    : source("resume", "not_found", 0, `${skill} was not found in the current Resume.`);
}

function githubSkillEvidence(
  skill: string,
  github: GithubPublicScan | null,
): ClaimSourceEvidence {
  if (!github) {
    return source("github", "not_connected", 0, "GitHub evidence is not connected.");
  }
  const language = github.topLanguages.find(
    (item) => sameSkillLabel(item.name, skill) || sameSkillLabel(item.lang, skill),
  );
  const repos = uniqueGithubRepos(github).filter((repo) =>
    (repo.language != null && sameSkillLabel(repo.language, skill))
      || textHasSkill(repo.name, skill)
      || (repo.description != null && textHasSkill(repo.description, skill)));
  const count = Math.max(language?.repos ?? 0, repos.length);
  const evidence = repos.length
    ? repos.map(githubRepoEvidence)
    : language
      ? [[
          github.profileUrl ? `URL: ${github.profileUrl}` : null,
          `Language: ${language.name}`,
          `Visible repositories: ${language.repos}`,
        ].filter(Boolean).join(" | ")]
      : [];
  return count
    ? source(
        "github",
        "found",
        count,
        `${skill} appears across ${count} visible GitHub repositor${count === 1 ? "y" : "ies"}.`,
        evidence,
      )
    : source(
        "github",
        "not_found",
        0,
        `${skill} was not found in visible GitHub language or repository evidence.`,
      );
}

function generatedProjectSkillEvidence(
  skill: string,
  projects: NonNullable<CareerSkillEvidenceInput["generatedProjects"]>,
): ClaimSourceEvidence {
  const candidates = projects.filter((project) =>
    project.skills.some((value) => sameSkillLabel(value, skill)));
  const matches = uniqueInspectableCareerProjectArtifacts(candidates);
  return matches.length
    ? source(
        "project_library",
        "found",
        matches.length,
        `${skill} appears in ${matches.length} TalentLaunch project record${matches.length === 1 ? "" : "s"}.`,
        matches.map((project) => `Project: ${project.name} | URL: ${project.url!}`),
      )
    : candidates.length
      ? source(
          "project_library",
          "unavailable",
          0,
          `${skill} appears in a project record, but no inspectable non-simulated artifact is available.`,
        )
      : source(
          "project_library",
          "not_found",
          0,
          `${skill} was not found in TalentLaunch project records.`,
        );
}

function linkedinSkillEvidence(
  skill: string,
  linkedinSkills: string[] | null,
): ClaimSourceEvidence {
  if (linkedinSkills == null) {
    return source("linkedin", "not_connected", 0, "LinkedIn evidence is not connected.");
  }
  const matches = linkedinSkills.filter((value) => sameSkillLabel(value, skill));
  return matches.length
    ? source(
        "linkedin",
        "found",
        matches.length,
        `${skill} is listed in imported LinkedIn evidence.`,
        matches,
      )
    : source(
        "linkedin",
        "not_found",
        0,
        `${skill} was not found in imported LinkedIn skills.`,
      );
}

function applicationSkillEvidence(
  skill: string,
  applications: NonNullable<CareerSkillEvidenceInput["applications"]>,
): ClaimSourceEvidence {
  const matches = applications.filter((application) =>
    textHasSkill(`${application.role_title}\n${application.jd_text}`, skill));
  return matches.length
    ? source(
        "applications",
        "found",
        matches.length,
        `${skill} appears in ${matches.length} saved application target${matches.length === 1 ? "" : "s"}.`,
        matches.map((application) => `${application.role_title} at ${application.company}`),
      )
    : source(
        "applications",
        "not_found",
        0,
        `${skill} was not found in saved application roles or job descriptions.`,
      );
}

function portfolioSkillEvidence(
  skill: string,
  document: CanonicalResumeDocument | null,
  portfolio: PortfolioIntelligence | null,
): ClaimSourceEvidence {
  if (portfolio) {
    const matches = portfolio.evidence.skills.filter((value) => sameSkillLabel(value, skill));
    const projectMatches = portfolio.evidence.projects.filter((project) =>
      project.technologies.some((value) => sameSkillLabel(value, skill))
        || (project.description != null && textHasSkill(project.description, skill)));
    const artifacts = uniqueArtifactUrls([
      ...projectMatches.flatMap((project) => [
        project.repositoryUrl,
        project.liveUrl,
        project.sourceUrl,
      ]),
      portfolio.url,
    ]);
    return matches.length || projectMatches.length
      ? source(
          "portfolio",
          "found",
          Math.max(matches.length, projectMatches.length),
          `${skill} appears in analyzed portfolio content.`,
          artifacts,
        )
      : source(
          "portfolio",
          "not_found",
          0,
          `${skill} was not found in analyzed portfolio evidence.`,
        );
  }
  const hasPortfolio = Boolean(document?.basics.links?.some(
    (link) => ["portfolio", "website"].includes(link.type),
  ));
  return hasPortfolio
    ? source(
        "portfolio",
        "unavailable",
        0,
        "A portfolio is linked, but its content has not been analyzed as evidence.",
      )
    : source("portfolio", "not_connected", 0, "No portfolio is connected.");
}

function uniqueGithubRepos(github: GithubPublicScan | null) {
  const seen = new Set<string>();
  return [...(github?.featuredRepos ?? []), ...(github?.pinnedRepos ?? [])]
    .filter((repo) => {
      if (!isInspectableCareerProjectArtifact({ url: repo.url, mock: false })) return false;
      const key = normalizeCareerArtifactUrl(repo.url)?.identity;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function githubRepoEvidence(repo: GithubPublicScan["featuredRepos"][number]): string {
  return [
    `Repository: ${repo.name}`,
    repo.language ? `Language: ${repo.language}` : null,
    repo.description ? `Description: ${repo.description}` : null,
    `URL: ${repo.url}`,
  ].filter(Boolean).join(" | ");
}

function source(
  sourceName: ProfileSource,
  status: EvidenceSourceStatus,
  count: number,
  summary: string,
  evidence: string[] = [],
): ClaimSourceEvidence {
  return {
    source: sourceName,
    status,
    count,
    summary,
    evidence: evidence
      .map((item) => item.replace(/\s+/g, " ").trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 5),
  };
}

function claimConfidence(sources: ClaimSourceEvidence[]): number {
  const weights: Record<ProfileSource, number> = {
    resume: 35,
    github: 25,
    project_library: 20,
    linkedin: 15,
    portfolio: 10,
    applications: 5,
  };
  return Math.min(99, sources.reduce(
    (score, item) => score + (item.status === "found" ? weights[item.source] : 0),
    0,
  ));
}

function sameSkillLabel(left: string, right: string): boolean {
  return textHasSkill(left, right) || textHasSkill(right, left);
}

function inspectableArtifactCount(
  skill: string,
  github: ClaimSourceEvidence,
  project: ClaimSourceEvidence,
  portfolio: ClaimSourceEvidence,
): number {
  const githubArtifacts = evidenceArtifactKeys(github.evidence);
  const projectArtifacts = evidenceArtifactKeys(project.evidence);
  const portfolioArtifacts = evidenceArtifactKeys(portfolio.evidence);
  const artifacts = new Set([
    ...githubArtifacts,
    ...projectArtifacts,
    ...portfolioArtifacts,
  ]);

  if (github.status === "found" && githubArtifacts.length === 0) {
    const projectAlreadyRepresentsGithub = projectArtifacts.some((value) =>
      value.startsWith("github.com/"));
    if (!projectAlreadyRepresentsGithub) artifacts.add(`github-language:${normalize(skill)}`);
  }
  if (portfolio.status === "found" && portfolioArtifacts.length === 0) {
    artifacts.add(`portfolio:${normalize(skill)}`);
  }
  return artifacts.size;
}

function evidenceArtifactKeys(values: string[]): string[] {
  const urls = values.flatMap((value) => value.match(/https?:\/\/[^\s|]+/gi) ?? []);
  return [...new Set(urls.flatMap((value) => {
    const artifact = normalizeCareerArtifactUrl(value);
    return artifact ? [artifact.identity] : [];
  }))];
}

function uniqueArtifactUrls(values: Array<string | null | undefined>): string[] {
  const artifacts = new Map<string, string>();
  for (const value of values) {
    const artifact = value == null ? null : normalizeCareerArtifactUrl(value);
    if (artifact && !artifacts.has(artifact.identity)) artifacts.set(artifact.identity, artifact.url);
  }
  return [...artifacts.values()];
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
  for (const character of value) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  return `evidence_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
