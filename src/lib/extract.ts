import "server-only";

import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";
import { extractResumeDocument } from "./resume-document-extractors";
import { detectResumeFileKind } from "./resume-file-kind";
import type { ResumeFileKind } from "./resume-parser-types";
import { validateResumeUpload } from "./resume-upload-security";

export type { ResumeFileKind } from "./resume-parser-types";
export { detectResumeFileKind } from "./resume-file-kind";

export async function extractDocumentBytes(
  bytes: Uint8Array,
  kind: ResumeFileKind | null = detectResumeFileKind(bytes),
): Promise<string> {
  if (!kind) throw new Error("Only genuine PDF and DOCX files are supported.");
  if (bytes.length <= 0 || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Document must be between 1 byte and 5 MB.");
  const upload = validateResumeUpload({ originalName: `document.${kind}` }, bytes);
  const extracted = await extractResumeDocument(bytes, upload.kind);
  if (extracted.text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return extracted.text;
}

export async function extractDocumentText(file: File): Promise<string> {
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) throw new Error("Document must be between 1 byte and 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const upload = validateResumeUpload({ originalName: file.name, declaredMime: file.type }, bytes);
  const extracted = await extractResumeDocument(bytes, upload.kind);
  if (extracted.text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return extracted.text;
}

/** Backward-compatible Resume names use the shared document extraction pipeline. */
export const extractResumeBytes = extractDocumentBytes;
export const extractResumeText = extractDocumentText;
