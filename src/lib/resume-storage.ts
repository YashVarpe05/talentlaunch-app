import "server-only";
import { randomUUID } from "crypto";
import { MAX_UPLOAD_BYTES } from "./limits";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingStorageBucketError } from "./supabase-errors";

const BUCKET = "resumes";
let bucketEnsured = false;

async function ensureBucket(): Promise<void> {
  if (bucketEnsured) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data, error: lookupError } = await supabase.storage.getBucket(BUCKET);
  if (lookupError && !isMissingStorageBucketError(lookupError)) throw lookupError;
  if (!data) {
    const { error } = await supabase.storage.createBucket(BUCKET, {
      public: false,
      fileSizeLimit: MAX_UPLOAD_BYTES,
      allowedMimeTypes: [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
    });
    if (error && !/already exists/i.test(error.message)) throw error;
  } else {
    const { error } = await supabase.storage.updateBucket(BUCKET, {
      public: false,
      fileSizeLimit: MAX_UPLOAD_BYTES,
      allowedMimeTypes: [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
    });
    if (error) throw error;
  }
  bucketEnsured = true;
}

function sanitize(name: string): string {
  return name.replace(/[^\w.-]+/g, "_").slice(-80);
}

/**
 * Store one resume version (original upload or generated export) under the
 * user's folder. Returns the storage path, or null if Supabase isn't
 * configured — history simply won't persist in that case (dev mode).
 */
export async function storeResumeFile(
  userId: string,
  filename: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    await ensureBucket();
  } catch (error) {
    console.error("[resume-storage] bucket setup failed:", error instanceof Error ? error.message : "unknown error");
    return null;
  }

  const path = `${userId}/${randomUUID()}-${sanitize(filename)}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType, upsert: false });
  if (error) {
    console.error("[resume-storage] upload failed:", error.message);
    return null;
  }
  return path;
}

function isSafeObjectPath(path: string): boolean {
  return path.length > 0 && path.length <= 900 && !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes("..");
}

export async function storeResumeFileAtPath(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isSafeObjectPath(path)) return false;
  try {
    await ensureBucket();
  } catch (error) {
    console.error("[resume-storage] bucket setup failed:", error instanceof Error ? error.message : "unknown error");
    return false;
  }
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false });
  if (error) console.error("[resume-storage] upload-at-path failed:", error.message);
  return !error;
}

export async function createResumeSignedUploadTarget(path: string): Promise<{ signedUrl: string; token: string } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isSafeObjectPath(path)) return null;
  try {
    await ensureBucket();
  } catch (error) {
    console.error("[resume-storage] bucket setup failed:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
  if (error || !data) {
    if (error) console.error("[resume-storage] signed upload target failed:", error.message);
    return null;
  }
  return { signedUrl: data.signedUrl, token: data.token };
}

export async function downloadResumeFile(path: string): Promise<Uint8Array | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isSafeObjectPath(path)) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !data) {
    if (error) console.error("[resume-storage] download failed:", error.message);
    return null;
  }
  return new Uint8Array(await data.arrayBuffer());
}

export async function moveResumeFile(fromPath: string, toPath: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isSafeObjectPath(fromPath) || !isSafeObjectPath(toPath)) return false;
  const { error } = await supabase.storage.from(BUCKET).move(fromPath, toPath);
  if (error) console.error("[resume-storage] move failed:", error.message);
  return !error;
}

export async function removeResumeFiles(paths: string[]): Promise<boolean> {
  if (!paths.length) return true;
  if (paths.some((path) => !isSafeObjectPath(path))) return false;
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) console.error("[resume-storage] remove failed:", error.message);
  return !error;
}

export async function deleteResumeFilesForUser(userId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return true;
  const { data: bucket, error: bucketError } = await supabase.storage.getBucket(BUCKET);
  if (bucketError) {
    if (isMissingStorageBucketError(bucketError)) return true;
    console.error("[resume-storage] account cleanup bucket lookup failed:", bucketError.message);
    return false;
  }
  if (!bucket) return true;

  const paths: string[] = [];
  const folders = [userId, `users/${userId}`];
  const visited = new Set<string>();
  while (folders.length) {
    const folder = folders.pop()!;
    if (visited.has(folder)) continue;
    if (visited.size >= 10_000) {
      console.error("[resume-storage] account cleanup exceeded the folder safety limit");
      return false;
    }
    visited.add(folder);
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.storage.from(BUCKET).list(folder, {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        console.error("[resume-storage] account cleanup list failed:", error.message);
        return false;
      }
      for (const entry of data ?? []) {
        const path = `${folder}/${entry.name}`;
        if (entry.id) paths.push(path);
        else folders.push(path);
      }
      if (!data || data.length < 1000) break;
    }
  }

  for (let index = 0; index < paths.length; index += 100) {
    if (!(await removeResumeFiles(paths.slice(index, index + 100)))) return false;
  }
  return true;
}

/** Time-limited download URL for a stored resume file (private bucket). */
export async function signResumeUrl(path: string, expiresIn = 3600, downloadName?: string): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !isSafeObjectPath(path)) return null;
  const safeDownloadName = downloadName ? sanitize(downloadName) || "resume" : undefined;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn, safeDownloadName ? { download: safeDownloadName } : undefined);
  if (error) {
    console.error("[resume-storage] sign failed:", error.message);
    return null;
  }
  return data.signedUrl;
}

/** Sign a group of private resume objects with one Storage API request. */
export async function signResumeUrls(paths: string[], expiresIn = 3600): Promise<Map<string, string>> {
  const safePaths = [...new Set(paths.filter(isSafeObjectPath))];
  const supabase = getSupabaseAdmin();
  if (!supabase || !safePaths.length) return new Map();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(safePaths, expiresIn);
  if (error) {
    console.error("[resume-storage] batch sign failed:", error.message);
    return new Map();
  }
  return new Map(
    (data ?? [])
      .filter((entry): entry is typeof entry & { path: string; signedUrl: string } => Boolean(entry.path && entry.signedUrl))
      .map((entry) => [entry.path, entry.signedUrl]),
  );
}
