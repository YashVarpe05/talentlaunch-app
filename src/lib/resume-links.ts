import { parseResume } from "./resume-parse";

export type ResumeProfileLinks = {
  linkedin: { url: string } | null;
  github: { username: string; url: string } | null;
};

const GITHUB_RESERVED_PATHS = new Set([
  "about",
  "apps",
  "blog",
  "collections",
  "contact",
  "customer-stories",
  "enterprise",
  "events",
  "explore",
  "features",
  "github",
  "issues",
  "login",
  "marketplace",
  "new",
  "notifications",
  "orgs",
  "pricing",
  "pulls",
  "search",
  "settings",
  "sponsors",
  "topics",
]);

function stripUrlNoise(value: string): string {
  return value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[),.;\]]+$/g, "");
}

export function normalizeLinkedInUrl(value?: string | null): string | null {
  if (!value) return null;
  const match = /^linkedin\.com\/in\/([a-z0-9_%.-]+)/i.exec(stripUrlNoise(value));
  if (!match) return null;
  return `linkedin.com/in/${match[1]}`;
}

export function githubUsernameFromUrl(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = stripUrlNoise(value).replace(/\/+$/g, "");
  const match = /^github\.com\/([A-Za-z0-9-]{1,39})(?:\/|$)/.exec(cleaned);
  if (!match) return null;
  const username = match[1];
  if (GITHUB_RESERVED_PATHS.has(username.toLowerCase())) return null;
  if (username.startsWith("-") || username.endsWith("-") || username.includes("--")) return null;
  return username;
}

export function normalizeGithubUrl(value?: string | null): string | null {
  const username = githubUsernameFromUrl(value);
  return username ? `github.com/${username}` : null;
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function createGithubProfileLink(value?: string | null, usernameFallback?: string | null): ResumeProfileLinks["github"] {
  const normalizedUrl = normalizeGithubUrl(value ?? null);
  const username = githubUsernameFromUrl(normalizedUrl) ?? githubUsernameFromUrl(`github.com/${usernameFallback ?? ""}`);
  if (!username) return null;
  return { username, url: normalizedUrl ?? `github.com/${username}` };
}

export function createLinkedInProfileLink(value?: string | null): ResumeProfileLinks["linkedin"] {
  const url = normalizeLinkedInUrl(value);
  return url ? { url } : null;
}

export function normalizeResumeProfileLinks(value: unknown): ResumeProfileLinks {
  const obj = objectValue(value);
  if (!obj) return { linkedin: null, github: null };

  const rawLinkedIn = obj.linkedin;
  const linkedInObj = objectValue(rawLinkedIn);
  const linkedin = createLinkedInProfileLink(stringValue(rawLinkedIn) ?? stringValue(linkedInObj?.url));

  const rawGithub = obj.github;
  const githubObj = objectValue(rawGithub);
  const github = createGithubProfileLink(
    stringValue(rawGithub) ?? stringValue(githubObj?.url),
    stringValue(githubObj?.username) ?? stringValue(obj.githubUsername),
  );

  return { linkedin, github };
}

export function extractResumeProfileLinks(resumeText: string): ResumeProfileLinks {
  const parsed = parseResume(resumeText);
  return {
    linkedin: createLinkedInProfileLink(parsed.contact.linkedin),
    github: createGithubProfileLink(parsed.contact.github),
  };
}
