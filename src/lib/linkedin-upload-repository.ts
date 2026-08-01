import "server-only";

import { createHash } from "node:crypto";

import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export const LINKEDIN_UPLOAD_MANIFEST_KINDS = ["profile", "profile_photo", "banner"] as const;
export type LinkedInUploadManifestKind = (typeof LINKEDIN_UPLOAD_MANIFEST_KINDS)[number];

export const LINKEDIN_UPLOAD_MANIFEST_BUCKETS = [
  "linkedin-coach-archive-staging",
  "linkedin-coach-document-staging",
  "linkedin-coach-media-staging",
] as const;
export type LinkedInUploadManifestBucket = (typeof LINKEDIN_UPLOAD_MANIFEST_BUCKETS)[number];
export type LinkedInUploadManifestStatus = "pending" | "consumed" | "cleanup_pending";

export type LinkedInUploadManifest = {
  id: string;
  userId: string | null;
  ownerKey: string;
  kind: LinkedInUploadManifestKind;
  bucket: LinkedInUploadManifestBucket;
  objectPath: string;
  originalFileName: string;
  safeFileName: string;
  expectedMime: string;
  expectedBytes: number;
  status: LinkedInUploadManifestStatus;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  consumedAt: string | null;
};

export type LinkedInUploadManifestCreateInput = {
  userId: string;
  kind: LinkedInUploadManifestKind;
  bucket: LinkedInUploadManifestBucket;
  objectPath: string;
  originalFileName: string;
  safeFileName: string;
  expectedMime: string;
  expectedBytes: number;
  expiresAt: string;
};

export type LinkedInUploadManifestReference = {
  userId: string;
  kind: LinkedInUploadManifestKind;
  bucket: LinkedInUploadManifestBucket;
  objectPath: string;
};

export type LinkedInUploadCleanupBatch = {
  items: LinkedInUploadManifest[];
  nextCursor: string | null;
  hasMore: boolean;
  asOf: string;
};

type ManifestRow = {
  id: string;
  user_id: string | null;
  owner_key: string;
  kind: LinkedInUploadManifestKind;
  bucket: LinkedInUploadManifestBucket;
  object_path: string;
  original_filename: string;
  safe_filename: string;
  expected_mime: string;
  expected_bytes: number;
  status: LinkedInUploadManifestStatus;
  expires_at: string;
  created_at: string;
  updated_at: string;
  consumed_at: string | null;
};

type CleanupCursor = {
  version: 1;
  asOf: string;
  expiresAt: string;
  id: string;
};

type DbError = { code?: string; message?: string } | null | undefined;

export class LinkedInUploadManifestValidationError extends Error {
  readonly code = "INVALID_LINKEDIN_UPLOAD_MANIFEST";
  readonly status = 400;

  constructor(message: string) {
    super(message);
    this.name = "LinkedInUploadManifestValidationError";
  }
}

export class LinkedInUploadManifestUnavailableError extends Error {
  readonly code = "LINKEDIN_UPLOAD_MANIFEST_UNAVAILABLE";
  readonly status = 503;
  readonly migration = "supabase/migrations/20260723223523_linkedin_upload_manifest.sql";

  constructor() {
    super("Apply the LinkedIn upload manifest migration.");
    this.name = "LinkedInUploadManifestUnavailableError";
  }
}

export class LinkedInUploadManifestRepositoryError extends Error {
  readonly status = 503;

  constructor(
    public readonly code:
      | "LINKEDIN_UPLOAD_MANIFEST_OPERATION_FAILED"
      | "LINKEDIN_UPLOAD_MANIFEST_ROLLBACK_FAILED",
    message: string,
  ) {
    super(message);
    this.name = "LinkedInUploadManifestRepositoryError";
  }
}

export class LinkedInUploadManifestCapacityError extends Error {
  readonly code = "LINKEDIN_UPLOAD_CAPACITY_REACHED";
  readonly status = 429;

  constructor() {
    super("Too many private LinkedIn uploads are still within their short retention window. Try again later.");
    this.name = "LinkedInUploadManifestCapacityError";
  }
}

const TABLE = "linkedin_upload_manifests";
const COLUMNS = [
  "id",
  "user_id",
  "owner_key",
  "kind",
  "bucket",
  "object_path",
  "original_filename",
  "safe_filename",
  "expected_mime",
  "expected_bytes",
  "status",
  "expires_at",
  "created_at",
  "updated_at",
  "consumed_at",
].join(", ");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const OBJECT_PATH =
  /^users\/([A-Za-z0-9_-]{43})\/(profile|profile_photo|banner)\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-upload\.(pdf|zip|png|jpg)$/;
const PROFILE_PDF_BUCKET: LinkedInUploadManifestBucket = "linkedin-coach-document-staging";
const PROFILE_ARCHIVE_BUCKET: LinkedInUploadManifestBucket = "linkedin-coach-archive-staging";
const MEDIA_BUCKET: LinkedInUploadManifestBucket = "linkedin-coach-media-staging";
const MAX_PROFILE_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PROFILE_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const MAX_CLEANUP_BATCH = 100;
const MAX_USER_MANIFESTS = 100;

function requireClient(): NonNullable<ReturnType<typeof getSupabaseAdmin>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new LinkedInUploadManifestUnavailableError();
  return supabase;
}

function dependencyError(error: DbError): Error {
  if (isMissingSchemaError(error)) return new LinkedInUploadManifestUnavailableError();
  if ((error?.message ?? "").includes("LINKEDIN_UPLOAD_CAPACITY_REACHED")) {
    return new LinkedInUploadManifestCapacityError();
  }
  return new LinkedInUploadManifestRepositoryError(
    "LINKEDIN_UPLOAD_MANIFEST_OPERATION_FAILED",
    "LinkedIn upload manifest storage could not complete the request.",
  );
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
}

function isoDate(value: string): string {
  return new Date(value).toISOString();
}

function normalizeUserId(value: unknown): string {
  if (
    typeof value !== "string"
    || value.length < 1
    || value.length > 256
    || value !== value.trim()
    || /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new LinkedInUploadManifestValidationError("The upload owner is invalid.");
  }
  return value;
}

function ownerKey(userId: string): string {
  return createHash("sha256").update(userId, "utf8").digest("base64url");
}

function normalizeReference(input: LinkedInUploadManifestReference): LinkedInUploadManifestReference {
  const userId = normalizeUserId(input?.userId);
  if (!LINKEDIN_UPLOAD_MANIFEST_KINDS.includes(input?.kind)) {
    throw new LinkedInUploadManifestValidationError("The upload kind is invalid.");
  }
  if (!LINKEDIN_UPLOAD_MANIFEST_BUCKETS.includes(input?.bucket)) {
    throw new LinkedInUploadManifestValidationError("The upload bucket is invalid.");
  }
  if (
    typeof input?.objectPath !== "string"
    || input.objectPath.length > 320
    || input.objectPath !== input.objectPath.trim()
  ) {
    throw new LinkedInUploadManifestValidationError("The upload path is invalid.");
  }
  const parsedPath = OBJECT_PATH.exec(input.objectPath);
  const bucketMatchesKind = input.kind === "profile"
    ? input.bucket === PROFILE_PDF_BUCKET || input.bucket === PROFILE_ARCHIVE_BUCKET
    : input.bucket === MEDIA_BUCKET;
  if (
    !parsedPath
    || !bucketMatchesKind
    || parsedPath[1] !== ownerKey(userId)
    || parsedPath[2] !== input.kind
    || (
      input.bucket === PROFILE_PDF_BUCKET
        ? parsedPath[3] !== "pdf"
        : input.bucket === PROFILE_ARCHIVE_BUCKET
          ? parsedPath[3] !== "zip"
          : parsedPath[3] !== "png" && parsedPath[3] !== "jpg"
    )
  ) {
    throw new LinkedInUploadManifestValidationError("The upload path does not match its kind.");
  }
  return {
    userId,
    kind: input.kind,
    bucket: input.bucket,
    objectPath: input.objectPath,
  };
}

function uploadSpec(
  kind: LinkedInUploadManifestKind,
  bucket: LinkedInUploadManifestBucket,
  expectedMime: string,
): { maxBytes: number } | null {
  if (kind === "profile" && bucket === PROFILE_PDF_BUCKET && expectedMime === "application/pdf") {
    return { maxBytes: MAX_PROFILE_PDF_BYTES };
  }
  if (
    kind === "profile"
    && bucket === PROFILE_ARCHIVE_BUCKET
    && (expectedMime === "application/zip" || expectedMime === "application/x-zip-compressed")
  ) {
    return { maxBytes: MAX_PROFILE_ARCHIVE_BYTES };
  }
  if (
    (kind === "profile_photo" || kind === "banner")
    && bucket === MEDIA_BUCKET
    && (expectedMime === "image/jpeg" || expectedMime === "image/png")
  ) {
    return { maxBytes: MAX_MEDIA_BYTES };
  }
  return null;
}

function safeFilenameMatchesMime(fileName: string, expectedMime: string): boolean {
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (expectedMime === "application/pdf") return extension === ".pdf";
  if (expectedMime === "application/zip" || expectedMime === "application/x-zip-compressed") {
    return extension === ".zip";
  }
  if (expectedMime === "image/png") return extension === ".png";
  if (expectedMime === "image/jpeg") return extension === ".jpg" || extension === ".jpeg";
  return false;
}

export function normalizeLinkedInUploadManifestCreateInputs(
  inputs: LinkedInUploadManifestCreateInput[],
  now = new Date(),
): LinkedInUploadManifestCreateInput[] {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > LINKEDIN_UPLOAD_MANIFEST_KINDS.length) {
    throw new LinkedInUploadManifestValidationError("Create between one and three upload manifests.");
  }
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) {
    throw new LinkedInUploadManifestValidationError("The manifest clock is invalid.");
  }

  const normalized = inputs.map((input) => {
    const reference = normalizeReference(input);
    if (
      typeof input.originalFileName !== "string"
      || input.originalFileName.length < 1
      || input.originalFileName.length > 180
      || input.originalFileName !== input.originalFileName.trim()
      || /[\/\\\u0000-\u001f\u007f]/.test(input.originalFileName)
    ) {
      throw new LinkedInUploadManifestValidationError("The original upload filename is invalid.");
    }
    if (typeof input.safeFileName !== "string" || !SAFE_FILE_NAME.test(input.safeFileName)) {
      throw new LinkedInUploadManifestValidationError("The safe upload filename is invalid.");
    }
    const parsedPath = OBJECT_PATH.exec(reference.objectPath);
    if (
      typeof input.expectedMime !== "string"
      || input.expectedMime !== input.expectedMime.trim().toLowerCase()
    ) {
      throw new LinkedInUploadManifestValidationError("The expected upload MIME type is invalid.");
    }
    const spec = uploadSpec(reference.kind, reference.bucket, input.expectedMime);
    if (!spec) {
      throw new LinkedInUploadManifestValidationError("The upload kind, bucket, and MIME type do not match.");
    }
    if (!safeFilenameMatchesMime(input.safeFileName, input.expectedMime)) {
      throw new LinkedInUploadManifestValidationError(
        "The safe upload filename does not match its MIME type.",
      );
    }
    const expectedExtension = input.expectedMime === "application/pdf"
      ? "pdf"
      : input.expectedMime === "application/zip" || input.expectedMime === "application/x-zip-compressed"
        ? "zip"
        : input.expectedMime === "image/png"
          ? "png"
          : "jpg";
    if (!parsedPath || parsedPath[3] !== expectedExtension) {
      throw new LinkedInUploadManifestValidationError("The upload path extension does not match its MIME type.");
    }
    if (
      !Number.isSafeInteger(input.expectedBytes)
      || input.expectedBytes < 1
      || input.expectedBytes > spec.maxBytes
    ) {
      throw new LinkedInUploadManifestValidationError("The expected upload size is invalid.");
    }
    if (!validDate(input.expiresAt) || Date.parse(input.expiresAt) <= nowMs) {
      throw new LinkedInUploadManifestValidationError("The upload manifest expiry must be in the future.");
    }
    return {
      ...reference,
      originalFileName: input.originalFileName,
      safeFileName: input.safeFileName,
      expectedMime: input.expectedMime,
      expectedBytes: input.expectedBytes,
      expiresAt: isoDate(input.expiresAt),
    };
  });

  const owner = normalized[0].userId;
  if (normalized.some((input) => input.userId !== owner)) {
    throw new LinkedInUploadManifestValidationError("A manifest batch must have one owner.");
  }
  if (new Set(normalized.map((input) => input.kind)).size !== normalized.length) {
    throw new LinkedInUploadManifestValidationError("A manifest batch cannot repeat an upload kind.");
  }
  if (new Set(normalized.map((input) => input.objectPath)).size !== normalized.length) {
    throw new LinkedInUploadManifestValidationError("A manifest batch cannot repeat an upload path.");
  }
  return normalized;
}

function manifestFromRow(row: ManifestRow): LinkedInUploadManifest {
  return {
    id: row.id,
    userId: row.user_id,
    ownerKey: row.owner_key,
    kind: row.kind,
    bucket: row.bucket,
    objectPath: row.object_path,
    originalFileName: row.original_filename,
    safeFileName: row.safe_filename,
    expectedMime: row.expected_mime,
    expectedBytes: Number(row.expected_bytes),
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    consumedAt: row.consumed_at,
  };
}

export async function createLinkedInUploadManifests(
  inputs: LinkedInUploadManifestCreateInput[],
): Promise<LinkedInUploadManifest[]> {
  const normalized = normalizeLinkedInUploadManifestCreateInputs(inputs);
  const supabase = requireClient();
  const owner = normalized[0].userId;
  const rows = normalized.map((input) => ({
    kind: input.kind,
    bucket: input.bucket,
    object_path: input.objectPath,
    original_filename: input.originalFileName,
    safe_filename: input.safeFileName,
    expected_mime: input.expectedMime,
    expected_bytes: input.expectedBytes,
    expires_at: input.expiresAt,
  }));

  // The database function locks the account row, checks active capacity, and
  // inserts the complete batch in one transaction. Concurrent browser tabs
  // therefore cannot reserve against the same stale capacity snapshot.
  const { data, error } = await supabase.rpc("reserve_linkedin_upload_manifests", {
    p_user_id: owner,
    p_owner_key: ownerKey(owner),
    p_manifests: rows,
  });
  if (error || !data || data.length !== rows.length) {
    if (error) throw dependencyError(error);
    throw new LinkedInUploadManifestRepositoryError(
      "LINKEDIN_UPLOAD_MANIFEST_OPERATION_FAILED",
      "The complete LinkedIn upload manifest batch was not returned.",
    );
  }

  const saved = new Map(
    (data as unknown as ManifestRow[]).map((row) => [row.object_path, manifestFromRow(row)]),
  );
  return normalized.map((input) => {
    const manifest = saved.get(input.objectPath);
    if (!manifest) {
      throw new LinkedInUploadManifestRepositoryError(
        "LINKEDIN_UPLOAD_MANIFEST_OPERATION_FAILED",
        "The complete LinkedIn upload manifest batch was not returned.",
      );
    }
    return manifest;
  });
}

export async function claimLinkedInUploadManifest(
  input: LinkedInUploadManifestReference,
): Promise<LinkedInUploadManifest | null> {
  const reference = normalizeReference(input);
  const claimedAt = new Date().toISOString();
  const { data, error } = await requireClient()
    .from(TABLE)
    .update({
      status: "consumed",
      consumed_at: claimedAt,
      updated_at: claimedAt,
    })
    .eq("user_id", reference.userId)
    .eq("kind", reference.kind)
    .eq("bucket", reference.bucket)
    .eq("object_path", reference.objectPath)
    .eq("status", "pending")
    .gt("expires_at", claimedAt)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw dependencyError(error);
  return data ? manifestFromRow(data as unknown as ManifestRow) : null;
}

export async function markLinkedInUploadManifestCleanupPending(
  input: LinkedInUploadManifestReference,
): Promise<LinkedInUploadManifest | null> {
  const reference = normalizeReference(input);
  const updatedAt = new Date().toISOString();
  const { data, error } = await requireClient()
    .from(TABLE)
    .update({ status: "cleanup_pending", updated_at: updatedAt })
    .eq("user_id", reference.userId)
    .eq("kind", reference.kind)
    .eq("bucket", reference.bucket)
    .eq("object_path", reference.objectPath)
    .in("status", ["pending", "consumed", "cleanup_pending"])
    .gt("expires_at", updatedAt)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw dependencyError(error);
  return data ? manifestFromRow(data as unknown as ManifestRow) : null;
}

export async function listLinkedInUploadManifestsForUser(
  userId: string,
): Promise<LinkedInUploadManifest[]> {
  const asOf = new Date().toISOString();
  const { data, error } = await requireClient()
    .from(TABLE)
    .select(COLUMNS)
    .eq("user_id", normalizeUserId(userId))
    .gt("expires_at", asOf)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(MAX_USER_MANIFESTS);
  if (error) throw dependencyError(error);
  return ((data ?? []) as unknown as ManifestRow[]).map(manifestFromRow);
}

export async function listLinkedInUploadManifestsForAccountDeletion(
  userId: string,
  limit = MAX_CLEANUP_BATCH,
): Promise<LinkedInUploadManifest[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_CLEANUP_BATCH) {
    throw new LinkedInUploadManifestValidationError(
      `The account cleanup batch limit must be between 1 and ${MAX_CLEANUP_BATCH}.`,
    );
  }
  const { data, error } = await requireClient()
    .from(TABLE)
    .select(COLUMNS)
    .eq("user_id", normalizeUserId(userId))
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(limit);
  if (error) throw dependencyError(error);
  return ((data ?? []) as unknown as ManifestRow[]).map(manifestFromRow);
}

export async function detachLinkedInUploadManifestsByIds(
  userId: string,
  ids: string[],
): Promise<number> {
  if (!Array.isArray(ids) || ids.length > MAX_CLEANUP_BATCH || ids.some((id) => !UUID.test(id))) {
    throw new LinkedInUploadManifestValidationError(
      `Detach at most ${MAX_CLEANUP_BATCH} valid upload manifest IDs.`,
    );
  }
  const uniqueIds = [...new Set(ids.map((id) => id.toLowerCase()))];
  if (uniqueIds.length === 0) return 0;
  const updatedAt = new Date().toISOString();
  const { data, error } = await requireClient()
    .from(TABLE)
    .update({
      user_id: null,
      original_filename: "redacted",
      safe_filename: "redacted",
      updated_at: updatedAt,
    })
    .eq("user_id", normalizeUserId(userId))
    .in("id", uniqueIds)
    .select("id");
  if (error) throw dependencyError(error);
  return data?.length ?? 0;
}

export async function detachLinkedInUploadManifestsForUser(userId: string): Promise<number> {
  const updatedAt = new Date().toISOString();
  const { data, error } = await requireClient()
    .from(TABLE)
    .update({
      user_id: null,
      original_filename: "redacted",
      safe_filename: "redacted",
      updated_at: updatedAt,
    })
    .eq("user_id", normalizeUserId(userId))
    .select("id");
  if (error) throw dependencyError(error);
  return data?.length ?? 0;
}

export function encodeLinkedInUploadCleanupCursor(cursor: {
  asOf: string;
  expiresAt: string;
  id: string;
}): string {
  if (!validDate(cursor.asOf) || !validDate(cursor.expiresAt) || !UUID.test(cursor.id)) {
    throw new LinkedInUploadManifestValidationError("The cleanup cursor is invalid.");
  }
  const payload: CleanupCursor = {
    version: 1,
    asOf: isoDate(cursor.asOf),
    expiresAt: isoDate(cursor.expiresAt),
    id: cursor.id.toLowerCase(),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeLinkedInUploadCleanupCursor(value?: string | null): CleanupCursor | null {
  if (!value || value.length > 512) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<CleanupCursor>;
    if (
      parsed.version !== 1
      || !validDate(parsed.asOf)
      || !validDate(parsed.expiresAt)
      || typeof parsed.id !== "string"
      || !UUID.test(parsed.id)
    ) {
      return null;
    }
    return {
      version: 1,
      asOf: isoDate(parsed.asOf),
      expiresAt: isoDate(parsed.expiresAt),
      id: parsed.id.toLowerCase(),
    };
  } catch {
    return null;
  }
}

export async function listLinkedInUploadCleanupBatch(input: {
  limit?: number;
  cursor?: string | null;
} = {}): Promise<LinkedInUploadCleanupBatch> {
  const requestedLimit = input.limit == null ? 50 : Number(input.limit);
  if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > MAX_CLEANUP_BATCH) {
    throw new LinkedInUploadManifestValidationError(
      `The cleanup batch limit must be between 1 and ${MAX_CLEANUP_BATCH}.`,
    );
  }
  const cursor = decodeLinkedInUploadCleanupCursor(input.cursor);
  if (input.cursor && !cursor) {
    throw new LinkedInUploadManifestValidationError("The cleanup cursor is invalid.");
  }
  const asOf = cursor?.asOf ?? new Date().toISOString();
  let query = requireClient()
    .from(TABLE)
    .select(COLUMNS)
    .lte("expires_at", asOf)
    .order("expires_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(requestedLimit + 1);
  if (cursor) {
    query = query.or(
      `expires_at.gt.${cursor.expiresAt},and(expires_at.eq.${cursor.expiresAt},id.gt.${cursor.id})`,
    );
  }
  const { data, error } = await query;
  if (error) throw dependencyError(error);
  const rows = (data ?? []) as unknown as ManifestRow[];
  const page = rows.slice(0, requestedLimit).map(manifestFromRow);
  const hasMore = rows.length > requestedLimit;
  const last = page.at(-1);
  return {
    items: page,
    nextCursor: hasMore && last
      ? encodeLinkedInUploadCleanupCursor({
          asOf,
          expiresAt: last.expiresAt,
          id: last.id,
        })
      : null,
    hasMore,
    asOf,
  };
}

export async function deleteLinkedInUploadManifestsByIds(ids: string[]): Promise<number> {
  if (!Array.isArray(ids) || ids.length > MAX_CLEANUP_BATCH || ids.some((id) => !UUID.test(id))) {
    throw new LinkedInUploadManifestValidationError(
      `Delete at most ${MAX_CLEANUP_BATCH} valid upload manifest IDs.`,
    );
  }
  const uniqueIds = [...new Set(ids.map((id) => id.toLowerCase()))];
  if (uniqueIds.length === 0) return 0;
  const { data, error } = await requireClient()
    .from(TABLE)
    .delete()
    .in("id", uniqueIds)
    .lte("expires_at", new Date().toISOString())
    .select("id");
  if (error) throw dependencyError(error);
  return data?.length ?? 0;
}
