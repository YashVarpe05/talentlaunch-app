import "server-only";
import React from "react";
import { marked } from "marked";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

// Convert (edited) Markdown → a professional, ATS-safe PDF.
// Same single-column rules as the DOCX exporter; built-in Helvetica only
// (no font files to bundle — keeps the serverless bundle tiny).

export type PdfTemplate = "classic" | "modern";

export function parsePdfTemplate(raw: unknown): PdfTemplate {
  return raw === "modern" ? "modern" : "classic";
}

// Resumes read badly with mid-word hyphenation — disable it globally.
Font.registerHyphenationCallback((word) => [word]);

type Block =
  | { type: "name"; text: string }
  | { type: "contact"; text: string }
  | { type: "heading"; text: string }
  | { type: "para"; text: string }
  | { type: "bullet"; text: string; depth: number };

const stripInline = (s: string) => s.replace(/[*_`]/g, "").replace(/\s*\n\s*/g, " ").trim();
// Keep ** pairs (rendered bold below), drop other markdown markers.
const normalize = (s: string) => s.replace(/[_`]/g, "").replace(/\s*\n\s*/g, " ").trim();

/** Flatten a (possibly nested) markdown list into bullet blocks with depth.
 *  LLM output regularly nests: project title bullet → achievement sub-bullets. */
function pushListItems(list: { items: { text: string; tokens: unknown[] }[] }, depth: number, blocks: Block[]) {
  for (const item of list.items) {
    const nested = (item.tokens as { type: string }[]).filter((tk) => tk.type === "list");
    // The item's own text = everything except nested lists.
    const own = (item.tokens as { type: string; raw?: string; text?: string }[])
      .filter((tk) => tk.type !== "list")
      .map((tk) => tk.text ?? "")
      .join(" ");
    const text = normalize(own || item.text);
    if (text) blocks.push({ type: "bullet", text, depth });
    for (const tk of nested) {
      pushListItems(tk as unknown as { items: { text: string; tokens: unknown[] }[] }, Math.min(depth + 1, 2), blocks);
    }
  }
}

function toBlocks(markdown: string): Block[] {
  const tokens = marked.lexer(markdown);
  const blocks: Block[] = [];
  let seenName = false;
  let seenSection = false;

  for (const t of tokens) {
    if (t.type === "heading") {
      if (t.depth === 1 && !seenName) {
        blocks.push({ type: "name", text: stripInline(t.text) });
        seenName = true;
      } else {
        blocks.push({ type: "heading", text: stripInline(t.text) });
        seenSection = true;
      }
    } else if (t.type === "paragraph") {
      // Paragraphs between the name and the first section heading are the
      // contact line — styled smaller, like the header of a real resume.
      blocks.push({ type: seenName && !seenSection ? "contact" : "para", text: normalize(t.text) });
    } else if (t.type === "list") {
      pushListItems(t as unknown as { items: { text: string; tokens: unknown[] }[] }, 0, blocks);
    } else if (t.type !== "space" && "text" in t && typeof t.text === "string" && t.text.trim()) {
      blocks.push({ type: "para", text: normalize(t.text) });
    }
  }
  return blocks;
}

/** Render `**bold**` spans inside a react-pdf <Text>. */
function inline(text: string): React.ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? (
      <Text key={i} style={{ fontFamily: "Helvetica-Bold" }}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

const ACCENT = "#1e5aa8"; // print-safe deep blue (Modern template)

function makeStyles(template: PdfTemplate) {
  const modern = template === "modern";
  return StyleSheet.create({
    // No page-level lineHeight: react-pdf inherits it as a *computed* value
    // (body-size line box), which makes the large name overlap the contact
    // line — each text style sets its own multiplier instead.
    page: {
      fontFamily: "Helvetica",
      fontSize: 10,
      color: "#141414",
      paddingVertical: 42,
      paddingHorizontal: 48,
    },
    name: {
      fontFamily: "Helvetica-Bold",
      fontSize: modern ? 21 : 18,
      lineHeight: 1.15,
      textAlign: modern ? "left" : "center",
      color: modern ? ACCENT : "#141414",
      marginBottom: 3,
    },
    nameRule: {
      borderBottomWidth: modern ? 2 : 0,
      borderBottomColor: ACCENT,
      marginBottom: 6,
      paddingBottom: modern ? 4 : 0,
    },
    contact: {
      fontSize: 9,
      lineHeight: 1.4,
      color: "#444444",
      textAlign: modern ? "left" : "center",
      marginBottom: 1,
    },
    heading: {
      fontFamily: "Helvetica-Bold",
      fontSize: 10.5,
      lineHeight: 1.2,
      textTransform: "uppercase" as const,
      letterSpacing: 0.8,
      color: modern ? ACCENT : "#141414",
      borderBottomWidth: 0.75,
      borderBottomColor: modern ? ACCENT : "#3a3a3a",
      paddingBottom: 2,
      marginTop: 12,
      marginBottom: 5,
    },
    para: { lineHeight: 1.35, marginBottom: 3 },
    bulletRow: { flexDirection: "row" as const, marginBottom: 2.5, paddingRight: 6 },
    bulletGlyph: { width: 12, lineHeight: 1.35, color: modern ? ACCENT : "#141414" },
    bulletText: { flex: 1, lineHeight: 1.35 },
  });
}

function ResumePdf({ blocks, template }: { blocks: Block[]; template: PdfTemplate }) {
  const s = makeStyles(template);
  // Group the header (name + contact lines) so the modern accent rule sits
  // under the whole block.
  const headerEnd = blocks.findIndex((b) => b.type !== "name" && b.type !== "contact");
  const header = headerEnd === -1 ? blocks : blocks.slice(0, headerEnd);
  const body = headerEnd === -1 ? [] : blocks.slice(headerEnd);

  return (
    <Document>
      <Page size="A4" style={s.page}>
        <View style={s.nameRule}>
          {header.map((b, i) =>
            b.type === "name" ? (
              <Text key={i} style={s.name}>
                {b.text}
              </Text>
            ) : (
              <Text key={i} style={s.contact}>
                {stripInline(b.text)}
              </Text>
            ),
          )}
        </View>
        {body.map((b, i) => {
          if (b.type === "heading") {
            return (
              <Text key={i} style={s.heading}>
                {b.text}
              </Text>
            );
          }
          if (b.type === "bullet") {
            return (
              <View key={i} style={[s.bulletRow, { paddingLeft: b.depth * 14 }]} wrap={false}>
                <Text style={s.bulletGlyph}>{b.depth === 0 ? "•" : "–"}</Text>
                <Text style={s.bulletText}>{inline(b.text)}</Text>
              </View>
            );
          }
          return (
            <Text key={i} style={s.para}>
              {inline(b.text)}
            </Text>
          );
        })}
      </Page>
    </Document>
  );
}

export async function markdownToPdf(
  markdown: string,
  template: PdfTemplate = "classic",
): Promise<Buffer> {
  const buffer = await renderToBuffer(<ResumePdf blocks={toBlocks(markdown)} template={template} />);
  return Buffer.from(buffer);
}
