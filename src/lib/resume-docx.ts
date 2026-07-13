import "server-only";

import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LineRuleType,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  TabStopPosition,
  TabStopType,
  TextRun,
  type ParagraphChild,
} from "docx";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import { buildResumeTemplateModel, type ResumeTemplateEntry } from "./resume-template-model";
import {
  getResumePrintLayout,
  getResumeTemplate,
  normalizeBuilderSettings,
  type ResumeBuilderSettings,
} from "./resume-templates";

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

function docxFont(settings: ResumeBuilderSettings): string {
  return settings.font === "verdanaSerif" ? "Times New Roman" : settings.font === "verdanaSans" ? "Verdana" : "Arial";
}

function alignment(value: ResumeBuilderSettings["contactAlignment"]) {
  return value === "left" ? AlignmentType.LEFT : value === "right" ? AlignmentType.RIGHT : AlignmentType.CENTER;
}

function linkTarget(value: string): string | null {
  const clean = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return `mailto:${clean}`;
  if (SAFE_LINK.test(clean)) return clean;
  if (/^(?:www\.)?(?:linkedin\.com|github\.com)\//i.test(clean)) return `https://${clean.replace(/^www\./i, "")}`;
  return null;
}

function contactChildren(values: string[], font: string, size: number): ParagraphChild[] {
  return values.flatMap((value, index) => {
    const target = linkTarget(value);
    const text = target
      ? new ExternalHyperlink({ link: target, children: [new TextRun({ text: value, font, size, style: "Hyperlink" })] })
      : new TextRun({ text: value, font, size });
    return index === 0 ? [text] : [new TextRun({ text: " | ", font, size }), text];
  });
}

function bulletPrefix(style: ResumeBuilderSettings["bulletStyle"], index: number): string {
  return style === "decimal" ? `${index + 1}.` : style === "dash" ? "-" : "\u2022";
}

function entryParagraphs(entry: ResumeTemplateEntry, settings: ResumeBuilderSettings, font: string, size: number, line: number, entryGap: number): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  if (entry.primary || entry.secondary || entry.meta) {
    const children: ParagraphChild[] = [];
    if (entry.primary) children.push(new TextRun({ text: entry.primary, bold: true, font, size }));
    if (entry.secondary) children.push(new TextRun({ text: `${entry.primary ? " | " : ""}${entry.secondary}`, font, size }));
    if (entry.meta) children.push(new Tab(), new TextRun({ text: entry.meta, italics: true, font, size: Math.max(16, size - 1) }));
    paragraphs.push(new Paragraph({
      children,
      tabStops: entry.meta ? [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }] : undefined,
      spacing: { line, lineRule: LineRuleType.AUTO, before: paragraphs.length ? 0 : entryGap, after: 20 },
      widowControl: true,
    }));
  }
  if (entry.detail) {
    paragraphs.push(new Paragraph({
      children: [new TextRun({ text: entry.detail, font, size })],
      spacing: { line, lineRule: LineRuleType.AUTO, before: paragraphs.length ? 0 : entryGap, after: 20 },
      widowControl: true,
    }));
  }
  if (entry.tags.length) {
    paragraphs.push(new Paragraph({
      children: [
        new TextRun({ text: "Technologies: ", bold: true, font, size }),
        new TextRun({ text: entry.tags.join(", "), font, size }),
      ],
      spacing: { line, lineRule: LineRuleType.AUTO, before: paragraphs.length ? 0 : entryGap, after: 20 },
      widowControl: true,
    }));
  }
  if (entry.links.length) {
    paragraphs.push(new Paragraph({
      children: contactChildren(entry.links, font, size),
      spacing: { line, lineRule: LineRuleType.AUTO, before: paragraphs.length ? 0 : entryGap, after: 20 },
      widowControl: true,
    }));
  }
  for (const [index, bullet] of entry.bullets.entries()) {
    paragraphs.push(new Paragraph({
      children: [
        new TextRun({ text: `${bulletPrefix(settings.bulletStyle, index)} `, font, size }),
        new TextRun({ text: bullet, font, size }),
      ],
      indent: { left: 300, hanging: 180 },
      spacing: { line, lineRule: LineRuleType.AUTO, before: paragraphs.length ? 0 : entryGap, after: settings.density === "compact" ? 10 : 20 },
      widowControl: true,
    }));
  }
  return paragraphs;
}

export async function resumeDocumentToDocx(
  document: CanonicalResumeDocument,
  rawSettings: Partial<ResumeBuilderSettings> = {},
): Promise<Buffer> {
  const settings = normalizeBuilderSettings(rawSettings);
  const template = getResumeTemplate(settings.templateId);
  const layout = getResumePrintLayout(settings);
  const model = buildResumeTemplateModel(document);
  const font = docxFont(settings);
  const bodySize = Math.round(layout.bodyFontSize * 2);
  const line = Math.round(240 * layout.lineHeight);
  const accent = (settings.accentColor ?? template.accent).replace("#", "").toUpperCase();
  const modern = settings.pdfTemplate === "modern";
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: alignment(settings.contactAlignment),
      keepNext: true,
      spacing: { after: 40 },
      children: [new TextRun({ text: model.name, bold: true, font, size: Math.round((layout.bodyFontSize + (modern ? 10 : 8)) * 2), color: modern ? accent : "101216" })],
    }),
  ];

  if (model.headline) {
    children.push(new Paragraph({
      alignment: alignment(settings.contactAlignment),
      keepNext: true,
      spacing: { after: 30 },
      children: [new TextRun({ text: model.headline, bold: true, font, size: Math.round((layout.bodyFontSize + 1) * 2) })],
    }));
  }
  if (model.contact.length) {
    children.push(new Paragraph({
      alignment: alignment(settings.contactAlignment),
      keepNext: true,
      spacing: { after: 80 },
      children: contactChildren(model.contact, font, Math.round(Math.max(8.2, layout.bodyFontSize - 1) * 2)),
    }));
  }

  for (const section of model.sections) {
    const ruled = settings.headingStyle === "ruled";
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_1,
      keepNext: true,
      widowControl: true,
      border: ruled ? {
        [settings.rulePosition === "above" ? "top" : "bottom"]: { style: BorderStyle.SINGLE, color: modern ? accent : "30343B", size: 5 },
      } : undefined,
      shading: settings.headingStyle === "shaded" ? { type: ShadingType.CLEAR, fill: "E9EDF2" } : undefined,
      spacing: { before: Math.round(layout.sectionGap * 20), after: 80 },
      children: [new TextRun({
        text: settings.headingCase === "uppercase" ? section.heading.toUpperCase() : section.heading,
        bold: true,
        font,
        size: Math.round((layout.bodyFontSize + 0.5) * 2),
        color: settings.headingStyle === "shaded" ? "20242A" : modern ? accent : "17191D",
      })],
    }));
    for (const entry of section.entries) children.push(...entryParagraphs(entry, settings, font, bodySize, line, Math.round(layout.entryGap * 20)));
  }

  const output = new Document({
    creator: "Talent Launch",
    title: `${model.name} Resume`,
    description: "ATS-compatible resume export",
    styles: {
      default: {
        document: { run: { font, size: bodySize }, paragraph: { spacing: { line, lineRule: LineRuleType.AUTO } } },
        hyperlink: { run: { color: "2563EB", underline: {} } },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: {
            top: Math.round(layout.paddingVertical * 20),
            bottom: Math.round(layout.paddingVertical * 20),
            left: Math.round(layout.paddingHorizontal * 20),
            right: Math.round(layout.paddingHorizontal * 20),
          },
        },
      },
      children,
    }],
  });
  return Packer.toBuffer(output);
}

export async function markdownToDocx(markdown: string): Promise<Buffer> {
  return resumeDocumentToDocx(buildCanonicalResumeDocument(markdown, { source: "builder" }).document);
}
