import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { finalizeLinkedInResult, type LinkedInResult } from "../src/lib/ai";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildLinkedInIntelligence, buildLinkedInReportChecks, buildLinkedInScoreBreakdown, normalizeLinkedInIntelligenceProjection, toLinkedInIntelligenceProjection } from "../src/lib/linkedin-intelligence";
import { linkedInPdfItemsToProfileText } from "../src/lib/linkedin-pdf";
import { auditLinkedIn, parseLinkedIn } from "../src/lib/linkedin-parse";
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

const columnAwareText = linkedInPdfItemsToProfileText([{
  width: 600,
  items: [
    { str: "Contact", x: 20, y: 780, width: 50 },
    { str: "Yash Varpe", x: 220, y: 780, width: 100 },
    { str: "yash@example.com", x: 20, y: 760, width: 120 },
    { str: "Full Stack Developer | React", x: 220, y: 750, width: 210 },
    { str: "Pune, India", x: 220, y: 730, width: 90 },
    { str: "Summary", x: 220, y: 700, width: 70 },
    { str: "Top Skills", x: 20, y: 680, width: 80 },
    { str: "I build reliable web products with React and TypeScript.", x: 220, y: 670, width: 330 },
    { str: "React", x: 20, y: 660, width: 40 },
    { str: "TypeScript", x: 20, y: 640, width: 70 },
    { str: "Experience", x: 220, y: 620, width: 90 },
    { str: "Software Engineer", x: 220, y: 600, width: 120 },
    { str: "January 2025 - Present (1 year)", x: 220, y: 580, width: 210 },
    { str: "Page 1 of 1", x: 400, y: 20, width: 70 },
  ],
}]);
const columnAwareProfile = parseLinkedIn(columnAwareText);
assert.equal(columnAwareProfile.name, "Yash Varpe");
assert.equal(columnAwareProfile.headline, "Full Stack Developer | React");
assert.match(columnAwareProfile.summary, /reliable web products/i);
assert.deepEqual(columnAwareProfile.topSkills, ["React", "TypeScript"]);
assert.equal(columnAwareProfile.experienceCount, 1);
assert.ok(columnAwareText.indexOf("Experience") < columnAwareText.indexOf("Contact"), "sidebar sections must not interrupt main-column text");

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
assert.deepEqual(report.sectionScores?.map((section) => section.section), ["Headline", "About", "Experience", "Skills", "Credentials", "Completeness"]);
assert.equal(report.sectionScores?.reduce((sum, section) => sum + section.max, 0), 100);
assert.equal(report.sectionScores?.reduce((sum, section) => sum + section.score, 0), report.overallScore);
assert.equal(report.reportSummary?.projectedScore, report.overallScore + (report.reportSummary?.projectedGain ?? 0));
assert.equal(report.reportSummary?.targetScore, 90);
assert.equal(report.reportSummary?.pointsNeeded, Math.max(0, 90 - report.overallScore));
assert.equal(report.reportSummary?.targetReached, report.overallScore >= 90);
if ((report.reportSummary?.pointsNeeded ?? 0) > 0) {
  assert.ok((report.reportSummary?.targetPlan.length ?? 0) > 0);
  assert.ok((report.reportSummary?.targetPlan.at(-1)?.projectedScore ?? 0) >= 90);
  assert.ok(report.reportSummary?.targetPlan.every((step) => step.points > 0 && step.verification.length > 20));
}
assert.match(report.reportSummary?.disclaimer ?? "", /not an official LinkedIn score/i);
assert.ok(report.skills.githubSupported.includes("TypeScript"));
assert.ok(report.skills.resumeOnly.includes("Docker"));
assert.ok(report.targetKeywords.missing.includes("Docker"));
assert.equal(buildLinkedInScoreBreakdown(report).reduce((sum, item) => sum + item.score, 0), report.overallScore);
assert.equal(buildLinkedInScoreBreakdown(report).reduce((sum, item) => sum + item.max, 0), 100);
for (const scoreValue of [0, 1, 49, 50, 99, 100]) {
  const synthetic = {
    ...report,
    overallScore: scoreValue,
    sectionScores: undefined,
    scores: report.scores.map((score) => ({ ...score, score: scoreValue })),
  };
  assert.equal(buildLinkedInScoreBreakdown(synthetic).reduce((sum, item) => sum + item.score, 0), scoreValue);
}
assert.equal(report.syncPolicy, "review_required");
assert.equal(report.comparison.some((item) => item.kind === "missing_experience"), false);
const quantifiedCommunityImpact = auditLinkedIn(
  profileText.replace("Built a React analytics dashboard using TypeScript.", "Taught practical AI skills to 120+ underprivileged students."),
  ["React", "TypeScript"],
);
assert.equal(quantifiedCommunityImpact.checks.find((check) => check.id === "experience-outcomes")?.passed, true, "participant and student scale counts as measurable evidence");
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

const fabricated: LinkedInResult = {
  score: 99,
  verdict: "Perfect executive profile with everything",
  checklist: [{ section: "Experience", priority: "high", issue: "Add impact", suggestion: "Claim a 99% revenue increase using Kubernetes." }],
  suggested_headline: "Kubernetes Engineering Leader | Open to opportunities",
  suggested_about: "I increased revenue by 99% and led Kubernetes systems for global teams.",
  missing_keywords: ["Kubernetes", "Docker"],
  post_ideas: ["How I scaled Kubernetes by 99%.", "A Kubernetes leadership story.", "Another Kubernetes post."],
  experience_rewrites: [{ source: "A source line that does not exist", rewrite: "Led Kubernetes work that increased revenue by 99%.", reason: "Stronger impact" }],
};
const finalized = finalizeLinkedInResult(fabricated, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
  deterministicBreakdown: buildLinkedInScoreBreakdown(report),
  deterministicContext: JSON.stringify({ score: 64, missingKeywords: ["Docker"] }),
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.equal(finalized.score, 64, "AI cannot replace the deterministic score");
assert.equal(finalized.verdict, "Solid profile foundation");
assert.doesNotMatch(finalized.suggested_headline, /Kubernetes|open to opportunities/i);
assert.doesNotMatch(finalized.suggested_about, /99%|Kubernetes/i);
assert.deepEqual(finalized.missing_keywords.sort(), ["Docker", "JavaScript"]);
assert.equal(finalized.post_ideas?.length, 3);
assert.deepEqual(finalized.experience_rewrites, []);
assert.ok(finalized.checklist.every((item) => !/99%|Kubernetes/i.test(item.suggestion)));
assert.equal(finalized.generation?.mode, "ai");

const groundedRewrite = finalizeLinkedInResult({
  ...fabricated,
  suggested_headline: "Full Stack Developer | React | TypeScript",
  suggested_about: "I build reliable web products with React and TypeScript. I developed an analytics dashboard at Example Labs. My current focus is making product evidence clear and credible.",
  experience_rewrites: [{
    source: "Built a React analytics dashboard using TypeScript.",
    rewrite: "Built a React analytics dashboard using TypeScript for Example Labs.",
    reason: "Keeps the facts while clarifying the contribution.",
  }],
}, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.equal(groundedRewrite.experience_rewrites?.length, 1, "an exact evidence-backed experience rewrite is retained");

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711075918_linkedin_intelligence_engine.sql"), "utf8");
assert.match(migration, /alter table public\.linkedin_audits enable row level security/);
assert.match(migration, /revoke all on table public\.linkedin_audits from public, anon, authenticated/);
assert.match(migration, /grant select, insert, update, delete on table public\.linkedin_audits to service_role/);
assert.match(migration, /linkedin_audits_base_resume_version_fkey/);

const route = fs.readFileSync(path.join(process.cwd(), "src/app/api/linkedin/analyze/route.ts"), "utf8");
assert.match(route, /manualProfileText/);
assert.ok(route.indexOf("buildLinkedInIntelligence({") < route.indexOf("analyzeLinkedIn({"), "deterministic intelligence must run before AI enrichment");
assert.match(route, /deterministicScore: intelligence\.overallScore/);
assert.match(route, /deterministicBreakdown: buildLinkedInScoreBreakdown\(intelligence\)/);
assert.match(route, /profileText\.length > MAX_TEXT_CHARS/);
assert.match(route, /extractLinkedInPdfText/, "LinkedIn PDFs must use the coordinate-aware extractor");
assert.match(route, /export const GET = withApiContract\(GETHandler\)/);
assert.match(route, /export const PATCH = withApiContract\(PATCHHandler\)/);
assert.match(route, /listLinkedInAnalysisHistory\(gate\.user\.id/);
assert.match(route, /updateLinkedInRecommendationProgress\(\{ userId: gate\.user\.id/);
assert.doesNotMatch(route, /fetch\([^)]*linkedin\.com/i, "LinkedIn analysis must not scrape profiles");
assert.doesNotMatch(route, /form\.get\(["'](?:jd|targetRole|category)["']\)/, "LinkedIn analysis must infer positioning without JD or track inputs");

const flow = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-flow.tsx"), "utf8");
assert.doesNotMatch(flow, /Target track|Target role|Job description keywords/);
assert.match(flow, /Evidence-backed skill coverage/);
assert.match(flow, /Analysis history/);
assert.match(flow, /Mark applied/);
assert.match(flow, /Path to 90\+/);
assert.match(flow, /verified score changes only after a fresh LinkedIn PDF or data-export ZIP/i);
assert.match(flow, /\/api\/v1\/ai\/feedback/);

const repository = fs.readFileSync(path.join(process.cwd(), "src/lib/linkedin-repository.ts"), "utf8");
assert.match(repository, /\.eq\("id", input\.analysisId\)[\s\S]*\.eq\("user_id", input\.userId\)/, "recommendation progress must enforce analysis ownership");
assert.match(repository, /recommendationProgress: progress/);
assert.match(repository, /select\("id, checklist, created_at"\)/);

console.log("LinkedIn intelligence tests passed");
