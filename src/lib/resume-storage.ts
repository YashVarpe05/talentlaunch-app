import "server-only";
import { randomUUID } from "crypto";
import { MAX_UPLOAD_BYTES } from "./limits";
import {
  listResumeUploadDeletionTargets,
  type ResumeUploadDeletionTarget,
} from "./resume-repository";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingStorageBucketError } from "./supabase-errors";

const BUCKET = "resumes";
export const RESUME_SIGNED_UPLOAD_PROTECTION_MS = 3 * 60 * 60 * 1_000;
const ACCOUNT_DELETION_SESSION_BATCH_SIZE = 100;
const MAX_ACCOUNT_DELETION_SESSION_BATCHES = 20;
const QUARANTINE_PATH =
  /^quarantine\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.upload$/i;
const RESUME_UPLOAD_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
let bucketEnsured = false;

export type ResumeQuarantineCleanupPlan = {
  seal: ResumeUploadDeletionTarget[];
  remove: ResumeUploadDeletionTarget[];
  outstandingTokens: number;
};

export type ResumeAccountDeletionSweep = {
  protectedTargets: number;
  removedTargets: number;
  outstandingTokens: number;
  truncated: boolean;
  complete: boolean;
};

export function planResumeQuarantineCleanup(
  targets: ResumeUploadDeletionTarget[],
  now = Date.now(),
): ResumeQuarantineCleanupPlan {
  if (!Number.isFinite(now)) throw new Error("The quarantine cleanup clock is invalid.");
  const seal: ResumeUploadDeletionTarget[] = [];
  const remove: ResumeUploadDeletionTarget[] = [];
  for (const target of targets) {
    const expiresAt = Date.parse(target.signedUploadExpiresAt);
    const pathSessionId = target.objectPath.split("/")[1]?.toLowerCase();
    if (
      !QUARANTINE_PATH.test(target.objectPath)
      || pathSessionId !== target.id.toLowerCase()
      || !RESUME_UPLOAD_MIME_TYPES.has(target.expectedMime)
      || !Number.isFinite(expiresAt)
    ) {
      throw new Error("A resume quarantine cleanup target is invalid.");
    }
    if (expiresAt > now) seal.push(target);
    else remove.push(target);
  }
  return { seal, remove, outstandingTokens: seal.length };
}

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
  if (error && isMissingStorageBucketError(error)) return true;
  if (error) console.error("[resume-storage] remove failed:", error.message);
  return !error;
}

async function sealResumeQuarantineTarget(
  target: ResumeUploadDeletionTarget,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  try {
    await ensureBucket();
  } catch (error) {
    console.error(
      "[resume-storage] quarantine blocker bucket setup failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
  const { error } = await supabase.storage.from(BUCKET).upload(
    target.objectPath,
    new Uint8Array([0]),
    { contentType: target.expectedMime, upsert: true },
  );
  if (error) {
    console.error("[resume-storage] quarantine blocker upload failed:", error.message);
    return false;
  }
  return true;
}

export async function sweepResumeQuarantineForAccountDeletion(
  userId: string,
): Promise<ResumeAccountDeletionSweep> {
  let afterId: string | null = null;
  let protectedTargets = 0;
  let removedTargets = 0;
  let outstandingTokens = 0;
  let truncated = false;

  for (
    let batchIndex = 0;
    batchIndex < MAX_ACCOUNT_DELETION_SESSION_BATCHES;
    batchIndex += 1
  ) {
    const targets = await listResumeUploadDeletionTargets(userId, {
      afterId,
      limit: ACCOUNT_DELETION_SESSION_BATCH_SIZE,
    });
    if (!targets.length) break;
    const plan = planResumeQuarantineCleanup(targets);
    for (const target of plan.seal) {
      if (!(await sealResumeQuarantineTarget(target))) {
        throw new Error("A resume quarantine target could not be protected.");
      }
      protectedTargets += 1;
    }
    for (let index = 0; index < plan.remove.length; index += 100) {
      const paths = plan.remove
        .slice(index, index + 100)
        .map((target) => target.objectPath);
      if (!(await removeResumeFiles(paths))) {
        throw new Error("Expired resume quarantine data could not be removed.");
      }
      removedTargets += paths.length;
    }
    outstandingTokens += plan.outstandingTokens;
    afterId = targets.at(-1)?.id ?? null;
    if (targets.length < ACCOUNT_DELETION_SESSION_BATCH_SIZE) break;
    if (batchIndex === MAX_ACCOUNT_DELETION_SESSION_BATCHES - 1) {
      truncated = true;
    }
  }

  return {
    protectedTargets,
    removedTargets,
    outstandingTokens,
    truncated,
    complete: !truncated && outstandingTokens === 0,
  };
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

export async function prepareResumeStorageForAccountDeletion(
  userId: string,
): Promise<boolean> {
  if (!(await deleteResumeFilesForUser(userId))) return false;
  const sweep = await sweepResumeQuarantineForAccountDeletion(userId);
  return !sweep.truncated;
}

export async function finalizeResumeStorageAfterIdentityDeletion(
  userId: string,
): Promise<boolean> {
  if (!(await deleteResumeFilesForUser(userId))) return false;
  return (await sweepResumeQuarantineForAccountDeletion(userId)).complete;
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
