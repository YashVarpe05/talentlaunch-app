export type ProjectFile = {
  path: string;
  content: string;
};

export type ProjectFileInput = ProjectFile & {
  sizeBytes?: number;
};

export type NormalizedProjectFiles = {
  files: ProjectFile[];
  warnings: string[];
};

export const MAX_PROJECT_IMPORT_BYTES = 20 * 1024 * 1024;
export const MAX_PROJECT_FILE_BYTES = 256 * 1024;
export const MAX_PROJECT_FILE_COUNT = 80;

const IGNORED_SEGMENTS = new Set([
  ".cache",
  ".git",
  "__macosx",
  ".next",
  ".turbo",
  ".vercel",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "out",
  "target",
]);

const BINARY_EXTENSIONS = new Set([
  ".7z",
  ".bin",
  ".bmp",
  ".db",
  ".dll",
  ".dmg",
  ".doc",
  ".docx",
  ".dylib",
  ".eot",
  ".exe",
  ".gif",
  ".gz",
  ".ico",
  ".jpeg",
  ".jpg",
  ".mov",
  ".mp3",
  ".mp4",
  ".otf",
  ".pdf",
  ".png",
  ".pkl",
  ".pt",
  ".rar",
  ".sqlite",
  ".tar",
  ".ttf",
  ".wasm",
  ".wav",
  ".webp",
  ".woff",
  ".woff2",
  ".zip",
]);

const PRIVATE_KEY_NAMES = new Set(["id_dsa", "id_ecdsa", "id_ed25519", "id_rsa"]);
const SECRET_EXTENSIONS = [".crt", ".key", ".p12", ".pem", ".pfx"];

function extensionOf(path: string): string {
  const last = path.split("/").pop() ?? "";
  const dot = last.lastIndexOf(".");
  return dot === -1 ? "" : last.slice(dot).toLowerCase();
}

function normalizeProjectPath(path: string): string {
  const cleaned = path.trim().replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+/g, "/");
  if (!cleaned || cleaned.startsWith("/") || /^[a-zA-Z]:\//.test(cleaned)) {
    throw new Error(`Unsafe project path: ${path}`);
  }
  if (/[\0<>:"|?*]/.test(cleaned)) {
    throw new Error(`Unsafe project path: ${path}`);
  }

  const segments = cleaned.split("/").filter((segment) => segment && segment !== ".");
  if (segments.length === 0 || segments.some((segment) => segment === "..")) {
    throw new Error(`Unsafe project path: ${path}`);
  }
  return segments.join("/");
}

function shouldIgnorePath(path: string): string | null {
  const lowerPath = path.toLowerCase();
  const segments = lowerPath.split("/");
  const basename = segments.at(-1) ?? lowerPath;

  if (segments.some((segment) => IGNORED_SEGMENTS.has(segment))) {
    return "ignored generated/dependency folder";
  }
  if (basename === ".env" || basename.startsWith(".env.")) {
    return "environment secret";
  }
  if (PRIVATE_KEY_NAMES.has(basename) || SECRET_EXTENSIONS.some((ext) => basename.endsWith(ext))) {
    return "private key or certificate";
  }
  if (BINARY_EXTENSIONS.has(extensionOf(lowerPath))) {
    return "binary asset";
  }
  return null;
}

function looksBinaryContent(content: string): boolean {
  if (!content) return false;
  if (content.includes("\u0000") || content.includes("\uFFFD")) return true;
  const sample = content.slice(0, 4096);
  const controlChars = [...sample].filter((char) => {
    const code = char.charCodeAt(0);
    return code < 32 && ![9, 10, 13].includes(code);
  }).length;
  return controlChars / sample.length > 0.08;
}

export function normalizeProjectFiles(
  input: ProjectFileInput[],
  options: {
    maxFiles?: number;
    maxFileBytes?: number;
    maxTotalBytes?: number;
  } = {},
): NormalizedProjectFiles {
  const maxFiles = options.maxFiles ?? MAX_PROJECT_FILE_COUNT;
  const maxFileBytes = options.maxFileBytes ?? MAX_PROJECT_FILE_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? MAX_PROJECT_IMPORT_BYTES;
  const warnings: string[] = [];
  const byPath = new Map<string, ProjectFile>();
  let totalBytes = 0;

  for (const entry of input) {
    const path = normalizeProjectPath(entry.path);
    const ignoredReason = shouldIgnorePath(path);
    if (ignoredReason) {
      warnings.push(`Skipped ${path}: ${ignoredReason}.`);
      continue;
    }

    const sizeBytes = entry.sizeBytes ?? new TextEncoder().encode(entry.content).byteLength;
    if (sizeBytes > maxFileBytes) {
      warnings.push(`Skipped ${path}: file is larger than ${Math.round(maxFileBytes / 1024)} KB.`);
      continue;
    }
    if (looksBinaryContent(entry.content)) {
      warnings.push(`Skipped ${path}: file appears to be binary.`);
      continue;
    }
    totalBytes += sizeBytes;
    if (totalBytes > maxTotalBytes) {
      throw new Error(`Project import is larger than ${Math.round(maxTotalBytes / 1024 / 1024)} MB.`);
    }

    const key = path.toLowerCase();
    if (byPath.has(key)) {
      warnings.push(`Skipped duplicate ${path}.`);
      continue;
    }
    byPath.set(key, { path, content: entry.content });
  }

  const files = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  if (files.length === 0) {
    throw new Error("Add at least one text source file.");
  }
  if (files.length > maxFiles) {
    throw new Error(`Project has ${files.length} files after cleanup. Keep it to ${maxFiles} files or fewer.`);
  }
  return { files, warnings };
}

export function parseProjectFilesJson(raw: string): NormalizedProjectFiles {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Project files must be valid JSON.");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("Project files JSON must be an array.");
  }

  return normalizeProjectFiles(
    parsed.map((entry, index) => {
      if (!entry || typeof entry !== "object") {
        throw new Error(`File ${index + 1} must be an object.`);
      }
      const file = entry as { path?: unknown; content?: unknown };
      return {
        path: String(file.path ?? ""),
        content: String(file.content ?? ""),
      };
    }),
  );
}

export function filesToJson(files: ProjectFile[]): string {
  return JSON.stringify(files, null, 2);
}
