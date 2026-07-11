import "server-only";
import {
  MAX_PROJECT_FILE_BYTES,
  MAX_PROJECT_FILE_COUNT,
  MAX_PROJECT_IMPORT_BYTES,
  normalizeProjectFiles,
  type NormalizedProjectFiles,
  type ProjectFileInput,
} from "./project-files";

// ─────────────────────────────────────────────────────────────────────
// Import a public GitHub repo → project-template files.
//
// Admins paste a repo URL; we read the tree (one call), pre-filter obvious
// binaries/dependency folders by path+size (so we don't waste blob fetches),
// pull the remaining text blobs, then hand everything to normalizeProjectFiles
// — the same authoritative filter the ZIP/folder upload uses (strips secrets,
// binaries, README, size/count caps). Uses the admin's OAuth token when
// available (5000 req/hr) and falls back to unauthenticated (60 req/hr).
// ─────────────────────────────────────────────────────────────────────

const API = "https://api.github.com";

type RepoRef = { owner: string; repo: string };

/** Accepts https://github.com/owner/repo(.git)(/tree/…), github.com/owner/repo, or owner/repo. */
function parseRepoUrl(input: string): RepoRef | null {
  const stripped = input.trim().replace(/^https?:\/\//i, "");
  const m = /^(?:github\.com[/:])?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?].*)?$/i.exec(stripped);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2];
  if (!owner || !repo || owner.toLowerCase() === "github.com") return null;
  return { owner, repo };
}

function ghHeaders(token?: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function ghGet<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: ghHeaders(token),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) throw new Error("Repo not found — check the URL and that it's public.");
  if (res.status === 403) throw new Error("GitHub rate limit hit — connect your GitHub in the app for a higher limit, or retry later.");
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`GitHub request failed (${res.status}): ${body.slice(0, 150)}`);
  }
  return (await res.json()) as T;
}

// Cheap path pre-filter — normalizeProjectFiles stays authoritative; this only
// avoids fetching blobs we'd discard anyway (binaries, dependency folders).
const IGNORED_SEGMENTS = new Set([
  ".cache", ".git", "__macosx", ".next", ".turbo", ".vercel", "build",
  "coverage", "dist", "node_modules", "out", "target", "vendor",
]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".svg", ".pdf",
  ".zip", ".gz", ".tar", ".rar", ".7z", ".mp3", ".mp4", ".mov", ".wav",
  ".woff", ".woff2", ".ttf", ".otf", ".eot", ".exe", ".dll", ".bin", ".wasm",
  ".pkl", ".pt", ".sqlite", ".db", ".lock",
]);

function skipPath(path: string): boolean {
  const lower = path.toLowerCase();
  if (lower.split("/").some((seg) => IGNORED_SEGMENTS.has(seg))) return true;
  const base = lower.split("/").pop() ?? lower;
  const dot = base.lastIndexOf(".");
  const ext = dot === -1 ? "" : base.slice(dot);
  return BINARY_EXT.has(ext);
}

export type RepoImport = NormalizedProjectFiles & {
  meta: {
    owner: string;
    repo: string;
    description: string;
    language: string | null;
    defaultBranch: string;
    htmlUrl: string;
  };
};

type TreeNode = { path: string; type: string; sha: string; size?: number };

export async function importRepoFiles(url: string, token?: string): Promise<RepoImport> {
  const ref = parseRepoUrl(url);
  if (!ref) throw new Error("Enter a GitHub repo URL like https://github.com/owner/repo.");
  const { owner, repo } = ref;

  const meta = await ghGet<{
    default_branch: string;
    description: string | null;
    language: string | null;
    html_url: string;
    private: boolean;
  }>(`/repos/${owner}/${repo}`, token);
  if (meta.private) throw new Error("That repo is private — only public repos can be imported.");

  const branch = meta.default_branch;
  const tree = await ghGet<{ tree: TreeNode[]; truncated: boolean }>(
    `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    token,
  );

  const warnings: string[] = [];
  if (tree.truncated) warnings.push("Repo is very large — imported the first files only.");

  const candidates = tree.tree
    .filter((n) => n.type === "blob" && !skipPath(n.path) && (n.size ?? 0) <= MAX_PROJECT_FILE_BYTES)
    .sort((a, b) => a.path.localeCompare(b.path));

  const inputs: ProjectFileInput[] = [];
  let totalBytes = 0;
  for (const node of candidates) {
    if (inputs.length >= MAX_PROJECT_FILE_COUNT) {
      warnings.push(`Stopped at ${MAX_PROJECT_FILE_COUNT} files — trim the repo if you need more.`);
      break;
    }
    let blob: { content: string; encoding: string };
    try {
      blob = await ghGet<{ content: string; encoding: string }>(
        `/repos/${owner}/${repo}/git/blobs/${node.sha}`,
        token,
      );
    } catch {
      warnings.push(`Skipped ${node.path}: could not read file.`);
      continue;
    }
    if (blob.encoding !== "base64") continue;
    const buf = Buffer.from(blob.content, "base64");
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_PROJECT_IMPORT_BYTES) {
      warnings.push("Reached the 20 MB import limit — imported what fit.");
      break;
    }
    inputs.push({ path: node.path, content: buf.toString("utf-8"), sizeBytes: buf.byteLength });
  }

  if (inputs.length === 0) {
    throw new Error("No importable text source files found in that repo.");
  }

  const normalized = normalizeProjectFiles(inputs);
  return {
    files: normalized.files,
    warnings: [...warnings, ...normalized.warnings].slice(0, 14),
    meta: {
      owner,
      repo,
      description: meta.description ?? "",
      language: meta.language,
      defaultBranch: branch,
      htmlUrl: meta.html_url,
    },
  };
}
