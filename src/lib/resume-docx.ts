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
      pushListItems(t as unknown as { items: { text: string; tokens: unknown[] }[] }, 0, children);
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

/** Flatten a (possibly nested) markdown list into bulleted paragraphs.
 *  LLM output regularly nests: project title bullet → achievement sub-bullets. */
function pushListItems(
  list: { items: { text: string; tokens: unknown[] }[] },
  level: number,
  children: Paragraph[],
): void {
  for (const item of list.items) {
    const toks = item.tokens as { type: string; text?: string }[];
    // The item's own text = everything except nested lists.
    const own = toks.filter((tk) => tk.type !== "list").map((tk) => tk.text ?? "").join(" ");
    const text = clean(own || item.text);
    if (text) {
      children.push(
        new Paragraph({
          bullet: { level },
          spacing: { after: 40 },
          children: [new TextRun({ text, size: 22, font: FONT })],
        }),
      );
    }
    for (const tk of toks) {
      if (tk.type === "list") {
        pushListItems(tk as unknown as { items: { text: string; tokens: unknown[] }[] }, Math.min(level + 1, 2), children);
      }
    }
  }
}

function clean(md: string): string {
  return md
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/gi, "$1 ($2)")
    .replace(/\*\*/g, "")
    .replace(/[*_`]/g, "")
    .replace(/\s*\n\s*/g, " ") // collapse soft-wrapped lines into spaces
    .trim();
}
