import "server-only";
import React from "react";
import { Document, Font, Link, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import { buildResumeTemplateModel, type ResumeTemplateEntry } from "./resume-template-model";
import {
  getResumeTemplate,
  getResumePrintLayout,
  normalizeBuilderSettings,
  type EditorBulletStyle,
  type EditorContactAlignment,
  type EditorDensity,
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

function oneOf<const T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? value as T : undefined;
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

function resolvePdfOptions(input: PdfTemplate | ResumePdfOptions = "classic"): ResolvedPdfOptions {
  const partial = typeof input === "string" ? { template: input } : input;
  return normalizeBuilderSettings({
    ...partial,
    pdfTemplate: partial.template ?? (partial as Partial<ResumeBuilderSettings>).pdfTemplate,
  });
}

Font.registerHyphenationCallback((word) => [word]);

function fontFamilyFor(font: EditorFont) {
  return font === "verdanaSerif"
    ? { regular: "Times-Roman", bold: "Times-Bold", italic: "Times-Italic" }
    : { regular: "Helvetica", bold: "Helvetica-Bold", italic: "Helvetica-Oblique" };
}

function bulletGlyph(style: EditorBulletStyle, index: number) {
  if (style === "decimal") return `${index + 1}.`;
  if (style === "dash") return "-";
  // Built-in PDF fonts reliably encode the standard bullet; geometric
  // variants can turn into unrelated glyphs in ATS text extraction.
  return "\u2022";
}

function contactHref(value: string): string | null {
  const clean = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return `mailto:${clean}`;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^(?:www\.)?(?:linkedin\.com|github\.com)\//i.test(clean)) return `https://${clean.replace(/^www\./i, "")}`;
  return null;
}

function ContactLine({ values, style }: { values: string[]; style: ReturnType<typeof makeStyles>["contact"] | ReturnType<typeof makeStyles>["links"] }) {
  return <Text style={style}>{values.map((value, index) => {
    const href = contactHref(value);
    return <React.Fragment key={`${value}-${index}`}>{index > 0 ? " | " : ""}{href ? <Link src={href}>{value}</Link> : value}</React.Fragment>;
  })}</Text>;
}

function makeStyles(options: ResolvedPdfOptions) {
  const template = getResumeTemplate(options.templateId);
  const modern = options.pdfTemplate === "modern";
  const accent = options.accentColor ?? template.accent;
  const font = fontFamilyFor(options.font);
  const layout = getResumePrintLayout(options);
  const baseSize = layout.bodyFontSize;
  const ruledAbove = options.headingStyle === "ruled" && options.rulePosition === "above";
  const ruledBelow = options.headingStyle === "ruled" && options.rulePosition === "below";
  return StyleSheet.create({
    page: { fontFamily: font.regular, fontSize: baseSize, color: "#15171a", paddingVertical: layout.paddingVertical, paddingHorizontal: layout.paddingHorizontal },
    header: { borderBottomWidth: modern ? 2 : 0.8, borderBottomColor: modern ? accent : "#30343b", paddingBottom: 7, textAlign: options.contactAlignment },
    name: { fontFamily: font.bold, fontSize: modern ? baseSize + 10 : baseSize + 8, lineHeight: 1.1, color: modern ? accent : "#101216" },
    headline: { fontFamily: font.bold, fontSize: baseSize + 1, lineHeight: 1.25, marginTop: 3 },
    contact: { fontSize: Math.max(8.2, baseSize - 1), lineHeight: 1.35, color: "#4b5563", marginTop: 3 },
    section: { marginTop: layout.sectionGap },
    sectionHeading: {
      fontFamily: font.bold,
      fontSize: baseSize + 0.5,
      lineHeight: 1.2,
      textTransform: options.headingCase === "uppercase" ? "uppercase" : "none",
      color: options.headingStyle === "shaded" ? "#20242a" : modern ? accent : "#17191d",
      backgroundColor: options.headingStyle === "shaded" ? "#e9edf2" : undefined,
      borderTopWidth: ruledAbove ? 0.75 : 0,
      borderBottomWidth: ruledBelow ? 0.75 : 0,
      borderColor: modern ? accent : "#30343b",
      paddingTop: options.headingStyle === "shaded" || ruledAbove ? 2 : 0,
      paddingBottom: options.headingStyle === "shaded" || ruledBelow ? 2 : 0,
      paddingHorizontal: options.headingStyle === "shaded" ? 5 : 0,
      marginBottom: 5,
    },
    entry: { marginBottom: layout.entryGap },
    entryHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    entryTitle: { flex: 1, paddingRight: 10, lineHeight: layout.lineHeight },
    primary: { fontFamily: font.bold },
    secondary: { color: "#30343b" },
    meta: { fontFamily: font.italic, fontSize: baseSize - 0.5, lineHeight: layout.lineHeight },
    detail: { lineHeight: layout.lineHeight, marginTop: 1.5 },
    tags: { lineHeight: layout.lineHeight, marginTop: 1.5 },
    links: { color: modern ? accent : "#1d4ed8", lineHeight: layout.lineHeight, marginTop: 1.5, textDecoration: "underline" },
    bullets: { marginTop: 2 },
    bullet: { flexDirection: "row", paddingRight: 4, marginBottom: options.density === "compact" ? 1.2 : 2 },
    bulletGlyph: { width: 14, lineHeight: layout.lineHeight, color: modern ? accent : "#15171a" },
    bulletText: { flex: 1, lineHeight: layout.lineHeight },
  });
}

function Entry({ entry, styles, options }: { entry: ResumeTemplateEntry; styles: ReturnType<typeof makeStyles>; options: ResolvedPdfOptions }) {
  return (
    <View style={styles.entry}>
      {(entry.primary || entry.secondary || entry.meta) && (
        <View style={styles.entryHeading}>
          <Text style={styles.entryTitle}>
            {entry.primary && <Text style={styles.primary}>{entry.primary}</Text>}
            {entry.secondary && <Text style={styles.secondary}>{entry.primary ? `  ${entry.secondary}` : entry.secondary}</Text>}
          </Text>
          {entry.meta && <Text style={styles.meta}>{entry.meta}</Text>}
        </View>
      )}
      {entry.detail && <Text style={styles.detail}>{entry.detail}</Text>}
      {entry.tags.length > 0 && <Text style={styles.tags}><Text style={styles.primary}>Technologies: </Text>{entry.tags.join(", ")}</Text>}
      {entry.links.length > 0 && <ContactLine values={entry.links} style={styles.links} />}
      {entry.bullets.length > 0 && <View style={styles.bullets}>{entry.bullets.map((bullet, bulletIndex) => (
        <View key={`${entry.id}-${bulletIndex}`} style={styles.bullet} wrap={false}>
          <Text style={styles.bulletGlyph}>{bulletGlyph(options.bulletStyle, bulletIndex)}</Text>
          <Text style={styles.bulletText}>{bullet}</Text>
        </View>
      ))}</View>}
    </View>
  );
}

function ResumePdf({ document, options }: { document: CanonicalResumeDocument; options: ResolvedPdfOptions }) {
  const model = buildResumeTemplateModel(document);
  const styles = makeStyles(options);
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.name}>{model.name}</Text>
          {model.headline && <Text style={styles.headline}>{model.headline}</Text>}
          {model.contact.length > 0 && <ContactLine values={model.contact} style={styles.contact} />}
        </View>
        {model.sections.map((section) => (
          <React.Fragment key={section.id}>
            <Text style={[styles.section, styles.sectionHeading]} minPresenceAhead={72}>{section.heading}</Text>
            {section.entries.map((entry) => <Entry key={entry.id} entry={entry} styles={styles} options={options} />)}
          </React.Fragment>
        ))}
      </Page>
    </Document>
  );
}

export async function resumeDocumentToPdf(
  document: CanonicalResumeDocument,
  options: PdfTemplate | ResumePdfOptions = "classic",
): Promise<Buffer> {
  const buffer = await renderToBuffer(<ResumePdf document={document} options={resolvePdfOptions(options)} />);
  return Buffer.from(buffer);
}

export async function markdownToPdf(
  markdown: string,
  options: PdfTemplate | ResumePdfOptions = "classic",
): Promise<Buffer> {
  const document = buildCanonicalResumeDocument(markdown, { source: "builder" }).document;
  return resumeDocumentToPdf(document, options);
}
