import type { Application } from "./applications";
import type { GithubPublicScan } from "./github-public-scan";
import type { LinkedInIntelligence } from "./linkedin-intelligence";
import { observedLinkedInIntelligence } from "./linkedin-source-policy";
import type { CanonicalDateRange, CanonicalResumeDocument } from "./resume-foundation";
import type { PortfolioIntelligence } from "./portfolio-intelligence";
import { buildCareerEvidenceGraph, type CareerEvidenceGraph } from "./career-evidence";

export const UNIFIED_PROFILE_SCHEMA_VERSION = "1.3";

export type ProfileSource = "resume" | "github" | "linkedin" | "project_library" | "portfolio" | "applications";
export type VerificationStatus = "verified" | "partially_verified" | "unverified" | "conflict";
export type SuggestionStatus = "pending" | "approved" | "rejected";

export type ProfileEvidence = {
  source: ProfileSource;
  label: string;
  value: string;
};

export type UnifiedSkill = {
  name: string;
  sources: ProfileSource[];
  evidence: ProfileEvidence[];
  status: VerificationStatus;
  confidence: number;
};

export type UnifiedExperience = {
  id: string;
  role: string | null;
  organization: string | null;
  dateRange: CanonicalDateRange | null;
  status: VerificationStatus;
  evidence: ProfileEvidence[];
};

export type UnifiedProject = {
  id: string;
  name: string;
  technologies: string[];
  status: VerificationStatus;
  evidence: ProfileEvidence[];
};

export type ProfileConflict = {
  id: string;
  field: string;
  summary: string;
  evidence: ProfileEvidence[];
  confidence: number;
};

export type ProfileDuplicate = {
  id: string;
  kind: "skill" | "experience" | "project";
  value: string;
  count: number;
};

export type ProfileSyncSuggestion = {
  key: string;
  targetSource: Exclude<ProfileSource, "portfolio"> | "unified_profile";
  operation: "add" | "review" | "merge" | "verify";
  whatChanged: string;
  why: string;
  evidence: ProfileEvidence[];
  confidence: number;
  expectedImprovement: string;
  status: SuggestionStatus;
};

export type UnifiedCareerProfile = {
  schemaVersion: typeof UNIFIED_PROFILE_SCHEMA_VERSION;
  profileId: string;
  generatedAt: string;
  sourceFingerprint: string;
  baseResume: { resumeId: string; versionId: string; versionNumber: number };
  identity: {
    name: string | null;
    email: string | null;
    phone: string | null;
    headline: string | null;
    location: string | null;
  };
  links: { type: string; url: string; source: ProfileSource }[];
  skills: UnifiedSkill[];
  experiences: UnifiedExperience[];
  projects: UnifiedProject[];
  applications: { total: number; active: number; targetRoles: string[]; companies: string[]; averageMatchScore: number; interviews: number; offers: number; accepted: number; rejected: number; recurringGaps: string[] };
  portfolio: { connected: boolean; analyzed: boolean; url: string | null; overallScore: number | null; performance: number | null; accessibility: number | null; seo: number | null; verifiedProjects: number };
  evidenceGraph: CareerEvidenceGraph;
  verification: {
    verifiedSkills: number;
    verifiedExperiences: number;
    verifiedProjects: number;
    timelineIssues: number;
  };
  completeness: { score: number; completed: string[]; missing: string[] };
  conflicts: ProfileConflict[];
  duplicates: ProfileDuplicate[];
  suggestions: ProfileSyncSuggestion[];
  sourceFreshness: Partial<Record<ProfileSource, string>>;
  syncPolicy: "explicit_approval_required";
};

export type ProfileSyncInput = {
  sourceFingerprint: string;
  generatedAt?: string;
  resumeId: string;
  resumeVersionId: string;
  resumeVersionNumber: number;
  document: CanonicalResumeDocument;
  github: GithubPublicScan | null;
  linkedin: LinkedInIntelligence | null;
  applications: Array<Pick<Application, "id" | "company" | "role_title" | "jd_text" | "status" | "created_at"> & Partial<Pick<Application, "stage_key" | "match_score" | "intelligence">>>;
  generatedProjects: { id: string; name: string; url: string | null; skills: string[]; createdAt: string }[];
  portfolio?: PortfolioIntelligence | null;
};

export function buildUnifiedCareerProfile(rawInput: ProfileSyncInput): UnifiedCareerProfile {
  const input: ProfileSyncInput = {
    ...rawInput,
    linkedin: observedLinkedInIntelligence(rawInput.linkedin),
  };
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const resumeSkills = (input.document.skills ?? []).map((skill) => skill.displayName);
  const githubSkills = input.github?.topLanguages.flatMap((language) => [language.name, language.lang]) ?? [];
  const linkedinSkills = input.linkedin?.profile.skills ?? [];
  const projectSkills = [
    ...(input.document.projects ?? []).flatMap((project) => project.technologies),
    ...input.generatedProjects.flatMap((project) => project.skills),
  ];
  const skillSources = new Map<string, { name: string; sources: Map<ProfileSource, string[]> }>();
  addSkills(skillSources, "resume", resumeSkills);
  addSkills(skillSources, "github", githubSkills);
  addSkills(skillSources, "linkedin", linkedinSkills);
  addSkills(skillSources, "project_library", projectSkills);
  addSkills(skillSources, "portfolio", input.portfolio?.evidence.skills ?? []);
  const skills = [...skillSources.values()]
    .map<UnifiedSkill>(({ name, sources }) => {
      const sourceNames = [...sources.keys()];
      const evidence = [...sources].flatMap(([source, values]) => values.slice(0, 2).map((value) => ({ source, label: `${sourceLabel(source)} evidence`, value })));
      return {
        name,
        sources: sourceNames,
        evidence,
        status: sourceNames.length >= 2 ? "verified" : sourceNames[0] === "resume" ? "unverified" : "partially_verified",
        confidence: clampConfidence(0.35 + sourceNames.length * 0.2),
      };
    })
    .sort((left, right) => statusRank(right.status) - statusRank(left.status) || left.name.localeCompare(right.name));

  const linkedinExperienceText = input.linkedin?.profile.sections.experience?.evidence.join(" ") ?? "";
  const experiences = (input.document.experience ?? []).map<UnifiedExperience>((experience) => {
    const matches = [experience.role, experience.organization].filter(Boolean).filter((value) => includesLoose(linkedinExperienceText, value!));
    const evidence: ProfileEvidence[] = [{ source: "resume", label: "Resume experience", value: [experience.role, experience.organization, experience.dateRange?.display].filter(Boolean).join(" at ") }];
    if (matches.length) evidence.push({ source: "linkedin", label: "LinkedIn match", value: matches.join(" / ") });
    return { id: experience.id, role: experience.role, organization: experience.organization, dateRange: experience.dateRange, status: matches.length >= 2 ? "verified" : matches.length ? "partially_verified" : "unverified", evidence };
  });

  const externalProjects = [
    ...(input.github?.featuredRepos ?? []).map((project) => ({ source: "github" as const, name: project.name, value: project.url })),
    ...input.generatedProjects.map((project) => ({ source: "project_library" as const, name: project.name, value: project.url ?? project.name })),
    ...(input.portfolio?.evidence.projects ?? []).map((project) => ({ source: "portfolio" as const, name: project.name, value: project.sourceUrl })),
  ];
  const linkedinProjectText = input.linkedin?.profile.sections.projects?.evidence.join(" ") ?? "";
  const projects = (input.document.projects ?? []).map<UnifiedProject>((project) => {
    const matches = externalProjects.filter((candidate) => includesLoose(candidate.name, project.name) || includesLoose(project.name, candidate.name));
    const linkedinMatch = includesLoose(linkedinProjectText, project.name);
    const evidence: ProfileEvidence[] = [{ source: "resume", label: "Resume project", value: project.name }];
    evidence.push(...matches.slice(0, 3).map((match) => ({ source: match.source, label: `${sourceLabel(match.source)} project`, value: match.value })));
    if (linkedinMatch) evidence.push({ source: "linkedin", label: "LinkedIn project", value: project.name });
    const externalCount = new Set(evidence.map((item) => item.source)).size - 1;
    return { id: project.id, name: project.name, technologies: unique(project.technologies), status: externalCount >= 1 ? "verified" : "unverified", evidence };
  });

  const conflicts = buildConflicts(input);
  const duplicates = [
    ...duplicatesOf("skill", resumeSkills),
    ...duplicatesOf("project", (input.document.projects ?? []).map((project) => project.name)),
    ...duplicatesOf("experience", (input.document.experience ?? []).map((experience) => [experience.role, experience.organization].filter(Boolean).join(" @ "))),
  ];
  const links = uniqueLinks(input);
  const appStage = (application: ProfileSyncInput["applications"][number]) => application.stage_key || application.status;
  const activeApplications = input.applications.filter((application) => !["rejected", "accepted", "archived"].includes(appStage(application)));
  const applicationScores = input.applications.map((application) => application.match_score).filter((score): score is number => score != null);
  const applicationGaps = input.applications.flatMap((application) => application.intelligence?.missingRequirements ?? []);
  const completeness = calculateCompleteness(input, links, skills, experiences, projects);
  const timelineIssues = timelineIssueCount(input.document, input.linkedin);
  const evidenceGraph = buildCareerEvidenceGraph({ document: input.document, github: input.github, linkedin: input.linkedin, applications: input.applications, generatedProjects: input.generatedProjects, portfolio: input.portfolio ?? null, generatedAt });
  const suggestions = buildSuggestions({ input, skills, experiences, projects, conflicts, duplicates, missing: completeness.missing, evidenceGraph });

  return {
    schemaVersion: UNIFIED_PROFILE_SCHEMA_VERSION,
    profileId: `profile-${input.sourceFingerprint.slice(0, 20)}`,
    generatedAt,
    sourceFingerprint: input.sourceFingerprint,
    baseResume: { resumeId: input.resumeId, versionId: input.resumeVersionId, versionNumber: input.resumeVersionNumber },
    identity: {
      name: input.document.basics.name,
      email: input.document.basics.email,
      phone: input.document.basics.phone,
      headline: input.document.basics.headline ?? null,
      location: input.document.basics.location?.display ?? null,
    },
    links,
    skills,
    experiences,
    projects,
    applications: {
      total: input.applications.length,
      active: activeApplications.length,
      targetRoles: unique(input.applications.map((application) => application.role_title)).slice(0, 20),
      companies: unique(input.applications.map((application) => application.company)).slice(0, 20),
      averageMatchScore: applicationScores.length ? Math.round(applicationScores.reduce((sum, score) => sum + score, 0) / applicationScores.length) : 0,
      interviews: input.applications.filter((application) => /interview|recruiter_call|assessment/.test(appStage(application))).length,
      offers: input.applications.filter((application) => ["offer", "accepted"].includes(appStage(application))).length,
      accepted: input.applications.filter((application) => appStage(application) === "accepted").length,
      rejected: input.applications.filter((application) => appStage(application) === "rejected").length,
      recurringGaps: frequency(applicationGaps).slice(0, 12),
    },
    portfolio: {
      connected: Boolean(input.portfolio || (input.document.basics.links ?? []).some((link) => link.type === "portfolio" || link.type === "website")),
      analyzed: Boolean(input.portfolio),
      url: input.portfolio?.url ?? (input.document.basics.links ?? []).find((link) => link.type === "portfolio" || link.type === "website")?.url ?? null,
      overallScore: input.portfolio?.overallScore ?? null,
      performance: input.portfolio?.scores.find((item) => item.id === "performance")?.score ?? null,
      accessibility: input.portfolio?.scores.find((item) => item.id === "accessibility")?.score ?? null,
      seo: input.portfolio?.scores.find((item) => item.id === "seo")?.score ?? null,
      verifiedProjects: input.portfolio?.verification.verifiedProjects.filter((item) => item.sources.length > 1).length ?? 0,
    },
    evidenceGraph,
    verification: {
      verifiedSkills: skills.filter((skill) => skill.status === "verified").length,
      verifiedExperiences: experiences.filter((experience) => experience.status === "verified").length,
      verifiedProjects: projects.filter((project) => project.status === "verified").length,
      timelineIssues,
    },
    completeness,
    conflicts,
    duplicates,
    suggestions,
    sourceFreshness: {
      resume: input.document.metadata.importedAt,
      ...(input.github?.lastScannedAt ? { github: input.github.lastScannedAt } : {}),
      ...(input.linkedin?.generatedAt ? { linkedin: input.linkedin.generatedAt } : {}),
      ...(input.generatedProjects[0]?.createdAt ? { project_library: input.generatedProjects[0].createdAt } : {}),
      ...(input.applications[0]?.created_at ? { applications: input.applications[0].created_at } : {}),
      ...(input.portfolio?.generatedAt ? { portfolio: input.portfolio.generatedAt } : {}),
    },
    syncPolicy: "explicit_approval_required",
  };
}

function frequency(values: string[]): string[] {
  const counts = new Map<string, { value: string; count: number }>();
  for (const raw of values) { const value = raw.trim(); const key = value.toLowerCase(); if (!key) continue; const current = counts.get(key) ?? { value, count: 0 }; current.count += 1; counts.set(key, current); }
  return [...counts.values()].sort((left, right) => right.count - left.count || left.value.localeCompare(right.value)).map((item) => item.value);
}

function addSkills(target: Map<string, { name: string; sources: Map<ProfileSource, string[]> }>, source: ProfileSource, values: string[]): void {
  for (const value of unique(values)) {
    const key = normalize(value);
    if (!key || key.length > 80) continue;
    const current = target.get(key) ?? { name: value.trim(), sources: new Map<ProfileSource, string[]>() };
    current.sources.set(source, [...(current.sources.get(source) ?? []), value.trim()]);
    target.set(key, current);
  }
}

function buildConflicts(input: ProfileSyncInput): ProfileConflict[] {
  const conflicts: ProfileConflict[] = [];
  const resumeName = input.document.basics.name;
  const names = [
    { source: "github" as const, value: input.github?.name },
    { source: "linkedin" as const, value: input.linkedin?.profile.name },
  ];
  for (const candidate of names) {
    if (!resumeName || !candidate.value || includesLoose(resumeName, candidate.value) || includesLoose(candidate.value, resumeName)) continue;
    conflicts.push({
      id: stableKey(`identity-name-${candidate.source}`),
      field: "identity.name",
      summary: `Resume name differs from ${sourceLabel(candidate.source)}.`,
      evidence: [
        { source: "resume", label: "Resume name", value: resumeName },
        { source: candidate.source, label: `${sourceLabel(candidate.source)} name`, value: candidate.value },
      ],
      confidence: 0.92,
    });
  }
  for (const issue of input.linkedin?.comparison ?? []) {
    conflicts.push({
      id: stableKey(`linkedin-${issue.id}`),
      field: issue.kind,
      summary: issue.explanation,
      evidence: [
        { source: "resume", label: "Resume value", value: issue.resumeValue },
        ...(issue.linkedinValue ? [{ source: "linkedin" as const, label: "LinkedIn value", value: issue.linkedinValue }] : []),
      ],
      confidence: issue.severity === "high" ? 0.9 : issue.severity === "medium" ? 0.75 : 0.6,
    });
  }
  return conflicts.slice(0, 50);
}

function calculateCompleteness(
  input: ProfileSyncInput,
  links: UnifiedCareerProfile["links"],
  skills: UnifiedSkill[],
  experiences: UnifiedExperience[],
  projects: UnifiedProject[],
): UnifiedCareerProfile["completeness"] {
  const checks: [string, boolean, number][] = [
    ["name", Boolean(input.document.basics.name), 8], ["email", Boolean(input.document.basics.email), 6],
    ["phone", Boolean(input.document.basics.phone), 4], ["headline", Boolean(input.document.basics.headline), 5],
    ["location", Boolean(input.document.basics.location?.display), 4], ["professional summary", Boolean(input.document.summary?.text), 8],
    ["experience", experiences.length > 0, 12], ["education", (input.document.education?.length ?? 0) > 0, 8],
    ["skills", skills.length >= 5, 8], ["projects", projects.length > 0, 8],
    ["LinkedIn profile", links.some((link) => link.type === "linkedin"), 5], ["GitHub profile", links.some((link) => link.type === "github"), 5],
    ["portfolio", links.some((link) => ["portfolio", "website"].includes(link.type)), 4],
    ["GitHub evidence", Boolean(input.github), 6], ["LinkedIn evidence", Boolean(input.linkedin), 5],
    ["application context", input.applications.length > 0, 4],
  ];
  return {
    score: checks.reduce((sum, [, present, weight]) => sum + (present ? weight : 0), 0),
    completed: checks.filter(([, present]) => present).map(([label]) => label),
    missing: checks.filter(([, present]) => !present).map(([label]) => label),
  };
}

function buildSuggestions(input: {
  input: ProfileSyncInput;
  skills: UnifiedSkill[];
  experiences: UnifiedExperience[];
  projects: UnifiedProject[];
  conflicts: ProfileConflict[];
  duplicates: ProfileDuplicate[];
  missing: string[];
  evidenceGraph: CareerEvidenceGraph;
}): ProfileSyncSuggestion[] {
  const suggestions: ProfileSyncSuggestion[] = [];
  for (const conflict of input.conflicts.slice(0, 12)) {
    suggestions.push(suggestion(`resolve-${conflict.id}`, "unified_profile", "review", `Review conflicting ${conflict.field.replaceAll("_", " ")}`, "Conflicting public claims can reduce recruiter trust and make automated matching less reliable.", conflict.evidence, conflict.confidence, "A single user-confirmed value across future profile updates."));
  }
  for (const skill of input.skills.filter((item) =>
    item.status === "partially_verified"
    && !item.sources.includes("resume")
    && item.sources.some((source) => source === "github" || source === "project_library" || source === "portfolio")
  ).slice(0, 8)) {
    suggestions.push(suggestion(`skill-${normalize(skill.name)}`, "resume", "add", `Consider adding ${skill.name} to the Resume`, "Connected evidence contains this skill, but the current Base Resume does not.", skill.evidence, skill.confidence, "Stronger evidence coverage for relevant roles when the skill is genuinely part of your work."));
  }
  for (const claim of input.evidenceGraph.claims.filter((item) => item.kind === "skill" && item.status === "needs_evidence").slice(0, 8)) {
    suggestions.push(suggestion(`evidence-${claim.id}`, "project_library", "verify", `Build evidence for ${claim.claim}`, claim.explanation, claim.sources.filter((item) => item.status === "found").flatMap((item) => item.evidence.map((value) => ({ source: item.source, label: item.summary, value }))).slice(0, 5), Math.max(0.35, claim.confidence / 100), "A recruiter can verify this Resume skill in inspectable work."));
  }
  for (const item of input.experiences.filter((experience) => experience.status === "unverified").slice(0, 5)) {
    suggestions.push(suggestion(`experience-${item.id}`, "linkedin", "verify", `Verify ${item.role ?? "experience"} on LinkedIn`, "The Resume claim has no matching evidence in the latest imported LinkedIn profile.", item.evidence, 0.7, "More consistent role, employer, and timeline evidence."));
  }
  for (const item of input.projects.filter((project) => project.status === "unverified").slice(0, 5)) {
    suggestions.push(suggestion(`project-${item.id}`, "github", "verify", `Add verifiable evidence for ${item.name}`, "The Resume project is not matched to a GitHub or generated project record.", item.evidence, 0.72, "A recruiter can inspect the work behind the Resume claim."));
  }
  for (const duplicate of input.duplicates.slice(0, 8)) {
    suggestions.push(suggestion(`duplicate-${duplicate.id}`, "resume", "merge", `Merge duplicate ${duplicate.kind}: ${duplicate.value}`, "Duplicate profile facts create noise and can produce inconsistent scoring.", [{ source: "resume", label: `${duplicate.kind} occurrences`, value: String(duplicate.count) }], 0.98, "Cleaner canonical data and more consistent exports."));
  }
  for (const missing of input.missing.slice(0, 8)) {
    const target: ProfileSyncSuggestion["targetSource"] = missing === "LinkedIn evidence" || missing === "LinkedIn profile" ? "linkedin" : missing === "GitHub evidence" || missing === "GitHub profile" ? "github" : "resume";
    suggestions.push(suggestion(`missing-${normalize(missing)}`, target, "add", `Add ${missing}`, "This information is missing from the unified career profile.", [{ source: "resume", label: "Current state", value: `${missing} not found` }], 0.95, "Higher profile completeness and better downstream matching."));
  }
  return uniqueBy(suggestions, (item) => item.key).slice(0, 40);
}

function suggestion(key: string, targetSource: ProfileSyncSuggestion["targetSource"], operation: ProfileSyncSuggestion["operation"], whatChanged: string, why: string, evidence: ProfileEvidence[], confidence: number, expectedImprovement: string): ProfileSyncSuggestion {
  return { key: stableKey(key), targetSource, operation, whatChanged, why, evidence, confidence: clampConfidence(confidence), expectedImprovement, status: "pending" };
}

function uniqueLinks(input: ProfileSyncInput): UnifiedCareerProfile["links"] {
  const links = [
    ...(input.document.basics.links ?? []).map((link) => ({ type: link.type, url: link.url, source: "resume" as const })),
    ...(input.document.basics.linkedin ? [{ type: "linkedin", url: input.document.basics.linkedin, source: "resume" as const }] : []),
    ...(input.document.basics.github ? [{ type: "github", url: input.document.basics.github, source: "resume" as const }] : []),
    ...(input.github ? [{ type: "github", url: input.github.profileUrl, source: "github" as const }] : []),
    ...(input.linkedin?.profile.profileUrl ? [{ type: "linkedin", url: input.linkedin.profile.profileUrl, source: "linkedin" as const }] : []),
    ...(input.portfolio ? [{ type: "portfolio", url: input.portfolio.url, source: "portfolio" as const }] : []),
  ];
  return uniqueBy(links.filter((link) => /^https?:\/\//i.test(link.url) || /^[\w.-]+\.com\//i.test(link.url)), (link) => `${link.type}:${link.url.toLowerCase().replace(/\/$/, "")}`);
}

function timelineIssueCount(document: CanonicalResumeDocument, linkedin: LinkedInIntelligence | null): number {
  const invalidRanges = (document.experience ?? []).filter((experience) => {
    const start = experience.dateRange?.start?.value;
    const end = experience.dateRange?.end?.value;
    return Boolean(start && end && !experience.dateRange?.isCurrent && start > end);
  }).length;
  return invalidRanges + (linkedin?.comparison.filter((issue) => issue.kind === "date_mismatch").length ?? 0);
}

function duplicatesOf(kind: ProfileDuplicate["kind"], values: string[]): ProfileDuplicate[] {
  const counts = new Map<string, { value: string; count: number }>();
  for (const value of values.filter(Boolean)) {
    const key = normalize(value);
    const current = counts.get(key) ?? { value: value.trim(), count: 0 };
    current.count += 1;
    counts.set(key, current);
  }
  return [...counts].filter(([, value]) => value.count > 1).map(([key, value]) => ({ id: stableKey(`${kind}-${key}`), kind, value: value.value, count: value.count }));
}

function unique(values: string[]): string[] {
  return uniqueBy(values.map((value) => value.trim()).filter(Boolean), (value) => normalize(value));
}

function uniqueBy<T>(values: T[], key: (value: T) => string): T[] {
  const seen = new Set<string>();
  return values.filter((value) => { const id = key(value); if (seen.has(id)) return false; seen.add(id); return true; });
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

function includesLoose(container: string, value: string): boolean {
  const left = normalize(container);
  const right = normalize(value);
  return Boolean(left && right) && (left.includes(right) || right.includes(left));
}

function sourceLabel(source: ProfileSource): string {
  return source === "project_library" ? "Project Library" : source[0].toUpperCase() + source.slice(1);
}

function statusRank(status: VerificationStatus): number {
  return status === "verified" ? 4 : status === "partially_verified" ? 3 : status === "conflict" ? 2 : 1;
}

function clampConfidence(value: number): number {
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

function stableKey(value: string): string {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `sync_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
