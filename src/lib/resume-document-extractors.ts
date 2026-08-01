import "server-only";

import { createHash } from "node:crypto";
import { DOMParser, type Element as XmlElement, type Node as XmlNode } from "@xmldom/xmldom";
import JSZip from "jszip";
import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";
import type {
  ExtractedResumeDocument,
  ResumeBoundingBox,
  ResumeDirLine,
  ResumeDirPage,
  ResumeParserRoute,
  ResumeFileKind,
} from "./resume-parser-types";

const MAX_PDF_PAGES = 20;
const MAX_OCR_PAGES = 5;
const OCR_RENDER_SCALE = 2;
const OCR_TIMEOUT_MS = 45_000;
const MIN_NATIVE_LETTERS = 40;

type PdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  hasEOL: boolean;
};

type ParsedDocxParagraph = {
  text: string;
  styleName: string | null;
  isListItem: boolean;
  listLevel: number;
  links: string[];
  region: ResumeDirLine["region"];
};

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function sha256(value: Uint8Array | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableLineId(fileHash: string, pageNumber: number, order: number, text: string): string {
  return `line-${sha256(`${fileHash}:${pageNumber}:${order}:${text.normalize("NFKC")}`).slice(0, 20)}`;
}

export function normalizeExtractedText(value: string): string {
  const normalized = value
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (normalized.length > MAX_TEXT_CHARS) throw new Error("Extracted document text is too large.");
  return normalized;
}

function normalizedLine(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function readableTextConfidence(text: string): number {
  if (!text.trim()) return 0;
  const characters = Array.from(text);
  const letters = characters.filter((character) => /[\p{L}\p{N}]/u.test(character)).length;
  const replacement = characters.filter((character) => character === "\uFFFD" || character === "\u0000").length;
  const visible = characters.filter((character) => !/\s/u.test(character)).length;
  if (!visible) return 0;
  return clamp((letters / visible) * 0.75 + Math.min(1, visible / 120) * 0.25 - (replacement / visible) * 2);
}

function looksLikeListItem(text: string): boolean {
  return /^\s*(?:[-*]|\u2022|\u2013|\u25AA|\u25E6|\u25CF|\u00B7)\s+/.test(text);
}

function normalizedBox(x: number, y: number, width: number, height: number): ResumeBoundingBox {
  return { x: round(clamp(x)), y: round(clamp(y)), width: round(clamp(width)), height: round(clamp(height)) };
}

function joinPdfItems(items: PdfTextItem[]): string {
  let text = "";
  let previous: PdfTextItem | null = null;
  for (const item of items) {
    if (previous) {
      const gap = item.x - (previous.x + previous.width);
      if (gap > Math.max(1.5, Math.min(previous.fontSize, item.fontSize) * 0.18)) text += " ";
    }
    text += item.str;
    previous = item;
  }
  return normalizedLine(text);
}

function pdfItemsToLines(input: {
  items: PdfTextItem[];
  fileHash: string;
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
}): ResumeDirLine[] {
  const sorted = input.items
    .filter((item) => item.str.trim())
    .sort((left, right) => Math.abs(right.y - left.y) > 1.5 ? right.y - left.y : left.x - right.x);
  const rows: PdfTextItem[][] = [];

  for (const item of sorted) {
    const row = rows.at(-1);
    if (!row) {
      rows.push([item]);
      continue;
    }
    const anchor = row[0];
    const sameBaseline = Math.abs(anchor.y - item.y) <= Math.max(2, Math.min(anchor.fontSize, item.fontSize) * 0.35);
    if (!sameBaseline) {
      rows.push([item]);
      continue;
    }
    row.push(item);
  }

  const segments: PdfTextItem[][] = [];
  for (const row of rows) {
    row.sort((left, right) => left.x - right.x);
    let segment: PdfTextItem[] = [];
    for (const item of row) {
      const previous = segment.at(-1);
      const largeColumnGap = previous && item.x - (previous.x + previous.width) > input.pageWidth * 0.075;
      if (largeColumnGap && segment.length) {
        segments.push(segment);
        segment = [];
      }
      segment.push(item);
    }
    if (segment.length) segments.push(segment);
  }

  return segments.map((items, index) => {
    const text = joinPdfItems(items);
    const x0 = Math.min(...items.map((item) => item.x));
    const x1 = Math.max(...items.map((item) => item.x + item.width));
    const y0 = Math.min(...items.map((item) => item.y));
    const y1 = Math.max(...items.map((item) => item.y + item.height));
    const fontSizes = items.map((item) => item.fontSize).filter(Number.isFinite);
    const fontSize = fontSizes.length ? fontSizes.reduce((sum, value) => sum + value, 0) / fontSizes.length : null;
    const family = items.find((item) => item.fontFamily)?.fontFamily ?? null;
    return {
      id: stableLineId(input.fileHash, input.pageNumber, index, text),
      pageNumber: input.pageNumber,
      order: index,
      text,
      normalizedText: normalizedLine(text).toLowerCase(),
      method: "pdf_native" as const,
      confidence: readableTextConfidence(text),
      boundingBox: normalizedBox(x0 / input.pageWidth, 1 - y1 / input.pageHeight, (x1 - x0) / input.pageWidth, (y1 - y0) / input.pageHeight),
      fontSize: fontSize == null ? null : round(fontSize),
      fontFamily: family,
      styleName: null,
      isListItem: looksLikeListItem(text),
      listLevel: 0,
      region: y1 / input.pageHeight > 0.9 ? "header" as const : y0 / input.pageHeight < 0.06 ? "footer" as const : "body" as const,
      linkTargets: [],
    };
  }).filter((line) => line.text.length > 0);
}

function detectPageLayout(lines: ResumeDirLine[]): ResumeDirPage["layout"] {
  const positioned = lines.filter((line) => line.boundingBox && line.region === "body");
  if (positioned.length < 6) return "unknown";
  const left = positioned.filter((line) => (line.boundingBox?.x ?? 0) < 0.4 && (line.boundingBox?.width ?? 1) < 0.62).length;
  const right = positioned.filter((line) => (line.boundingBox?.x ?? 0) > 0.45 && (line.boundingBox?.width ?? 1) < 0.55).length;
  return left >= 3 && right >= 3 ? "two_column" : "single_column";
}

function shouldOcr(lines: ResumeDirLine[]): { needed: boolean; reason: string } {
  const text = lines.map((line) => line.text).join(" ");
  const letters = Array.from(text).filter((character) => /[\p{L}\p{N}]/u.test(character)).length;
  const confidence = readableTextConfidence(text);
  if (letters < MIN_NATIVE_LETTERS) return { needed: true, reason: "native text layer is blank or too sparse" };
  if (confidence < 0.58) return { needed: true, reason: "native text layer has poor glyph quality" };
  return { needed: false, reason: "native text layer is readable" };
}

export function shouldUseResumeOcr(lines: ResumeDirLine[]): { needed: boolean; reason: string } {
  return shouldOcr(lines);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function extractPdf(bytes: Uint8Array, fileHash: string): Promise<ExtractedResumeDocument> {
  const { extractLinks, extractTextItems, getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(`Resume PDFs can contain at most ${MAX_PDF_PAGES} pages.`);
  const [{ items }, linkResult] = await Promise.all([
    extractTextItems(pdf),
    extractLinks(pdf).catch(() => ({ totalPages: pdf.numPages, links: [] as string[] })),
  ]);
  const pages: ResumeDirPage[] = [];
  const routes: ResumeParserRoute[] = [];
  const ocrTargets: Array<{ pageNumber: number; reason: string }> = [];

  for (let pageIndex = 0; pageIndex < pdf.numPages; pageIndex += 1) {
    const pageNumber = pageIndex + 1;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const nativeLines = pdfItemsToLines({
      items: (items[pageIndex] ?? []) as PdfTextItem[],
      fileHash,
      pageNumber,
      pageWidth: viewport.width,
      pageHeight: viewport.height,
    });
    const decision = shouldOcr(nativeLines);
    if (decision.needed && ocrTargets.length < MAX_OCR_PAGES) ocrTargets.push({ pageNumber, reason: decision.reason });
    pages.push({
      pageNumber,
      width: round(viewport.width),
      height: round(viewport.height),
      rotation: page.rotate,
      layout: detectPageLayout(nativeLines),
      method: "pdf_native",
      nativeCharacterCount: nativeLines.reduce((sum, line) => sum + line.text.length, 0),
      ocrCharacterCount: 0,
      extractionConfidence: readableTextConfidence(nativeLines.map((line) => line.text).join(" ")),
      warnings: [],
      lines: nativeLines,
    });
    routes.push({
      pageNumber,
      selectedMethod: "pdf_native",
      ocrAttempted: decision.needed && ocrTargets.some((target) => target.pageNumber === pageNumber),
      reason: decision.reason,
    });
  }

  if (ocrTargets.length) {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const worker = await withTimeout(createWorker("eng", OEM.LSTM_ONLY), OCR_TIMEOUT_MS, "OCR engine initialization timed out.");
    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: "1", user_defined_dpi: "180" });
      for (const target of ocrTargets) {
        const page = pages[target.pageNumber - 1];
        try {
          const image = await renderPageAsImage(pdf, target.pageNumber, {
            scale: OCR_RENDER_SCALE,
            canvasImport: () => import("@napi-rs/canvas"),
          });
          const result = await withTimeout(
            worker.recognize(Buffer.from(image), {}, { text: true, blocks: true }),
            OCR_TIMEOUT_MS,
            `OCR timed out on page ${target.pageNumber}.`,
          );
          const width = (page.width ?? 1) * OCR_RENDER_SCALE;
          const height = (page.height ?? 1) * OCR_RENDER_SCALE;
          const ocrLines: ResumeDirLine[] = [];
          for (const block of result.data.blocks ?? []) {
            for (const paragraph of block.paragraphs) {
              for (const line of paragraph.lines) {
                const text = normalizedLine(line.text);
                if (!text) continue;
                const order = ocrLines.length;
                ocrLines.push({
                  id: stableLineId(fileHash, target.pageNumber, order, text),
                  pageNumber: target.pageNumber,
                  order,
                  text,
                  normalizedText: text.toLowerCase(),
                  method: "pdf_ocr",
                  confidence: clamp(line.confidence / 100),
                  boundingBox: normalizedBox(line.bbox.x0 / width, line.bbox.y0 / height, (line.bbox.x1 - line.bbox.x0) / width, (line.bbox.y1 - line.bbox.y0) / height),
                  fontSize: null,
                  fontFamily: null,
                  styleName: null,
                  isListItem: looksLikeListItem(text),
                  listLevel: 0,
                  region: line.bbox.y0 / height < 0.1 ? "header" : line.bbox.y1 / height > 0.94 ? "footer" : "body",
                  linkTargets: [],
                });
              }
            }
          }
          if (!ocrLines.length) {
            for (const text of result.data.text.split(/\r?\n/).map(normalizedLine).filter(Boolean)) {
              const order = ocrLines.length;
              ocrLines.push({
                id: stableLineId(fileHash, target.pageNumber, order, text), pageNumber: target.pageNumber, order,
                text, normalizedText: text.toLowerCase(), method: "pdf_ocr", confidence: clamp(result.data.confidence / 100),
                boundingBox: null, fontSize: null, fontFamily: null, styleName: null, isListItem: looksLikeListItem(text),
                listLevel: 0, region: "body", linkTargets: [],
              });
            }
          }
          const ocrConfidence = ocrLines.length
            ? ocrLines.reduce((sum, line) => sum + line.confidence, 0) / ocrLines.length
            : 0;
          page.ocrCharacterCount = ocrLines.reduce((sum, line) => sum + line.text.length, 0);
          if (ocrLines.length && (page.nativeCharacterCount < MIN_NATIVE_LETTERS || ocrConfidence > page.extractionConfidence + 0.08)) {
            page.lines = ocrLines;
            page.method = "pdf_ocr";
            page.extractionConfidence = ocrConfidence;
            page.layout = detectPageLayout(ocrLines);
            routes[target.pageNumber - 1] = {
              pageNumber: target.pageNumber,
              selectedMethod: "pdf_ocr",
              ocrAttempted: true,
              reason: `${target.reason}; OCR supplied the healthier text observation`,
            };
          } else {
            routes[target.pageNumber - 1].reason = `${target.reason}; native text remained healthier after OCR comparison`;
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "OCR failed.";
          page.warnings.push(message);
          routes[target.pageNumber - 1].reason = `${target.reason}; OCR failed and native text was retained`;
          if (/timed out/i.test(message)) break;
        }
      }
    } finally {
      await worker.terminate().catch(() => undefined);
    }
  }

  const warnings: string[] = [];
  const pagesNeedingOcr = pages.filter((page) => shouldOcr(page.lines).needed).length;
  if (pagesNeedingOcr > MAX_OCR_PAGES) warnings.push(`OCR was limited to ${MAX_OCR_PAGES} pages; review the remaining sparse pages.`);
  for (const page of pages) warnings.push(...page.warnings.map((warning) => `Page ${page.pageNumber}: ${warning}`));
  const text = normalizeExtractedText(pages.flatMap((page) => page.lines.map((line) => line.text)).join("\n"));
  return {
    text,
    routeSummary: routes,
    dir: {
      schemaVersion: "1.0.0",
      fileHash,
      fileKind: "pdf",
      pageCount: pages.length,
      language: /[A-Za-z]/.test(text) ? "en" : "unknown",
      links: linkResult.links.filter((link) => /^https?:\/\//i.test(link)).slice(0, 50),
      warnings,
      pages,
    },
  };
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}

function getAttribute(element: XmlElement, name: string): string | null {
  return element.getAttribute(name) ?? element.getAttribute(name.replace(/^w:/, ""));
}

function descendants(element: XmlElement, name: string): XmlElement[] {
  return Array.from(element.getElementsByTagName(name)) as XmlElement[];
}

function parseRelationships(xml: string | null): Map<string, string> {
  const relationships = new Map<string, string>();
  if (!xml) return relationships;
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Unsafe XML declarations are not supported in DOCX files.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (!root) return relationships;
  for (const relation of descendants(root, "Relationship")) {
    const id = relation.getAttribute("Id");
    const target = relation.getAttribute("Target");
    if (id && target && /^(?:https?:|mailto:)/i.test(target)) relationships.set(id, target);
  }
  return relationships;
}

function paragraphText(paragraph: XmlElement): string {
  let text = "";
  const visit = (node: XmlNode) => {
    if (node.nodeType === 1) {
      const element = node as XmlElement;
      if (element.tagName === "w:tab") text += "\t";
      else if (element.tagName === "w:br" || element.tagName === "w:cr") text += " ";
      else if (element.tagName === "w:t") text += element.textContent ?? "";
      else for (const child of Array.from(element.childNodes)) visit(child);
    }
  };
  visit(paragraph);
  return normalizedLine(text);
}

function parseDocxParagraph(paragraph: XmlElement, relationships: Map<string, string>, region: ResumeDirLine["region"]): ParsedDocxParagraph | null {
  const text = paragraphText(paragraph);
  if (!text) return null;
  const style = descendants(paragraph, "w:pStyle")[0];
  const level = descendants(paragraph, "w:ilvl")[0];
  const numPr = descendants(paragraph, "w:numPr")[0];
  const links = descendants(paragraph, "w:hyperlink")
    .map((link) => relationships.get(getAttribute(link, "r:id") ?? ""))
    .filter((link): link is string => Boolean(link));
  return {
    text,
    styleName: style ? getAttribute(style, "w:val") : null,
    isListItem: Boolean(numPr) || looksLikeListItem(text),
    listLevel: Math.max(0, Number(level ? getAttribute(level, "w:val") : 0) || 0),
    links,
    region,
  };
}

function parseDocxPart(xml: string, relationships: Map<string, string>, defaultRegion: ResumeDirLine["region"]): ParsedDocxParagraph[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Unsafe XML declarations are not supported in DOCX files.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (!root) throw new Error("The DOCX XML document is empty.");
  const body = descendants(root, "w:body")[0] ?? root;
  const result: ParsedDocxParagraph[] = [];
  for (const child of Array.from(body.childNodes)) {
    if (child.nodeType !== 1) continue;
    const element = child as XmlElement;
    if (element.tagName === "w:p") {
      const parsed = parseDocxParagraph(element, relationships, defaultRegion);
      if (parsed) result.push(parsed);
      continue;
    }
    if (element.tagName === "w:tbl") {
      for (const row of descendants(element, "w:tr")) {
        const cells = descendants(row, "w:tc").map((cell) =>
          descendants(cell, "w:p").map((paragraph) => parseDocxParagraph(paragraph, relationships, "table")).filter((value): value is ParsedDocxParagraph => Boolean(value)),
        );
        const text = cells.map((cell) => cell.map((paragraph) => paragraph.text).join(" ")).filter(Boolean).join(" | ");
        if (text) result.push({ text, styleName: "TableRow", isListItem: false, listLevel: 0, links: cells.flat(2).flatMap((cell) => cell.links), region: "table" });
      }
    }
  }
  return result;
}

async function extractDocx(bytes: Uint8Array, fileHash: string): Promise<ExtractedResumeDocument> {
  const zip = await JSZip.loadAsync(bytes);
  const documentXml = await zip.file("word/document.xml")?.async("string");
  if (!documentXml) throw new Error("The DOCX document body is missing.");
  const relationshipsXml = await zip.file("word/_rels/document.xml.rels")?.async("string") ?? null;
  const relationships = parseRelationships(relationshipsXml);
  const paragraphs: ParsedDocxParagraph[] = [];

  const headerNames = Object.keys(zip.files).filter((name) => /^word\/header\d+\.xml$/i.test(name)).sort();
  for (const name of headerNames.slice(0, 1)) {
    const xml = await zip.file(name)?.async("string");
    if (xml) paragraphs.push(...parseDocxPart(xml, relationships, "header"));
  }
  paragraphs.push(...parseDocxPart(documentXml, relationships, "body"));

  if (paragraphs.map((paragraph) => paragraph.text).join(" ").length < MIN_NATIVE_LETTERS) {
    const mammoth = (await import("mammoth")).default;
    const fallback = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    paragraphs.length = 0;
    for (const text of fallback.value.split(/\r?\n/).map(normalizedLine).filter(Boolean)) {
      paragraphs.push({ text, styleName: null, isListItem: looksLikeListItem(text), listLevel: 0, links: [], region: "body" });
    }
  }

  const lines = paragraphs.map((paragraph, order): ResumeDirLine => ({
    id: stableLineId(fileHash, 1, order, paragraph.text),
    pageNumber: 1,
    order,
    text: paragraph.text,
    normalizedText: paragraph.text.toLowerCase(),
    method: "docx_ooxml",
    confidence: paragraph.styleName || paragraph.isListItem ? 0.96 : 0.92,
    boundingBox: null,
    fontSize: null,
    fontFamily: null,
    styleName: paragraph.styleName,
    isListItem: paragraph.isListItem,
    listLevel: paragraph.listLevel,
    region: paragraph.region,
    linkTargets: paragraph.links,
  }));
  const text = normalizeExtractedText(lines.map((line) => line.text).join("\n"));
  const links = Array.from(new Set([...relationships.values(), ...lines.flatMap((line) => line.linkTargets)]));
  const page: ResumeDirPage = {
    pageNumber: 1,
    width: null,
    height: null,
    rotation: 0,
    layout: "structured_import",
    method: "docx_ooxml",
    nativeCharacterCount: text.length,
    ocrCharacterCount: 0,
    extractionConfidence: readableTextConfidence(text),
    warnings: [],
    lines,
  };
  return {
    text,
    routeSummary: [{ pageNumber: 1, selectedMethod: "docx_ooxml", ocrAttempted: false, reason: "DOCX structure was read from OOXML" }],
    dir: {
      schemaVersion: "1.0.0",
      fileHash,
      fileKind: "docx",
      pageCount: 1,
      language: /[A-Za-z]/.test(text) ? "en" : "unknown",
      links: links.filter((link) => /^(?:https?:|mailto:)/i.test(link)).slice(0, 50),
      warnings: [],
      pages: [page],
    },
  };
}

export function extractPlainTextDocument(text: string): ExtractedResumeDocument {
  const normalized = normalizeExtractedText(text);
  const fileHash = sha256(normalized);
  const lines = normalized.split("\n").map((line, order): ResumeDirLine => ({
    id: stableLineId(fileHash, 1, order, line),
    pageNumber: 1,
    order,
    text: line,
    normalizedText: normalizedLine(line).toLowerCase(),
    method: "plain_text",
    confidence: 0.78,
    boundingBox: null,
    fontSize: null,
    fontFamily: null,
    styleName: null,
    isListItem: looksLikeListItem(line),
    listLevel: 0,
    region: "body",
    linkTargets: [],
  })).filter((line) => line.text.trim());
  const page: ResumeDirPage = {
    pageNumber: 1, width: null, height: null, rotation: 0, layout: "unknown", method: "plain_text",
    nativeCharacterCount: normalized.length, ocrCharacterCount: 0, extractionConfidence: 0.78, warnings: [], lines,
  };
  return {
    text: normalized,
    routeSummary: [{ pageNumber: 1, selectedMethod: "plain_text", ocrAttempted: false, reason: "Text was supplied directly" }],
    dir: { schemaVersion: "1.0.0", fileHash, fileKind: "text", pageCount: 1, language: /[A-Za-z]/.test(normalized) ? "en" : "unknown", links: [], warnings: [], pages: [page] },
  };
}

export async function extractResumeDocument(bytes: Uint8Array, kind: ResumeFileKind): Promise<ExtractedResumeDocument> {
  if (bytes.length <= 0 || bytes.length > MAX_UPLOAD_BYTES) throw new Error("Resume file must be between 1 byte and 5 MB.");
  const fileHash = sha256(bytes);
  return kind === "pdf" ? extractPdf(bytes, fileHash) : extractDocx(bytes, fileHash);
}
