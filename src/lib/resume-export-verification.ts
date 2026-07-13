import "server-only";

import { builderDocumentToMarkdown } from "./resume-builder-document";
import { resumeDocumentToDocx } from "./resume-docx";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { runResumeIntelligence } from "./resume-intelligence";
import { parseResumeFile, parseResumeTextDocument } from "./resume-parser";
import { resumeDocumentToPdf } from "./resume-pdf";
import { buildResumeTemplateModel } from "./resume-template-model";
import type { ResumeBuilderSettings } from "./resume-templates";

export type ResumeExportFormat = "pdf" | "docx";

export type ResumeExportVerification = {
  format: ResumeExportFormat;
  verifiedAt: string;
  templateId: ResumeBuilderSettings["templateId"];
  score: number | null;
  scoreStatus: "final" | "provisional" | "withheld";
  confidence: number;
  targetReached: boolean;
  parseVerified: boolean;
  certified: boolean;
  selectableText: boolean;
  textRetention: number;
  sections: { retained: number; total: number; missing: string[] };
  contacts: { retained: number; total: number; missing: string[] };
  links: { retained: number; total: number; missing: string[] };
  layout: { pageFit: "one_page" | "two_pages" | "long" | "unknown"; orphanHeadings: string[]; clipped: boolean };
  pages: number | null;
  warnings: string[];
};

export type ResumeExportVerificationBundle = {
  verifiedAt: string;
  templateId: ResumeBuilderSettings["templateId"];
  draft: { score: number | null; scoreStatus: "final" | "provisional" | "withheld"; confidence: number };
  pdf: ResumeExportVerification;
  docx: ResumeExportVerification;
  verified90Plus: boolean;
};

type VerificationInput = {
  document: CanonicalResumeDocument;
  settings: ResumeBuilderSettings;
  targetRole?: string | null;
};

export async function verifyResumeExport(input: VerificationInput & { format?: ResumeExportFormat }): Promise<ResumeExportVerification> {
  const format = input.format ?? "pdf";
  const artifact = format === "pdf"
    ? await resumeDocumentToPdf(input.document, input.settings)
    : await resumeDocumentToDocx(input.document, input.settings);
  const parsed = await parseResumeFile(new Uint8Array(artifact), format, {
    originalName: `talentlaunch-export-verification.${format}`,
    source: "builder",
  });
  const intelligence = runResumeIntelligence({ parserResult: parsed, targetRole: input.targetRole?.trim() || null });
  const sourceText = builderDocumentToMarkdown(input.document);
  const textRetention = tokenRetention(sourceText, parsed.documentText);
  const sections = sectionRetention(input.document, parsed.document);
  const contacts = contactRetention(input.document, parsed.documentText);
  const links = linkRetention(input.document, parsed.dir.links);
  const expectedMethod = format === "pdf" ? "pdf_native" : "docx_ooxml";
  const nativePages = parsed.dir.pages.filter((page) => page.method === expectedMethod).length;
  const selectableText = Boolean(parsed.documentText.trim()) && nativePages === parsed.dir.pageCount;
  const orphanHeadings = format === "pdf" ? findOrphanHeadings(input.document, parsed.dir.pages) : [];
  const pages = format === "pdf" ? parsed.dir.pageCount : null;
  const pageFit = pages == null ? "unknown" : pages === 1 ? "one_page" : pages === 2 ? "two_pages" : "long";
  const clipped = textRetention < 97 || sections.retained !== sections.total || contacts.retained !== contacts.total;
  const parseVerified = selectableText
    && !clipped
    && links.retained === links.total
    && parsed.validation.status !== "failed";
  const certified = parseVerified && orphanHeadings.length === 0;
  const warnings = [
    !selectableText ? `The exported ${format.toUpperCase()} did not retain a complete machine-readable text layer.` : null,
    textRetention < 97 ? `Only ${textRetention}% of source terms were recovered from the exported ${format.toUpperCase()}.` : null,
    sections.missing.length ? `Missing sections after extraction: ${sections.missing.join(", ")}.` : null,
    contacts.missing.length ? `Missing contact fields after extraction: ${contacts.missing.join(", ")}.` : null,
    links.missing.length ? `Missing clickable links after extraction: ${links.missing.join(", ")}.` : null,
    orphanHeadings.length ? `Section headings were stranded at a page boundary: ${orphanHeadings.join(", ")}.` : null,
    pageFit === "long" ? `The exported PDF uses ${pages} pages. Tighten content or spacing before submitting.` : null,
    intelligence.overallScore.value != null && intelligence.overallScore.value < 90 ? `The exported ${format.toUpperCase()} still needs evidence improvements before it reaches the 90+ quality target.` : null,
  ].filter((value): value is string => Boolean(value));

  return {
    format,
    verifiedAt: new Date().toISOString(),
    templateId: input.settings.templateId,
    score: intelligence.overallScore.value,
    scoreStatus: intelligence.overallScore.status,
    confidence: intelligence.confidence.overall,
    targetReached: intelligence.overallScore.value != null && intelligence.overallScore.value >= 90,
    parseVerified,
    certified,
    selectableText,
    textRetention,
    sections,
    contacts,
    links,
    layout: { pageFit, orphanHeadings, clipped },
    pages,
    warnings,
  };
}

export async function verifyResumeExports(input: VerificationInput): Promise<ResumeExportVerificationBundle> {
  const draftParser = parseResumeTextDocument(builderDocumentToMarkdown(input.document), { source: "builder" });
  const draftIntelligence = runResumeIntelligence({ parserResult: draftParser, targetRole: input.targetRole?.trim() || null });
  const [pdf, docx] = await Promise.all([
    verifyResumeExport({ ...input, format: "pdf" }),
    verifyResumeExport({ ...input, format: "docx" }),
  ]);
  const draftScore = draftIntelligence.overallScore.value;
  return {
    verifiedAt: new Date().toISOString(),
    templateId: input.settings.templateId,
    draft: {
      score: draftScore,
      scoreStatus: draftIntelligence.overallScore.status,
      confidence: draftIntelligence.confidence.overall,
    },
    pdf,
    docx,
    verified90Plus: draftScore != null && draftScore >= 90
      && pdf.targetReached && pdf.certified
      && docx.targetReached && docx.certified,
  };
}

function normalizedTokens(value: string): Set<string> {
  return new Set(value.toLowerCase().normalize("NFKC").match(/[a-z0-9+#.]{2,}/g) ?? []);
}

function tokenRetention(source: string, extracted: string): number {
  const expected = normalizedTokens(source);
  if (!expected.size) return 100;
  const actual = normalizedTokens(extracted);
  const retained = [...expected].filter((token) => actual.has(token)).length;
  return Math.round((retained / expected.size) * 100);
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function sectionRetention(source: CanonicalResumeDocument, parsed: CanonicalResumeDocument) {
  const expected = source.sections.filter((section) => section.items.length > 0);
  const actualTypes = new Set(parsed.sections.map((section) => section.type));
  const actualHeadings = new Set(parsed.sections.map((section) => normalizeLabel(section.heading)));
  const missing = expected.filter((section) => !actualTypes.has(section.type) && !actualHeadings.has(normalizeLabel(section.heading))).map((section) => section.heading);
  return { retained: expected.length - missing.length, total: expected.length, missing };
}

function contactRetention(source: CanonicalResumeDocument, extractedText: string) {
  const candidates = [
    ["name", source.basics.name],
    ["email", source.basics.email],
    ["phone", source.basics.phone],
    ["LinkedIn", source.basics.linkedin],
    ["GitHub", source.basics.github],
  ] as const;
  const expected = candidates.flatMap(([label, value]) => value?.trim() ? [{ label, value }] : []);
  const haystack = comparableContact(extractedText);
  const missing = expected.filter(({ value }) => !haystack.includes(comparableContact(value))).map(({ label }) => label);
  return { retained: expected.length - missing.length, total: expected.length, missing };
}

function linkRetention(source: CanonicalResumeDocument, extractedLinks: string[]) {
  const model = buildResumeTemplateModel(source);
  const expected = [...model.contact, ...model.sections.flatMap((section) => section.entries.flatMap((entry) => entry.links))]
    .map(normalizeHttpLink)
    .filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);
  const actual = new Set(extractedLinks.map(normalizeHttpLink).filter((value): value is string => Boolean(value)));
  const missing = expected.filter((value) => !actual.has(value));
  return { retained: expected.length - missing.length, total: expected.length, missing };
}

function normalizeHttpLink(value: string): string | null {
  const clean = value.trim();
  const withScheme = /^https?:\/\//i.test(clean)
    ? clean
    : /^(?:www\.)?(?:linkedin\.com|github\.com)\//i.test(clean)
      ? `https://${clean.replace(/^www\./i, "")}`
      : null;
  if (!withScheme) return null;
  try {
    const url = new URL(withScheme);
    return `${url.hostname.toLowerCase().replace(/^www\./, "")}${url.pathname.replace(/\/$/, "")}${url.search}`;
  } catch {
    return null;
  }
}

function findOrphanHeadings(source: CanonicalResumeDocument, pages: Array<{ lines: Array<{ text: string; order: number; region: string }> }>): string[] {
  const expected = source.sections.filter((section) => section.items.length > 0);
  const orphans: string[] = [];
  for (const section of expected) {
    const heading = normalizeLabel(section.heading);
    for (const page of pages) {
      const bodyLines = page.lines.filter((line) => line.region === "body").sort((left, right) => left.order - right.order);
      const index = bodyLines.findIndex((line) => normalizeLabel(line.text) === heading);
      if (index >= 0 && index === bodyLines.length - 1) orphans.push(section.heading);
    }
  }
  return orphans;
}

function comparableContact(value: string): string {
  return value.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[^a-z0-9@.+#]+/g, "");
}
