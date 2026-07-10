import assert from "node:assert/strict";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import {
  CAREER_INTELLIGENCE_VERSION,
  normalizeCareerTargetRole,
  runCareerIntelligence,
  type CareerIntelligenceInput,
} from "../src/lib/career-intelligence";

const now = new Date("2026-07-10T10:00:00.000Z");
const parsed = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | github.com/yash | linkedin.com/in/yash

SUMMARY
Full stack developer building reliable web products.

SKILLS
JavaScript, TypeScript, React, Node.js, SQL, Docker, Kubernetes

EXPERIENCE
Software Engineer | Product Co | Jan 2024 - Present
- Built React and TypeScript workflows used by 500 users.
- Designed Node.js REST APIs backed by PostgreSQL.

PROJECTS
Release Monitor | 2025 - Present
- Deployed a Docker service with CI/CD and automated testing.

EDUCATION
Bachelor of Technology | Example University | 2020 - 2024
`);

const baseInput: CareerIntelligenceInput = {
  document: parsed.document,
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeReport: null,
  targetRole: "Full Stack Developer",
  githubScan: {
    username: "yash",
    repoCount: 5,
    topLanguages: [{ name: "TypeScript", lang: "TypeScript" }],
    featuredRepos: [{ name: "release-monitor", description: "React Node.js app", language: "TypeScript", pushedAt: "2026-07-01" }],
    contributionStats: { pushesLast90Days: 8, activeReposLast90Days: 2, activeMonths: 7 },
    lastScannedAt: "2026-07-10T09:00:00.000Z",
  },
  linkedinScan: { profileUrl: "https://linkedin.com/in/yash" },
  applications: [{ id: "app-1", company: "Acme", roleTitle: "Full Stack Developer", status: "applied", createdAt: "2026-07-01" }],
  interviews: [{ id: "session-1", score: 72, completedAt: "2026-07-05" }],
  generatedProjects: [],
  projectCatalog: [{ id: "api-monitor", title: "API Monitor", description: "Build an observable service.", skills: ["Docker", "Unit Testing"], href: "/dashboard/github", source: "project_library" }],
  previousSnapshots: [
    { score: 80, createdAt: "2026-07-01T10:00:00.000Z" },
    { score: 70, createdAt: "2026-06-01T10:00:00.000Z" },
  ],
  now,
};

assert.equal(normalizeCareerTargetRole("  full stack developer "), "Full Stack Developer");
assert.equal(normalizeCareerTargetRole("\u0000"), null);
assert.equal(normalizeCareerTargetRole("x"), null);

const report = runCareerIntelligence(baseInput);
assert.equal(report.engineVersion, CAREER_INTELLIGENCE_VERSION);
assert.equal(report.targetRole, "Full Stack Developer");
assert.equal(report.profile.stage, "junior");
assert.ok(report.profile.careerScore >= 0 && report.profile.careerScore <= 100);
assert.ok(report.profile.industryReadiness >= 0 && report.profile.industryReadiness <= 100);
assert.ok(report.skills.find((skill) => skill.name === "TypeScript")?.githubEvidence);
assert.ok((report.skills.find((skill) => skill.name === "React")?.experienceCount ?? 0) > 0);
assert.ok(report.gaps.some((gap) => gap.skill === "Unit Testing"));
assert.ok(report.recommendations.some((item) => item.kind === "project" && item.title === "API Monitor"));
assert.ok(report.insights.every((insight) => insight.evidence.length > 0));
assert.ok(report.limitations.some((item) => item.includes("not candidate ability")));
assert.ok(report.progress.weeklyDelta != null && report.progress.weeklyDelta < 0, "negative progress deltas must remain negative");

const noGithub = runCareerIntelligence({ ...baseInput, githubScan: null, previousSnapshots: [] });
assert.equal(noGithub.evidenceSummary.github, false);
assert.ok(noGithub.recommendations.some((item) => item.id === "connect-github"));
assert.ok(noGithub.skills.every((skill) => !skill.githubEvidence));

const custom = runCareerIntelligence({ ...baseInput, targetRole: "Robotics Engineer" });
assert.equal(custom.targetRole, "Robotics Engineer");
assert.ok(custom.gaps.every((gap) => gap.whyItMatters.includes("Robotics Engineer") || gap.kind === "unsupported"));

console.log("career-intelligence: ok");
