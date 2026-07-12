import "server-only";

import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { getIntegrationRuntimeConfig } from "./admin-config";
import { assertSafeOutboundUrl, parseOutboundHttpUrl } from "./network-security";
import type { PortfolioCrawlSnapshot, PortfolioLighthouseSnapshot, PortfolioPage, PortfolioPageType, PortfolioProject } from "./portfolio-intelligence";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";

const USER_AGENT = "TalentLaunchPortfolioBot/1.0";
const MAX_PAGES = 8;
const MAX_HTML_BYTES = 1_500_000;
const MAX_ROBOTS_BYTES = 256_000;
const FETCH_TIMEOUT_MS = 10_000;
const RENDER_TIMEOUT_MS = 20_000;

export class PortfolioCrawlError extends Error {
  constructor(public readonly code: "URL_INVALID" | "ROBOTS_BLOCKED" | "SITE_UNREACHABLE" | "CONTENT_UNSUPPORTED" | "FETCH_LIMIT_EXCEEDED", message: string, public readonly status: number) {
    super(message);
    this.name = "PortfolioCrawlError";
  }
}

export function normalizePortfolioUrl(raw: string): string {
  const candidate = raw.trim().slice(0, 2_048);
  if (!candidate) throw new PortfolioCrawlError("URL_INVALID", "Enter a portfolio URL.", 400);
  let url: URL;
  try {
    url = parseOutboundHttpUrl(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`, { allowHttp: true });
  } catch {
    throw new PortfolioCrawlError("URL_INVALID", "Portfolio URL must be a public HTTP or HTTPS website.", 400);
  }
  if (url.port && !["80", "443"].includes(url.port)) throw new PortfolioCrawlError("URL_INVALID", "Portfolio URLs cannot use a custom port.", 400);
  url.hash = "";
  url.search = "";
  return url.toString();
}

export async function crawlPortfolio(rawUrl: string): Promise<PortfolioCrawlSnapshot> {
  const requestedUrl = normalizePortfolioUrl(rawUrl);
  const initial = await assertSafeOutboundUrl(requestedUrl, { allowHttp: true });
  let robots = await fetchRobots(initial);
  if (!robotsAllows(robots.text, initial.pathname, USER_AGENT)) throw new PortfolioCrawlError("ROBOTS_BLOCKED", "This website does not allow automated portfolio analysis.", 403);
  let homepage = await fetchHtml(initial);
  const finalHome = new URL(homepage.url);
  if (finalHome.origin !== initial.origin) {
    robots = await fetchRobots(finalHome);
    if (!robotsAllows(robots.text, finalHome.pathname, USER_AGENT)) throw new PortfolioCrawlError("ROBOTS_BLOCKED", "The portfolio's final website does not allow automated analysis.", 403);
  }
  let homePage = parsePortfolioHtml(homepage.text, homepage.url, homepage.bytes, homepage.durationMs);
  let rendering: PortfolioCrawlSnapshot["rendering"] = "static";
  const fetchErrors: PortfolioCrawlSnapshot["fetchErrors"] = [];
  if (needsRenderedPortfolioHtml(homePage)) {
    const rendered = await fetchRenderedHtml(new URL(homepage.url));
    if (rendered.html) {
      homepage = { ...homepage, text: rendered.html, bytes: rendered.bytes, durationMs: rendered.durationMs };
      homePage = parsePortfolioHtml(homepage.text, homepage.url, homepage.bytes, homepage.durationMs);
      rendering = "rendered";
    } else {
      rendering = "unavailable";
      fetchErrors.push({ url: homepage.url, message: rendered.error });
    }
  }
  const candidates = discoverInternalPages(homepage.text, homepage.url)
    .filter((url) => robotsAllows(robots.text, url.pathname, USER_AGENT))
    .slice(0, MAX_PAGES - 1);
  const settled = await Promise.allSettled(candidates.map(async (url) => {
    const response = await fetchHtml(url);
    return parsePortfolioHtml(response.text, response.url, response.bytes, response.durationMs);
  }));
  const pages = [homePage];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") pages.push(result.value);
    else fetchErrors.push({ url: candidates[index]?.toString() ?? "unknown", message: result.reason instanceof PortfolioCrawlError ? result.reason.message : "Page could not be analyzed." });
  });
  const allText = pages.map((page) => `${page.title ?? ""} ${page.headings.join(" ")} ${page.textExcerpt}`).join(" ");
  const projects = extractPortfolioProjects(homepage.text, homepage.url, pages);
  const socialLinks = collectSocialLinks(homepage.text, homepage.url, pages);
  const final = new URL(homepage.url);
  return {
    requestedUrl,
    finalUrl: homepage.url,
    domain: final.hostname,
    platform: detectPlatform(final, homepage.text),
    framework: detectFramework(homepage.text),
    rendering,
    robotsAllowed: true,
    crawledAt: new Date().toISOString(),
    pages,
    projects,
    discoveredSkills: findKnownResumeSkills(`${allText} ${projects.flatMap((project) => project.technologies).join(" ")}`).slice(0, 80),
    socialLinks,
    hasContact: pages.some((page) => page.type === "contact") || /mailto:/i.test(homepage.text),
    hasResumeLink: pages.some((page) => page.type === "resume") || /href=["'][^"']*(?:resume|cv)(?:\.[a-z]+)?[?#"']/i.test(homepage.text),
    hasBlog: pages.some((page) => page.type === "blog"),
    hasCaseStudies: pages.some((page) => page.type === "case_study"),
    fetchErrors,
  };
}

export function needsRenderedPortfolioHtml(page: Pick<PortfolioPage, "headings" | "wordCount">): boolean {
  return page.headings.length === 0 || page.wordCount < 40;
}

export function parsePortfolioHtml(html: string, rawUrl: string, responseBytes = Buffer.byteLength(html), responseMs = 0): PortfolioPage {
  const url = new URL(rawUrl);
  const $ = cheerio.load(html);
  const schemaTypes = extractSchemaTypes($);
  $("script, style, noscript, template, svg").remove();
  const links = $("a[href]").toArray().map((node) => resolveUrl($(node).attr("href"), url)).filter((value): value is URL => Boolean(value));
  const headings = $("h1,h2,h3").toArray().map((node) => cleanText($(node).text(), 180)).filter(Boolean).slice(0, 40);
  const text = cleanText($("body").text(), 8_000);
  const images = $("img").toArray();
  return {
    url: url.toString(),
    path: url.pathname,
    type: pageType(url, `${$("title").text()} ${headings.join(" ")}`),
    title: cleanText($("title").first().text(), 180) || null,
    description: cleanText($("meta[name='description']").attr("content") ?? "", 320) || null,
    canonicalUrl: safeAbsoluteUrl($("link[rel='canonical']").attr("href"), url),
    headings,
    textExcerpt: text.slice(0, 2_000),
    wordCount: text ? text.split(/\s+/).length : 0,
    internalLinks: links.filter((link) => link.origin === url.origin).length,
    externalLinks: links.filter((link) => link.origin !== url.origin).length,
    externalUrls: [...new Set(links.filter((link) => link.origin !== url.origin).map((link) => link.toString()))].slice(0, 30),
    images: images.length,
    imagesMissingAlt: images.filter((node) => !cleanText($(node).attr("alt") ?? "", 500)).length,
    forms: $("form").length,
    hasMain: $("main,[role='main']").length > 0,
    hasNav: $("nav,[role='navigation']").length > 0,
    hasViewport: $("meta[name='viewport']").length > 0,
    hasOpenGraph: $("meta[property^='og:']").length >= 2,
    schemaTypes,
    responseBytes,
    responseMs,
  };
}

export function robotsAllows(text: string, pathname: string, userAgent = USER_AGENT): boolean {
  if (!text.trim()) return true;
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
  let current: (typeof groups)[number] | null = null;
  for (const rawLine of text.split(/\r?\n/).slice(0, 10_000)) {
    const line = rawLine.replace(/#.*/, "").trim();
    if (!line.includes(":")) continue;
    const [rawKey, ...rest] = line.split(":");
    const key = rawKey.toLowerCase().trim();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && current) {
      if (value || key === "allow") current.rules.push({ allow: key === "allow", path: value });
    }
  }
  const agent = userAgent.toLowerCase();
  const matches = groups.filter((group) => group.agents.some((value) => value === "*" || agent.includes(value)));
  const specific = matches.filter((group) => group.agents.some((value) => value !== "*" && agent.includes(value)));
  const rules = (specific.length ? specific : matches).flatMap((group) => group.rules).filter((rule) => robotPathMatches(pathname, rule.path));
  if (!rules.length) return true;
  rules.sort((left, right) => right.path.replace(/[$*]/g, "").length - left.path.replace(/[$*]/g, "").length || Number(right.allow) - Number(left.allow));
  return rules[0]?.allow ?? true;
}

export async function fetchPageSpeedSnapshot(rawUrl: string): Promise<PortfolioLighthouseSnapshot> {
  const fetchedAt = new Date().toISOString();
  const empty = (status: PortfolioLighthouseSnapshot["status"], error: string | null): PortfolioLighthouseSnapshot => ({ status, strategy: "mobile", fetchedAt, performance: null, accessibility: null, bestPractices: null, seo: null, metrics: { firstContentfulPaintMs: null, largestContentfulPaintMs: null, cumulativeLayoutShift: null, totalBlockingTimeMs: null, timeToInteractiveMs: null, interactionToNextPaintMs: null }, coreWebVitals: "insufficient_data", opportunities: [], error });
  let target: URL;
  try { target = await assertSafeOutboundUrl(normalizePortfolioUrl(rawUrl), { allowHttp: true }); } catch { return empty("unavailable", "Portfolio URL is not publicly reachable."); }
  const config = await getIntegrationRuntimeConfig("pagespeed");
  const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  endpoint.searchParams.set("url", target.toString());
  endpoint.searchParams.set("strategy", "MOBILE");
  for (const category of ["PERFORMANCE", "ACCESSIBILITY", "BEST_PRACTICES", "SEO"]) endpoint.searchParams.append("category", category);
  if (config.api_key) endpoint.searchParams.set("key", config.api_key);
  try {
    const response = await fetch(endpoint, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(35_000), cache: "no-store" });
    if (!response.ok) return empty(config.api_key ? "unavailable" : "not_configured", response.status === 429 || response.status === 403 ? "PageSpeed API quota or key configuration is unavailable." : `PageSpeed returned HTTP ${response.status}.`);
    const payload = await response.json() as Record<string, unknown>;
    return parsePageSpeedPayload(payload, fetchedAt);
  } catch { return empty(config.api_key ? "unavailable" : "not_configured", "PageSpeed analysis timed out or was unavailable."); }
}

export function parsePageSpeedPayload(payload: Record<string, unknown>, fetchedAt = new Date().toISOString()): PortfolioLighthouseSnapshot {
  const lighthouse = record(payload.lighthouseResult);
  const categories = record(lighthouse.categories);
  const audits = record(lighthouse.audits);
  const loading = record(payload.loadingExperience);
  const fieldMetrics = record(loading.metrics);
  const metric = (id: string) => finite(record(audits[id]).numericValue);
  const category = (id: string) => { const value = finite(record(categories[id]).score); return value == null ? null : Math.round(value * 1_000) / 10; };
  const opportunities = Object.entries(audits).map(([id, raw]) => ({ id, value: record(raw) })).filter(({ value }) => record(value.details).type === "opportunity" && (finite(value.score) ?? 1) < 0.9).map(({ id, value }) => ({ id, title: cleanText(String(value.title ?? "Performance improvement"), 160), description: cleanText(stripMarkdownLinks(String(value.description ?? "")), 400), estimatedSavingsMs: finite(record(value.details).overallSavingsMs) })).sort((left, right) => (right.estimatedSavingsMs ?? 0) - (left.estimatedSavingsMs ?? 0)).slice(0, 10);
  const lcpField = fieldMetric(fieldMetrics, "LARGEST_CONTENTFUL_PAINT_MS");
  const clsRaw = fieldMetric(fieldMetrics, "CUMULATIVE_LAYOUT_SHIFT_SCORE");
  const clsField = clsRaw != null && clsRaw > 1 ? clsRaw / 100 : clsRaw;
  const inpField = fieldMetric(fieldMetrics, "INTERACTION_TO_NEXT_PAINT");
  return {
    status: "available",
    strategy: "mobile",
    fetchedAt,
    performance: category("performance"), accessibility: category("accessibility"), bestPractices: category("best-practices"), seo: category("seo"),
    metrics: { firstContentfulPaintMs: metric("first-contentful-paint"), largestContentfulPaintMs: metric("largest-contentful-paint"), cumulativeLayoutShift: metric("cumulative-layout-shift"), totalBlockingTimeMs: metric("total-blocking-time"), timeToInteractiveMs: metric("interactive"), interactionToNextPaintMs: inpField },
    coreWebVitals: vitalsStatus(lcpField, clsField, inpField),
    opportunities,
    error: null,
  };
}

async function fetchRobots(url: URL): Promise<{ text: string }> {
  const robots = new URL("/robots.txt", url.origin);
  try {
    const response = await safeFetch(robots, MAX_ROBOTS_BYTES, "text/plain,text/*;q=0.8,*/*;q=0.1");
    if (response.status === 404 || response.status === 410) return { text: "" };
    if (response.status >= 500 || response.status === 401 || response.status === 403) return { text: "User-agent: *\nDisallow: /" };
    return { text: response.text };
  } catch { return { text: "User-agent: *\nDisallow: /" }; }
}

async function fetchHtml(url: URL): Promise<{ text: string; url: string; bytes: number; durationMs: number }> {
  const response = await safeFetch(url, MAX_HTML_BYTES, "text/html,application/xhtml+xml;q=0.9");
  if (response.status < 200 || response.status >= 300) throw new PortfolioCrawlError("SITE_UNREACHABLE", `Portfolio returned HTTP ${response.status}.`, 422);
  if (!response.contentType.includes("text/html") && !response.contentType.includes("application/xhtml+xml")) throw new PortfolioCrawlError("CONTENT_UNSUPPORTED", "Portfolio did not return an HTML page.", 422);
  return { text: response.text, url: response.url, bytes: response.bytes, durationMs: response.durationMs };
}

async function fetchRenderedHtml(target: URL): Promise<{ html: string | null; bytes: number; durationMs: number; error: string }> {
  const config = await getIntegrationRuntimeConfig("browserless");
  if (!config.url || !config.token) {
    return { html: null, bytes: 0, durationMs: 0, error: "JavaScript-rendered content was not analyzed because Browser Rendering is not configured." };
  }
  const started = performance.now();
  try {
    const origin = await assertSafeOutboundUrl(config.url);
    const endpoint = new URL("/content", origin);
    endpoint.searchParams.set("token", config.token);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Accept: "text/html", "Content-Type": "application/json" },
      body: JSON.stringify({
        url: target.toString(),
        gotoOptions: { waitUntil: "networkidle2", timeout: 12_000 },
        waitForTimeout: 500,
        bestAttempt: true,
        rejectResourceTypes: ["media", "font"],
      }),
      redirect: "error",
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
      return { html: null, bytes: 0, durationMs: Math.round(performance.now() - started), error: "JavaScript-rendered content could not be retrieved." };
    }
    const bytes = await readBounded(response, MAX_HTML_BYTES);
    const html = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return needsRenderedPortfolioHtml(parsePortfolioHtml(html, target.toString(), bytes.byteLength))
      ? { html: null, bytes: bytes.byteLength, durationMs: Math.round(performance.now() - started), error: "The rendered website still returned too little public content to analyze reliably." }
      : { html, bytes: bytes.byteLength, durationMs: Math.round(performance.now() - started), error: "" };
  } catch {
    return { html: null, bytes: 0, durationMs: Math.round(performance.now() - started), error: "JavaScript-rendered content could not be retrieved." };
  }
}

async function safeFetch(initial: URL, maxBytes: number, accept: string) {
  let url = initial;
  const started = performance.now();
  for (let redirects = 0; redirects <= 4; redirects += 1) {
    url = await assertSafeOutboundUrl(url.toString(), { allowHttp: true });
    const response = await fetch(url, { method: "GET", redirect: "manual", headers: { Accept: accept, "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 4) throw new PortfolioCrawlError("SITE_UNREACHABLE", "Portfolio redirected too many times.", 422);
      const next = new URL(location, url);
      url = next;
      continue;
    }
    const bytes = await readBounded(response, maxBytes);
    return { status: response.status, url: url.toString(), text: new TextDecoder("utf-8", { fatal: false }).decode(bytes), bytes: bytes.byteLength, durationMs: Math.round(performance.now() - started), contentType: response.headers.get("content-type")?.toLowerCase() ?? "" };
  }
  throw new PortfolioCrawlError("SITE_UNREACHABLE", "Portfolio could not be fetched.", 422);
}

async function readBounded(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new PortfolioCrawlError("FETCH_LIMIT_EXCEEDED", "Portfolio page is too large to analyze safely.", 413);
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new PortfolioCrawlError("FETCH_LIMIT_EXCEEDED", "Portfolio page is too large to analyze safely.", 413); }
    chunks.push(value);
  }
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}

function discoverInternalPages(html: string, rawUrl: string): URL[] {
  const base = new URL(rawUrl);
  const $ = cheerio.load(html);
  const ranked = $("a[href]").toArray().map((node) => {
    const url = resolveUrl($(node).attr("href"), base);
    if (!url || url.origin !== base.origin || url.pathname === base.pathname || /\.(?:pdf|jpg|jpeg|png|gif|svg|webp|zip|docx?)$/i.test(url.pathname)) return null;
    url.hash = ""; url.search = "";
    const type = pageType(url, $(node).text());
    const priority: Record<PortfolioPageType, number> = { projects: 10, case_study: 9, about: 8, experience: 7, skills: 6, contact: 5, blog: 4, resume: 3, home: 2, other: 1 };
    return { url, priority: priority[type] };
  }).filter((value): value is { url: URL; priority: number } => Boolean(value));
  const seen = new Set<string>();
  return ranked.sort((a, b) => b.priority - a.priority).filter(({ url }) => { const key = url.toString(); if (seen.has(key)) return false; seen.add(key); return true; }).map(({ url }) => url);
}

export function extractPortfolioProjects(homeHtml: string, rawUrl: string, pages: PortfolioPage[]): PortfolioProject[] {
  const base = new URL(rawUrl);
  const $ = cheerio.load(homeHtml);
  const candidates = $("article, [class*='project'], [id*='project'], [class*='portfolio'], [class*='case-study']").toArray().slice(0, 40);
  const projects: PortfolioProject[] = candidates.map((node) => {
    const root = $(node);
    const name = cleanText(root.find("h1,h2,h3,h4").first().text(), 140);
    if (!name || /projects?|portfolio|case stud(?:y|ies)/i.test(name) && name.split(/\s+/).length <= 3) return null;
    const text = cleanText(root.text(), 1_500);
    const links = root.find("a[href]").toArray().map((link) => resolveUrl($(link).attr("href"), base)).filter((value): value is URL => Boolean(value));
    const repository = links.find((url) => url.hostname === "github.com" && url.pathname.split("/").filter(Boolean).length >= 2);
    const live = links.find((url) => url.origin !== base.origin && url.hostname !== "github.com") ?? links.find((url) => url.origin === base.origin && url.pathname !== base.pathname);
    return { id: shortHash(`${name}:${base}`), name, description: text.length > name.length ? text.slice(name.length).trim().slice(0, 600) || null : null, technologies: findKnownResumeSkills(text).slice(0, 30), repositoryUrl: repository?.toString() ?? null, liveUrl: live?.toString() ?? null, sourceUrl: base.toString(), imageCount: root.find("img").length };
  }).filter((value): value is PortfolioProject => Boolean(value));
  for (const link of $("a[href]").toArray()) {
    const destination = resolveUrl($(link).attr("href"), base);
    if (!destination || !isProjectDestination(destination, base)) continue;
    const root = $(link).closest("article,li,section,div").first();
    const name = cleanText(root.find("h1,h2,h3,h4").first().text(), 140);
    if (!name || /^(?:projects?|portfolio|case stud(?:y|ies)|resume|contact|experience|github)$/i.test(name)) continue;
    const details = root.parent();
    const text = cleanText(details.text(), 1_500);
    const repository = destination.hostname === "github.com" ? destination.toString() : null;
    projects.push({
      id: shortHash(`${name}:${base}`),
      name,
      description: text.length > name.length ? text.replace(name, "").trim().slice(0, 600) || null : null,
      technologies: findKnownResumeSkills(text).slice(0, 30),
      repositoryUrl: repository,
      liveUrl: repository ? null : destination.toString(),
      sourceUrl: base.toString(),
      imageCount: details.find("img").length,
    });
  }
  for (const page of pages.filter((page) => page.type === "projects" || page.type === "case_study")) {
    if (!projects.some((project) => looseMatch(project.name, page.title ?? page.headings[0] ?? ""))) {
      const name = page.headings.find((heading) => !/projects?|portfolio|case stud(?:y|ies)/i.test(heading)) ?? page.title;
      if (name) {
        const repository = page.externalUrls.find((url) => new URL(url).hostname === "github.com") ?? null;
        const live = page.externalUrls.find((url) => new URL(url).hostname !== "github.com") ?? page.url;
        projects.push({ id: shortHash(`${name}:${page.url}`), name, description: page.textExcerpt.slice(0, 600) || null, technologies: findKnownResumeSkills(`${page.headings.join(" ")} ${page.textExcerpt}`).slice(0, 30), repositoryUrl: repository, liveUrl: live, sourceUrl: page.url, imageCount: page.images });
      }
    }
  }
  const seen = new Set<string>();
  return projects.filter((project) => { const key = project.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 30);
}

function collectSocialLinks(homeHtml: string, rawUrl: string, pages: PortfolioPage[]): PortfolioCrawlSnapshot["socialLinks"] {
  const base = new URL(rawUrl);
  const $ = cheerio.load(homeHtml);
  const urls = $("a[href]").toArray().map((node) => resolveUrl($(node).attr("href"), base)?.toString()).filter((value): value is string => Boolean(value));
  const unique = (values: string[]) => [...new Set(values)].slice(0, 20);
  const allUrls = [...new Set([...urls, ...pages.flatMap((page) => page.externalUrls)])];
  return { github: unique(allUrls.filter((url) => new URL(url).hostname === "github.com")), linkedin: unique(allUrls.filter((url) => new URL(url).hostname.endsWith("linkedin.com"))), other: unique(allUrls.filter((url) => { const host = new URL(url).hostname; return host !== base.hostname && host !== "github.com" && !host.endsWith("linkedin.com"); })) };
}

function extractSchemaTypes($: cheerio.CheerioAPI): string[] {
  const values: string[] = [];
  $("script[type='application/ld+json']").each((_, node) => {
    try {
      const parsed = JSON.parse($(node).text()) as unknown;
      const walk = (value: unknown) => { if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === "object") { const record = value as Record<string, unknown>; const type = record["@type"]; if (typeof type === "string") values.push(type); Object.values(record).forEach(walk); } };
      walk(parsed);
    } catch { /* Invalid public markup is reported as absent. */ }
  });
  return [...new Set(values)].slice(0, 20);
}

function pageType(url: URL, label: string): PortfolioPageType {
  if (url.pathname === "/" || url.pathname === "") return "home";
  const value = `${url.pathname} ${label}`.toLowerCase();
  if (/case[-_ ]?stud/.test(value)) return "case_study";
  if (/project|work|portfolio/.test(value)) return "projects";
  if (/about|bio/.test(value)) return "about";
  if (/experience|career|work-history/.test(value)) return "experience";
  if (/skills?|stack|expertise/.test(value)) return "skills";
  if (/contact|hire|connect/.test(value)) return "contact";
  if (/blog|articles?|writing/.test(value)) return "blog";
  if (/resume|cv/.test(value)) return "resume";
  return "other";
}

function detectPlatform(url: URL, html: string): string {
  if (url.hostname.endsWith("vercel.app")) return "Vercel";
  if (url.hostname.endsWith("netlify.app")) return "Netlify";
  if (url.hostname.endsWith("github.io")) return "GitHub Pages";
  if (/wp-content|wordpress/i.test(html)) return "WordPress";
  return "Custom website";
}

function detectFramework(html: string): string | null {
  if (/__NEXT_DATA__|\/_next\//i.test(html)) return "Next.js";
  if (/data-v-[a-f0-9]+|__VUE__/i.test(html)) return "Vue";
  if (/ng-version|_ngcontent/i.test(html)) return "Angular";
  if (/id=["']root["']|reactroot/i.test(html)) return "React";
  if (/wp-content|wordpress/i.test(html)) return "WordPress";
  return null;
}

function robotPathMatches(pathname: string, rule: string): boolean {
  if (!rule) return true;
  const anchored = rule.endsWith("$");
  const escaped = rule.replace(/\$$/, "").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}${anchored ? "$" : ""}`).test(pathname);
}

function resolveUrl(raw: string | undefined, base: URL): URL | null {
  if (!raw || /^(?:mailto|tel|javascript|data):/i.test(raw)) return null;
  try { const url = new URL(raw, base); return ["http:", "https:"].includes(url.protocol) ? url : null; } catch { return null; }
}
function isProjectDestination(url: URL, base: URL): boolean {
  if (url.origin === base.origin || /\.(?:pdf|docx?|zip)$/i.test(url.pathname)) return false;
  if (url.hostname === "github.com") return url.pathname.split("/").filter(Boolean).length >= 2;
  return !/(?:^|\.)(?:linkedin\.com|twitter\.com|x\.com|instagram\.com|facebook\.com|youtube\.com|youtu\.be|medium\.com|dev\.to)$/i.test(url.hostname);
}
function safeAbsoluteUrl(raw: string | undefined, base: URL): string | null { const url = resolveUrl(raw, base); return url?.toString() ?? null; }
function cleanText(value: string, max: number): string { return value.replace(/\s+/g, " ").trim().slice(0, max); }
function stripMarkdownLinks(value: string): string { return value.replace(/\[([^\]]+)]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, ""); }
function shortHash(value: string): string { return `portfolio-${createHash("sha256").update(value).digest("hex").slice(0, 16)}`; }
function looseMatch(left: string, right: string): boolean { const a = left.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); const b = right.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); return Boolean(a && b && (a.includes(b) || b.includes(a))); }
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function finite(value: unknown): number | null { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function fieldMetric(metrics: Record<string, unknown>, name: string): number | null { return finite(record(metrics[name]).percentile); }
function vitalsStatus(lcp: number | null, cls: number | null, inp: number | null): PortfolioLighthouseSnapshot["coreWebVitals"] { const available = [lcp, cls, inp].filter((value): value is number => value != null); if (!available.length) return "insufficient_data"; if ((lcp ?? 0) > 4_000 || (cls ?? 0) > 0.25 || (inp ?? 0) > 500) return "poor"; if ((lcp ?? 0) > 2_500 || (cls ?? 0) > 0.1 || (inp ?? 0) > 200) return "needs_improvement"; return "good"; }
