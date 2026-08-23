import "server-only";
import type { CheckResult } from "./resume-checker";
import { firstNameFromText } from "./profile-personalization";
import { githubUsernameFromUrl } from "./resume-links";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { structureCanonicalResume, structureResume } from "./resume-structured";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

const API = "https://api.github.com";

export type GithubPublicRepoSummary = {
  name: string;
  url: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  updatedAt: string | null;
  pushedAt: string | null;
};

export type GithubTopLanguage = {
  name: string;
  lang: string;
  repos: number;
  pct: number;
};

export type GithubPublicScan = {
  username: string;
  profileUrl: string;
  name: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  followers: number;
  following: number;
  repoCount: number;
  topLanguages: GithubTopLanguage[];
  pinnedRepos: GithubPublicRepoSummary[];
  featuredRepos: GithubPublicRepoSummary[];
  contributionStats: {
    publicEvents: number;
    pushesLast90Days: number;
    activeReposLast90Days: number;
    totalCommitsLastYear: number;
    activeMonths: number;
    lastEventAt: string | null;
  };
  lastScannedAt: string;
  rateLimit: {
    limit: number | null;
    remaining: number | null;
    resetAt: string | null;
    authenticated: boolean;
  };
  sourceNote: string;
  personalizedSummary: string;
};

export function normalizeGithubPublicScan(value: unknown): GithubPublicScan | null {
  if (!isRecord(value)) return null;

  const username = boundedString(value.username, 39);
  const profileUrl = boundedString(value.profileUrl, 300);
  const lastScannedAt = isoTimestamp(value.lastScannedAt);
  const topLanguages = normalizedArray(value.topLanguages, 100, normalizeTopLanguage);
  const pinnedRepos = normalizedArray(value.pinnedRepos, 100, normalizeRepoSummary);
  const featuredRepos = normalizedArray(value.featuredRepos, 100, normalizeRepoSummary);
  const contributionStats = normalizeContributionStats(value.contributionStats);
  const rateLimit = normalizeRateLimit(value.rateLimit);
  const followers = nonNegativeInteger(value.followers);
  const following = nonNegativeInteger(value.following);
  const repoCount = nonNegativeInteger(value.repoCount);
  const name = nullableString(value.name, 200);
  const bio = nullableString(value.bio, 1_000);
  const company = nullableString(value.company, 300);
  const location = nullableString(value.location, 300);
  const blog = nullableString(value.blog, 500);
  const sourceNote = boundedString(value.sourceNote, 1_000, true);
  const personalizedSummary = boundedString(value.personalizedSummary, 1_000, true);

  if (
    !username
    || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(username)
    || !profileUrl
    || !isGithubProfileUrl(profileUrl, username)
    || !lastScannedAt
    || !topLanguages
    || !pinnedRepos
    || !featuredRepos
    || !contributionStats
    || !rateLimit
    || followers == null
    || following == null
    || repoCount == null
    || name === undefined
    || bio === undefined
    || company === undefined
    || location === undefined
    || blog === undefined
    || sourceNote == null
    || personalizedSummary == null
  ) return null;

  return {
    username,
    profileUrl,
    name,
    bio,
    company,
    location,
    blog,
    followers,
    following,
    repoCount,
    topLanguages,
    pinnedRepos,
    featuredRepos,
    contributionStats,
    lastScannedAt,
    rateLimit,
    sourceNote,
    personalizedSummary,
  };
}

export async function getStoredGithubPublicScan(
  userId: string,
  options: { throwOnError?: boolean } = {},
): Promise<GithubPublicScan | null> {
  const normalizedUserId = boundedString(userId, 256);
  if (!normalizedUserId) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("app_users")
    .select("github_scan")
    .eq("id", normalizedUserId)
    .maybeSingle();
  if (error) {
    if (options.throwOnError) throw error;
    if (!isMissingSchemaError(error)) {
      console.error("[github] stored public scan read failed", { code: error.code ?? "unknown" });
    }
    return null;
  }
  return normalizeGithubPublicScan(data?.github_scan);
}

function normalizeTopLanguage(value: unknown): GithubTopLanguage | null {
  if (!isRecord(value)) return null;
  const name = boundedString(value.name, 80);
  const lang = boundedString(value.lang, 80);
  const repos = nonNegativeInteger(value.repos);
  const pct = finiteNumber(value.pct, 0, 100);
  return name && lang && repos != null && pct != null ? { name, lang, repos, pct } : null;
}

function normalizeRepoSummary(value: unknown): GithubPublicRepoSummary | null {
  if (!isRecord(value)) return null;
  const name = boundedString(value.name, 200);
  const url = boundedString(value.url, 500);
  const stars = nonNegativeInteger(value.stars);
  const forks = nonNegativeInteger(value.forks);
  const description = nullableString(value.description, 1_000);
  const language = nullableString(value.language, 80);
  const updatedAt = nullableTimestamp(value.updatedAt);
  const pushedAt = nullableTimestamp(value.pushedAt);
  if (
    !name
    || !url
    || !isGithubRepositoryUrl(url)
    || stars == null
    || forks == null
    || description === undefined
    || language === undefined
    || updatedAt === undefined
    || pushedAt === undefined
  ) {
    return null;
  }
  return {
    name,
    url,
    description,
    language,
    stars,
    forks,
    updatedAt,
    pushedAt,
  };
}

function normalizeContributionStats(value: unknown): GithubPublicScan["contributionStats"] | null {
  if (!isRecord(value)) return null;
  const publicEvents = nonNegativeInteger(value.publicEvents);
  const pushesLast90Days = nonNegativeInteger(value.pushesLast90Days);
  const activeReposLast90Days = nonNegativeInteger(value.activeReposLast90Days);
  const totalCommitsLastYear = nonNegativeInteger(value.totalCommitsLastYear);
  const activeMonths = nonNegativeInteger(value.activeMonths);
  const lastEventAt = nullableTimestamp(value.lastEventAt);
  if (
    publicEvents == null
    || pushesLast90Days == null
    || activeReposLast90Days == null
    || totalCommitsLastYear == null
    || activeMonths == null
    || lastEventAt === undefined
  ) return null;
  return { publicEvents, pushesLast90Days, activeReposLast90Days, totalCommitsLastYear, activeMonths, lastEventAt };
}

function normalizeRateLimit(value: unknown): GithubPublicScan["rateLimit"] | null {
  if (!isRecord(value) || typeof value.authenticated !== "boolean") return null;
  const limit = nullableNonNegativeInteger(value.limit);
  const remaining = nullableNonNegativeInteger(value.remaining);
  const resetAt = nullableTimestamp(value.resetAt);
  if (limit === undefined || remaining === undefined || resetAt === undefined) return null;
  return { limit, remaining, resetAt, authenticated: value.authenticated };
}

function normalizedArray<T>(value: unknown, maxItems: number, normalizeItem: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const normalized = value.map(normalizeItem);
  return normalized.some((item) => item == null) ? null : normalized as T[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function boundedString(value: unknown, maxLength: number, allowEmpty = false): string | null {
  if (typeof value !== "string" || /[\u0000-\u001F\u007F]/.test(value)) return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length > maxLength || (!allowEmpty && !normalized)) return null;
  return normalized;
}

function nullableString(value: unknown, maxLength: number): string | null | undefined {
  if (value == null || value === "") return null;
  return boundedString(value, maxLength) ?? undefined;
}

function finiteNumber(value: unknown, minimum: number, maximum: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum ? value : null;
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function nullableNonNegativeInteger(value: unknown): number | null | undefined {
  return value == null ? null : nonNegativeInteger(value) ?? undefined;
}

function isoTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim() || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function nullableTimestamp(value: unknown): string | null | undefined {
  return value == null ? null : isoTimestamp(value) ?? undefined;
}

function isGithubProfileUrl(value: string, username: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ["github.com", "www.github.com"].includes(url.hostname.toLowerCase())
      && url.pathname.replace(/^\/+|\/+$/g, "").toLowerCase() === username.toLowerCase()
      && !url.username
      && !url.password
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

function isGithubRepositoryUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && ["github.com", "www.github.com"].includes(url.hostname.toLowerCase())
      && url.pathname.split("/").filter(Boolean).length >= 2
      && !url.username
      && !url.password
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

type GithubUserPayload = {
  login: string;
  html_url: string;
  name: string | null;
  bio: string | null;
  company: string | null;
  location: string | null;
  blog: string | null;
  followers: number;
  following: number;
  public_repos: number;
};

type GithubRepoPayload = {
  name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  updated_at: string | null;
  pushed_at: string | null;
  fork: boolean;
};

type GithubEventPayload = {
  type: string;
  created_at: string | null;
  repo?: { name?: string };
  payload?: {
    commits?: unknown[];
    distinct_size?: number;
    size?: number;
  };
};

export class GithubPublicScanError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
    this.name = "GithubPublicScanError";
  }
}

function githubToken(): string {
  return process.env.GITHUB_PUBLIC_TOKEN || process.env.GITHUB_TOKEN || "";
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function readRateLimit(res: Response, authenticated: boolean): GithubPublicScan["rateLimit"] {
  const readNumber = (name: string) => {
    const value = res.headers.get(name);
    if (!value) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const limit = readNumber("x-ratelimit-limit");
  const remaining = readNumber("x-ratelimit-remaining");
  const reset = readNumber("x-ratelimit-reset");
  return {
    limit,
    remaining,
    resetAt: reset === null ? null : new Date(reset * 1000).toISOString(),
    authenticated,
  };
}

async function githubGet<T>(path: string): Promise<{ data: T; rateLimit: GithubPublicScan["rateLimit"] }> {
  const token = githubToken();
  const authenticated = Boolean(token);
  const res = await fetch(`${API}${path}`, {
    headers: githubHeaders(token),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  const rateLimit = readRateLimit(res, authenticated);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const status = res.status === 404 ? 404 : res.status === 403 || res.status === 429 ? 429 : 502;
    throw new GithubPublicScanError(`GitHub public scan failed (${res.status}): ${body.slice(0, 160)}`, status);
  }
  return { data: (await res.json()) as T, rateLimit };
}

function repoSummary(repo: GithubRepoPayload): GithubPublicRepoSummary {
  return {
    name: repo.name,
    url: repo.html_url,
    description: repo.description,
    language: repo.language,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
  };
}

function summarizeLanguages(repos: GithubRepoPayload[]): GithubTopLanguage[] {
  const counts = new Map<string, number>();
  for (const repo of repos) {
    if (!repo.language) continue;
    counts.set(repo.language, (counts.get(repo.language) ?? 0) + 1);
  }
  const total = [...counts.values()].reduce((sum, count) => sum + count, 0) || 1;
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([name, count]) => ({ name, lang: name, repos: count, pct: Math.round((count / total) * 100) }));
}

function contributionStats(events: GithubEventPayload[], repos: GithubRepoPayload[]): GithubPublicScan["contributionStats"] {
  const ninetyDaysAgo = Date.now() - 90 * 86_400_000;
  const oneYearAgo = Date.now() - 365 * 86_400_000;
  const activeRepoNames = new Set(
    repos
      .filter((repo) => repo.pushed_at && Date.parse(repo.pushed_at) >= ninetyDaysAgo)
      .map((repo) => repo.name),
  );
  const recentPushEvents = events.filter(
    (event) => event.type === "PushEvent" && event.created_at && Date.parse(event.created_at) >= ninetyDaysAgo,
  );
  const lastEventAt = events
    .map((event) => event.created_at)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  const activeMonths = new Set<string>();
  for (const repo of repos) {
    if (repo.pushed_at && Date.parse(repo.pushed_at) >= oneYearAgo) activeMonths.add(repo.pushed_at.slice(0, 7));
  }
  let totalCommitsLastYear = 0;
  for (const event of events) {
    if (!event.created_at || Date.parse(event.created_at) < oneYearAgo) continue;
    activeMonths.add(event.created_at.slice(0, 7));
    if (event.type === "PushEvent") {
      totalCommitsLastYear +=
        event.payload?.commits?.length ??
        event.payload?.distinct_size ??
        event.payload?.size ??
        0;
    }
  }

  return {
    publicEvents: events.length,
    pushesLast90Days: recentPushEvents.length,
    activeReposLast90Days: activeRepoNames.size,
    totalCommitsLastYear,
    activeMonths: activeMonths.size,
    lastEventAt,
  };
}

function personalizedSummary(resumeText: string, scan: GithubPublicScan): string {
  const firstName = firstNameFromText(resumeText);
  const languageText = scan.topLanguages.slice(0, 3).map((lang) => lang.lang).join(", ");
  if (languageText) {
    return `Nice work, ${firstName} - your GitHub shows ${scan.repoCount} public repos with visible ${languageText} proof.`;
  }
  return `Nice work, ${firstName} - your GitHub profile is linked, but the resume will be stronger with more public project proof.`;
}

function mockGithubScan(username: string, resumeText: string): GithubPublicScan {
  const lastScannedAt = new Date().toISOString();
  const featuredRepos: GithubPublicRepoSummary[] = [
    {
      name: "resume-workbench",
      url: `https://github.com/${username}/resume-workbench`,
      description: "Resume analysis and editing workbench",
      language: "TypeScript",
      stars: 4,
      forks: 1,
      updatedAt: lastScannedAt,
      pushedAt: lastScannedAt,
    },
    {
      name: "application-tracker",
      url: `https://github.com/${username}/application-tracker`,
      description: "Job application tracking dashboard",
      language: "JavaScript",
      stars: 2,
      forks: 0,
      updatedAt: lastScannedAt,
      pushedAt: lastScannedAt,
    },
  ];
  const scan: GithubPublicScan = {
    username,
    profileUrl: `https://github.com/${username}`,
    name: firstNameFromText(resumeText),
    bio: "Product engineer building web applications.",
    company: null,
    location: null,
    blog: null,
    followers: 8,
    following: 5,
    repoCount: featuredRepos.length,
    topLanguages: [
      { name: "TypeScript", lang: "TypeScript", repos: 1, pct: 50 },
      { name: "JavaScript", lang: "JavaScript", repos: 1, pct: 50 },
    ],
    pinnedRepos: featuredRepos,
    featuredRepos,
    contributionStats: {
      publicEvents: 12,
      pushesLast90Days: 6,
      activeReposLast90Days: 2,
      totalCommitsLastYear: 36,
      activeMonths: 6,
      lastEventAt: lastScannedAt,
    },
    lastScannedAt,
    rateLimit: { limit: 5000, remaining: 4999, resetAt: null, authenticated: true },
    sourceNote: "Deterministic Playwright fixture for public GitHub profile analysis.",
    personalizedSummary: "",
  };
  scan.personalizedSummary = personalizedSummary(resumeText, scan);
  return scan;
}

export async function scanGithubPublicProfile(input: {
  githubUrl?: string | null;
  username?: string | null;
  resumeText?: string;
  document?: CanonicalResumeDocument;
}): Promise<GithubPublicScan | null> {
  const username = input.username ?? githubUsernameFromUrl(input.githubUrl);
  if (!username) return null;
  const resumeText = input.resumeText ?? canonicalEvidenceText(input.document);
  if (isLocalPlaywrightRuntime()) return mockGithubScan(username, resumeText);

  const [userResult, repoResult, eventsResult] = await Promise.all([
    githubGet<GithubUserPayload>(`/users/${encodeURIComponent(username)}`),
    githubGet<GithubRepoPayload[]>(`/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated&type=owner`),
    githubGet<GithubEventPayload[]>(`/users/${encodeURIComponent(username)}/events/public?per_page=100`).catch(() => null),
  ]);

  const ownRepos = repoResult.data.filter((repo) => !repo.fork);
  const rankedRepos = [...ownRepos].sort(
    (a, b) =>
      b.stargazers_count - a.stargazers_count ||
      Date.parse(b.pushed_at ?? b.updated_at ?? "0") - Date.parse(a.pushed_at ?? a.updated_at ?? "0"),
  );
  const featuredRepos = rankedRepos.slice(0, 6).map(repoSummary);
  const scan: GithubPublicScan = {
    username: userResult.data.login,
    profileUrl: userResult.data.html_url,
    name: userResult.data.name,
    bio: userResult.data.bio,
    company: userResult.data.company,
    location: userResult.data.location,
    blog: userResult.data.blog,
    followers: userResult.data.followers,
    following: userResult.data.following,
    repoCount: userResult.data.public_repos,
    topLanguages: summarizeLanguages(ownRepos),
    pinnedRepos: featuredRepos,
    featuredRepos,
    contributionStats: contributionStats(eventsResult?.data ?? [], ownRepos),
    lastScannedAt: new Date().toISOString(),
    rateLimit: userResult.rateLimit,
    sourceNote: "GitHub REST reads public profile, repositories, and recent public events. It does not expose profile-pinned repositories directly, so Talent Launch ranks public repositories by stars and recent activity.",
    personalizedSummary: "",
  };
  scan.personalizedSummary = personalizedSummary(resumeText, scan);
  return scan;
}

const LANGUAGE_ALIASES: { label: string; patterns: RegExp[]; githubLanguages: string[] }[] = [
  { label: "JavaScript", patterns: [/\bjavascript\b/i, /\bjs\b/i], githubLanguages: ["JavaScript"] },
  { label: "TypeScript", patterns: [/\btypescript\b/i, /\bts\b/i], githubLanguages: ["TypeScript"] },
  { label: "Python", patterns: [/\bpython\b/i], githubLanguages: ["Python", "Jupyter Notebook"] },
  { label: "Java", patterns: [/\bjava\b/i], githubLanguages: ["Java"] },
  { label: "Go", patterns: [/\bgolang\b/i, /\bgo\b/i], githubLanguages: ["Go"] },
  { label: "Rust", patterns: [/\brust\b/i], githubLanguages: ["Rust"] },
  { label: "C++", patterns: [/\bc\+\+\b/i], githubLanguages: ["C++"] },
  { label: "C#", patterns: [/\bc#\b/i], githubLanguages: ["C#"] },
  { label: "PHP", patterns: [/\bphp\b/i], githubLanguages: ["PHP"] },
  { label: "Ruby", patterns: [/\bruby\b/i], githubLanguages: ["Ruby"] },
  { label: "Swift", patterns: [/\bswift\b/i], githubLanguages: ["Swift"] },
  { label: "Kotlin", patterns: [/\bkotlin\b/i], githubLanguages: ["Kotlin"] },
  { label: "Dart", patterns: [/\bdart\b/i, /\bflutter\b/i], githubLanguages: ["Dart"] },
  { label: "HTML/CSS", patterns: [/\bhtml\b/i, /\bcss\b/i, /\btailwind\b/i], githubLanguages: ["HTML", "CSS"] },
];

type ResumeEvidence = string | CanonicalResumeDocument;

function canonicalEvidenceText(document?: CanonicalResumeDocument): string {
  if (!document) return "";
  return [
    document.basics.name,
    document.basics.headline,
    ...(document.skills ?? []).map((skill) => skill.displayName),
    ...(document.experience ?? []).flatMap((entry) => [entry.role, entry.organization, entry.summary, ...entry.bullets.map((bullet) => bullet.text)]),
    ...(document.projects ?? []).flatMap((project) => [project.name, project.description, ...project.technologies, ...project.bullets.map((bullet) => bullet.text)]),
  ].filter(Boolean).join("\n");
}

function evidenceText(resume: ResumeEvidence): string {
  return typeof resume === "string" ? resume : canonicalEvidenceText(resume);
}

function claimedCodeLanguages(resume: ResumeEvidence): string[] {
  const structured = typeof resume === "string" ? structureResume(resume) : structureCanonicalResume(resume);
  const skillText = `${structured.skills.join(", ")} ${structured.projectsText} ${structured.experience.map((entry) => entry.bullets.join(" ")).join(" ")}`;
  return LANGUAGE_ALIASES.filter((entry) => entry.patterns.some((pattern) => pattern.test(skillText))).map((entry) => entry.label);
}

function githubLanguageSet(scan: GithubPublicScan): Set<string> {
  return new Set(scan.topLanguages.map((lang) => lang.lang.toLowerCase()));
}

const EXTRA_STACK_TERMS: { label: string; patterns: RegExp[]; githubLanguages?: string[] }[] = [
  { label: "React", patterns: [/\breact(?:\.js)?\b/i, /\bnext(?:\.js)?\b/i], githubLanguages: ["JavaScript", "TypeScript"] },
  { label: "Node.js", patterns: [/\bnode(?:\.js)?\b/i, /\bexpress(?:\.js)?\b/i], githubLanguages: ["JavaScript", "TypeScript"] },
  { label: "SQL", patterns: [/\bsql\b/i, /\bpostgres(?:ql)?\b/i, /\bmysql\b/i] },
  { label: "MongoDB", patterns: [/\bmongodb\b/i] },
  { label: "Docker", patterns: [/\bdocker\b/i] },
  { label: "AWS", patterns: [/\baws\b/i, /\bamazon web services\b/i] },
  { label: "LLM", patterns: [/\bllm\b/i, /\bgenai\b/i, /\brag\b/i, /\blangchain\b/i] },
  { label: "FastAPI", patterns: [/\bfastapi\b/i], githubLanguages: ["Python"] },
];

function detectStackTerms(text: string): { label: string; githubLanguages?: string[] }[] {
  const combined = [...LANGUAGE_ALIASES, ...EXTRA_STACK_TERMS];
  const seen = new Set<string>();
  const found: { label: string; githubLanguages?: string[] }[] = [];
  for (const entry of combined) {
    if (seen.has(entry.label)) continue;
    if (entry.patterns.some((pattern) => pattern.test(text))) {
      seen.add(entry.label);
      found.push({ label: entry.label, githubLanguages: entry.githubLanguages });
    }
  }
  return found;
}

export function computeGithubJdMatchScore(
  resume: ResumeEvidence,
  scan: GithubPublicScan | null,
  jobDescription?: string | null,
): number | null {
  const jd = (jobDescription ?? "").replace(/\s+/g, " ").trim();
  if (jd.length < 20) return null;
  const jdTerms = detectStackTerms(jd);
  if (jdTerms.length === 0) return null;
  const resumeTerms = new Set(detectStackTerms(evidenceText(resume)).map((term) => term.label.toLowerCase()));
  const githubLangs = scan ? githubLanguageSet(scan) : new Set<string>();
  const matched = jdTerms.filter((term) => {
    if (resumeTerms.has(term.label.toLowerCase())) return true;
    return term.githubLanguages?.some((lang) => githubLangs.has(lang.toLowerCase())) ?? false;
  });
  return Math.round((matched.length / jdTerms.length) * 100);
}

function buildGithubJdCheck(resume: ResumeEvidence, scan: GithubPublicScan | null, jobDescription?: string | null): CheckResult | null {
  const score = computeGithubJdMatchScore(resume, scan, jobDescription);
  if (score == null) return null;
  const jdTerms = detectStackTerms(jobDescription ?? "");
  const resumeTerms = new Set(detectStackTerms(evidenceText(resume)).map((term) => term.label.toLowerCase()));
  const githubLangs = scan ? githubLanguageSet(scan) : new Set<string>();
  const present = jdTerms.filter(
    (term) => resumeTerms.has(term.label.toLowerCase()) || (term.githubLanguages?.some((lang) => githubLangs.has(lang.toLowerCase())) ?? false),
  );
  const missing = jdTerms.filter((term) => !present.includes(term));
  return {
    id: "github_jd_stack_alignment",
    category: "github_compat",
    title: "JD Stack Alignment",
    status: score >= 70 ? "pass" : score >= 40 ? "warning" : "fail",
    engine: "rule",
    findingCount: score >= 70 ? 0 : missing.length,
    summary: `${score}% of detected job-description stack signals appear in the resume or public GitHub scan.`,
    detail: "When a job description is provided, Talent Launch checks whether the role's technical signals are backed by resume text or public GitHub proof.",
    evidence: [
      { text: present.map((term) => term.label).join(", ") || "No matched stack signals", note: "matched" },
      { text: missing.map((term) => term.label).join(", ") || "No missing stack signals", note: "missing" },
    ],
    fix:
      missing.length > 0
        ? `Add honest project or bullet evidence for: ${missing.slice(0, 5).map((term) => term.label).join(", ")}.`
        : undefined,
    faqs: [
      { q: "Does this replace job matching?", a: "No. It is a quick role-fit signal inside the resume check; the full optimizer still handles deeper tailoring." },
      { q: "Why include GitHub?", a: "Public GitHub languages can validate stack claims even when the resume wording is thin." },
    ],
    weight: 3,
  };
}

export function buildGithubEnrichmentChecks(resume: ResumeEvidence, scan: GithubPublicScan | null, jobDescription?: string | null): CheckResult[] {
  if (!scan) {
    const jdCheck = buildGithubJdCheck(resume, null, jobDescription);
    return jdCheck ? [jdCheck] : [];
  }

  const claimed = claimedCodeLanguages(resume);
  const githubLangs = githubLanguageSet(scan);
  const aligned = claimed.filter((label) => {
    const alias = LANGUAGE_ALIASES.find((entry) => entry.label === label);
    return alias?.githubLanguages.some((lang) => githubLangs.has(lang.toLowerCase())) ?? false;
  });
  const languageStatus = claimed.length === 0 ? "info" : aligned.length > 0 ? "pass" : scan.repoCount > 0 ? "warning" : "info";
  const active = scan.contributionStats.pushesLast90Days > 0 || scan.contributionStats.activeReposLast90Days > 0;

  const checks: CheckResult[] = [
    {
      id: "github_profile_scan",
      category: "github_compat",
      title: "GitHub Profile Scan",
      status: scan.repoCount > 0 ? "pass" : "warning",
      engine: "rule",
      summary: `${scan.username} has ${scan.repoCount} public repo${scan.repoCount === 1 ? "" : "s"} visible to recruiters.`,
      detail: "Recruiters often open GitHub after the resume. Public repos, bio, and recent project activity help validate technical claims without OAuth.",
      evidence: [
        { text: scan.profileUrl, note: "public GitHub profile" },
        ...(scan.bio ? [{ text: scan.bio, note: "bio" }] : []),
      ],
      fix: scan.repoCount > 0 ? undefined : "Add at least 2-3 public projects that prove the core skills listed on your resume.",
      faqs: [
        { q: "Did this need GitHub OAuth?", a: "No. This scan reads public GitHub profile data only." },
        { q: "Does it change anything on GitHub?", a: "No. It stores the scan result in Talent Launch so your resume report can use it." },
      ],
      weight: 2,
    },
    {
      id: "github_language_alignment",
      category: "github_compat",
      title: "GitHub Skill Proof",
      status: languageStatus,
      engine: "rule",
      summary:
        claimed.length === 0
          ? "No major programming-language claims were detected for GitHub comparison."
          : aligned.length > 0
            ? `${aligned.join(", ")} show up in both resume claims and GitHub language signals.`
            : "The main resume language claims do not show clearly in public GitHub language signals yet.",
      detail: "A mismatch is not fatal, but it tells you which claimed skills need stronger public project evidence.",
      evidence: [
        { text: claimed.join(", ") || "No detected language claims", note: "resume claims" },
        { text: scan.topLanguages.map((lang) => `${lang.lang} (${lang.pct}%)`).join(", ") || "No GitHub languages found", note: "GitHub top languages" },
      ],
      fix:
        languageStatus === "warning"
          ? "Pin or publish a project that demonstrates the strongest language/framework claims from your target role."
          : undefined,
      faqs: [
        { q: "Can GitHub language stats be incomplete?", a: "Yes. They are a signal, not a verdict; READMEs and project descriptions still matter." },
        { q: "What should I improve first?", a: "Make the target-role stack visible in one strong public project with a clear README." },
      ],
      weight: 2,
    },
    {
      id: "github_activity_signal",
      category: "github_compat",
      title: "GitHub Activity Signal",
      status: active ? "pass" : scan.repoCount > 0 ? "warning" : "info",
      engine: "rule",
      summary: active
        ? `${scan.contributionStats.activeReposLast90Days} repo${scan.contributionStats.activeReposLast90Days === 1 ? "" : "s"} show activity in the last 90 days.`
        : "No recent public GitHub activity was found in the last 90 days.",
      detail: "Recent activity helps recruiters see that your technical work is current, especially for early-career roles.",
      evidence: scan.featuredRepos.slice(0, 3).map((repo) => ({
        text: `${repo.name}${repo.language ? ` - ${repo.language}` : ""}`,
        note: repo.pushedAt ? `pushed ${repo.pushedAt.slice(0, 10)}` : "public repo",
      })),
      fix: active ? undefined : "Refresh one or two public projects: update the README, add screenshots, and push a small meaningful improvement.",
      faqs: [
        { q: "Does every repo need activity?", a: "No. One or two fresh, polished repos are better than many noisy repos." },
        { q: "What counts as activity?", a: "Public pushes and recently updated repositories visible through GitHub's public API." },
      ],
      weight: 2,
    },
  ];
  const jdCheck = buildGithubJdCheck(resume, scan, jobDescription);
  return jdCheck ? [...checks, jdCheck] : checks;
}
