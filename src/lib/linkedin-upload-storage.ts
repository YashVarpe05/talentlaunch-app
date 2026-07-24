import "server-only";

import { createHash, randomUUID } from "node:crypto";

import {
  claimLinkedInUploadManifest,
  createLinkedInUploadManifests,
  deleteLinkedInUploadManifestsByIds,
  detachLinkedInUploadManifestsByIds,
  LinkedInUploadManifestCapacityError,
  LinkedInUploadManifestRepositoryError,
  LinkedInUploadManifestUnavailableError,
  LinkedInUploadManifestValidationError,
  listLinkedInUploadCleanupBatch,
  listLinkedInUploadManifestsForAccountDeletion,
  markLinkedInUploadManifestCleanupPending,
  type LinkedInUploadManifest,
} from "./linkedin-upload-repository";
import { isMissingStorageBucketError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export const LINKEDIN_UPLOAD_BUCKETS = {
  profileZip: "linkedin-coach-archive-staging",
  profilePdf: "linkedin-coach-document-staging",
  media: "linkedin-coach-media-staging",
} as const;
export const LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS = 2 * 60 * 60;
export const LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS = 3 * 60 * 60;
const LINKEDIN_UPLOAD_TOKEN_EXPIRY_SAFETY_SECONDS = 5 * 60;
const LINKEDIN_UPLOAD_EXPIRED_TOKEN_WINDOW_SECONDS =
  LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS
  - LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS
  - LINKEDIN_UPLOAD_TOKEN_EXPIRY_SAFETY_SECONDS;
export const MAX_LINKEDIN_PROFILE_ZIP_BYTES = 20 * 1024 * 1024;
export const MAX_LINKEDIN_PROFILE_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_LINKEDIN_IMAGE_BYTES = 8 * 1024 * 1024;

export const LINKEDIN_UPLOAD_KINDS = ["profile", "profile_photo", "banner"] as const;
export type LinkedInUploadKind = (typeof LINKEDIN_UPLOAD_KINDS)[number];

export type LinkedInUploadDeclaration = {
  kind: LinkedInUploadKind;
  fileName: string;
  mimeType: string;
  byteSize: number;
};

export type ValidatedLinkedInUploadDeclaration = LinkedInUploadDeclaration & {
  originalFileName: string;
  maxBytes: number;
};

export type LinkedInUploadReference = {
  kind: LinkedInUploadKind;
  objectPath: string;
};

export type LinkedInSignedUploadTarget = LinkedInUploadReference & {
  signedUrl: string;
  expiresAt: string;
  fileName: string;
  contentType: string;
  maxBytes: number;
};

export type DownloadedLinkedInUpload = LinkedInUploadReference & {
  bytes: Uint8Array;
  fileName: string;
  contentType: string;
};

export type LinkedInUploadPurgeResult = {
  scannedObjects: number;
  removedObjects: number;
  truncated: boolean;
};

export type LinkedInUploadLifecycleDependencies = {
  now: () => number;
  claimManifest: typeof claimLinkedInUploadManifest;
  markCleanupPending: typeof markLinkedInUploadManifestCleanupPending;
  downloadObject: (
    bucket: LinkedInUploadBucket,
    objectPath: string,
  ) => Promise<{ data: Blob | null; error: unknown }>;
  sealObject: (manifest: LinkedInUploadManifest) => Promise<void>;
  removeObjects: (manifests: LinkedInUploadManifest[]) => Promise<void>;
  listCleanupBatch: typeof listLinkedInUploadCleanupBatch;
  deleteManifestsByIds: typeof deleteLinkedInUploadManifestsByIds;
};

export class LinkedInUploadValidationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "LinkedInUploadValidationError";
  }
}

export class LinkedInUploadStorageError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 503,
  ) {
    super(message);
    this.name = "LinkedInUploadStorageError";
  }
}

const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "image/jpeg",
  "image/png",
] as const;
type LinkedInUploadBucket = (typeof LINKEDIN_UPLOAD_BUCKETS)[keyof typeof LINKEDIN_UPLOAD_BUCKETS];
const BUCKET_SPECS: Record<LinkedInUploadBucket, { fileSizeLimit: number; allowedMimeTypes: string[] }> = {
  [LINKEDIN_UPLOAD_BUCKETS.profileZip]: {
    fileSizeLimit: MAX_LINKEDIN_PROFILE_ZIP_BYTES,
    allowedMimeTypes: ["application/zip", "application/x-zip-compressed"],
  },
  [LINKEDIN_UPLOAD_BUCKETS.profilePdf]: {
    fileSizeLimit: MAX_LINKEDIN_PROFILE_PDF_BYTES,
    allowedMimeTypes: ["application/pdf"],
  },
  [LINKEDIN_UPLOAD_BUCKETS.media]: {
    fileSizeLimit: MAX_LINKEDIN_IMAGE_BYTES,
    allowedMimeTypes: ["image/jpeg", "image/png"],
  },
};
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OWNER_KEY = /^[A-Za-z0-9_-]{43}$/;
const STORED_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const STAGED_OBJECT_FILE_NAME = /^upload\.(pdf|zip|png|jpg)$/;
const DECLARATION_KEYS = new Set(["kind", "fileName", "mimeType", "byteSize"]);
const REFERENCE_KEYS = new Set(["kind", "objectPath"]);
const PURGE_BATCH_SIZE = 100;
const MAX_PURGE_BATCHES = 10;
const MAX_ACCOUNT_CLEANUP_BATCHES = 20;
const SEAL_CONCURRENCY = 5;

const ensuredBuckets = new Set<LinkedInUploadBucket>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

function validateUserId(userId: string): string {
  if (
    typeof userId !== "string"
    || userId.length < 1
    || userId.length > 256
    || userId !== userId.trim()
    || /[\u0000-\u001f\u007f]/.test(userId)
  ) {
    throw new LinkedInUploadValidationError("INVALID_UPLOAD_OWNER", "The upload owner is invalid.");
  }
  return userId;
}

function ownerKey(userId: string): string {
  return createHash("sha256").update(validateUserId(userId), "utf8").digest("base64url");
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index > 0 ? fileName.slice(index).toLowerCase() : "";
}

function sanitizeFileName(fileName: string): string {
  const extension = extensionOf(fileName);
  const stem = fileName.slice(0, fileName.length - extension.length)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, Math.max(1, 120 - extension.length));
  const safe = `${stem || "upload"}${extension}`;
  return STORED_FILE_NAME.test(safe) ? safe : `upload${extension}`;
}

function kindIsValid(value: unknown): value is LinkedInUploadKind {
  return typeof value === "string" && LINKEDIN_UPLOAD_KINDS.includes(value as LinkedInUploadKind);
}

function declarationSpec(
  kind: LinkedInUploadKind,
  fileName: string,
  mimeType: string,
): { maxBytes: number } | null {
  const extension = extensionOf(fileName);
  if (kind === "profile") {
    if (extension === ".pdf" && mimeType === "application/pdf") {
      return { maxBytes: MAX_LINKEDIN_PROFILE_PDF_BYTES };
    }
    if (
      extension === ".zip"
      && (mimeType === "application/zip" || mimeType === "application/x-zip-compressed")
    ) {
      return { maxBytes: MAX_LINKEDIN_PROFILE_ZIP_BYTES };
    }
    return null;
  }
  if (extension === ".png" && mimeType === "image/png") {
    return { maxBytes: MAX_LINKEDIN_IMAGE_BYTES };
  }
  if ((extension === ".jpg" || extension === ".jpeg") && mimeType === "image/jpeg") {
    return { maxBytes: MAX_LINKEDIN_IMAGE_BYTES };
  }
  return null;
}

function bucketForUpload(kind: LinkedInUploadKind, fileName: string): LinkedInUploadBucket | null {
  const extension = extensionOf(fileName);
  if (kind === "profile") {
    if (extension === ".zip") return LINKEDIN_UPLOAD_BUCKETS.profileZip;
    if (extension === ".pdf") return LINKEDIN_UPLOAD_BUCKETS.profilePdf;
    return null;
  }
  return extension === ".png" || extension === ".jpg" || extension === ".jpeg"
    ? LINKEDIN_UPLOAD_BUCKETS.media
    : null;
}

export function validateLinkedInUploadDeclaration(
  value: unknown,
): ValidatedLinkedInUploadDeclaration {
  if (!isRecord(value) || !hasOnlyKeys(value, DECLARATION_KEYS)) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_DECLARATION",
      "Each upload must declare only kind, fileName, mimeType, and byteSize.",
    );
  }
  if (!kindIsValid(value.kind)) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_KIND",
      "Upload kind must be profile, profile_photo, or banner.",
    );
  }
  if (
    typeof value.fileName !== "string"
    || value.fileName.length < 1
    || value.fileName.length > 180
    || value.fileName !== value.fileName.trim()
    || value.fileName === "."
    || value.fileName === ".."
    || /[\/\\\u0000-\u001f\u007f]/.test(value.fileName)
  ) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_FILENAME",
      "Upload fileName must be a plain file name with no path or control characters.",
    );
  }
  if (
    typeof value.mimeType !== "string"
    || value.mimeType !== value.mimeType.trim().toLowerCase()
    || !ACCEPTED_MIME_TYPES.includes(value.mimeType as (typeof ACCEPTED_MIME_TYPES)[number])
  ) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_MIME",
      "Upload mimeType is not supported.",
    );
  }
  const spec = declarationSpec(value.kind, value.fileName, value.mimeType);
  if (!spec) {
    throw new LinkedInUploadValidationError(
      "UPLOAD_TYPE_MISMATCH",
      "The file extension, MIME type, and upload kind do not match.",
    );
  }
  if (!Number.isSafeInteger(value.byteSize) || Number(value.byteSize) < 1) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_SIZE",
      "Upload byteSize must be a positive integer.",
    );
  }
  if (Number(value.byteSize) > spec.maxBytes) {
    throw new LinkedInUploadValidationError(
      "UPLOAD_TOO_LARGE",
      `The declared upload exceeds the ${Math.floor(spec.maxBytes / (1024 * 1024))} MB limit.`,
      413,
    );
  }
  return {
    kind: value.kind,
    originalFileName: value.fileName,
    fileName: sanitizeFileName(value.fileName),
    mimeType: value.mimeType,
    byteSize: Number(value.byteSize),
    maxBytes: spec.maxBytes,
  };
}

export function validateLinkedInUploadDeclarations(
  value: unknown,
): ValidatedLinkedInUploadDeclaration[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > LINKEDIN_UPLOAD_KINDS.length) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_DECLARATIONS",
      "Declare between one and three LinkedIn Coach uploads.",
    );
  }
  const declarations = value.map(validateLinkedInUploadDeclaration);
  if (new Set(declarations.map((declaration) => declaration.kind)).size !== declarations.length) {
    throw new LinkedInUploadValidationError(
      "DUPLICATE_UPLOAD_KIND",
      "Declare no more than one upload for each kind.",
    );
  }
  return declarations;
}

function validateLinkedInUploadReferences(value: unknown): LinkedInUploadReference[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > LINKEDIN_UPLOAD_KINDS.length) {
    throw new LinkedInUploadValidationError(
      "INVALID_UPLOAD_REFERENCES",
      "Provide between one and three LinkedIn Coach upload references.",
    );
  }
  const references = value.map((item) => {
    if (!isRecord(item) || !hasOnlyKeys(item, REFERENCE_KEYS) || !kindIsValid(item.kind)) {
      throw new LinkedInUploadValidationError(
        "INVALID_UPLOAD_REFERENCE",
        "Each upload reference must contain only a valid kind and objectPath.",
      );
    }
    if (
      typeof item.objectPath !== "string"
      || item.objectPath.length < 1
      || item.objectPath.length > 320
      || item.objectPath !== item.objectPath.trim()
    ) {
      throw new LinkedInUploadValidationError(
        "INVALID_UPLOAD_PATH",
        "The staged upload path is invalid.",
      );
    }
    return { kind: item.kind, objectPath: item.objectPath };
  });
  if (new Set(references.map((reference) => reference.kind)).size !== references.length) {
    throw new LinkedInUploadValidationError(
      "DUPLICATE_UPLOAD_KIND",
      "Provide no more than one upload reference for each kind.",
    );
  }
  return references;
}

export function createLinkedInUploadObjectPath(
  userId: string,
  declaration: Pick<ValidatedLinkedInUploadDeclaration, "kind" | "fileName">,
): string {
  if (!kindIsValid(declaration.kind) || !STORED_FILE_NAME.test(declaration.fileName)) {
    throw new LinkedInUploadValidationError("INVALID_UPLOAD_DECLARATION", "The upload declaration is invalid.");
  }
  const extension = extensionOf(declaration.fileName) === ".jpeg" ? ".jpg" : extensionOf(declaration.fileName);
  return `users/${ownerKey(userId)}/${declaration.kind}/${randomUUID()}-upload${extension}`;
}

function parseLinkedInUploadPath(
  objectPath: string,
): { owner: string; kind: LinkedInUploadKind; fileName: string } | null {
  if (
    typeof objectPath !== "string"
    || objectPath.length < 1
    || objectPath.length > 320
    || objectPath.startsWith("/")
    || objectPath.includes("\\")
  ) {
    return null;
  }
  const parts = objectPath.split("/");
  if (
    parts.length !== 4
    || parts[0] !== "users"
    || !OWNER_KEY.test(parts[1])
    || !kindIsValid(parts[2])
  ) {
    return null;
  }
  const separator = parts[3].indexOf("-");
  const uuid = parts[3].slice(0, 36);
  const fileName = parts[3].slice(37);
  if (
    separator < 0
    || !UUID_V4.test(uuid)
    || parts[3][36] !== "-"
    || !STAGED_OBJECT_FILE_NAME.test(fileName)
  ) {
    return null;
  }
  return { owner: parts[1], kind: parts[2], fileName };
}

export function isOwnedLinkedInUploadPath(
  userId: string,
  kind: LinkedInUploadKind,
  objectPath: string,
): boolean {
  try {
    const parsed = parseLinkedInUploadPath(objectPath);
    return Boolean(parsed && parsed.owner === ownerKey(userId) && parsed.kind === kind);
  } catch {
    return false;
  }
}

function requiredClient(): NonNullable<ReturnType<typeof getSupabaseAdmin>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new LinkedInUploadStorageError(
      "LINKEDIN_UPLOAD_STORAGE_UNAVAILABLE",
      "LinkedIn upload storage is not configured.",
    );
  }
  return supabase;
}

async function ensureBucket(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  bucket: LinkedInUploadBucket,
): Promise<void> {
  if (ensuredBuckets.has(bucket)) return;
  const { data, error: lookupError } = await supabase.storage.getBucket(bucket);
  if (lookupError && !isMissingStorageBucketError(lookupError)) {
    throw new LinkedInUploadStorageError(
      "LINKEDIN_UPLOAD_BUCKET_UNAVAILABLE",
      "LinkedIn upload storage is unavailable.",
    );
  }
  const spec = BUCKET_SPECS[bucket];
  const options = {
    public: false,
    fileSizeLimit: spec.fileSizeLimit,
    allowedMimeTypes: spec.allowedMimeTypes,
  };
  const { error } = data
    ? await supabase.storage.updateBucket(bucket, options)
    : await supabase.storage.createBucket(bucket, options);
  if (error && !/already exists/i.test(error.message)) {
    throw new LinkedInUploadStorageError(
      "LINKEDIN_UPLOAD_BUCKET_UNAVAILABLE",
      "LinkedIn upload storage is unavailable.",
    );
  }
  ensuredBuckets.add(bucket);
}

async function manifestOperation<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof LinkedInUploadManifestCapacityError) {
      throw new LinkedInUploadStorageError(error.code, error.message, error.status);
    }
    if (
      error instanceof LinkedInUploadManifestUnavailableError
      || error instanceof LinkedInUploadManifestRepositoryError
      || error instanceof LinkedInUploadManifestValidationError
    ) {
      throw new LinkedInUploadStorageError(error.code, error.message);
    }
    throw error;
  }
}

export function isMissingLinkedInStorageObjectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as Record<string, unknown>;
  const status = Number(record.status ?? record.statusCode);
  const code = String(record.code ?? record.statusCode ?? "").toLowerCase();
  const message = String(record.message ?? "").toLowerCase();
  return status === 404
    || code === "404"
    || code === "not_found"
    || code === "nosuchkey"
    || (message.includes("object") && message.includes("not found"));
}

async function sealManifestObject(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  manifest: LinkedInUploadManifest,
): Promise<void> {
  const bucket = manifest.bucket as LinkedInUploadBucket;
  await ensureBucket(supabase, bucket);
  const blocker = new Blob(["0"], { type: manifest.expectedMime });
  const { error } = await supabase.storage.from(bucket).upload(
    manifest.objectPath,
    blocker,
    {
      upsert: true,
      contentType: manifest.expectedMime,
      cacheControl: "0",
    },
  );
  if (error) {
    throw new LinkedInUploadStorageError(
      "LINKEDIN_UPLOAD_SEAL_FAILED",
      "The private LinkedIn upload could not be safely closed.",
    );
  }
}

export async function createLinkedInSignedUploadTargets(
  userId: string,
  input: unknown,
): Promise<LinkedInSignedUploadTarget[]> {
  validateUserId(userId);
  const declarations = validateLinkedInUploadDeclarations(input);
  const supabase = requiredClient();
  const now = Date.now();
  const expiresAt = new Date(now + LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS * 1_000).toISOString();
  const manifestExpiresAt = new Date(now + LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS * 1_000).toISOString();
  const plans = declarations.map((declaration) => {
    const bucket = bucketForUpload(declaration.kind, declaration.fileName);
    if (!bucket) {
      throw new LinkedInUploadValidationError(
        "UPLOAD_TYPE_MISMATCH",
        "The upload kind and filename do not select a valid private bucket.",
      );
    }
    return {
      declaration,
      bucket,
      objectPath: createLinkedInUploadObjectPath(userId, declaration),
    };
  });
  for (const bucket of new Set(plans.map((plan) => plan.bucket))) {
    await ensureBucket(supabase, bucket);
  }
  await manifestOperation(() => createLinkedInUploadManifests(plans.map(({ declaration, bucket, objectPath }) => ({
    userId,
    kind: declaration.kind,
    bucket,
    objectPath,
    originalFileName: declaration.originalFileName,
    safeFileName: declaration.fileName,
    expectedMime: declaration.mimeType,
    expectedBytes: declaration.byteSize,
    expiresAt: manifestExpiresAt,
  }))));

  const targets: LinkedInSignedUploadTarget[] = [];
  for (const { declaration, bucket, objectPath } of plans) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUploadUrl(objectPath, { upsert: false });
    if (error || !data) {
      throw new LinkedInUploadStorageError(
        "LINKEDIN_UPLOAD_TARGET_FAILED",
        "A private LinkedIn upload target could not be created.",
      );
    }
    targets.push({
      kind: declaration.kind,
      objectPath,
      signedUrl: data.signedUrl,
      expiresAt,
      fileName: declaration.fileName,
      contentType: declaration.mimeType,
      maxBytes: declaration.maxBytes,
    });
  }
  return targets;
}

async function removeManifestObjects(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  manifests: LinkedInUploadManifest[],
): Promise<void> {
  const pathsByBucket = new Map<LinkedInUploadBucket, LinkedInUploadManifest[]>();
  for (const manifest of manifests) {
    const bucket = manifest.bucket as LinkedInUploadBucket;
    pathsByBucket.set(bucket, [...(pathsByBucket.get(bucket) ?? []), manifest]);
  }
  for (const [bucket, bucketManifests] of pathsByBucket) {
    const { data: bucketData, error: bucketError } = await supabase.storage.getBucket(bucket);
    if (bucketError && !isMissingStorageBucketError(bucketError)) {
      throw new LinkedInUploadStorageError(
        "LINKEDIN_UPLOAD_BUCKET_UNAVAILABLE",
        "LinkedIn upload storage is unavailable.",
      );
    }
    if (!bucketData) continue;
    const { error } = await supabase.storage.from(bucket).remove(
      bucketManifests.map((manifest) => manifest.objectPath),
    );
    if (error && !isMissingStorageBucketError(error) && !isMissingLinkedInStorageObjectError(error)) {
      throw new LinkedInUploadStorageError(
        "LINKEDIN_UPLOAD_REMOVE_FAILED",
        "Staged LinkedIn uploads could not be removed.",
      );
    }
  }
}

export function createLinkedInUploadLifecycle(
  dependencies: LinkedInUploadLifecycleDependencies,
) {
  async function sealManifestReferences(
    userId: string,
    references: LinkedInUploadReference[],
  ): Promise<void> {
    if (references.length === 0) return;
    for (let index = 0; index < references.length; index += SEAL_CONCURRENCY) {
      await Promise.all(references.slice(index, index + SEAL_CONCURRENCY).map(async (reference) => {
        const parsed = parseLinkedInUploadPath(reference.objectPath);
        const bucket = parsed ? bucketForUpload(reference.kind, parsed.fileName) : null;
        if (!bucket) {
          throw new LinkedInUploadValidationError(
            "INVALID_UPLOAD_PATH",
            "The staged upload path does not select a valid private bucket.",
          );
        }
        const manifest = await manifestOperation(() => dependencies.markCleanupPending({
          userId,
          kind: reference.kind,
          bucket,
          objectPath: reference.objectPath,
        }));
        if (!manifest) return;
        const remainingMs = Date.parse(manifest.expiresAt) - dependencies.now();
        if (remainingMs <= LINKEDIN_UPLOAD_EXPIRED_TOKEN_WINDOW_SECONDS * 1_000) {
          await dependencies.removeObjects([manifest]);
        } else {
          await dependencies.sealObject(manifest);
        }
      }));
    }
  }

  async function download(
    userId: string,
    kind: LinkedInUploadKind,
    objectPath: string,
  ): Promise<DownloadedLinkedInUpload | null> {
    if (!isOwnedLinkedInUploadPath(userId, kind, objectPath)) return null;
    const parsed = parseLinkedInUploadPath(objectPath);
    if (!parsed) return null;
    const bucket = bucketForUpload(kind, parsed.fileName);
    if (!bucket) return null;
    const manifest = await manifestOperation(() => dependencies.claimManifest({
      userId,
      kind,
      bucket,
      objectPath,
    }));
    if (!manifest) return null;
    const { data, error } = await dependencies.downloadObject(bucket, objectPath);
    if (error) {
      if (isMissingLinkedInStorageObjectError(error) || isMissingStorageBucketError(error)) return null;
      throw new LinkedInUploadStorageError(
        "LINKEDIN_UPLOAD_DOWNLOAD_FAILED",
        "Private LinkedIn evidence storage is temporarily unavailable.",
      );
    }
    if (
      !data
      || data.size !== manifest.expectedBytes
      || data.type.trim().toLowerCase() !== manifest.expectedMime
    ) {
      return null;
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (bytes.byteLength !== manifest.expectedBytes) return null;
    return {
      kind,
      objectPath,
      bytes,
      fileName: manifest.safeFileName,
      contentType: manifest.expectedMime,
    };
  }

  async function remove(userId: string, input: unknown): Promise<boolean> {
    const references = validateLinkedInUploadReferences(input);
    if (references.some((reference) => !isOwnedLinkedInUploadPath(userId, reference.kind, reference.objectPath))) {
      throw new LinkedInUploadValidationError(
        "UPLOAD_OWNERSHIP_MISMATCH",
        "One or more staged uploads do not belong to this user or upload kind.",
        403,
      );
    }
    await sealManifestReferences(userId, references);
    return true;
  }

  async function purge(): Promise<LinkedInUploadPurgeResult> {
    let scannedObjects = 0;
    let removedObjects = 0;
    let truncated = false;
    let cursor: string | null = null;

    for (let batchIndex = 0; batchIndex < MAX_PURGE_BATCHES; batchIndex += 1) {
      const batch = await manifestOperation(() => dependencies.listCleanupBatch({
        limit: PURGE_BATCH_SIZE,
        cursor,
      }));
      if (batch.items.length === 0) {
        truncated = false;
        break;
      }

      scannedObjects += batch.items.length;
      await dependencies.removeObjects(batch.items);

      const deleted = await manifestOperation(() => dependencies.deleteManifestsByIds(
        batch.items.map((manifest) => manifest.id),
      ));
      if (deleted !== batch.items.length) {
        throw new LinkedInUploadStorageError(
          "LINKEDIN_UPLOAD_MANIFEST_DELETE_FAILED",
          "Expired LinkedIn upload cleanup could not be finalized.",
        );
      }
      removedObjects += deleted;
      truncated = batch.hasMore;
      if (!batch.hasMore || !batch.nextCursor) break;
      cursor = batch.nextCursor;
    }
    return { scannedObjects, removedObjects, truncated };
  }

  return {
    downloadLinkedInUpload: download,
    removeLinkedInUploads: remove,
    purgeExpiredLinkedInUploads: purge,
  };
}

const linkedInUploadLifecycle = createLinkedInUploadLifecycle({
  now: Date.now,
  claimManifest: claimLinkedInUploadManifest,
  markCleanupPending: markLinkedInUploadManifestCleanupPending,
  downloadObject: async (bucket, objectPath) => requiredClient().storage.from(bucket).download(objectPath),
  sealObject: async (manifest) => sealManifestObject(requiredClient(), manifest),
  removeObjects: async (manifests) => removeManifestObjects(requiredClient(), manifests),
  listCleanupBatch: listLinkedInUploadCleanupBatch,
  deleteManifestsByIds: deleteLinkedInUploadManifestsByIds,
});

export async function downloadLinkedInUpload(
  userId: string,
  kind: LinkedInUploadKind,
  objectPath: string,
): Promise<DownloadedLinkedInUpload | null> {
  return linkedInUploadLifecycle.downloadLinkedInUpload(userId, kind, objectPath);
}

export async function removeLinkedInUploads(
  userId: string,
  input: unknown,
): Promise<boolean> {
  return linkedInUploadLifecycle.removeLinkedInUploads(userId, input);
}

export async function deleteLinkedInUploadsForUser(userId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return true;
  for (let batchIndex = 0; batchIndex < MAX_ACCOUNT_CLEANUP_BATCHES; batchIndex += 1) {
    const manifests = await manifestOperation(() => listLinkedInUploadManifestsForAccountDeletion(
      userId,
      PURGE_BATCH_SIZE,
    ));
    if (manifests.length === 0) return true;

    const now = Date.now();
    const expiredTokenWindowMs = LINKEDIN_UPLOAD_EXPIRED_TOKEN_WINDOW_SECONDS * 1_000;
    const requiresBlocker = manifests.filter(
      (manifest) => Date.parse(manifest.expiresAt) - now > expiredTokenWindowMs,
    );
    const safeToRemove = manifests.filter(
      (manifest) => Date.parse(manifest.expiresAt) - now <= expiredTokenWindowMs,
    );
    if (requiresBlocker.length) {
      await linkedInUploadLifecycle.removeLinkedInUploads(
        userId,
        requiresBlocker.map((manifest) => ({ kind: manifest.kind, objectPath: manifest.objectPath })),
      );
      const detached = await manifestOperation(() => detachLinkedInUploadManifestsByIds(
        userId,
        requiresBlocker.map((manifest) => manifest.id),
      ));
      if (detached !== requiresBlocker.length) {
        throw new LinkedInUploadStorageError(
          "LINKEDIN_UPLOAD_ACCOUNT_CLEANUP_FAILED",
          "Private LinkedIn upload ownership could not be safely detached.",
        );
      }
    }
    if (safeToRemove.length) {
      await removeManifestObjects(supabase, safeToRemove);
      const expired = safeToRemove.filter((manifest) => Date.parse(manifest.expiresAt) <= now);
      const awaitingExpiry = safeToRemove.filter((manifest) => Date.parse(manifest.expiresAt) > now);
      const deleted = await manifestOperation(() => deleteLinkedInUploadManifestsByIds(
        expired.map((manifest) => manifest.id),
      ));
      if (deleted !== expired.length) {
        throw new LinkedInUploadStorageError(
          "LINKEDIN_UPLOAD_ACCOUNT_CLEANUP_FAILED",
          "Expired private LinkedIn uploads could not be finalized.",
        );
      }
      const detached = await manifestOperation(() => detachLinkedInUploadManifestsByIds(
        userId,
        awaitingExpiry.map((manifest) => manifest.id),
      ));
      if (detached !== awaitingExpiry.length) {
        throw new LinkedInUploadStorageError(
          "LINKEDIN_UPLOAD_ACCOUNT_CLEANUP_FAILED",
          "Private LinkedIn upload cleanup could not be finalized.",
        );
      }
    }
  }
  return false;
}

export async function purgeExpiredLinkedInUploads(): Promise<LinkedInUploadPurgeResult> {
  requiredClient();
  return linkedInUploadLifecycle.purgeExpiredLinkedInUploads();
}
