import "server-only";
import { marked } from "marked";
import { AlignmentType, Document, Packer, Paragraph, TextRun } from "docx";

const FONT = "Calibri"; // ATS-safe, web-safe

// Convert (edited) Markdown → a single-column, ATS-friendly .docx.
// Rules from research: single column, standard font 11pt body / 14pt headings,
// standard section titles, simple bullets, no tables/images/columns.
export async function markdownToDocx(markdown: string): Promise<Buffer> {
  const tokens = marked.lexer(markdown);
  const children: Paragraph[] = [];

  for (const t of tokens) {
    if (t.type === "heading") {
      if (t.depth === 1) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [new TextRun({ text: clean(t.text), bold: true, size: 32, font: FONT })],
          }),
        );
      } else {
        children.push(
          new Paragraph({
            spacing: { before: 220, after: 80 },
            children: [
              new TextRun({ text: clean(t.text).toUpperCase(), bold: true, size: 26, font: FONT }),
            ],
          }),
        );
      }
    } else if (t.type === "paragraph") {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [new TextRun({ text: clean(t.text), size: 22, font: FONT })],
        }),
      );
    } else if (t.type === "list") {
      for (const item of t.items) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40 },
            children: [new TextRun({ text: clean(item.text), size: 22, font: FONT })],
          }),
        );
      }
    } else if (t.type !== "space" && "text" in t && typeof t.text === "string" && t.text.trim()) {
      children.push(
        new Paragraph({ children: [new TextRun({ text: clean(t.text), size: 22, font: FONT })] }),
      );
    }
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

function clean(md: string): string {
  return md
    .replace(/\*\*/g, "")
    .replace(/[*_`]/g, "")
    .replace(/\\n/g, " ")
    .trim();
}
