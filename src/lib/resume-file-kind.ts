import type { ResumeFileKind } from "./resume-parser-types";

export function detectResumeFileKind(bytes: Uint8Array): ResumeFileKind | null {
  const header = bytes.subarray(0, 1024);
  if (new TextDecoder("latin1").decode(header).includes("%PDF-")) return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2] ?? -1)) return "docx";
  return null;
}
