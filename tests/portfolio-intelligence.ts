import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { extractPortfolioProjects, needsRenderedPortfolioHtml, normalizePortfolioUrl, parsePageSpeedPayload, parsePortfolioHtml, robotsAllows } from "../src/lib/portfolio-crawler";
import { buildPortfolioIntelligence, type PortfolioCrawlSnapshot } from "../src/lib/portfolio-intelligence";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

assert.equal(normalizePortfolioUrl("yash.dev"), "https://yash.dev/");
assert.throws(() => normalizePortfolioUrl("http://127.0.0.1/admin"), /public HTTP or HTTPS/);
assert.throws(() => normalizePortfolioUrl("https://example.com:8443"), /custom port/);
assert.equal(robotsAllows("User-agent: *\nDisallow: /private\nAllow: /private/demo", "/private/demo"), true);
assert.equal(robotsAllows("User-agent: *\nDisallow: /private", "/private/data"), false);
assert.equal(robotsAllows("User-agent: TalentLaunchPortfolioBot\nDisallow: /\nUser-agent: *\nAllow: /", "/"), false);

const html = `<!doctype html><html><head><title>Yash — Full Stack Developer</title><meta name="description" content="Projects and case studies"><meta name="viewport" content="width=device-width"><meta property="og:title" content="Yash"><meta property="og:description" content="Work"><link rel="canonical" href="https://yash.dev/"><script type="application/ld+json">{"@type":"Person","name":"Yash"}</script></head><body><nav><a href="/projects">Projects</a><a href="/about">About</a><a href="mailto:yash@example.com">Contact</a></nav><main><h1>Yash Varpe</h1><article class="project"><h2>Launch Tracker</h2><p>Built a React and TypeScript application with PostgreSQL to measure application outcomes.</p><a href="https://github.com/yash/launch-tracker">Repository</a><a href="https://launch-tracker.vercel.app">Live demo</a><img src="demo.png" alt="Launch Tracker dashboard"></article></main></body></html>`;
const page = parsePortfolioHtml(html, "https://yash.dev/", Buffer.byteLength(html), 320);
assert.equal(page.type, "home");
assert.equal(page.hasNav, true);
assert.equal(page.hasMain, true);
assert.equal(page.hasOpenGraph, true);
assert.deepEqual(page.schemaTypes, ["Person"]);
assert.equal(page.imagesMissingAlt, 0);
assert.equal(needsRenderedPortfolioHtml({ ...page, wordCount: 50 }), false);
assert.equal(needsRenderedPortfolioHtml(parsePortfolioHtml("<html><body><div id='root'></div></body></html>", "https://yash.dev/")), true);
assert.equal(extractPortfolioProjects(html, "https://yash.dev/", [page])[0]?.name, "Launch Tracker");
const utilityCardHtml = `<main><div><div><h2>Evidence Engine</h2><a href="https://github.com/yash/evidence-engine">Source</a></div><p>Built with Next.js and PostgreSQL.</p></div></main>`;
assert.equal(extractPortfolioProjects(utilityCardHtml, "https://yash.dev/", [parsePortfolioHtml(utilityCardHtml, "https://yash.dev/")])[0]?.name, "Evidence Engine");

const lighthouse = parsePageSpeedPayload({
  lighthouseResult: {
    categories: { performance: { score: 0.82 }, accessibility: { score: 0.91 }, "best-practices": { score: 0.88 }, seo: { score: 0.94 } },
    audits: {
      "first-contentful-paint": { numericValue: 1_200 },
      "largest-contentful-paint": { numericValue: 2_100 },
      "cumulative-layout-shift": { numericValue: 0.04 },
      "total-blocking-time": { numericValue: 120 },
      interactive: { numericValue: 2_800 },
      "unused-javascript": { score: 0.4, title: "Reduce unused JavaScript", description: "Remove [unused code](https://example.com).", details: { type: "opportunity", overallSavingsMs: 900 } },
    },
  },
  loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2_200 }, CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 0.06 }, INTERACTION_TO_NEXT_PAINT: { percentile: 180 } } },
}, "2026-07-11T00:00:00.000Z");
assert.equal(lighthouse.performance, 82);
assert.equal(lighthouse.coreWebVitals, "good");
assert.equal(lighthouse.opportunities[0]?.id, "unused-javascript");

const crawl: PortfolioCrawlSnapshot = {
  requestedUrl: "https://yash.dev/", finalUrl: "https://yash.dev/", domain: "yash.dev", platform: "Vercel", framework: "Next.js", rendering: "static", robotsAllowed: true, crawledAt: "2026-07-11T00:00:00.000Z",
  pages: [page, { ...page, url: "https://yash.dev/projects", path: "/projects", type: "projects", title: "Projects" }, { ...page, url: "https://yash.dev/about", path: "/about", type: "about", title: "About" }, { ...page, url: "https://yash.dev/contact", path: "/contact", type: "contact", title: "Contact" }],
  projects: [{ id: "project-1", name: "Launch Tracker", description: "Built a React and TypeScript application with PostgreSQL to measure application outcomes.", technologies: ["React", "TypeScript", "PostgreSQL"], repositoryUrl: "https://github.com/yash/launch-tracker", liveUrl: "https://launch-tracker.vercel.app", sourceUrl: "https://yash.dev/projects", imageCount: 1 }],
  discoveredSkills: ["React", "TypeScript", "PostgreSQL"], socialLinks: { github: ["https://github.com/yash"], linkedin: ["https://linkedin.com/in/yash"], other: [] }, hasContact: true, hasResumeLink: false, hasBlog: false, hasCaseStudies: false, fetchErrors: [],
};
const document = buildCanonicalResumeDocument("Yash Varpe\nSkills\nReact, TypeScript\nProjects\nLaunch Tracker\nBuilt an application tracker.", { source: "upload" }).document;
const intelligence = buildPortfolioIntelligence({ crawl, lighthouse, resumeDocument: document, github: { username: "yash", profileUrl: "https://github.com/yash", topLanguages: [{ name: "TypeScript", lang: "TypeScript", repos: 4, pct: 100 }], featuredRepos: [{ name: "launch-tracker", url: "https://github.com/yash/launch-tracker", description: "React tracker", language: "TypeScript", stars: 1, forks: 0, updatedAt: null, pushedAt: null }], pinnedRepos: [], lastScannedAt: "2026-07-11T00:00:00.000Z" } as never, linkedin: null, sourceFingerprint: "a".repeat(64), generatedAt: "2026-07-11T00:00:00.000Z" });
assert.equal(intelligence.scores.length, 10);
assert.equal(intelligence.approvalPolicy, "explicit_approval_required");
assert.ok(intelligence.overallScore > 50);
assert.ok(intelligence.verification.verifiedSkills.includes("React"));
assert.ok(intelligence.verification.verifiedProjects.find((project) => project.name === "Launch Tracker")?.sources.includes("github"));
assert.ok(intelligence.recommendations.some((item) => item.title.includes("Resume")));
assert.ok(intelligence.recommendations.every((item) => item.why && item.evidence.length && item.expectedImpact && item.estimatedTime && item.status === "pending"));

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711125000_portfolio_intelligence_platform.sql"), "utf8");
assert.match(migration, /create table if not exists public\.portfolio_analyses/i);
assert.match(migration, /enable row level security/g);
assert.match(migration, /revoke all on table public\.portfolio_analyses from public, anon, authenticated/i);
assert.match(migration, /save_portfolio_analysis[\s\S]+pg_advisory_xact_lock/i);
assert.match(migration, /review_portfolio_recommendation[\s\S]+for update[\s\S]+portfolio_audit_log/i);

console.log("portfolio intelligence tests passed");
