import "server-only";
import crypto from "crypto";

// ─────────────────────────────────────────────────────────────────────
// GitHub integration (Phase 5) — classic OAuth App, `public_repo` scope.
// MVP choice: non-expiring user token, simplest vault. Production upgrade
// path: GitHub App (fine-grained perms, expiring tokens, 15k req/hr).
// Dry-run mode: when GITHUB_CLIENT_ID/SECRET are unset, pushes are simulated
// so the whole flow is testable with zero keys (same pattern as payments).
// ─────────────────────────────────────────────────────────────────────

const CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const API = "https://api.github.com";

export const githubConfigured = Boolean(CLIENT_ID && CLIENT_SECRET);

// ── OAuth ────────────────────────────────────────────────────────────
export function makeState(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function authorizeUrl(state: string, redirectUri: string): string {
  const p = new URLSearchParams({
    client_id: CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    scope: "public_repo",
    state,
  });
  return `https://github.com/login/oauth/authorize?${p.toString()}`;
}

export async function exchangeCode(code: string, redirectUri: string): Promise<string> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code,
      redirect_uri: redirectUri,
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(data.error_description ?? "Token exchange failed.");
  return data.access_token as string;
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
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...headers(token), ...(init?.headers ?? {}) } });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GitHub ${init?.method ?? "GET"} ${path} → ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export type GhRepo = {
  name: string;
  html_url: string;
  language: string | null;
  pushed_at: string;
  fork: boolean;
  has_readme?: boolean;
};

export async function getUser(token: string): Promise<{ login: string; html_url: string }> {
  return gh(token, "/user");
}

export async function listRepos(token: string): Promise<GhRepo[]> {
  return gh(token, "/user/repos?per_page=100&sort=pushed&type=owner");
}

async function repoHasReadme(token: string, owner: string, repo: string): Promise<boolean> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/readme`, { headers: headers(token) });
  return res.ok;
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
  const ref = await gh<{ object: { sha: string } }>(token, `/repos/${owner}/${repo}/git/ref/heads/${branch}`);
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
  const [user, repos] = [await getUser(token), await listRepos(token)];
  const own = repos.filter((r) => !r.fork);
  const gaps: string[] = [];
  let score = 0;

  // Repo count (0–25)
  score += Math.min(own.length, 5) * 5;
  if (own.length < 3) gaps.push(`Only ${own.length} original repo${own.length === 1 ? "" : "s"} — recruiters look for 3+.`);

  // README coverage on the 6 most recent (0–35)
  const recent = own.slice(0, 6);
  let readmeCount = 0;
  for (const r of recent) {
    if (await repoHasReadme(token, user.login, r.name)) readmeCount++;
  }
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
