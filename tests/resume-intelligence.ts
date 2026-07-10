import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runResumeIntelligence } from "../src/lib/resume-intelligence";
import { parseResumeTextDocument } from "../src/lib/resume-parser";

const RESUME = `Yash Varpe
yash@example.com | +91 9876543210 | linkedin.com/in/yash | github.com/yash

Professional Summary
Full stack developer building reliable products for students and hiring teams.

Experience
Software Engineer Intern | Example Labs | Jan 2025 - Present
- Built a TypeScript dashboard used by 500 students, improving report completion by 35%.
- Automated Playwright regression tests and deployment validation for production releases.

Projects
Application Tracker
- Designed a React and PostgreSQL application for job seekers with accessible forms and API validation.
- Deployed the service with Docker and CI/CD, reducing release time by 40%.

Skills
TypeScript, React, PostgreSQL, Playwright, Docker, CI/CD

Education
B.Tech Computer Science | Example University | 2022 - 2026`;

function main() {
  const parserResult = parseResumeTextDocument(RESUME, {
    documentId: "00000000-0000-4000-8000-000000000010",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  const general = runResumeIntelligence({ parserResult, targetRole: "Full Stack Developer", now: new Date("2026-07-10T00:00:00.000Z") });
  const tailored = runResumeIntelligence({
    parserResult,
    targetRole: "Full Stack Developer",
    jobDescription: "Build React and TypeScript applications with PostgreSQL, Docker, CI/CD, testing, and REST APIs.",
    now: new Date("2026-07-10T00:00:00.000Z"),
  });

  assert.equal(general.schemaVersion, "1.0.0");
  assert.equal(general.categoryScores.length, 8);
  assert.equal(general.categoryScores.reduce((sum, category) => sum + category.weight, 0), 100);
  assert.ok(general.overallScore.value != null && general.overallScore.value >= 0 && general.overallScore.value <= 100);
  assert.ok(general.overallScore.interval && general.overallScore.interval.min <= general.overallScore.value);
  assert.ok(general.overallScore.confidence > 0 && general.overallScore.confidence <= 1);
  assert.equal(general.methodology.fixedWeights, true);

  const engineIds = new Set(general.engines.map((engine) => engine.engineId));
  for (const engineId of ["ats_engine", "content_engine", "readability_engine", "section_engine", "skill_engine", "experience_engine", "project_engine", "keyword_engine"]) {
    assert.ok(engineIds.has(engineId), `${engineId} is present`);
  }
  assert.ok(general.factors.every((factor) => factor.ownerEngineId && factor.categoryId && factor.reasonCodes.length));
  assert.ok(general.factors.some((factor) => factor.evidenceRefs.some((item) => item.quote && item.sourceLineIds.length)));
  assert.ok(general.sectionScores.some((section) => section.sectionType === "experience"));
  assert.ok(general.recommendations.every((recommendation) => recommendation.truthConstraints.some((constraint) => constraint.includes("Do not invent"))));

  assert.equal(general.overallScore.value, tailored.overallScore.value, "job-description keywords do not alter general Resume Quality");
  assert.ok(general.keywordScore?.score != null, "target-role context produces a separate keyword score");
  assert.ok(tailored.keywordScore?.score != null);
  assert.ok(tailored.keywordScore?.factorIds.includes("keyword.coverage"));

  const projectCategory = general.categoryScores.find((category) => category.categoryId === "project_quality");
  assert.ok(projectCategory?.score != null && projectCategory.score > 0);
  const parserWithoutProjects = parseResumeTextDocument(RESUME.replace(/\nProjects[\s\S]*?\nSkills/, "\nSkills"), {
    documentId: "00000000-0000-4000-8000-000000000011",
    importedAt: "2026-07-10T00:00:00.000Z",
  });
  const withoutProjects = runResumeIntelligence({ parserResult: parserWithoutProjects, targetRole: "Full Stack Developer", now: new Date("2026-07-10T00:00:00.000Z") });
  assert.equal(withoutProjects.categoryScores.find((category) => category.categoryId === "project_quality")?.score, 0);
  assert.equal(withoutProjects.categoryScores.reduce((sum, category) => sum + category.weight, 0), 100, "missing evidence never renormalizes profile weights");

  const parserMigration = readFileSync("supabase/migrations/20260710081235_resume_parser_engine.sql", "utf8");
  const intelligenceMigration = readFileSync("supabase/migrations/20260710091415_resume_intelligence_engine.sql", "utf8");
  for (const [migration, table] of [[parserMigration, "resume_parse_results"], [intelligenceMigration, "resume_intelligence_analyses"]] as const) {
    assert.ok(migration.includes(`public.${table}`));
    assert.ok(migration.includes(`alter table public.${table} enable row level security`));
    assert.ok(migration.includes(`revoke all on table public.${table} from anon, authenticated`));
  }
  assert.ok(intelligenceMigration.includes("resume_intelligence_analysis_key_unique"));
  assert.ok(intelligenceMigration.includes("resume_intelligence_analyses_immutable"));

  console.log("resume intelligence tests passed");
}

main();
