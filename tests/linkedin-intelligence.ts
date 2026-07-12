import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildLinkedInIntelligence, buildLinkedInReportChecks, normalizeLinkedInIntelligenceProjection, toLinkedInIntelligenceProjection } from "../src/lib/linkedin-intelligence";
import type { GithubPublicScan } from "../src/lib/github-public-scan";

const document = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | linkedin.com/in/yash-varpe | github.com/yash

Professional Summary
Full Stack Developer building reliable web products.

Skills
TypeScript, React, Node.js, PostgreSQL, Docker

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Jun 2025
- Built a React analytics dashboard using TypeScript.

Projects
Launch Tracker
- Built an application tracker with Node.js and PostgreSQL.

Certifications
AWS Cloud Practitioner
`, { source: "upload" }).document;

const profileText = `
Yash Varpe
Full Stack Developer | React | TypeScript
Pune, India

Summary
Full Stack Developer building reliable web products with React, TypeScript, Node.js, and PostgreSQL. Built an analytics dashboard for Example Labs and focused on measurable product delivery.

Experience
Software Engineer Intern at Example Labs
January 2025 - June 2025
Built a React analytics dashboard using TypeScript.

Top Skills
React
TypeScript
Node.js
PostgreSQL

Projects
Launch Tracker
Application tracker built with Node.js and PostgreSQL.

Education
Bachelor of Engineering

Featured
Launch Tracker demo

Contact
linkedin.com/in/yash-varpe
`;

const githubScan = {
  topLanguages: [
    { name: "TypeScript", lang: "TypeScript", repos: 2, pct: 70 },
    { name: "JavaScript", lang: "JavaScript", repos: 1, pct: 30 },
  ],
} as GithubPublicScan;

const report = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/yash-varpe",
  source: "manual",
  resumeDocument: document,
  githubScan,
  now: new Date("2026-07-11T00:00:00.000Z"),
});

assert.equal(report.schemaVersion, "1.0");
assert.equal(report.profile.source, "manual");
assert.equal(report.profile.customUrl, true);
assert.equal(report.profile.accessibility, "unknown");
assert.equal(report.profile.publicInformationAvailable, true);
assert.equal(report.profile.sections.experience.present, true);
assert.ok(report.scores.every((score) => score.score >= 0 && score.score <= 100));
assert.ok(report.skills.githubSupported.includes("TypeScript"));
assert.ok(report.skills.resumeOnly.includes("Docker"));
assert.ok(report.targetKeywords.missing.includes("Docker"));
assert.equal(report.syncPolicy, "review_required");
assert.equal(report.comparison.some((item) => item.kind === "missing_experience"), false);
assert.equal(buildLinkedInReportChecks(toLinkedInIntelligenceProjection(report), true).find((item) => item.id === "linkedin_intelligence_consistency")?.status, "info");
assert.equal(normalizeLinkedInIntelligenceProjection({ schemaVersion: "1.0", source: "manual", scores: [], skills: {} }), null);

const inconsistent = buildLinkedInIntelligence({
  profileText: `${profileText.replace(/Example Labs/g, "Different Company")}\nContact\nlinkedin.com/in/another-profile`,
  profileUrl: "linkedin.com/in/another-profile",
  source: "pdf",
  resumeDocument: document,
  now: new Date("2026-07-11T00:00:00.000Z"),
});

assert.ok(inconsistent.comparison.some((item) => item.kind === "company_mismatch" || item.kind === "missing_experience"));
assert.ok(inconsistent.comparison.some((item) => item.kind === "broken_link"));
assert.ok(inconsistent.recommendations.some((item) => item.id === "consistency" && item.requiresClarification));
assert.ok(inconsistent.scores.find((score) => score.id === "consistency")!.score < 100);

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711075918_linkedin_intelligence_engine.sql"), "utf8");
assert.match(migration, /alter table public\.linkedin_audits enable row level security/);
assert.match(migration, /revoke all on table public\.linkedin_audits from public, anon, authenticated/);
assert.match(migration, /grant select, insert, update, delete on table public\.linkedin_audits to service_role/);
assert.match(migration, /linkedin_audits_base_resume_version_fkey/);

const route = fs.readFileSync(path.join(process.cwd(), "src/app/api/linkedin/analyze/route.ts"), "utf8");
assert.match(route, /manualProfileText/);
assert.doesNotMatch(route, /fetch\([^)]*linkedin\.com/i, "LinkedIn analysis must not scrape profiles");
assert.doesNotMatch(route, /form\.get\(["'](?:jd|targetRole|category)["']\)/, "LinkedIn analysis must infer positioning without JD or track inputs");

const flow = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-flow.tsx"), "utf8");
assert.doesNotMatch(flow, /Target track|Target role|Job description keywords/);
assert.match(flow, /Evidence-backed skill coverage/);

console.log("LinkedIn intelligence tests passed");
