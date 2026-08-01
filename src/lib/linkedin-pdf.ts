import "server-only";

import { MAX_TEXT_CHARS, MAX_UPLOAD_BYTES } from "./limits";
import { normalizeExtractedText } from "./resume-document-extractors";
import { validateResumeUpload } from "./resume-upload-security";

const MAX_LINKEDIN_PDF_PAGES = 20;
const MAIN_SECTION_RE = /^(Summary|About|Experience|Positions|Education)$/i;
const PAGE_FOOTER_RE = /^Page\s+\d+\s+of\s+\d+$/i;

export type LinkedInPdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize?: number;
};

type LinkedInPdfPage = {
  width: number;
  items: LinkedInPdfTextItem[];
};

function clean(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function itemsToLines(items: LinkedInPdfTextItem[]): string[] {
  const sorted = items
    .filter((item) => clean(item.str))
    .sort((left, right) => Math.abs(right.y - left.y) > 1.5 ? right.y - left.y : left.x - right.x);
  const rows: LinkedInPdfTextItem[][] = [];

  for (const item of sorted) {
    const row = rows.at(-1);
    if (!row || Math.abs(row[0].y - item.y) > Math.max(1.5, Math.min(row[0].fontSize ?? 10, item.fontSize ?? 10) * 0.2)) {
      rows.push([item]);
    } else {
      row.push(item);
    }
  }

  return rows
    .map((row) => row.sort((left, right) => left.x - right.x).map((item) => clean(item.str)).filter(Boolean).join(" "))
    .map(clean)
    .filter((line) => line && !PAGE_FOOTER_RE.test(line));
}

/**
 * LinkedIn's saved-profile PDF uses a sidebar and a main column. Reading by
 * vertical position interleaves both columns, so rebuild the main profile
 * first and append sidebar sections afterwards.
 */
export function linkedInPdfItemsToProfileText(pages: LinkedInPdfPage[]): string {
  const first = pages[0];
  if (!first) return "";
  const mainAnchors = first.items
    .filter((item) => MAIN_SECTION_RE.test(clean(item.str)) && item.x > first.width * 0.25)
    .map((item) => item.x);

  if (!mainAnchors.length) {
    return normalizeExtractedText(pages.flatMap((page) => itemsToLines(page.items)).join("\n"));
  }

  const mainStart = Math.min(...mainAnchors);
  const boundary = mainStart - first.width * 0.025;
  const mainLines: string[] = [];
  const sidebarLines: string[] = [];

  for (const page of pages) {
    mainLines.push(...itemsToLines(page.items.filter((item) => item.x >= boundary)));
    sidebarLines.push(...itemsToLines(page.items.filter((item) => item.x < boundary)));
  }

  return normalizeExtractedText([...mainLines, ...sidebarLines].join("\n"));
}

export async function extractLinkedInPdfText(
  bytes: Uint8Array,
  input: { originalName: string; declaredMime?: string | null },
): Promise<string> {
  if (bytes.length < 1 || bytes.length > MAX_UPLOAD_BYTES) throw new Error("LinkedIn profile PDFs must be 5 MB or smaller.");
  const upload = validateResumeUpload(input, bytes);
  if (upload.kind !== "pdf") throw new Error("Upload a genuine LinkedIn profile PDF.");

  const { extractTextItems, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  try {
    if (pdf.numPages > MAX_LINKEDIN_PDF_PAGES) throw new Error(`LinkedIn profile PDFs can contain at most ${MAX_LINKEDIN_PDF_PAGES} pages.`);
    const { items } = await extractTextItems(pdf);
    const pages: LinkedInPdfPage[] = [];
    for (let index = 0; index < pdf.numPages; index += 1) {
      const page = await pdf.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1 });
      pages.push({ width: viewport.width, items: (items[index] ?? []) as LinkedInPdfTextItem[] });
    }
    const text = linkedInPdfItemsToProfileText(pages);
    if (text.length > MAX_TEXT_CHARS) throw new Error("LinkedIn profile content is too large to analyze safely.");
    return text;
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}
