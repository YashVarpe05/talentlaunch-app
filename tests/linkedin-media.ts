import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import {
  analyzeLinkedInMediaUpload,
  isLinkedInProfilePictureUrl,
  LinkedInMediaValidationError,
  MAX_LINKEDIN_MEDIA_BYTES,
} from "../src/lib/linkedin-media";

function png(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#1d4ed8";
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer("image/png");
}

function jpeg(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#7c3aed";
  context.fillRect(0, 0, width, height);
  return canvas.toBuffer("image/jpeg", 90);
}

function withExifOrientation(jpegBytes: Buffer, orientation: number): Buffer {
  const exifPayload = Buffer.alloc(32);
  Buffer.from("Exif\u0000\u0000", "binary").copy(exifPayload);
  const tiffOffset = 6;
  exifPayload.write("MM", tiffOffset, "ascii");
  exifPayload.writeUInt16BE(0x2a, tiffOffset + 2);
  exifPayload.writeUInt32BE(8, tiffOffset + 4);
  exifPayload.writeUInt16BE(1, tiffOffset + 8);
  exifPayload.writeUInt16BE(0x0112, tiffOffset + 10);
  exifPayload.writeUInt16BE(3, tiffOffset + 12);
  exifPayload.writeUInt32BE(1, tiffOffset + 14);
  exifPayload.writeUInt16BE(orientation, tiffOffset + 18);
  exifPayload.writeUInt16BE(0, tiffOffset + 20);
  exifPayload.writeUInt32BE(0, tiffOffset + 22);

  const app1Header = Buffer.from([
    0xff,
    0xe1,
    (exifPayload.byteLength + 2) >> 8,
    (exifPayload.byteLength + 2) & 0xff,
  ]);
  return Buffer.concat([
    jpegBytes.subarray(0, 2),
    app1Header,
    exifPayload,
    jpegBytes.subarray(2),
  ]);
}

async function main(): Promise<void> {
  const photoBytes = png(600, 600);
  const photo = await analyzeLinkedInMediaUpload({
    kind: "profile_photo",
    declaredMime: "image/png",
    bytes: photoBytes,
  });
  assert.equal(photo.source, "user_upload");
  assert.equal(photo.overall, "pass");
  assert.equal(photo.mimeType, "image/png");
  assert.equal(photo.width, 600);
  assert.equal(photo.height, 600);
  assert.equal(photo.aspectRatio, 1);
  assert.equal(photo.sizeBytes, photoBytes.byteLength);
  assert.ok(photo.findings.every((finding) => finding.status === "pass"));

  const connectedThumbnail = await analyzeLinkedInMediaUpload({
    kind: "profile_photo",
    declaredMime: "image/png",
    bytes: png(100, 100),
    source: "official_api",
  });
  assert.equal(connectedThumbnail.source, "official_api");
  assert.equal(connectedThumbnail.overall, "pass");
  assert.equal(connectedThumbnail.width, 100);
  assert.match(connectedThumbnail.findings[0]?.title ?? "", /detected on connected LinkedIn/i);
  assert.doesNotMatch(
    connectedThumbnail.findings.map((finding) => finding.recommendation).join(" "),
    /at least 400/i,
    "an OIDC thumbnail cannot prove the member's original photo is low resolution",
  );
  const connectedPortrait = await analyzeLinkedInMediaUpload({
    kind: "profile_photo",
    declaredMime: "image/png",
    bytes: png(100, 200),
    source: "official_api",
  });
  assert.equal(connectedPortrait.findings[0]?.status, "pass");
  assert.equal(connectedPortrait.findings[1]?.status, "warning");
  assert.equal(connectedPortrait.overall, "warning");

  assert.equal(isLinkedInProfilePictureUrl("https://media.licdn.com/dms/image/example"), true);
  assert.equal(isLinkedInProfilePictureUrl("https://media-exp1.licdn.com/dms/image/example"), true);
  assert.equal(isLinkedInProfilePictureUrl("https://media.licdn-ei.com/dms/image/example"), true);
  assert.equal(isLinkedInProfilePictureUrl("http://media.licdn.com/dms/image/example"), false);
  assert.equal(isLinkedInProfilePictureUrl("https://media.licdn.com.evil.test/image"), false);
  assert.equal(isLinkedInProfilePictureUrl("https://127.0.0.1/image"), false);

  const weakPhoto = await analyzeLinkedInMediaUpload({
    kind: "profile_photo",
    declaredMime: "image/jpeg",
    bytes: jpeg(300, 600),
  });
  assert.equal(weakPhoto.mimeType, "image/jpeg");
  assert.equal(weakPhoto.overall, "warning");
  assert.deepEqual(
    weakPhoto.findings.map((finding) => finding.status),
    ["warning", "warning"],
  );

  const rotatedPhoto = await analyzeLinkedInMediaUpload({
    kind: "profile_photo",
    declaredMime: "image/jpeg",
    bytes: withExifOrientation(jpeg(300, 600), 6),
  });
  assert.equal(rotatedPhoto.width, 600);
  assert.equal(rotatedPhoto.height, 300);
  assert.equal(rotatedPhoto.aspectRatio, 2);

  const bannerBytes = png(1584, 396);
  const banner = await analyzeLinkedInMediaUpload({
    kind: "banner",
    declaredMime: "image/png",
    bytes: bannerBytes,
  });
  assert.equal(banner.overall, "pass");
  assert.equal(banner.aspectRatio, 4);
  assert.deepEqual(
    banner.findings.map((finding) => finding.id),
    ["banner_resolution", "banner_aspect_ratio"],
  );

  const weakBanner = await analyzeLinkedInMediaUpload({
    kind: "banner",
    declaredMime: "image/jpeg",
    bytes: jpeg(800, 500),
  });
  assert.equal(weakBanner.overall, "warning");
  assert.ok(weakBanner.findings.every((finding) => finding.status === "warning"));

  await assert.rejects(
    analyzeLinkedInMediaUpload({
      kind: "profile_photo",
      declaredMime: "image/jpeg",
      bytes: photoBytes,
    }),
    (error: unknown) => error instanceof LinkedInMediaValidationError
      && error.code === "MEDIA_TYPE_MISMATCH"
      && error.status === 400,
  );

  await assert.rejects(
    analyzeLinkedInMediaUpload({
      kind: "banner",
      declaredMime: "image/png",
      bytes: new Uint8Array(MAX_LINKEDIN_MEDIA_BYTES + 1),
    }),
    (error: unknown) => error instanceof LinkedInMediaValidationError
      && error.code === "MEDIA_TOO_LARGE"
      && error.status === 413,
  );

  const unsafeDimensions = Buffer.from(photoBytes);
  unsafeDimensions.writeUInt32BE(50_000, 16);
  unsafeDimensions.writeUInt32BE(50_000, 20);
  await assert.rejects(
    analyzeLinkedInMediaUpload({
      kind: "profile_photo",
      declaredMime: "image/png",
      bytes: unsafeDimensions,
    }),
    (error: unknown) => error instanceof LinkedInMediaValidationError
      && error.code === "MEDIA_DIMENSIONS_UNSAFE"
      && error.status === 400,
  );

  console.log("LinkedIn media tests passed");
}

void main();
