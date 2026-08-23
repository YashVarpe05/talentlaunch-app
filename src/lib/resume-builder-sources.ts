import "server-only";

import type { AppUser } from "./users";
import { listApplications } from "./applications";
import { isInspectableCareerProjectArtifact, normalizeCareerArtifactUrl } from "./career-skill-evidence";
import { normalizeGithubPublicScan, scanGithubPublicProfile, type GithubPublicScan } from "./github-public-scan";
import { getLatestLinkedInAnalysis } from "./linkedin-repository";
import {
  EMPTY_RESUME_ONBOARDING,
  detectedResumeFieldCount,
  type ResumeBuilderSourceContext,
  type ResumeBuilderSourceRecommendation,
  type ResumeOnboardingAnswers,
} from "./resume-builder-onboarding";
import { githubUsernameFromUrl } from "./resume-links";
import { getSupabaseAdmin } from "./supabase/admin";

type ProfileRow = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  city?: unknown;
  state?: unknown;
  country?: unknown;
  bio?: unknown;
  current_role?: unknown;
  company?: unknown;
  college?: unknown;
  degree?: unknown;
  graduation_year?: unknown;
  skills?: unknown;
  career_interests?: unknown;
  linkedin_url?: unknown;
  github_url?: unknown;
  github_username?: unknown;
  social_links?: unknown;
  github_scan?: unknown;
  github_scanned_at?: unknown;
  linkedin_scanned_at?: unknown;
  updated_at?: unknown;
};

type ProjectRow = {
  repo_name?: unknown;
  repo_url?: unknown;
  category?: unknown;
  skills?: unknown;
  mock?: unknown;
  commit_sha?: unknown;
  created_at?: unknown;
};

export class ResumeBuilderSourceError extends Error {
  constructor(
    public code: "GITHUB_REQUIRED" | "GITHUB_SCAN_FAILED" | "DEPENDENCY_UNAVAILABLE",
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ResumeBuilderSourceError";
  }
}

export async function getResumeBuilderSourceContext(
  userId: string,
  fallbackUser?: Pick<AppUser, "name" | "email"> | null,
): Promise<ResumeBuilderSourceContext> {
  const supabase = getSupabaseAdmin();
  const [profileResult, linkedIn, applications, projectsResult] = await Promise.all([
    supabase
      ? supabase.from("app_users").select("name, email, phone, city, state, country, bio, current_role, company, college, degree, graduation_year, skills, career_interests, linkedin_url, github_url, github_username, social_links, github_scan, github_scanned_at, linkedin_scanned_at, updated_at").eq("id", userId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    getLatestLinkedInAnalysis(userId).catch(() => null),
    listApplications(userId).catch(() => []),
    supabase
      ? supabase.from("generated_projects").select("repo_name, repo_url, category, skills, mock, commit_sha, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profileResult.error) {
    console.error("[resume-builder] profile source read failed", { code: profileResult.error.code ?? "unknown" });
  }
  if (projectsResult.error) {
    console.error("[resume-builder] project source read failed", { code: projectsResult.error.code ?? "unknown" });
  }

  const profile = (profileResult.data ?? {}) as ProfileRow;
  const projects = (projectsResult.data ?? []) as ProjectRow[];
  const inspectableProjects = projects.filter((project) => isInspectableCareerProjectArtifact({
    mock: project.mock === true,
    url: text(project.repo_url) || null,
  }));
  const github = normalizeGithubPublicScan(profile.github_scan);
  const linkedinProfile = linkedIn?.intelligence.profile ?? null;
  const social = record(profile.social_links);
  const linkedInUrl = text(profile.linkedin_url) || text(social.linkedin) || linkedinProfile?.profileUrl || "";
  const githubUrl = text(profile.github_url) || text(social.github) || github?.profileUrl || "";
  const portfolioUrl = text(social.portfolio) || text(social.website) || text(social.personalWebsite) || "";
  const applicationRoles = unique(applications.map((item) => item.role_title));
  const interests = stringList(profile.career_interests);
  const targetRole = text(profile.current_role) || interests[0] || applicationRoles[0] || "";
  const githubSkills = github?.topLanguages.flatMap((item) => [item.name, item.lang]) ?? [];
  const skills = unique([
    ...stringList(profile.skills),
    ...(linkedinProfile?.skills ?? []),
    ...githubSkills,
  ]).slice(0, 30);
  const projectEvidence = uniqueProjectArtifacts([
    ...inspectableProjects.map((project) => ({
      url: text(project.repo_url),
      content: formatGeneratedProject(project),
    })),
    ...(github?.featuredRepos ?? []).slice(0, 5).map((project) => ({
      url: project.url,
      content: compact([
        [project.name, project.language, project.url].filter(Boolean).join(" | "),
        project.description ? `- ${project.description}` : "",
      ].filter(Boolean).join("\n"), 1200),
    })),
  ]);
  const location = unique([text(profile.city), text(profile.state), text(profile.country)]).join(", ");
  const education = compact(
    [
      [text(profile.degree), text(profile.college), text(profile.graduation_year)].filter(Boolean).join(" | "),
      ...sectionEvidence(linkedinProfile?.sections.education?.evidence, 5),
    ].filter(Boolean).join("\n"),
    6000,
  );
  const experience = compact(
    [
      text(profile.current_role) ? [text(profile.current_role), text(profile.company)].filter(Boolean).join(" | ") : "",
      ...sectionEvidence(linkedinProfile?.sections.experience?.evidence, 8),
    ].filter(Boolean).join("\n"),
    10000,
  );

  const detectedAnswers: ResumeOnboardingAnswers = {
    ...EMPTY_RESUME_ONBOARDING,
    fullName: text(profile.name) || linkedinProfile?.name || github?.name || fallbackUser?.name || "",
    email: text(profile.email) || fallbackUser?.email || "",
    phone: text(profile.phone),
    location: location || github?.location || "",
    linkedin: linkedInUrl,
    github: githubUrl,
    portfolio: portfolioUrl,
    targetRole,
    summary: text(profile.bio) || linkedinProfile?.about || github?.bio || "",
    skills: skills.join(", "),
    experience,
    projects: compact([...projectEvidence.map((item) => item.content), ...sectionEvidence(linkedinProfile?.sections.projects?.evidence, 5)].join("\n\n"), 12000),
    education,
  };

  const profileEvidence = [detectedAnswers.fullName, detectedAnswers.email, detectedAnswers.phone, detectedAnswers.location, detectedAnswers.summary, detectedAnswers.targetRole, detectedAnswers.education].filter(Boolean).length;
  const recommendations = buildRecommendations({ detectedAnswers, github, githubUrl, linkedIn, linkedInUrl, profileName: text(profile.name) || fallbackUser?.name || "", linkedInName: linkedinProfile?.name || "", projectCount: projectEvidence.length, applicationCount: applications.length });
  return {
    generatedAt: new Date().toISOString(),
    detectedAnswers,
    coverage: Math.round(detectedResumeFieldCount(detectedAnswers) / Object.keys(EMPTY_RESUME_ONBOARDING).length * 100),
    recommendations,
    sources: [
      { id: "profile", label: "Talent Launch profile", status: profileEvidence >= 3 ? "ready" : profileEvidence ? "connected" : "missing", detail: profileEvidence ? `${profileEvidence} profile fields found` : "Add your basic and professional details", evidenceCount: profileEvidence, updatedAt: text(profile.updated_at) || null, href: "/dashboard/settings" },
      { id: "linkedin", label: "LinkedIn", status: linkedIn ? "ready" : linkedInUrl ? "connected" : "missing", detail: linkedIn ? `${linkedinProfile?.skills.length ?? 0} skills and profile sections imported` : linkedInUrl ? "URL saved; profile evidence not imported" : "No LinkedIn evidence yet", evidenceCount: linkedIn ? (linkedinProfile?.skills.length ?? 0) + Object.values(linkedinProfile?.sections ?? {}).filter((section) => section.present).length : 0, updatedAt: linkedIn?.analyzedAt ?? (text(profile.linkedin_scanned_at) || null), href: "/dashboard/linkedin" },
      { id: "github", label: "GitHub", status: github ? "ready" : githubUrl ? "connected" : "missing", detail: github ? `${github.repoCount} repositories and ${github.topLanguages.length} languages found` : githubUrl ? "Profile saved; run the public evidence scan" : "No GitHub profile yet", evidenceCount: github ? github.repoCount + github.topLanguages.length : 0, updatedAt: github?.lastScannedAt ?? (text(profile.github_scanned_at) || null), href: "/dashboard/github" },
      { id: "projects", label: "Project evidence", status: projectEvidence.length ? "ready" : "missing", detail: projectEvidence.length ? `${projectEvidence.length} unique projects available` : "No reusable project evidence found", evidenceCount: projectEvidence.length, updatedAt: text(inspectableProjects[0]?.created_at) || github?.lastScannedAt || null, href: "/dashboard/github" },
      { id: "applications", label: "Application context", status: applications.length ? "ready" : "missing", detail: applications.length ? `${applications.length} applications and ${applicationRoles.length} target roles found` : "No target-role history yet", evidenceCount: applications.length, updatedAt: applications[0]?.updated_at ?? null, href: "/dashboard/applications" },
    ],
  };
}

export async function refreshResumeBuilderGithubSource(
  userId: string,
  fallbackUser?: Pick<AppUser, "name" | "email"> | null,
  usernameOverride?: string | null,
): Promise<ResumeBuilderSourceContext> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new ResumeBuilderSourceError("DEPENDENCY_UNAVAILABLE", "GitHub source refresh requires the configured database.", 503);
  const { data, error } = await supabase.from("app_users").select("github_username, github_url").eq("id", userId).maybeSingle();
  if (error) throw new ResumeBuilderSourceError("DEPENDENCY_UNAVAILABLE", "The saved GitHub profile could not be read.", 503);
  const username = text(usernameOverride) || text(data?.github_username) || githubUsernameFromUrl(text(data?.github_url));
  if (!username) throw new ResumeBuilderSourceError("GITHUB_REQUIRED", "Add a GitHub profile before refreshing public evidence.", 400);
  try {
    const scan = await scanGithubPublicProfile({ username, resumeText: fallbackUser?.name || username });
    if (!scan) throw new Error("GitHub returned no public profile data.");
    const now = new Date().toISOString();
    const updated = await supabase.from("app_users").update({ github_url: scan.profileUrl, github_username: scan.username, github_scan: scan, github_scanned_at: now, updated_at: now }).eq("id", userId);
    if (updated.error) throw updated.error;
    return getResumeBuilderSourceContext(userId, fallbackUser);
  } catch (error) {
    console.error("[resume-builder] GitHub source refresh failed", { message: error instanceof Error ? error.message : "unknown" });
    throw new ResumeBuilderSourceError("GITHUB_SCAN_FAILED", "GitHub public evidence could not be refreshed right now.", 502);
  }
}

function buildRecommendations(input: { detectedAnswers: ResumeOnboardingAnswers; github: GithubPublicScan | null; githubUrl: string; linkedIn: Awaited<ReturnType<typeof getLatestLinkedInAnalysis>>; linkedInUrl: string; profileName: string; linkedInName: string; projectCount: number; applicationCount: number }): ResumeBuilderSourceRecommendation[] {
  const items: ResumeBuilderSourceRecommendation[] = [];
  if (input.profileName && input.linkedInName && !sameLoose(input.profileName, input.linkedInName)) items.push({ id: "identity-review", title: "Confirm the name used on your resume", detail: `Talent Launch profile: ${input.profileName}. LinkedIn import: ${input.linkedInName}. Choose the professional identity recruiters should see.`, href: null });
  if (!input.detectedAnswers.targetRole) items.push({ id: "target-role", title: "Choose a target role", detail: "The builder needs a role to prioritize relevant evidence and keywords.", href: "/dashboard/applications" });
  if (!input.detectedAnswers.summary) items.push({ id: "summary", title: "Add your professional direction", detail: "Describe the work you do, the evidence you have, and the roles you want.", href: null });
  if (!input.linkedIn) items.push({ id: "linkedin-evidence", title: input.linkedInUrl ? "Import LinkedIn evidence" : "Connect LinkedIn evidence", detail: "Use your LinkedIn PDF, data export, or manual profile text. Talent Launch does not scrape profile pages.", href: "/dashboard/linkedin" });
  if (!input.github) items.push({ id: "github-evidence", title: input.githubUrl ? "Scan public GitHub evidence" : "Add your GitHub profile", detail: "Repository languages and recent public work can support technical claims.", href: "/dashboard/github" });
  if (!input.projectCount) items.push({ id: "projects", title: "Add one inspectable project", detail: "A project should show the problem, your contribution, technology, result, and a public link.", href: "/dashboard/github" });
  if (!input.detectedAnswers.experience) items.push({ id: "experience", title: "Add experience evidence", detail: "Internships, freelance work, research, leadership, and open source all count.", href: null });
  if (!input.applicationCount) items.push({ id: "application", title: "Add an application or target job", detail: "Job context helps the builder choose the most relevant skills and achievements.", href: "/dashboard/applications" });
  return items.slice(0, 7);
}

function formatGeneratedProject(project: ProjectRow): string {
  const name = text(project.repo_name);
  if (!name) return "";
  return compact([name, stringList(project.skills).join(", "), text(project.repo_url) || text(project.category)].filter(Boolean).join(" | "), 1200);
}

function uniqueProjectArtifacts(
  values: Array<{ url: string; content: string }>,
): Array<{ url: string; content: string }> {
  const artifacts = new Map<string, { url: string; content: string }>();
  for (const value of values) {
    const normalized = normalizeCareerArtifactUrl(value.url);
    if (normalized && value.content && !artifacts.has(normalized.identity)) {
      artifacts.set(normalized.identity, { url: normalized.url, content: value.content });
    }
  }
  return [...artifacts.values()];
}

function sectionEvidence(value: string[] | undefined, limit: number): string[] {
  return (value ?? []).map((item) => compact(item, 1200)).filter(Boolean).slice(0, limit);
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? unique(value.map(text)) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).replace(/\s+/g, " ").trim() : "";
}

function compact(value: string, max: number): string {
  return value.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.map((item) => item.trim()).filter((item) => { const key = item.toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

function sameLoose(left: string, right: string): boolean {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const first = normalize(left);
  const second = normalize(right);
  return first === second || first.includes(second) || second.includes(first);
}
