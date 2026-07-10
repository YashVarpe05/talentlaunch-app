import "server-only";

import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";
import { extractResumeDocument } from "./resume-document-extractors";
import type { ResumeFileKind } from "./resume-parser-types";

export type { ResumeFileKind } from "./resume-parser-types";

export function detectResumeFileKind(bytes: Uint8Array): ResumeFileKind | null {
  const header = bytes.subarray(0, 1024);
  if (new TextDecoder("latin1").decode(header).includes("%PDF-")) return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2] ?? -1)) return "docx";
  return null;
}

export async function extractResumeBytes(bytes: Uint8Array, kind = detectResumeFileKind(bytes)): Promise<string> {
  if (!kind) throw new Error("Only genuine PDF and DOCX files are supported.");
  if (bytes.length <= 0 || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Resume file must be between 1 byte and 5 MB.");
  const extracted = await extractResumeDocument(bytes, kind);
  if (extracted.text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return extracted.text;
}

/** Extract normalized text using the same native/OCR route as Base Resume. */
export async function extractResumeText(file: File): Promise<string> {
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) throw new Error("Resume file must be between 1 byte and 5 MB.");
  return extractResumeBytes(new Uint8Array(await file.arrayBuffer()));
}
