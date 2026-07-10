import "server-only";

import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";

export type ResumeFileKind = "pdf" | "docx";

export function detectResumeFileKind(bytes: Uint8Array): ResumeFileKind | null {
  const header = bytes.subarray(0, 1024);
  const pdf = new TextDecoder("latin1").decode(header).includes("%PDF-");
  if (pdf) return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2] ?? -1)) {
    return "docx";
  }
  return null;
}

function checkedText(value: string): string {
  const text = value.trim();
  if (text.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return text;
}

/** Extract raw text from an uploaded resume (PDF or DOCX). Mechanical — the
 *  AI service does the smart parsing on the text we hand it. */
export async function extractResumeText(file: File): Promise<string> {
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Resume file must be between 1 byte and 5 MB.");
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const kind = detectResumeFileKind(bytes);
  if (!kind) throw new Error("Only genuine PDF and DOCX files are supported.");

  if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    return checkedText(text);
  }

  const mammoth = (await import("mammoth")).default;
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
  return checkedText(value);
}
