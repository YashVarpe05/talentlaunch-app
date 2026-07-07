import "server-only";
import { randomUUID } from "crypto";
import { getSupabaseAdmin } from "./supabase/admin";

const BUCKET = "resumes";
let bucketEnsured = false;

async function ensureBucket(): Promise<void> {
  if (bucketEnsured) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data } = await supabase.storage.getBucket(BUCKET);
  if (!data) {
    // Ignore "already exists" races from concurrent cold starts.
    await supabase.storage.createBucket(BUCKET, { public: false });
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
  await ensureBucket();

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

/** Time-limited download URL for a stored resume file (private bucket). */
export async function signResumeUrl(path: string, expiresIn = 3600): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn);
  if (error) {
    console.error("[resume-storage] sign failed:", error.message);
    return null;
  }
  return data.signedUrl;
}
