import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { matchResumeDeterministic } from "../src/lib/ai";
import { buildGithubEnrichmentChecks } from "../src/lib/github-public-scan";
import { buildRuleReport } from "../src/lib/resume-checker";
import {
  buildCanonicalResumeDocument,
  normalizeCanonicalResumeDocument,
  resumeDocumentToMarkdown,
  resumeDocumentToText,
  validateCanonicalResumeDocument,
} from "../src/lib/resume-foundation";
import { buildResumeInterviewQuestions } from "../src/lib/resume-interview";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { buildJobMatchIntelligence } from "../src/lib/resume-job-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";

const text = `Yash Varpe
yash@example.com | +91 9876543210 | github.com/yash | linkedin.com/in/yash

SUMMARY
Full stack developer building reliable web products.

SKILLS
TypeScript, React, Node.js, PostgreSQL

EXPERIENCE
Software Engineer | Example Labs | Jan 2024 - Present
- Built a React analytics dashboard used by 200 users.

PROJECTS
Application Tracker
- Developed a TypeScript and PostgreSQL workflow for job applications.

EDUCATION
B.Tech Computer Science | Example University | 2021 - 2025`;

const parserResult = parseResumeTextDocument(text, { source: "upload", originalName: "resume.pdf" });
const document = parserResult.document;
assert.equal(validateCanonicalResumeDocument(document), true);
assert.equal("talentlaunch:structured" in document.extensions, false, "canonical JSON does not embed a second resume schema");
assert.equal(buildCanonicalResumeDocument(resumeDocumentToMarkdown(document), { source: "builder" }).document.schemaVersion, document.schemaVersion);
assert.match(resumeDocumentToText(document), /Application Tracker/);

const legacy = structuredClone(document) as typeof document & { extensions: Record<string, unknown> };
legacy.extensions["talentlaunch:structured"] = { duplicate: true };
const normalized = normalizeCanonicalResumeDocument(legacy);
assert.equal("talentlaunch:structured" in normalized.extensions, false, "legacy embedded projections are removed on read");

const report = buildRuleReport({ resumeText: text, document, targetRole: "Full Stack Developer" });
assert.ok(report.categories.length > 0, "Resume Report consumes canonical JSON");
assert.ok((runResumeIntelligence({ parserResult, targetRole: "Full Stack Developer" }).overallScore.value ?? 0) >= 0, "Resume Intelligence consumes the parser's canonical JSON");

const jobDescription = "We require a Full Stack Developer with TypeScript, React, Node.js, PostgreSQL and Docker experience.";
const match = matchResumeDeterministic({ resumeText: resumeDocumentToText(document), jdText: jobDescription });
const jobMatch = buildJobMatchIntelligence({ document, jobDescription, targetRole: "Full Stack Developer", match });
assert.ok(jobMatch.matchedSkills.includes("TypeScript"), "Resume Tailoring reads canonical skill evidence");
assert.ok(buildGithubEnrichmentChecks(document, null, jobDescription).some((check) => check.id === "github_jd_stack_alignment"), "GitHub Intelligence consumes canonical JSON");
assert.equal(buildResumeInterviewQuestions({ document, report, targetRole: "Full Stack Developer" }).length >= 5, true, "Interview preparation consumes canonical JSON");

const root = process.cwd();
const builderSource = fs.readFileSync(path.join(root, "src/lib/resume-builder-repository.ts"), "utf8");
const exportSource = fs.readFileSync(path.join(root, "src/app/api/resume/export/route.ts"), "utf8");
const repositorySource = fs.readFileSync(path.join(root, "src/lib/resume-repository.ts"), "utf8");
const migrationSource = fs.readFileSync(path.join(root, "supabase/migrations/20260711103001_canonical_resume_json.sql"), "utf8");
assert.match(builderSource, /baseDocument: base\.version\.document/, "Resume Builder exposes the canonical Base Resume");
assert.match(exportSource, /JSON\.stringify\(document, null, 2\)/, "JSON export emits the canonical Resume Object");
assert.doesNotMatch(exportSource, /schemaVersion:\s*"1\.0",\s*markdown,\s*blocks/, "legacy export schema is removed");
assert.match(repositorySource, /normalizeCanonicalResumeDocument\(row\.document_json\)/, "version reads validate canonical JSON");
assert.match(repositorySource, /p_legacy_parsed_data:\s*input\.document/, "compatibility storage receives canonical JSON");
assert.match(migrationSource, /document_json #- array\['extensions', 'talentlaunch:structured'\]/, "migration removes embedded legacy projections");
assert.match(migrationSource, /disable trigger resume_versions_immutable_ready/, "canonical backfill explicitly opens the immutable version guard");
assert.match(migrationSource, /enable trigger resume_versions_immutable_ready/, "canonical backfill restores the immutable version guard");
assert.match(migrationSource, /document_hash = pg_catalog\.encode/, "canonical backfill refreshes the immutable document hash");
assert.match(migrationSource, /exception when others/, "canonical backfill restores its trigger after failures");
assert.match(migrationSource, /set parsed_data = version\.document_json/, "migration synchronizes Base Resume compatibility data");
assert.match(migrationSource, /base_resumes_canonical_document_sync/, "future restores keep the compatibility projection canonical");

console.log("resume JSON contract tests passed");
