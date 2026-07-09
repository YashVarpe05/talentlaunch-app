import "server-only";

/** Extract raw text from an uploaded resume (PDF or DOCX). Mechanical — the
 *  AI service does the smart parsing on the text we hand it. */
export async function extractResumeText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return text.trim();
  }

  if (name.endsWith(".docx") || file.type.includes("word")) {
    const mammoth = (await import("mammoth")).default;
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(buf) });
    return value.trim();
  }

  // plain text fallback
  return Buffer.from(buf).toString("utf8").trim();
}
