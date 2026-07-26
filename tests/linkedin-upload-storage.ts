import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createLinkedInUploadLifecycle,
  createLinkedInUploadObjectPath,
  isOwnedLinkedInUploadPath,
  isMissingLinkedInStorageObjectError,
  LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS,
  LINKEDIN_UPLOAD_BUCKETS,
  LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS,
  type LinkedInUploadLifecycleDependencies,
  LinkedInUploadStorageError,
  LinkedInUploadValidationError,
  MAX_LINKEDIN_IMAGE_BYTES,
  MAX_LINKEDIN_PROFILE_PDF_BYTES,
  MAX_LINKEDIN_PROFILE_ZIP_BYTES,
  validateLinkedInUploadDeclaration,
  validateLinkedInUploadDeclarations,
} from "../src/lib/linkedin-upload-storage";
import type { LinkedInUploadManifest } from "../src/lib/linkedin-upload-repository";

function rejectsValidation(run: () => unknown, code: string, status = 400): void {
  assert.throws(
    run,
    (error: unknown) => error instanceof LinkedInUploadValidationError
      && error.code === code
      && error.status === status,
  );
}

const pdf = validateLinkedInUploadDeclaration({
  kind: "profile",
  fileName: "LinkedIn Profile.pdf",
  mimeType: "application/pdf",
  byteSize: MAX_LINKEDIN_PROFILE_PDF_BYTES,
});
assert.equal(pdf.fileName, "LinkedIn_Profile.pdf");
assert.equal(pdf.originalFileName, "LinkedIn Profile.pdf");
assert.equal(pdf.maxBytes, MAX_LINKEDIN_PROFILE_PDF_BYTES);

const archive = validateLinkedInUploadDeclaration({
  kind: "profile",
  fileName: "Basic_LinkedInDataExport_07-23-2026.zip",
  mimeType: "application/x-zip-compressed",
  byteSize: MAX_LINKEDIN_PROFILE_ZIP_BYTES,
});
assert.equal(archive.maxBytes, MAX_LINKEDIN_PROFILE_ZIP_BYTES);

const photo = validateLinkedInUploadDeclaration({
  kind: "profile_photo",
  fileName: "Avery sample photo.JPG",
  mimeType: "image/jpeg",
  byteSize: MAX_LINKEDIN_IMAGE_BYTES,
});
assert.equal(photo.fileName, "Avery_sample_photo.jpg");
assert.equal(photo.maxBytes, MAX_LINKEDIN_IMAGE_BYTES);

const banner = validateLinkedInUploadDeclaration({
  kind: "banner",
  fileName: "banner.png",
  mimeType: "image/png",
  byteSize: 1,
});
assert.equal(banner.maxBytes, MAX_LINKEDIN_IMAGE_BYTES);

assert.equal(
  validateLinkedInUploadDeclarations([
    {
      kind: "profile",
      fileName: "LinkedIn Profile.pdf",
      mimeType: "application/pdf",
      byteSize: MAX_LINKEDIN_PROFILE_PDF_BYTES,
    },
    {
      kind: "profile_photo",
      fileName: "Avery sample photo.JPG",
      mimeType: "image/jpeg",
      byteSize: MAX_LINKEDIN_IMAGE_BYTES,
    },
    {
      kind: "banner",
      fileName: "banner.png",
      mimeType: "image/png",
      byteSize: 1,
    },
  ]).length,
  3,
);

rejectsValidation(
  () => validateLinkedInUploadDeclaration({
    kind: "profile_photo",
    fileName: "../photo.jpg",
    mimeType: "image/jpeg",
    byteSize: 500,
  }),
  "INVALID_UPLOAD_FILENAME",
);
rejectsValidation(
  () => validateLinkedInUploadDeclaration({
    kind: "banner",
    fileName: "banner.png",
    mimeType: "image/jpeg",
    byteSize: 500,
  }),
  "UPLOAD_TYPE_MISMATCH",
);
rejectsValidation(
  () => validateLinkedInUploadDeclaration({
    kind: "profile",
    fileName: "profile.pdf",
    mimeType: "application/pdf",
    byteSize: MAX_LINKEDIN_PROFILE_PDF_BYTES + 1,
  }),
  "UPLOAD_TOO_LARGE",
  413,
);
rejectsValidation(
  () => validateLinkedInUploadDeclaration({
    kind: "profile",
    fileName: "profile.pdf",
    mimeType: "application/pdf",
    byteSize: 500,
    unexpected: true,
  }),
  "INVALID_UPLOAD_DECLARATION",
);
rejectsValidation(
  () => validateLinkedInUploadDeclarations([
    {
      kind: "profile",
      fileName: "profile.pdf",
      mimeType: "application/pdf",
      byteSize: 500,
    },
    {
      kind: "profile",
      fileName: "profile.zip",
      mimeType: "application/zip",
      byteSize: 500,
    },
  ]),
  "DUPLICATE_UPLOAD_KIND",
);

const userId = "user_2vQxSafeOwner";
const objectPath = createLinkedInUploadObjectPath(userId, pdf);
assert.match(
  objectPath,
  /^users\/[A-Za-z0-9_-]{43}\/profile\/[0-9a-f-]{36}-upload\.pdf$/,
);
assert.doesNotMatch(objectPath, /LinkedIn_Profile/i, "staging paths must not expose user filenames");
assert.equal(isOwnedLinkedInUploadPath(userId, "profile", objectPath), true);
assert.equal(isOwnedLinkedInUploadPath("user_someone_else", "profile", objectPath), false);
assert.equal(isOwnedLinkedInUploadPath(userId, "banner", objectPath), false);
assert.equal(isOwnedLinkedInUploadPath(userId, "profile", objectPath.replace("/profile/", "/profile/../")), false);
assert.deepEqual(LINKEDIN_UPLOAD_BUCKETS, {
  profileZip: "linkedin-coach-archive-staging",
  profilePdf: "linkedin-coach-document-staging",
  media: "linkedin-coach-media-staging",
});
assert.equal(LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS, 2 * 60 * 60);
assert.equal(LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS, 3 * 60 * 60);
assert.ok(LINKEDIN_UPLOAD_MANIFEST_TTL_SECONDS > LINKEDIN_SIGNED_UPLOAD_TTL_SECONDS);
assert.equal(isMissingLinkedInStorageObjectError({ status: 404, message: "Object not found" }), true);
assert.equal(isMissingLinkedInStorageObjectError({ statusCode: "404", message: "missing" }), true);
assert.equal(isMissingLinkedInStorageObjectError({ status: 503, message: "backend unavailable" }), false);
assert.equal(isMissingLinkedInStorageObjectError({ statusCode: "500", message: "internal error" }), false);

const lifecycleNow = Date.parse("2026-07-23T12:00:00.000Z");
const lifecyclePath = createLinkedInUploadObjectPath(userId, {
  kind: "profile",
  fileName: "profile.pdf",
});
const lifecycleManifest: LinkedInUploadManifest = {
  id: "11111111-1111-4111-8111-111111111111",
  userId,
  ownerKey: "a".repeat(43),
  kind: "profile",
  bucket: LINKEDIN_UPLOAD_BUCKETS.profilePdf,
  objectPath: lifecyclePath,
  originalFileName: "LinkedIn Profile.pdf",
  safeFileName: "LinkedIn_Profile.pdf",
  expectedMime: "application/pdf",
  expectedBytes: 4,
  status: "pending",
  expiresAt: new Date(lifecycleNow + 2 * 60 * 60 * 1_000).toISOString(),
  createdAt: new Date(lifecycleNow).toISOString(),
  updatedAt: new Date(lifecycleNow).toISOString(),
  consumedAt: null,
};

function lifecycleDependencies(
  overrides: Partial<LinkedInUploadLifecycleDependencies> = {},
): LinkedInUploadLifecycleDependencies {
  return {
    now: () => lifecycleNow,
    claimManifest: async () => lifecycleManifest,
    markCleanupPending: async () => ({
      ...lifecycleManifest,
      status: "cleanup_pending",
    }),
    downloadObject: async () => ({
      data: new Blob(["test"], { type: "application/pdf" }),
      error: null,
    }),
    sealObject: async () => undefined,
    removeObjects: async () => undefined,
    listCleanupBatch: async () => ({
      items: [],
      nextCursor: null,
      hasMore: false,
      asOf: new Date(lifecycleNow).toISOString(),
    }),
    deleteManifestsByIds: async () => 0,
    ...overrides,
  };
}

async function verifyLinkedInUploadLifecycle(): Promise<void> {
  let claimCount = 0;
  let downloadCount = 0;
  const oneTimeEvents: string[] = [];
  const oneTimeLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    claimManifest: async () => {
      claimCount += 1;
      oneTimeEvents.push("claim");
      return claimCount === 1 ? lifecycleManifest : null;
    },
    downloadObject: async () => {
      downloadCount += 1;
      oneTimeEvents.push("download");
      return {
        data: new Blob(["test"], { type: "application/pdf" }),
        error: null,
      };
    },
  }));
  const firstDownload = await oneTimeLifecycle.downloadLinkedInUpload(
    userId,
    "profile",
    lifecyclePath,
  );
  const replayedDownload = await oneTimeLifecycle.downloadLinkedInUpload(
    userId,
    "profile",
    lifecyclePath,
  );
  assert.equal(new TextDecoder().decode(firstDownload?.bytes), "test");
  assert.equal(replayedDownload, null, "a consumed manifest cannot authorize a second download");
  assert.equal(claimCount, 2);
  assert.equal(downloadCount, 1, "Storage egress occurs only after a successful one-time claim");
  assert.deepEqual(
    oneTimeEvents,
    ["claim", "download", "claim"],
    "each egress attempt must first acquire the one-time manifest claim",
  );

  const wrongSizeLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    downloadObject: async () => ({
      data: new Blob(["bad"], { type: "application/pdf" }),
      error: null,
    }),
  }));
  assert.equal(
    await wrongSizeLifecycle.downloadLinkedInUpload(userId, "profile", lifecyclePath),
    null,
    "the downloaded byte count must exactly match the manifest",
  );

  const wrongMimeLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    downloadObject: async () => ({
      data: new Blob(["test"], { type: "text/plain" }),
      error: null,
    }),
  }));
  assert.equal(
    await wrongMimeLifecycle.downloadLinkedInUpload(userId, "profile", lifecyclePath),
    null,
    "the downloaded MIME type must exactly match the manifest",
  );

  const missingObjectLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    downloadObject: async () => ({
      data: null,
      error: { status: 404, message: "Object not found" },
    }),
  }));
  assert.equal(
    await missingObjectLifecycle.downloadLinkedInUpload(userId, "profile", lifecyclePath),
    null,
    "a missing staged object is a terminal empty result",
  );

  const transientFailureLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    downloadObject: async () => ({
      data: null,
      error: { status: 503, message: "Storage backend unavailable" },
    }),
  }));
  await assert.rejects(
    transientFailureLifecycle.downloadLinkedInUpload(userId, "profile", lifecyclePath),
    (error: unknown) => error instanceof LinkedInUploadStorageError
      && error.code === "LINKEDIN_UPLOAD_DOWNLOAD_FAILED"
      && error.status === 503,
    "transient Storage failures must not be mistaken for missing evidence",
  );

  const cleanupEvents: string[] = [];
  let blockerManifestDeletes = 0;
  const blockerLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    markCleanupPending: async () => {
      cleanupEvents.push("cleanup_pending");
      return {
        ...lifecycleManifest,
        status: "cleanup_pending",
        expiresAt: new Date(lifecycleNow + 2 * 60 * 60 * 1_000).toISOString(),
      };
    },
    sealObject: async () => {
      cleanupEvents.push("seal_blocker");
    },
    removeObjects: async () => {
      cleanupEvents.push("remove_object");
    },
    deleteManifestsByIds: async () => {
      blockerManifestDeletes += 1;
      return 1;
    },
  }));
  await blockerLifecycle.removeLinkedInUploads(userId, [{
    kind: "profile",
    objectPath: lifecyclePath,
  }]);
  assert.deepEqual(
    cleanupEvents,
    ["cleanup_pending", "seal_blocker"],
    "cleanup state must commit before the blocker overwrites an object with a live upload token",
  );
  assert.equal(blockerManifestDeletes, 0, "the blocker manifest remains until its retention window expires");

  const purgeEvents: string[] = [];
  const expiredManifest = {
    ...lifecycleManifest,
    status: "cleanup_pending" as const,
    expiresAt: new Date(lifecycleNow - 1_000).toISOString(),
  };
  const purgeLifecycle = createLinkedInUploadLifecycle(lifecycleDependencies({
    listCleanupBatch: async () => ({
      items: [expiredManifest],
      nextCursor: null,
      hasMore: false,
      asOf: new Date(lifecycleNow).toISOString(),
    }),
    removeObjects: async (manifests) => {
      assert.deepEqual(manifests.map((manifest) => manifest.id), [expiredManifest.id]);
      purgeEvents.push("remove_object");
    },
    deleteManifestsByIds: async (ids) => {
      assert.deepEqual(ids, [expiredManifest.id]);
      purgeEvents.push("delete_manifest");
      return 1;
    },
  }));
  assert.deepEqual(await purgeLifecycle.purgeExpiredLinkedInUploads(), {
    scannedObjects: 1,
    removedObjects: 1,
    truncated: false,
  });
  assert.deepEqual(
    purgeEvents,
    ["remove_object", "delete_manifest"],
    "purge must remove private objects before deleting their cleanup manifests",
  );
}

const routeSource = readFileSync("src/app/api/linkedin/uploads/route.ts", "utf8");
const storageSource = readFileSync("src/lib/linkedin-upload-storage.ts", "utf8");
const accountDeleteSource = readFileSync("src/app/api/account/delete/route.ts", "utf8");
const accountDeletionSource = readFileSync("src/lib/account-deletion.ts", "utf8");
const reminderCronSource = readFileSync("src/app/api/admin/reminders/run/route.ts", "utf8");
assert.match(routeSource, /requireFeature\("linkedin", request\)/);
assert.match(routeSource, /enforceFixedWindowLimit\(/);
assert.match(routeSource, /"linkedin_upload"/);
assert.match(routeSource, /"linkedin_upload_cleanup"/);
assert.match(routeSource, /UPLOAD_REQUESTS_PER_HOUR = 6/);
assert.doesNotMatch(routeSource, /deleteLinkedInUploadsForUser\(gate\.user\.id\)/);
assert.match(routeSource, /readApiJson\(request, MAX_REQUEST_BYTES\)/);
assert.match(routeSource, /export const POST = withApiContract\(POSTHandler\)/);
assert.match(routeSource, /export const DELETE = withApiContract\(DELETEHandler\)/);
assert.match(storageSource, /public: false/);
assert.match(storageSource, /createSignedUploadUrl\(objectPath, \{ upsert: false \}\)/);
assert.match(storageSource, /createLinkedInUploadManifests/);
assert.match(storageSource, /claimLinkedInUploadManifest/);
assert.match(storageSource, /markLinkedInUploadManifestCleanupPending/);
assert.match(storageSource, /listLinkedInUploadCleanupBatch/);
assert.match(storageSource, /listLinkedInUploadManifestsForAccountDeletion/);
assert.match(storageSource, /detachLinkedInUploadManifestsByIds/);
assert.doesNotMatch(storageSource, /assertLinkedInUploadCapacity/);
assert.match(storageSource, /data\.size !== manifest\.expectedBytes/);
assert.match(storageSource, /data\.type\.trim\(\)\.toLowerCase\(\) !== manifest\.expectedMime/);
assert.match(storageSource, /upsert: true/);
assert.match(storageSource, /LINKEDIN_UPLOAD_TOKEN_EXPIRY_SAFETY_SECONDS = 5 \* 60/);
assert.match(storageSource, /remainingMs <= LINKEDIN_UPLOAD_EXPIRED_TOKEN_WINDOW_SECONDS \* 1_000/);
assert.doesNotMatch(storageSource, /\.storage\.from\([^)]*\)\.list\(/);
assert.ok(
  storageSource.indexOf("await manifestOperation(() => createLinkedInUploadManifests") < storageSource.lastIndexOf("createSignedUploadUrl"),
  "a manifest must exist before a signed upload target is returned",
);
assert.ok(
  storageSource.lastIndexOf("claimLinkedInUploadManifest") < storageSource.indexOf(".download(objectPath)"),
  "a staged upload must be claimed before Storage egress",
);
assert.match(storageSource, /purgeExpiredLinkedInUploads/);
assert.doesNotMatch(storageSource, /supabase(?!\.storage)\.from\(/);
assert.match(accountDeletionSource, /deleteLinkedInUploadsForUser\(validUserId\(userId\)\)/);
assert.match(accountDeleteSource, /if \(!getSupabaseAdmin\(\)\)[\s\S]*status: 503/);
assert.match(accountDeleteSource, /getIdentityUserId\(\)/);
assert.match(accountDeleteSource, /maxDuration = 60/);
assert.match(accountDeleteSource, /reserveAccountDeletion\(userId\)/);
assert.match(accountDeleteSource, /prepareAccountDeletionPrivateStorage\(userId\)/);
assert.match(accountDeletionSource, /\.rpc\("reserve_account_deletion"/);
assert.ok(
  accountDeleteSource.indexOf("reserveAccountDeletion(userId)")
    < accountDeleteSource.indexOf("prepareAccountDeletionPrivateStorage(userId)"),
  "account deletion must block new target issuance before staging cleanup",
);
assert.doesNotMatch(accountDeleteSource, /restoreAccountStatus|STALE_DELETION_LOCK_MS/);
assert.match(reminderCronSource, /purgeExpiredLinkedInUploads\(\)/);

void verifyLinkedInUploadLifecycle()
  .then(() => console.log("LinkedIn upload storage tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
