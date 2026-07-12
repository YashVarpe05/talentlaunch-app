import "server-only";
import React from "react";
import { marked } from "marked";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import {
  DEFAULT_BUILDER_SETTINGS,
  getResumeTemplate,
  normalizeBuilderSettings,
  type EditorBulletStyle,
  type EditorDensity,
  type EditorContactAlignment,
  type EditorFont,
  type EditorFontSize,
  type EditorHeadingCase,
  type EditorHeadingStyle,
  type EditorLineHeight,
  type EditorMargin,
  type EditorRulePosition,
  type ResumeBuilderSettings,
  type ResumePdfTemplate,
  type ResumeTemplateId,
} from "./resume-templates";

// Convert (edited) Markdown → a professional, ATS-safe PDF.
// Same single-column rules as the DOCX exporter; built-in Helvetica only
// (no font files to bundle — keeps the serverless bundle tiny).

export type PdfTemplate = ResumePdfTemplate;
export type ResumePdfOptions = {
  template?: PdfTemplate;
  templateId?: ResumeTemplateId;
  density?: EditorDensity;
  font?: EditorFont;
  bulletStyle?: EditorBulletStyle;
  margin?: EditorMargin;
  lineHeight?: EditorLineHeight;
  headingCase?: EditorHeadingCase;
  headingStyle?: EditorHeadingStyle;
  rulePosition?: EditorRulePosition;
  fontSize?: EditorFontSize;
  contactAlignment?: EditorContactAlignment;
  accentColor?: string;
};

type ResolvedPdfOptions = ResumeBuilderSettings;

export function parsePdfTemplate(raw: unknown): PdfTemplate {
  return raw === "modern" ? "modern" : "classic";
}

export function parseResumePdfOptions(raw: unknown): Partial<ResumePdfOptions> {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const parsed: Partial<ResumePdfOptions> = {};
  const templateId = oneOf(input.templateId, ["ats-clean", "tech-modern", "compact-impact", "executive-polished", "product-focused", "classic", "engineering", "student", "academic", "designer"]);
  const template = oneOf(input.template ?? input.pdfTemplate, ["classic", "modern"]);
  const density = oneOf(input.density, ["compact", "comfortable", "spacious"]);
  const font = oneOf(input.font, ["verdanaSans", "verdanaSerif", "roboto", "droid"]);
  const bulletStyle = oneOf(input.bulletStyle, ["dot", "dash", "square", "circle", "decimal"]);
  const margin = oneOf(input.margin, ["narrow", "normal", "wide"]);
  const lineHeight = oneOf(input.lineHeight, ["tight", "normal", "relaxed"]);
  const headingCase = oneOf(input.headingCase, ["normal", "uppercase"]);
  const headingStyle = oneOf(input.headingStyle, ["ruled", "shaded"]);
  const rulePosition = oneOf(input.rulePosition, ["above", "below"]);
  const fontSize = oneOf(input.fontSize, ["small", "normal", "large"]);
  const contactAlignment = oneOf(input.contactAlignment, ["left", "center", "right"]);

  if (templateId) parsed.templateId = templateId;
  if (template) parsed.template = template;
  if (density) parsed.density = density;
  if (font) parsed.font = font;
  if (bulletStyle) parsed.bulletStyle = bulletStyle;
  if (margin) parsed.margin = margin;
  if (lineHeight) parsed.lineHeight = lineHeight;
  if (headingCase) parsed.headingCase = headingCase;
  if (headingStyle) parsed.headingStyle = headingStyle;
  if (rulePosition) parsed.rulePosition = rulePosition;
  if (fontSize) parsed.fontSize = fontSize;
  if (contactAlignment) parsed.contactAlignment = contactAlignment;
  if (typeof input.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(input.accentColor)) parsed.accentColor = input.accentColor;
  return parsed;
}

function oneOf<const T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

function resolvePdfOptions(input: PdfTemplate | ResumePdfOptions = "classic"): ResolvedPdfOptions {
  const partial = typeof input === "string" ? { template: input } : input;
  return normalizeBuilderSettings({
    ...DEFAULT_BUILDER_SETTINGS,
    ...partial,
    pdfTemplate: partial.template ?? (partial as Partial<ResumeBuilderSettings>).pdfTemplate,
  });
}

// Resumes read badly with mid-word hyphenation — disable it globally.
Font.registerHyphenationCallback((word) => [word]);

type Block =
  | { type: "name"; text: string }
  | { type: "contact"; text: string }
  | { type: "heading"; text: string }
  | { type: "para"; text: string }
  | { type: "bullet"; text: string; depth: number };

const visibleLinks = (value: string) => value.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/gi, "$1 ($2)");
const stripInline = (s: string) => visibleLinks(s).replace(/[*_`]/g, "").replace(/\s*\n\s*/g, " ").trim();
// Keep ** pairs (rendered bold below), drop other markdown markers.
const normalize = (s: string) => visibleLinks(s).replace(/[_`]/g, "").replace(/\s*\n\s*/g, " ").trim();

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
function inline(text: string, boldFamily: string): React.ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? (
      <Text key={i} style={{ fontFamily: boldFamily }}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

function fontFamilyFor(font: ResolvedPdfOptions["font"]) {
  if (font === "verdanaSerif") {
    return { regular: "Times-Roman", bold: "Times-Bold" };
  }
  return { regular: "Helvetica", bold: "Helvetica-Bold" };
}

function pagePaddingFor(options: ResolvedPdfOptions) {
  const densityOffset = options.density === "compact" ? -6 : options.density === "spacious" ? 6 : 0;
  const vertical = (options.margin === "narrow" ? 34 : options.margin === "wide" ? 50 : 42) + densityOffset;
  const horizontal = options.margin === "narrow" ? 36 : options.margin === "wide" ? 60 : 48;
  return { vertical, horizontal };
}

function lineHeightFor(lineHeight: ResolvedPdfOptions["lineHeight"]) {
  if (lineHeight === "tight") return 1.18;
  if (lineHeight === "relaxed") return 1.5;
  return 1.35;
}

function bulletGlyphFor(style: ResolvedPdfOptions["bulletStyle"], depth: number, index?: number) {
  if (style === "decimal" && depth === 0 && index) return `${index}.`;
  if (style === "square") return "▪";
  if (style === "circle") return "◦";
  if (style === "dash" || depth > 0) return "-";
  return "•";
}

function makeStyles(options: ResolvedPdfOptions) {
  const template = getResumeTemplate(options.templateId);
  const modern = options.pdfTemplate === "modern";
  const accent = options.accentColor ?? template.accent;
  const font = fontFamilyFor(options.font);
  const padding = pagePaddingFor(options);
  const lineHeight = lineHeightFor(options.lineHeight);
  const baseSize = options.fontSize === "small" ? 9.5 : options.fontSize === "large" ? 10.75 : 10;
  const sectionSpacing = options.density === "compact" ? 9 : options.density === "spacious" ? 15 : 12;
  const rowSpacing = options.density === "compact" ? 1.5 : options.density === "spacious" ? 3.5 : 2.5;
  const headingRule =
    options.headingStyle === "shaded"
      ? {
          backgroundColor: "#d7d7d7",
          borderBottomWidth: 0,
          borderTopWidth: 0,
          paddingHorizontal: 6,
          paddingTop: 2,
          paddingBottom: 2,
        }
      : options.rulePosition === "above"
        ? { borderTopWidth: 0.75, borderBottomWidth: 0, paddingTop: 2, paddingBottom: 1 }
        : { borderTopWidth: 0, borderBottomWidth: 0.75, paddingTop: 0, paddingBottom: 2 };
  return StyleSheet.create({
    // No page-level lineHeight: react-pdf inherits it as a *computed* value
    // (body-size line box), which makes the large name overlap the contact
    // line — each text style sets its own multiplier instead.
    page: {
      fontFamily: font.regular,
      fontSize: baseSize,
      color: "#141414",
      paddingVertical: padding.vertical,
      paddingHorizontal: padding.horizontal,
    },
    name: {
      fontFamily: font.bold,
      fontSize: modern ? baseSize + 11 : baseSize + 8,
      lineHeight: 1.15,
      textAlign: options.contactAlignment,
      color: modern ? accent : "#141414",
      marginBottom: 3,
    },
    nameRule: {
      borderBottomWidth: modern ? 2 : 0,
      borderBottomColor: accent,
      marginBottom: 6,
      paddingBottom: modern ? 4 : 0,
    },
    contact: {
      fontSize: 9,
      lineHeight: 1.4,
      color: "#444444",
      textAlign: options.contactAlignment,
      marginBottom: 1,
    },
    heading: {
      fontFamily: font.bold,
      fontSize: baseSize + 0.5,
      lineHeight: 1.2,
      textTransform: options.headingCase === "uppercase" ? ("uppercase" as const) : ("none" as const),
      letterSpacing: 0.8,
      color: options.headingStyle === "shaded" ? "#222222" : modern ? accent : "#141414",
      borderTopColor: modern ? accent : "#3a3a3a",
      borderBottomColor: modern ? accent : "#3a3a3a",
      ...headingRule,
      marginTop: sectionSpacing,
      marginBottom: 5,
    },
    para: { lineHeight, marginBottom: rowSpacing + 0.5 },
    bulletRow: { flexDirection: "row" as const, marginBottom: rowSpacing, paddingRight: 6 },
    bulletGlyph: { width: 16, lineHeight, color: modern ? accent : "#141414" },
    bulletText: { flex: 1, lineHeight },
    bold: { fontFamily: font.bold },
  });
}

function ResumePdf({ blocks, options }: { blocks: Block[]; options: ResolvedPdfOptions }) {
  const s = makeStyles(options);
  const font = fontFamilyFor(options.font);
  // Group the header (name + contact lines) so the modern accent rule sits
  // under the whole block.
  const headerEnd = blocks.findIndex((b) => b.type !== "name" && b.type !== "contact");
  const header = headerEnd === -1 ? blocks : blocks.slice(0, headerEnd);
  const body = headerEnd === -1 ? [] : blocks.slice(headerEnd);
  let topBulletIndex = 0;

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
            const bulletIndex = b.depth === 0 ? ++topBulletIndex : undefined;
            return (
              <View key={i} style={[s.bulletRow, { paddingLeft: b.depth * 14 }]} wrap={false}>
                <Text style={s.bulletGlyph}>{bulletGlyphFor(options.bulletStyle, b.depth, bulletIndex)}</Text>
                <Text style={s.bulletText}>{inline(b.text, font.bold)}</Text>
              </View>
            );
          }
          return (
            <Text key={i} style={s.para}>
              {inline(b.text, font.bold)}
            </Text>
          );
        })}
      </Page>
    </Document>
  );
}

export async function markdownToPdf(
  markdown: string,
  options: PdfTemplate | ResumePdfOptions = "classic",
): Promise<Buffer> {
  const resolved = resolvePdfOptions(options);
  const buffer = await renderToBuffer(<ResumePdf blocks={toBlocks(markdown)} options={resolved} />);
  return Buffer.from(buffer);
}
