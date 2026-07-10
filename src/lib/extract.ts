import "server-only";

import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";
import { extractResumeDocument } from "./resume-document-extractors";
import { detectResumeFileKind } from "./resume-file-kind";
import type { ResumeFileKind } from "./resume-parser-types";
import { validateResumeUpload } from "./resume-upload-security";

export type { ResumeFileKind } from "./resume-parser-types";
export { detectResumeFileKind } from "./resume-file-kind";

export async function extractResumeBytes(
  bytes: Uint8Array,
  kind: ResumeFileKind | null = detectResumeFileKind(bytes),
): Promise<string> {
  if (!kind) throw new Error("Only genuine PDF and DOCX files are supported.");
  if (bytes.length <= 0 || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Resume file must be between 1 byte and 5 MB.");
  const upload = validateResumeUpload({ originalName: `resume.${kind}` }, bytes);
  const extracted = await extractResumeDocument(bytes, upload.kind);
  if (extracted.text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return extracted.text;
}

/** Extract normalized text using the same native/OCR route as Base Resume. */
export async function extractResumeText(file: File): Promise<string> {
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) throw new Error("Resume file must be between 1 byte and 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const upload = validateResumeUpload({ originalName: file.name, declaredMime: file.type }, bytes);
  const extracted = await extractResumeDocument(bytes, upload.kind);
  if (extracted.text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return extracted.text;
}
