import "server-only";
import crypto from "crypto";
import { getIntegrationRuntimeConfig } from "./admin-config";
import type { GithubRepositoryInspection } from "./github-project-verification-contract";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

// ─────────────────────────────────────────────────────────────────────
// GitHub integration (Phase 5) — classic OAuth App, `public_repo` scope.
// MVP choice: non-expiring user token, simplest vault. Production upgrade
// path: GitHub App (fine-grained perms, expiring tokens, 15k req/hr).
// Dry-run mode: when not fully configured, pushes are simulated so the
// whole flow is testable with zero keys (same pattern as payments).
// ─────────────────────────────────────────────────────────────────────

const API = "https://api.github.com";

// TOKEN_ENCRYPTION_KEY is required too — without it the OAuth callback can't
// persist the token (encryptToken throws), so treat the integration as
// unconfigured rather than letting users authorize into a guaranteed failure.
async function getGithubRuntimeConfig(): Promise<{
  clientId: string;
  clientSecret: string;
  appUrl: string;
  configured: boolean;
}> {
  const config = await getIntegrationRuntimeConfig("github");
  const clientId = config.client_id || "";
  const clientSecret = config.client_secret || "";
  const appUrl = config.app_url || "";
  return {
    clientId,
    clientSecret,
    appUrl,
    configured: Boolean(clientId && clientSecret && process.env.TOKEN_ENCRYPTION_KEY),
  };
}

export async function isGithubConfigured(): Promise<boolean> {
  return (await getGithubRuntimeConfig()).configured;
}

export function isGithubDevModeAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
}

/** Canonical callback URL — must exactly match the URL registered on the
 *  GitHub OAuth App. Resolution order:
 *   1. APP_URL (explicit override for custom domains)
 *   2. VERCEL_PROJECT_PRODUCTION_URL (auto on Vercel — pins EVERY deployment,
 *      including preview URLs, to the one production callback so only a single
 *      URL needs registering on GitHub)
 *   3. the request origin (local dev → http://localhost:3000)
 */
export async function callbackUrl(reqUrl: string): Promise<string> {
  const config = await getGithubRuntimeConfig();
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.NODE_ENV === "production" && !config.appUrl && !vercelProd) {
    throw new Error("APP_URL is required for GitHub OAuth in production.");
  }
  const base = config.appUrl || (vercelProd ? `https://${vercelProd}` : new URL(reqUrl).origin);
  const parsed = new URL(base);
  const localDevelopment = process.env.NODE_ENV !== "production"
    && parsed.protocol === "http:"
    && ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !localDevelopment) throw new Error("GitHub OAuth APP_URL must use HTTPS.");
  if (parsed.username || parsed.password) throw new Error("GitHub OAuth APP_URL cannot contain credentials.");
  return new URL("/api/github/callback", parsed.origin).toString();
}

/** Error with the GitHub HTTP status attached so callers can branch
 *  (401 = revoked auth, 403/429 = rate limit, 5xx = transient). */
export class GhError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "GhError";
  }
}

// ── OAuth ────────────────────────────────────────────────────────────
export function makeState(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function makePkceVerifier(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return crypto.createHash("sha256").update(verifier).digest("base64url");
}

export async function authorizeUrl(state: string, redirectUri: string, codeChallenge?: string): Promise<string> {
  const config = await getGithubRuntimeConfig();
  const p = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    scope: "public_repo",
    state,
    ...(codeChallenge ? { code_challenge: codeChallenge, code_challenge_method: "S256" } : {}),
  });
  return `https://github.com/login/oauth/authorize?${p.toString()}`;
}

export async function exchangeCode(code: string, redirectUri: string, codeVerifier?: string): Promise<string> {
  const config = await getGithubRuntimeConfig();
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
      ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({})) as { access_token?: string; error_description?: string };
  if (!res.ok) throw new Error("GitHub token exchange failed.");
  if (!data.access_token) throw new Error(data.error_description ?? "Token exchange failed.");
  return data.access_token;
}

// ── API wrapper ──────────────────────────────────────────────────────
function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function gh<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { ...headers(token), ...(init?.headers ?? {}) },
    cache: "no-store",
    redirect: "error",
    signal: init?.signal ?? AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new GhError(
      `GitHub ${init?.method ?? "GET"} ${path} → ${res.status}: ${body.slice(0, 200)}`,
      res.status,
    );
  }
  return (await res.json()) as T;
}

export type GhRepo = {
  name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  pushed_at: string;
  fork: boolean;
};

/** Ensure the special USERNAME/USERNAME profile repo exists (creating it with
 *  an initial commit if missing) and return its ref for a README push. */
export async function ensureProfileRepo(
  token: string,
  username: string,
): Promise<{ name: string; default_branch: string; html_url: string; owner: { login: string } }> {
  try {
    return await gh(token, `/repos/${username}/${username}`);
  } catch (e) {
    if (e instanceof GhError && e.status === 404) {
      return createRepo(token, username, "");
    }
    throw e;
  }
}

export async function getUser(token: string): Promise<{ login: string; html_url: string }> {
  return gh(token, "/user");
}

export async function listRepos(token: string): Promise<GhRepo[]> {
  return gh(token, "/user/repos?per_page=100&sort=pushed&type=owner");
}

/** true = has README, false = confirmed missing (404). Other errors throw —
 *  a rate limit must not be counted as "no README" and deflate the score. */
async function repoHasReadme(token: string, owner: string, repo: string): Promise<boolean> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/readme`, {
    headers: headers(token),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return true;
  if (res.status === 404) return false;
  throw new GhError(`GitHub GET /repos/${owner}/${repo}/readme → ${res.status}`, res.status);
}

export async function inspectRepository(
  token: string,
  owner: string,
  repo: string,
  expectedFiles: string[],
): Promise<GithubRepositoryInspection> {
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const metadata = await gh<{
    html_url: string;
    private: boolean;
    default_branch: string;
    language: string | null;
    pushed_at: string | null;
  }>(token, `/repos/${encodedOwner}/${encodedRepo}`);
  const [hasReadme, tree] = await Promise.all([
    repoHasReadme(token, encodedOwner, encodedRepo),
    gh<{ tree: Array<{ path: string; type: string }>; truncated: boolean }>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/git/trees/${encodeURIComponent(metadata.default_branch)}?recursive=1`,
    ),
  ]);
  const files = new Set(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
  const expected = [...new Set(expectedFiles)].slice(0, 500);
  const missingFiles = expected.filter((path) => !files.has(path));

  return {
    repoUrl: metadata.html_url,
    isPublic: !metadata.private,
    hasReadme,
    expectedFileCount: expected.length,
    missingFiles,
    language: metadata.language,
    pushedAt: metadata.pushed_at,
    treeTruncated: tree.truncated,
  };
}

export async function createRepo(
  token: string,
  name: string,
  description: string,
): Promise<{ name: string; html_url: string; owner: { login: string }; default_branch: string }> {
  return gh(token, "/user/repos", {
    method: "POST",
    body: JSON.stringify({ name, description, private: false, auto_init: true }),
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Get the branch ref, retrying briefly — after createRepo(auto_init) GitHub
 *  writes the initial commit asynchronously, so the ref can 404 at first. */
async function getRefWithRetry(
  token: string,
  owner: string,
  repo: string,
  branch: string,
): Promise<{ object: { sha: string } }> {
  const delays = [0, 600, 1200, 2400];
  let lastError: unknown;
  for (const delay of delays) {
    if (delay) await sleep(delay);
    try {
      return await gh(token, `/repos/${owner}/${repo}/git/ref/heads/${branch}`);
    } catch (e) {
      lastError = e;
      if (!(e instanceof GhError) || e.status !== 404) throw e;
    }
  }
  throw lastError;
}

/** Push files as ONE commit via the Git Data API.
 *  Sequence (MUST be serial — create/update endpoints conflict in parallel):
 *  ref → base commit → base tree → blobs → tree → commit → update ref */
export async function pushFiles(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  files: { path: string; content: string }[],
  message: string,
): Promise<{ commitSha: string }> {
  const ref = await getRefWithRetry(token, owner, repo, branch);
  const baseCommitSha = ref.object.sha;

  const baseCommit = await gh<{ tree: { sha: string } }>(
    token,
    `/repos/${owner}/${repo}/git/commits/${baseCommitSha}`,
  );

  const treeEntries: { path: string; mode: string; type: string; sha: string }[] = [];
  for (const file of files) {
    const blob = await gh<{ sha: string }>(token, `/repos/${owner}/${repo}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: file.content, encoding: "utf-8" }),
    });
    treeEntries.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
  }

  const tree = await gh<{ sha: string }>(token, `/repos/${owner}/${repo}/git/trees`, {
    method: "POST",
    body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree: treeEntries }),
  });

  const commit = await gh<{ sha: string }>(token, `/repos/${owner}/${repo}/git/commits`, {
    method: "POST",
    body: JSON.stringify({ message, tree: tree.sha, parents: [baseCommitSha] }),
  });

  await gh(token, `/repos/${owner}/${repo}/git/refs/heads/${branch}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });

  return { commitSha: commit.sha };
}

// ── Profile audit (mechanical — no LLM) ──────────────────────────────
export type GithubAudit = {
  score: number;
  repoCount: number;
  gaps: string[];
};

export async function auditProfile(token: string): Promise<GithubAudit & { username: string }> {
  const [user, repos] = await Promise.all([getUser(token), listRepos(token)]);
  const own = repos.filter((r) => !r.fork);
  const gaps: string[] = [];
  let score = 0;

  // Repo count (0–25)
  score += Math.min(own.length, 5) * 5;
  if (own.length < 3) gaps.push(`Only ${own.length} original repo${own.length === 1 ? "" : "s"} — recruiters look for 3+.`);

  // README coverage on the 6 most recent (0–35) — parallel, one round trip.
  const recent = own.slice(0, 6);
  const readmeFlags = await Promise.all(
    recent.map((r) => repoHasReadme(token, user.login, r.name)),
  );
  const readmeCount = readmeFlags.filter(Boolean).length;
  score += recent.length ? Math.round((readmeCount / recent.length) * 35) : 0;
  if (recent.length && readmeCount < recent.length) {
    gaps.push(`${recent.length - readmeCount} of your recent repos have no README — they read as unfinished.`);
  }

  // Language diversity (0–20)
  const langs = new Set(own.map((r) => r.language).filter(Boolean));
  score += Math.min(langs.size, 4) * 5;
  if (langs.size < 2) gaps.push("Little language diversity — add a project in a second stack.");

  // Recency (0–20)
  const freshest = own[0]?.pushed_at ? Date.parse(own[0].pushed_at) : 0;
  const days = freshest ? (Date.now() - freshest) / 86_400_000 : Infinity;
  score += days < 30 ? 20 : days < 90 ? 12 : days < 180 ? 6 : 0;
  if (days >= 90) gaps.push("No pushes in the last 90 days — recent activity signals you're active.");

  if (!gaps.length) gaps.push("Solid base — add a role-targeted project to stand out further.");

  return { username: user.login, score: Math.min(score, 100), repoCount: own.length, gaps };
}
