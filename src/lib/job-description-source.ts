import "server-only";

import * as cheerio from "cheerio";
import { assertSafeOutboundUrl } from "./network-security";

const MAX_JOB_PAGE_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 10_000;
const USER_AGENT = "TalentLaunch-Job-Reader/1.0 (+https://dorklab.tech)";

export type PublicJobDescription = {
  text: string;
  url: string;
  hints: {
    company: string | null;
    roleTitle: string | null;
    location: string | null;
    employmentType: string | null;
  };
};

export async function fetchPublicJobDescription(rawUrl: string): Promise<PublicJobDescription> {
  let url = await assertSafeOutboundUrl(rawUrl);
  for (let redirects = 0; redirects <= 4; redirects += 1) {
    url = await assertSafeOutboundUrl(url.toString());
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { Accept: "text/html,application/xhtml+xml;q=0.9", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 4) throw new Error("The job page redirected too many times.");
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new Error(`The job page returned HTTP ${response.status}.`);
    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      throw new Error("The URL must point to a public HTML job page.");
    }
    const html = new TextDecoder("utf-8", { fatal: false }).decode(await readBounded(response));
    return extractJobDescriptionFromHtml(html, url.toString());
  }
  throw new Error("The public job page could not be loaded.");
}

export function extractJobDescriptionFromHtml(html: string, url: string): PublicJobDescription {
  const $ = cheerio.load(html);
  const posting = findJobPosting($);
  const description = posting ? htmlText(posting.description) : visiblePageText($);
  if (description.length < 80) {
    throw new Error("The public page did not expose enough job-description text. Paste the JD instead.");
  }
  const title = clean(posting?.title) ?? clean($("meta[property='og:title']").attr("content")) ?? clean($("title").text());
  return {
    text: description.slice(0, 100_000),
    url,
    hints: {
      company: clean(readName(posting?.hiringOrganization)),
      roleTitle: title ? title.split(/\s+[|-]\s+/)[0]?.trim().slice(0, 200) || null : null,
      location: posting ? readLocation(posting) : null,
      employmentType: posting ? readEmploymentType(posting.employmentType) : null,
    },
  };
}

type JsonRecord = Record<string, unknown>;

function findJobPosting($: cheerio.CheerioAPI): JsonRecord | null {
  const candidates: unknown[] = [];
  $("script[type='application/ld+json']").each((_, node) => {
    try { candidates.push(JSON.parse($(node).text()) as unknown); } catch { /* invalid publisher JSON-LD */ }
  });
  const queue = [...candidates];
  while (queue.length) {
    const value = queue.shift();
    if (Array.isArray(value)) { queue.push(...value); continue; }
    if (!isRecord(value)) continue;
    const type = value["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return value;
    const graph = value["@graph"];
    if (Array.isArray(graph)) queue.push(...graph);
  }
  return null;
}

function visiblePageText($: cheerio.CheerioAPI): string {
  $("script,style,noscript,svg,nav,footer,header,aside,form,button").remove();
  $("br,p,li,h1,h2,h3,h4,section").append("\n");
  const root = $("[itemtype*='JobPosting']").first().length
    ? $("[itemtype*='JobPosting']").first()
    : $("main").first().length
      ? $("main").first()
      : $("article").first().length
        ? $("article").first()
        : $("[role='main']").first().length
          ? $("[role='main']").first()
          : $("body");
  return normalize(root.text());
}

function htmlText(value: unknown): string {
  if (typeof value !== "string") return "";
  const $ = cheerio.load(value);
  $("br,p,li,h1,h2,h3,h4,section").append("\n");
  return normalize($.root().text());
}

function readName(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (isRecord(value) && typeof value.name === "string") return value.name;
  return null;
}

function readLocation(posting: JsonRecord): string | null {
  if (String(posting.jobLocationType ?? "").toUpperCase() === "TELECOMMUTE") return "Remote";
  const locations = Array.isArray(posting.jobLocation) ? posting.jobLocation : [posting.jobLocation];
  for (const location of locations) {
    if (!isRecord(location)) continue;
    const address = isRecord(location.address) ? location.address : location;
    const parts = [address.addressLocality, address.addressRegion, address.addressCountry]
      .filter((part): part is string => typeof part === "string" && Boolean(part.trim()));
    if (parts.length) return [...new Set(parts.map((part) => part.trim()))].join(", ").slice(0, 200);
  }
  return null;
}

function readEmploymentType(value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first !== "string") return null;
  return first.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()).slice(0, 80);
}

async function readBounded(response: Response): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_JOB_PAGE_BYTES) throw new Error("The job page is too large to analyze safely.");
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_JOB_PAGE_BYTES) {
      await reader.cancel();
      throw new Error("The job page is too large to analyze safely.");
    }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}

function normalize(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function clean(value: unknown): string | null {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
