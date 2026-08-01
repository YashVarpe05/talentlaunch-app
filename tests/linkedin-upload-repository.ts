import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  decodeLinkedInUploadCleanupCursor,
  encodeLinkedInUploadCleanupCursor,
  LinkedInUploadManifestValidationError,
  normalizeLinkedInUploadManifestCreateInputs,
  type LinkedInUploadManifestCreateInput,
} from "../src/lib/linkedin-upload-repository";

const NOW = new Date("2026-07-23T12:00:00.000Z");
const EXPIRES_AT = "2026-07-23T15:00:00.000Z";
const USER_ID = "user_2vQxSafeOwner";
const OWNER_KEY = createHash("sha256").update(USER_ID, "utf8").digest("base64url");

function path(
  kind: "profile" | "profile_photo" | "banner",
  uuid: string,
  extension: "pdf" | "zip" | "png" | "jpg",
): string {
  return `users/${OWNER_KEY}/${kind}/${uuid}-upload.${extension}`;
}

const validInputs: LinkedInUploadManifestCreateInput[] = [
  {
    userId: USER_ID,
    kind: "profile",
    bucket: "linkedin-coach-document-staging",
    objectPath: path("profile", "cdd03035-d4e6-4c09-8856-ba17d1e3d2ce", "pdf"),
    originalFileName: "LinkedIn Profile.pdf",
    safeFileName: "LinkedIn_Profile.pdf",
    expectedMime: "application/pdf",
    expectedBytes: 1_024,
    expiresAt: EXPIRES_AT,
  },
  {
    userId: USER_ID,
    kind: "profile_photo",
    bucket: "linkedin-coach-media-staging",
    objectPath: path("profile_photo", "8689baef-2024-407c-a54b-9252d3ee6cee", "jpg"),
    originalFileName: "Avery sample photo.JPG",
    safeFileName: "Avery_sample_photo.jpg",
    expectedMime: "image/jpeg",
    expectedBytes: 2_048,
    expiresAt: EXPIRES_AT,
  },
  {
    userId: USER_ID,
    kind: "banner",
    bucket: "linkedin-coach-media-staging",
    objectPath: path("banner", "adf1a82a-7f86-4974-8a76-4582c06d56a8", "png"),
    originalFileName: "banner.png",
    safeFileName: "banner.png",
    expectedMime: "image/png",
    expectedBytes: 4_096,
    expiresAt: EXPIRES_AT,
  },
];

const normalized = normalizeLinkedInUploadManifestCreateInputs(validInputs, NOW);
assert.equal(normalized.length, 3);
assert.equal(normalized[0].expiresAt, EXPIRES_AT);
assert.equal(normalized[1].safeFileName, "Avery_sample_photo.jpg");

function rejects(input: LinkedInUploadManifestCreateInput[]): void {
  assert.throws(
    () => normalizeLinkedInUploadManifestCreateInputs(input, NOW),
    (error: unknown) => error instanceof LinkedInUploadManifestValidationError
      && error.code === "INVALID_LINKEDIN_UPLOAD_MANIFEST"
      && error.status === 400,
  );
}

rejects([]);
rejects([validInputs[0], { ...validInputs[0] }]);
rejects([{ ...validInputs[0], userId: "user_someone_else" }]);
rejects([{ ...validInputs[0], bucket: "linkedin-coach-media-staging" }]);
rejects([{ ...validInputs[0], expectedMime: "application/zip" }]);
rejects([{ ...validInputs[0], safeFileName: "../profile.pdf" }]);
rejects([{ ...validInputs[0], safeFileName: "profile.zip" }]);
rejects([{ ...validInputs[0], originalFileName: "../profile.pdf" }]);
rejects([{ ...validInputs[0], expectedBytes: 5 * 1024 * 1024 + 1 }]);
rejects([{ ...validInputs[0], expiresAt: NOW.toISOString() }]);
rejects([{
  ...validInputs[0],
  objectPath: validInputs[0].objectPath.replace(OWNER_KEY, "A".repeat(43)),
}]);

const cursor = encodeLinkedInUploadCleanupCursor({
  asOf: "2026-07-23T18:00:00.000Z",
  expiresAt: EXPIRES_AT,
  id: "17d1fcb5-e366-4aec-a25b-334b31482c7f",
});
assert.deepEqual(decodeLinkedInUploadCleanupCursor(cursor), {
  version: 1,
  asOf: "2026-07-23T18:00:00.000Z",
  expiresAt: EXPIRES_AT,
  id: "17d1fcb5-e366-4aec-a25b-334b31482c7f",
});
assert.equal(decodeLinkedInUploadCleanupCursor("not-a-cursor"), null);
assert.equal(decodeLinkedInUploadCleanupCursor(Buffer.from("{}").toString("base64url")), null);

const migration = readFileSync(
  "supabase/migrations/20260723223523_linkedin_upload_manifest.sql",
  "utf8",
);
const schema = readFileSync("supabase/schema.sql", "utf8");
const repository = readFileSync("src/lib/linkedin-upload-repository.ts", "utf8");
assert.match(
  schema,
  /alter table public\.app_users add column if not exists account_deletion_started_at timestamptz/,
);
assert.match(
  schema,
  /alter table public\.app_users add column if not exists account_deletion_previous_status text/,
);

for (const source of [migration, schema]) {
  assert.match(source, /account_deletion_started_at timestamptz/);
  assert.match(source, /account_deletion_previous_status text/);
  assert.match(source, /create table if not exists public\.linkedin_upload_manifests/);
  assert.match(source, /id uuid primary key default gen_random_uuid\(\)/);
  assert.match(source, /user_id text references public\.app_users\(id\) on delete set null/);
  assert.match(source, /owner_key text not null check \(owner_key ~ '\^\[A-Za-z0-9_-\]\{43\}\$'\)/);
  assert.match(source, /kind text not null check \(kind in \('profile', 'profile_photo', 'banner'\)\)/);
  assert.match(source, /object_path text not null unique/);
  assert.match(source, /original_filename text not null/);
  assert.match(source, /safe_filename text not null/);
  assert.match(source, /expected_mime text not null/);
  assert.match(source, /expected_bytes integer not null/);
  assert.match(source, /status text not null default 'pending'/);
  assert.match(source, /status in \('pending', 'consumed', 'cleanup_pending'\)/);
  assert.match(source, /expires_at timestamptz not null/);
  assert.match(source, /consumed_at timestamptz/);
  assert.match(source, /linkedin_upload_manifests_user_idx/);
  assert.match(source, /linkedin_upload_manifests_status_idx/);
  assert.match(source, /linkedin_upload_manifests_expiry_idx/);
  assert.match(source, /alter table public\.linkedin_upload_manifests enable row level security/);
  assert.match(
    source,
    /revoke all on table public\.linkedin_upload_manifests from public, anon, authenticated/,
  );
  assert.match(
    source,
    /grant select, insert, update, delete on table public\.linkedin_upload_manifests to service_role/,
  );
  assert.match(source, /create or replace function public\.guard_linkedin_upload_manifest_owner\(\)/);
  assert.match(source, /account_status = 'active'\s+and account_deletion_started_at is null/);
  assert.match(source, /create table if not exists public\.account_deletion_tombstones/);
  assert.match(source, /create table if not exists public\.completed_account_deletion_markers/);
  assert.match(
    source,
    /before insert or update of account_status, account_deletion_started_at\s+on public\.app_users/,
  );
  assert.match(source, /pg_catalog\.sha256\(pg_catalog\.convert_to\((?:new\.id|new\.user_id|p_user_id), 'UTF8'\)\)/);
  assert.match(source, /completed_account_deletion_markers[\s\S]*expires_at > statement_timestamp\(\)/);
  assert.match(source, /for update/);
  assert.match(source, /before insert on public\.linkedin_upload_manifests/);
  assert.match(source, /create or replace function public\.reserve_linkedin_upload_manifests/);
  assert.match(source, /active_count \+ requested_count > 72/);
  assert.match(source, /active_bytes \+ requested_bytes > 536870912/);
  assert.match(source, /raise exception 'LINKEDIN_UPLOAD_CAPACITY_REACHED'/);
  assert.match(
    source,
    /revoke all on function public\.reserve_linkedin_upload_manifests\(text, text, jsonb\)/,
  );
  assert.doesNotMatch(source, /create policy[\s\S]{0,120}linkedin_upload_manifests/i);
}

assert.match(repository, /^import "server-only";/);
assert.match(repository, /getSupabaseAdmin/);
assert.match(
  repository,
  /isMissingSchemaError\(error\)[\s\S]*LinkedInUploadManifestUnavailableError/,
);
assert.match(repository, /export async function createLinkedInUploadManifests/);
assert.match(repository, /\.rpc\("reserve_linkedin_upload_manifests"/);
assert.match(repository, /LinkedInUploadManifestCapacityError/);
assert.match(repository, /export async function claimLinkedInUploadManifest/);
assert.match(
  repository,
  /\.eq\("status", "pending"\)\s*\.gt\("expires_at", claimedAt\)\s*\.select\(COLUMNS\)/,
);
assert.match(repository, /expectedMime: row\.expected_mime/);
assert.match(repository, /expectedBytes: Number\(row\.expected_bytes\)/);
assert.match(repository, /export async function markLinkedInUploadManifestCleanupPending/);
assert.match(
  repository,
  /\.in\("status", \["pending", "consumed", "cleanup_pending"\]\)\s*\.gt\("expires_at", updatedAt\)/,
);
assert.match(repository, /export async function listLinkedInUploadManifestsForUser/);
assert.match(repository, /\.gt\("expires_at", asOf\)/);
assert.match(repository, /\.limit\(MAX_USER_MANIFESTS\)/);
assert.match(repository, /export async function listLinkedInUploadManifestsForAccountDeletion/);
assert.match(repository, /export async function detachLinkedInUploadManifestsByIds/);
assert.match(repository, /export async function detachLinkedInUploadManifestsForUser/);
assert.match(repository, /user_id: null/);
assert.match(repository, /original_filename: "redacted"/);
assert.match(repository, /safe_filename: "redacted"/);
assert.match(repository, /export async function listLinkedInUploadCleanupBatch/);
assert.match(repository, /\.lte\("expires_at", asOf\)/);
assert.match(repository, /\.order\("expires_at", \{ ascending: true \}\)/);
assert.match(repository, /\.order\("id", \{ ascending: true \}\)/);
assert.match(repository, /version: 1/);
assert.match(repository, /export async function deleteLinkedInUploadManifestsByIds/);
assert.match(repository, /\.lte\("expires_at", new Date\(\)\.toISOString\(\)\)/);
assert.doesNotMatch(repository, /\.storage\b/);

console.log("LinkedIn upload repository tests passed");
