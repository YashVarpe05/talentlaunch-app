import "server-only";

import { loadImage } from "@napi-rs/canvas";
import { assertSafeOutboundUrl } from "./network-security";

export const MAX_LINKEDIN_MEDIA_BYTES = 8 * 1024 * 1024;
const MAX_LINKEDIN_MEDIA_DIMENSION = 8_192;
const MAX_LINKEDIN_MEDIA_PIXELS = 36_000_000;
const LINKEDIN_MEDIA_FETCH_TIMEOUT_MS = 10_000;
const MAX_LINKEDIN_MEDIA_REDIRECTS = 2;
const LINKEDIN_PROFILE_PICTURE_HOST = /^media(?:-[a-z0-9-]+)?\.licdn(?:-ei)?\.com$/i;

export type LinkedInMediaKind = "profile_photo" | "banner";
export type LinkedInMediaSource = "user_upload" | "official_api";
export type LinkedInMediaStatus = "pass" | "warning";
export type LinkedInMediaMimeType = "image/png" | "image/jpeg";

export type LinkedInMediaFinding = {
  id: string;
  status: LinkedInMediaStatus;
  title: string;
  evidence: string;
  recommendation: string;
};

export type LinkedInMediaAssessment = {
  kind: LinkedInMediaKind;
  source: LinkedInMediaSource;
  mimeType: LinkedInMediaMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  aspectRatio: number;
  overall: LinkedInMediaStatus;
  findings: LinkedInMediaFinding[];
};

export type LinkedInMediaValidationCode =
  | "MEDIA_FILE_EMPTY"
  | "MEDIA_TOO_LARGE"
  | "MEDIA_TYPE_UNSUPPORTED"
  | "MEDIA_TYPE_MISMATCH"
  | "MEDIA_DIMENSIONS_UNSAFE"
  | "MEDIA_DECODE_FAILED";

const ACCEPTED_MIME_TYPES = new Set<LinkedInMediaMimeType>(["image/png", "image/jpeg"]);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export class LinkedInMediaValidationError extends Error {
  constructor(
    public readonly code: LinkedInMediaValidationCode,
    message: string,
    public readonly status: 400 | 413,
  ) {
    super(message);
    this.name = "LinkedInMediaValidationError";
  }
}

function detectMimeType(bytes: Uint8Array): LinkedInMediaMimeType | null {
  const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  if (isPng) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

function readEncodedDimensions(bytes: Uint8Array, mimeType: LinkedInMediaMimeType): { width: number; height: number } | null {
  if (mimeType === "image/png") {
    if (bytes.byteLength < 24 || String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }

  let offset = 2;
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset + 8 < bytes.byteLength) {
    while (offset < bytes.byteLength && bytes[offset] !== 0xff) offset += 1;
    while (offset < bytes.byteLength && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.byteLength) return null;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0x01) continue;
    if (marker === 0xd9 || marker === 0xda || offset + 1 >= bytes.byteLength) return null;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) return null;
    if (startOfFrame.has(marker)) {
      if (segmentLength < 7) return null;
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6],
      };
    }
    offset += segmentLength;
  }
  return null;
}

function resolutionFinding(
  kind: LinkedInMediaKind,
  width: number,
  height: number,
  source: LinkedInMediaSource,
): LinkedInMediaFinding {
  if (kind === "profile_photo") {
    if (source === "official_api") {
      return {
        id: "profile_photo_resolution",
        status: "pass",
        title: "Profile photo detected on connected LinkedIn",
        evidence: `LinkedIn supplied a current ${width} × ${height}px profile-photo rendition. OIDC does not expose the original upload's resolution.`,
        recommendation: "No separate photo upload is needed to verify presence. Use the original file only when you want source-resolution guidance.",
      };
    }
    const recommended = width >= 400 && height >= 400 && width <= 7680 && height <= 4320;
    return {
      id: "profile_photo_resolution",
      status: recommended ? "pass" : "warning",
      title: recommended ? "Profile photo resolution is ready" : "Profile photo resolution needs attention",
      evidence: `The uploaded image is ${width} × ${height}px. LinkedIn accepts profile photos from 400 × 400px up to 7680 × 4320px.`,
      recommendation: recommended
        ? "Keep the original file available so LinkedIn can preserve a sharp crop."
        : "Upload a profile photo at least 400 × 400px and no larger than 7680 × 4320px.",
    };
  }

  const recommended = width >= 1000 && height >= 250;
  return {
    id: "banner_resolution",
    status: recommended ? "pass" : "warning",
    title: recommended ? "Banner resolution is usable" : "Banner resolution is too small",
    evidence: `The uploaded image is ${width} × ${height}px; the working minimum is 1000 × 250px and the recommended size is 1584 × 396px.`,
    recommendation: recommended
      ? "For the sharpest result across devices, export the final banner at 1584 × 396px."
      : "Replace it with an image at least 1000 × 250px, ideally 1584 × 396px.",
  };
}

function aspectRatioFinding(
  kind: LinkedInMediaKind,
  aspectRatio: number,
  source: LinkedInMediaSource,
): LinkedInMediaFinding {
  if (kind === "profile_photo") {
    const croppable = aspectRatio >= 0.75 && aspectRatio <= 1.33;
    const inspectedAsset = source === "official_api" ? "LinkedIn rendition" : "source";
    return {
      id: "profile_photo_aspect_ratio",
      status: croppable ? "pass" : "warning",
      title: croppable
        ? source === "official_api" ? "Connected profile photo has a compatible crop" : "Profile photo is easy to crop"
        : source === "official_api" ? "Connected profile photo crop needs review" : "Profile photo may crop poorly",
      evidence: `The ${inspectedAsset} aspect ratio is ${aspectRatio}:1; a near-square image between 0.75:1 and 1.33:1 is easiest to crop.`,
      recommendation: croppable
        ? "Keep important content centered inside LinkedIn's circular display crop."
        : source === "official_api"
          ? "Review the displayed crop on LinkedIn. Use the original file only if you want to prepare a safer replacement crop."
          : "Use a near-square source or add safe space around the centered subject before uploading.",
    };
  }

  const suitable = aspectRatio >= 3.5 && aspectRatio <= 4.5;
  return {
    id: "banner_aspect_ratio",
    status: suitable ? "pass" : "warning",
    title: suitable ? "Banner proportions fit LinkedIn" : "Banner proportions may crop",
    evidence: `The source aspect ratio is ${aspectRatio}:1; LinkedIn's recommended 1584 × 396px canvas is 4:1.`,
    recommendation: suitable
      ? "Keep important content away from the profile-photo overlap and outer edges."
      : "Reframe the banner to roughly 4:1, staying between 3.5:1 and 4.5:1.",
  };
}

export async function analyzeLinkedInMediaUpload(input: {
  kind: LinkedInMediaKind;
  declaredMime: string;
  bytes: Uint8Array;
  source?: LinkedInMediaSource;
}): Promise<LinkedInMediaAssessment> {
  if (input.bytes.byteLength < 1) {
    throw new LinkedInMediaValidationError("MEDIA_FILE_EMPTY", "The image file is empty.", 400);
  }
  if (input.bytes.byteLength > MAX_LINKEDIN_MEDIA_BYTES) {
    throw new LinkedInMediaValidationError("MEDIA_TOO_LARGE", "LinkedIn images must be 8 MiB or smaller.", 413);
  }

  const declaredMime = input.declaredMime.trim().toLowerCase();
  if (!ACCEPTED_MIME_TYPES.has(declaredMime as LinkedInMediaMimeType)) {
    throw new LinkedInMediaValidationError("MEDIA_TYPE_UNSUPPORTED", "Only PNG and JPEG images are supported.", 400);
  }

  const bytes = input.bytes;

  const detectedMime = detectMimeType(bytes);
  if (!detectedMime) {
    throw new LinkedInMediaValidationError("MEDIA_TYPE_UNSUPPORTED", "The file content is not a supported PNG or JPEG image.", 400);
  }
  if (detectedMime !== declaredMime) {
    throw new LinkedInMediaValidationError("MEDIA_TYPE_MISMATCH", "The declared image type does not match the file content.", 400);
  }

  const encodedDimensions = readEncodedDimensions(bytes, detectedMime);
  if (!encodedDimensions || encodedDimensions.width < 1 || encodedDimensions.height < 1) {
    throw new LinkedInMediaValidationError("MEDIA_DECODE_FAILED", "The image does not contain valid dimensions.", 400);
  }
  if (
    encodedDimensions.width > MAX_LINKEDIN_MEDIA_DIMENSION ||
    encodedDimensions.height > MAX_LINKEDIN_MEDIA_DIMENSION ||
    encodedDimensions.width * encodedDimensions.height > MAX_LINKEDIN_MEDIA_PIXELS
  ) {
    throw new LinkedInMediaValidationError("MEDIA_DIMENSIONS_UNSAFE", "The image dimensions are too large to inspect safely.", 400);
  }

  let width: number;
  let height: number;
  try {
    const image = await loadImage(bytes);
    width = image.width;
    height = image.height;
  } catch {
    throw new LinkedInMediaValidationError("MEDIA_DECODE_FAILED", "The image could not be decoded safely.", 400);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new LinkedInMediaValidationError("MEDIA_DECODE_FAILED", "The image does not contain valid dimensions.", 400);
  }
  const dimensionsMatchHeader = width === encodedDimensions.width && height === encodedDimensions.height;
  const dimensionsMatchJpegOrientation = detectedMime === "image/jpeg"
    && width === encodedDimensions.height
    && height === encodedDimensions.width;
  if (!dimensionsMatchHeader && !dimensionsMatchJpegOrientation) {
    throw new LinkedInMediaValidationError("MEDIA_DECODE_FAILED", "The decoded image dimensions do not match its file header.", 400);
  }

  const aspectRatio = Number((width / height).toFixed(2));
  const source = input.source ?? "user_upload";
  const findings = [
    resolutionFinding(input.kind, width, height, source),
    aspectRatioFinding(input.kind, aspectRatio, source),
  ];

  return {
    kind: input.kind,
    source,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    width,
    height,
    aspectRatio,
    overall: findings.every((finding) => finding.status === "pass") ? "pass" : "warning",
    findings,
  };
}

export function isLinkedInProfilePictureUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:"
      && !url.username
      && !url.password
      && !url.port
      && LINKEDIN_PROFILE_PICTURE_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

export async function analyzeLinkedInOfficialProfilePhoto(pictureUrl: string): Promise<LinkedInMediaAssessment> {
  let url = await safeLinkedInProfilePictureUrl(pictureUrl);
  const signal = AbortSignal.timeout(LINKEDIN_MEDIA_FETCH_TIMEOUT_MS);
  for (let redirects = 0; redirects <= MAX_LINKEDIN_MEDIA_REDIRECTS; redirects += 1) {
    url = await safeLinkedInProfilePictureUrl(url.toString());
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { Accept: "image/png,image/jpeg" },
      signal,
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === MAX_LINKEDIN_MEDIA_REDIRECTS) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error("LinkedIn profile photo redirected too many times.");
      }
      await response.body?.cancel().catch(() => undefined);
      url = await safeLinkedInProfilePictureUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("LinkedIn profile photo could not be downloaded.");
    }
    const declaredMime = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
    if (!ACCEPTED_MIME_TYPES.has(declaredMime as LinkedInMediaMimeType)) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error("LinkedIn profile photo returned an unsupported image type.");
    }
    return analyzeLinkedInMediaUpload({
      kind: "profile_photo",
      declaredMime,
      bytes: await readBoundedLinkedInMedia(response),
      source: "official_api",
    });
  }
  throw new Error("LinkedIn profile photo could not be downloaded.");
}

async function safeLinkedInProfilePictureUrl(rawUrl: string): Promise<URL> {
  if (!isLinkedInProfilePictureUrl(rawUrl)) throw new Error("LinkedIn returned an unsupported profile photo URL.");
  return assertSafeOutboundUrl(rawUrl);
}

async function readBoundedLinkedInMedia(response: Response): Promise<Uint8Array> {
  const declaredHeader = response.headers.get("content-length");
  const declared = declaredHeader === null ? null : Number(declaredHeader);
  if (
    declared !== null
    && (!Number.isSafeInteger(declared) || declared < 0 || declared > MAX_LINKEDIN_MEDIA_BYTES)
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("LinkedIn profile photo returned an invalid content length.");
  }
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_LINKEDIN_MEDIA_BYTES) {
      await reader.cancel();
      throw new Error("LinkedIn profile photo is too large to inspect.");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}
