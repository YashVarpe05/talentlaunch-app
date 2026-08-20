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
    profileUrl: "https://github.com/yash",
    name: "Yash Varpe",
    bio: "Full stack developer",
    company: null,
    location: null,
    blog: null,
    followers: 4,
    following: 3,
    repoCount: 5,
    topLanguages: [{ name: "TypeScript", lang: "TypeScript", repos: 3, pct: 60 }],
    pinnedRepos: [],
    featuredRepos: [{
      name: "release-monitor",
      url: "https://github.com/yash/release-monitor",
      description: "React Node.js app",
      language: "TypeScript",
      stars: 2,
      forks: 0,
      updatedAt: "2026-07-01T00:00:00.000Z",
      pushedAt: "2026-07-01T00:00:00.000Z",
    }],
    contributionStats: {
      publicEvents: 12,
      pushesLast90Days: 8,
      activeReposLast90Days: 2,
      totalCommitsLastYear: 40,
      activeMonths: 7,
      lastEventAt: "2026-07-08T00:00:00.000Z",
    },
    lastScannedAt: "2026-07-10T09:00:00.000Z",
    rateLimit: { limit: 60, remaining: 58, resetAt: null, authenticated: false },
    sourceNote: "Public GitHub test fixture.",
    personalizedSummary: "Visible public repository evidence.",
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

const resumeOnlyDocument = {
  ...parsed.document,
  projects: (parsed.document.projects ?? []).map((project, index) => index === 0
    ? { ...project, technologies: [...project.technologies, "TypeScript"] }
    : project),
};
const resumeOnly = runCareerIntelligence({ ...baseInput, document: resumeOnlyDocument, githubScan: null });
const resumeOnlyTypeScript = resumeOnly.skills.find((skill) => skill.name === "TypeScript");
assert.equal(resumeOnlyTypeScript?.maturity, "listed", "multiple authored Resume locations are still one unverified source");
assert.ok((resumeOnlyTypeScript?.evidenceScore ?? 100) <= 49);
assert.equal(report.skills.find((skill) => skill.name === "TypeScript")?.maturity, "practiced", "one inspectable artifact supports but does not prove the skill");

const malformedGithub = runCareerIntelligence({
  ...baseInput,
  githubScan: { username: "yash", topLanguages: [{ name: "Invented proof" }] } as unknown as NonNullable<CareerIntelligenceInput["githubScan"]>,
});
assert.equal(malformedGithub.evidenceSummary.github, false, "legacy or malformed GitHub JSON must not become current evidence");
assert.ok(malformedGithub.skills.every((skill) => !skill.githubEvidence));

const typeScriptProjectCount = report.skills.find((skill) => skill.name === "TypeScript")?.projectCount ?? 0;
const mockProject = runCareerIntelligence({
  ...baseInput,
  generatedProjects: [{ id: "mock-1", title: "Preview", skills: ["TypeScript"], url: "https://github.com/yash/preview", mock: true, createdAt: now.toISOString() }],
});
assert.equal(mockProject.skills.find((skill) => skill.name === "TypeScript")?.projectCount, typeScriptProjectCount);
assert.equal(mockProject.evidenceSummary.projects, report.evidenceSummary.projects);

const invalidProject = runCareerIntelligence({
  ...baseInput,
  generatedProjects: [{ id: "invalid-1", title: "Private idea", skills: ["TypeScript"], url: "javascript:alert(1)", mock: false, createdAt: now.toISOString() }],
});
assert.equal(invalidProject.skills.find((skill) => skill.name === "TypeScript")?.projectCount, typeScriptProjectCount);

const inspectableProject = runCareerIntelligence({
  ...baseInput,
  generatedProjects: [{ id: "real-1", title: "Public app", skills: ["TypeScript"], url: "https://github.com/yash/public-app", mock: false, commitSha: "abc123", createdAt: now.toISOString() }],
});
assert.equal(inspectableProject.skills.find((skill) => skill.name === "TypeScript")?.projectCount, typeScriptProjectCount + 1);
assert.equal(inspectableProject.evidenceSummary.projects, report.evidenceSummary.projects + 1);
assert.equal(inspectableProject.skills.find((skill) => skill.name === "TypeScript")?.maturity, "proven", "two distinct inspectable artifacts can prove the skill");

const duplicateGithubProject = runCareerIntelligence({
  ...baseInput,
  generatedProjects: [{ id: "duplicate-1", title: "Release monitor", skills: ["TypeScript"], url: "https://www.github.com/yash/release-monitor.git", mock: false, createdAt: now.toISOString() }],
});
assert.equal(duplicateGithubProject.skills.find((skill) => skill.name === "TypeScript")?.maturity, "practiced", "the same GitHub artifact must not count as two proof sources");
assert.equal(duplicateGithubProject.skills.find((skill) => skill.name === "TypeScript")?.projectCount, typeScriptProjectCount, "the same repository must remain one displayed project");
assert.equal(duplicateGithubProject.skills.find((skill) => skill.name === "TypeScript")?.evidenceScore, report.skills.find((skill) => skill.name === "TypeScript")?.evidenceScore, "a duplicate project-library row must not raise the evidence score");

const custom = runCareerIntelligence({ ...baseInput, targetRole: "Robotics Engineer" });
assert.equal(custom.targetRole, "Robotics Engineer");
assert.ok(custom.gaps.every((gap) => gap.whyItMatters.includes("Robotics Engineer") || gap.kind === "unsupported"));

console.log("career-intelligence: ok");
