import { MAX_UPLOAD_BYTES } from "./limits";
import { detectResumeFileKind } from "./resume-file-kind";
import type { ResumeFileKind } from "./resume-parser-types";
import { safeResumeFilename, sanitizeResumeFilename, sha256Hex } from "./resume-foundation";

const PDF_MIMES = new Set(["application/pdf", "application/octet-stream", ""]);
const DOCX_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
  "application/zip",
  "",
]);
const MAX_DOCX_ENTRIES = 500;
const MAX_DOCX_EXPANDED_BYTES = 25 * 1024 * 1024;
const MAX_DOCX_COMPRESSION_RATIO = 150;

export type ValidatedResumeUpload = {
  kind: ResumeFileKind;
  originalName: string;
  safeName: string;
  declaredMime: string;
  detectedMime: string;
  extension: ResumeFileKind;
  byteSize: number;
  sha256: string;
};

export type ValidatedResumeUploadDeclaration = {
  kind: ResumeFileKind;
  originalName: string;
  safeName: string;
  declaredMime: string;
  byteSize: number;
  expectedHash: string | null;
};

export class ResumeUploadError extends Error {
  constructor(
    public readonly code:
      | "UPLOAD_FORMAT_UNSUPPORTED"
      | "UPLOAD_TOO_LARGE"
      | "UPLOAD_SECURITY_REJECTED"
      | "UPLOAD_HASH_MISMATCH",
    message: string,
  ) {
    super(message);
    this.name = "ResumeUploadError";
  }
}

function lowerExtension(name: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return match?.[1]?.toLowerCase() ?? "";
}

export function validateResumeUploadDeclaration(input: {
  originalName: string;
  declaredMime?: string | null;
  byteSize: number;
  expectedHash?: string | null;
}): ValidatedResumeUploadDeclaration {
  if (!Number.isInteger(input.byteSize) || input.byteSize < 1) {
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", "The resume file is empty.");
  }
  if (input.byteSize > MAX_UPLOAD_BYTES) {
    throw new ResumeUploadError("UPLOAD_TOO_LARGE", "Resume files must be 5 MB or smaller.");
  }
  const originalName = sanitizeResumeFilename(input.originalName);
  if (!originalName) throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", "A valid PDF or DOCX filename is required.");
  const extension = lowerExtension(originalName);
  if (extension !== "pdf" && extension !== "docx") {
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", "Only PDF and DOCX resume files are supported.");
  }
  const kind = extension as ResumeFileKind;
  const declaredMime = (input.declaredMime ?? "").trim().toLowerCase();
  if (!(kind === "pdf" ? PDF_MIMES : DOCX_MIMES).has(declaredMime)) {
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", `The declared file type does not match the ${kind.toUpperCase()} filename.`);
  }
  const expectedHash = input.expectedHash?.trim().toLowerCase() || null;
  if (expectedHash && !/^[0-9a-f]{64}$/.test(expectedHash)) {
    throw new ResumeUploadError("UPLOAD_HASH_MISMATCH", "The declared SHA-256 hash is invalid.");
  }
  return {
    kind,
    originalName,
    safeName: safeResumeFilename(originalName, kind),
    declaredMime,
    byteSize: input.byteSize,
    expectedHash,
  };
}

function readZipEntries(bytes: Uint8Array): Array<{ name: string; compressed: number; uncompressed: number }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimum = Math.max(0, bytes.length - 65_557);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The DOCX archive is incomplete.");

  const count = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (count < 1 || count > MAX_DOCX_ENTRIES || centralOffset + centralSize > bytes.length) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The DOCX archive exceeds safe structure limits.");
  }

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const entries: Array<{ name: string; compressed: number; uncompressed: number }> = [];
  let offset = centralOffset;
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The DOCX directory is malformed.");
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;
    if (end > bytes.length || (flags & 1) !== 0 || ![0, 8].includes(method)) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "Encrypted or unsupported DOCX content is not accepted.");
    }
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)).replace(/\\/g, "/");
    if (!name || name.startsWith("/") || name.split("/").includes("..")) {
      throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The DOCX contains an unsafe file path.");
    }
    entries.push({ name, compressed, uncompressed });
    offset = end;
  }
  return entries;
}

function validateDocx(bytes: Uint8Array): void {
  const entries = readZipEntries(bytes);
  const lowerNames = entries.map((entry) => entry.name.toLowerCase());
  if (!lowerNames.includes("[content_types].xml") || !lowerNames.includes("word/document.xml")) {
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", "The uploaded ZIP is not a DOCX resume.");
  }
  if (lowerNames.some((name) => /(^|\/)(vbaproject\.bin|activex|embeddings|customui)(\/|$)/i.test(name) || /\.(exe|dll|js|vbs|cmd|bat|ps1|scr|com|msi|jar)$/i.test(name))) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "DOCX files with macros, embedded objects, or executable content are not accepted.");
  }
  const expanded = entries.reduce((total, entry) => total + entry.uncompressed, 0);
  const compressed = entries.reduce((total, entry) => total + entry.compressed, 0);
  if (expanded > MAX_DOCX_EXPANDED_BYTES || (expanded > 1_000_000 && expanded / Math.max(compressed, 1) > MAX_DOCX_COMPRESSION_RATIO)) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The DOCX expands beyond safe processing limits.");
  }
}

function validatePdf(bytes: Uint8Array): void {
  const decoder = new TextDecoder("latin1");
  const header = decoder.decode(bytes.subarray(0, Math.min(bytes.length, 1024)));
  const trailer = decoder.decode(bytes.subarray(Math.max(0, bytes.length - 4096)));
  if (!header.includes("%PDF-") || !trailer.includes("%%EOF")) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "The PDF is incomplete or malformed.");
  }
  const source = decoder.decode(bytes);
  if (/\/Encrypt\b/.test(source)) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "Password-protected PDFs are not supported.");
  }
  if (/\/(JavaScript|JS|Launch)\b/.test(source)) {
    throw new ResumeUploadError("UPLOAD_SECURITY_REJECTED", "PDF files with active content are not accepted.");
  }
}

export function validateResumeUpload(
  input: { originalName: string; declaredMime?: string | null; expectedHash?: string | null },
  bytes: Uint8Array,
): ValidatedResumeUpload {
  const declaration = validateResumeUploadDeclaration({
    originalName: input.originalName,
    declaredMime: input.declaredMime,
    byteSize: bytes.length,
    expectedHash: input.expectedHash,
  });
  const { originalName, declaredMime } = declaration;
  const kind = detectResumeFileKind(bytes);
  if (!kind || declaration.kind !== kind) {
    throw new ResumeUploadError("UPLOAD_FORMAT_UNSUPPORTED", "The filename and file contents must both be PDF or DOCX.");
  }

  if (kind === "pdf") validatePdf(bytes);
  else validateDocx(bytes);

  const sha256 = sha256Hex(bytes);
  const expectedHash = declaration.expectedHash;
  if (expectedHash && (!/^[0-9a-f]{64}$/.test(expectedHash) || expectedHash !== sha256)) {
    throw new ResumeUploadError("UPLOAD_HASH_MISMATCH", "The uploaded file does not match the declared SHA-256 hash.");
  }

  return {
    kind,
    originalName,
    safeName: declaration.safeName,
    declaredMime,
    detectedMime: kind === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: kind,
    byteSize: bytes.length,
    sha256,
  };
}
