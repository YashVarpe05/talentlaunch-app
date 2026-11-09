import * as cheerio from "cheerio";

import type { NormalizedJobPosting } from "./types";

export const MAX_DESCRIPTION_CHARS = 39_000;

const INDIA_PLACES = [
  "india", "bengaluru", "bangalore", "mumbai", "navi mumbai", "thane", "pune", "hyderabad", "secunderabad",
  "chennai", "gurgaon", "gurugram", "noida", "greater noida", "delhi", "new delhi", "ncr", "kolkata",
  "ahmedabad", "gandhinagar", "jaipur", "kochi", "cochin", "coimbatore", "chandigarh", "mohali", "indore",
  "thiruvananthapuram", "trivandrum", "bhubaneswar", "nagpur", "vadodara", "surat", "lucknow", "mysuru", "mysore",
  "mangaluru", "visakhapatnam", "vizag", "goa",
];
const INDIA_PATTERN = new RegExp(`\\b(${INDIA_PLACES.map((place) => place.replace(/ /g, "\\s+")).join("|")})\\b`, "i");
const REMOTE_PATTERN = /\b(remote|work from home|wfh|anywhere)\b/i;
const OPEN_TO_INDIA_PATTERN = /\b(india|apac|asia|asia[\s-]pacific|anywhere|worldwide|global)\b/i;

export type LocationVerdict = { include: boolean; country: string | null; isRemote: boolean };

// Students in India can act on roles located in India and on remote roles open to India. Remote
// roles scoped to another country (for example "Remote - US") usually need local work rights,
// so they are left out instead of being shown as opportunities.
export function classifyJobLocation(input: { locations: Array<string | null | undefined>; countryCode?: string | null; remoteFlag?: boolean }): LocationVerdict {
  const text = input.locations.filter((value): value is string => Boolean(value?.trim())).join(" | ");
  const countryCode = input.countryCode?.trim().toUpperCase() || null;
  const isRemote = Boolean(input.remoteFlag) || REMOTE_PATTERN.test(text);
  const inIndia = countryCode === "IN" || /^india$/i.test(input.countryCode?.trim() ?? "") || INDIA_PATTERN.test(text);
  if (inIndia) return { include: true, country: "IN", isRemote };
  if (isRemote && (OPEN_TO_INDIA_PATTERN.test(text) || !text)) return { include: true, country: null, isRemote: true };
  return { include: false, country: countryCode && /^[A-Z]{2}$/.test(countryCode) ? countryCode : null, isRemote };
}

// Board APIs return HTML (Greenhouse even entity-escapes it). Convert it to readable plain text
// with paragraph and list breaks, and never keep markup.
export function htmlToPlainText(html: string | null | undefined, options: { entityEncoded?: boolean } = {}): string {
  if (!html) return "";
  const source = options.entityEncoded ? cheerio.load(`<div>${html}</div>`).text() : html;
  const $ = cheerio.load(source);
  $("script, style, noscript, iframe, object, embed").remove();
  $("br").replaceWith("\n");
  $("li").each((_, element) => { $(element).prepend("- ").append("\n"); });
  $("p, div, h1, h2, h3, h4, h5, h6, tr, ul, ol, section").each((_, element) => { $(element).append("\n"); });
  return cleanText(decodeResidualEntities($.root().text()));
}

// Some employer boards double-encode text (`&amp;amp;`), which leaves `&amp;` after HTML parsing.
// The result is plain text that is never rendered as HTML, so decoding the basic entities is safe.
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };

function decodeResidualEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos|nbsp);/gi, (entity, code: string) => {
    const lower = code.toLowerCase();
    if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower];
    const point = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
    return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

export function cleanText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/ /g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

export function normalizeEmploymentType(value: unknown): string | null {
  const raw = cleanLine(value, 80);
  if (!raw) return null;
  const compact = raw.toLowerCase().replace(/[\s_-]+/g, "");
  if (compact.includes("intern")) return "Internship";
  if (compact.startsWith("fulltime") || compact === "permanent") return "Full-time";
  if (compact.startsWith("parttime")) return "Part-time";
  if (compact.includes("contract") || compact.includes("temporary")) return "Contract";
  return raw;
}

export function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2_048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

export function isoDate(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value).toISOString();
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

// Shared final step for every adapter: drop rows that are unusable or not open to India.
export function finalizePosting(posting: Omit<NormalizedJobPosting, "country" | "isRemote">, location: LocationVerdict): NormalizedJobPosting | null {
  if (!location.include) return null;
  const title = cleanLine(posting.title, 300);
  const company = cleanLine(posting.company, 160);
  const externalId = cleanLine(posting.externalId, 200);
  if (!title || !company || !externalId || !posting.applyUrl) return null;
  const description = posting.description.slice(0, MAX_DESCRIPTION_CHARS);
  if (description.length < 40) return null;
  return {
    ...posting,
    externalId,
    title,
    company,
    location: cleanLine(posting.location, 300),
    department: cleanLine(posting.department, 160),
    description,
    country: location.country,
    isRemote: location.isRemote,
  };
}
