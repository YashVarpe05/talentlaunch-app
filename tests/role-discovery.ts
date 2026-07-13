import assert from "node:assert/strict";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildApplicationJobTargets, buildPracticeJobTargets } from "../src/lib/role-discovery";

const resume = buildCanonicalResumeDocument(`Yash Varpe
yash@example.com | github.com/yash

SUMMARY
Full stack developer building production web and AI products.

SKILLS
JavaScript, TypeScript, React, Next.js, Node.js, REST APIs, SQL, Python, Machine Learning, LLM, Git, Docker

EXPERIENCE
Software Engineer | Example Labs | 2024 - Present
- Built and tested React workflows backed by Node.js REST APIs and SQL.
- Shipped an LLM evaluation pipeline in Python and Docker.

PROJECTS
Talent Launch
- Built a Next.js career platform with Resume intelligence and secure API integrations.

EDUCATION
B.Tech Computer Science | Example University | 2021 - 2025`, { source: "builder" }).document;

const practice = buildPracticeJobTargets(resume, "Full Stack Developer");
assert.equal(practice.length, 10, "Builder must offer at least ten profile-ranked practice targets");
assert.equal(new Set(practice.map((target) => target.roleTitle)).size, 10, "practice roles must be distinct");
assert.equal(new Set(practice.map((target) => target.company)).size, 10, "sample organizations must be distinct");
assert.equal(new Set(practice.map((target) => target.jobDescription)).size, 10, "job descriptions must be role-specific");
assert.ok(practice.every((target) => target.source === "practice" && target.applicationId === null));
assert.ok(practice.every((target) => target.fit.score >= 0 && target.fit.score <= 100));
assert.ok(practice.every((target) => /not a live (?:vacancy|job listing)/i.test(`${target.jobDescription} ${target.disclaimer}`)), "practice targets must be labelled as simulated rather than live vacancies");
assert.ok(practice.every((target) => /required skills/i.test(target.jobDescription) && /responsibilities/i.test(target.jobDescription)));
assert.ok(practice.some((target) => target.fit.matchedSkills.length >= 4), "ranking should surface roles supported by current Resume evidence");

const applicationJd = `Frontend Developer
We are hiring a Frontend Developer to build accessible product interfaces.
You will deliver responsive React and TypeScript features and integrate REST APIs.
Strong hands-on experience with JavaScript, React, HTML, and CSS is required.
TypeScript, Next.js, Git, and Unit Testing are preferred.`;
const applications = buildApplicationJobTargets(resume, [{
  id: "11111111-1111-4111-8111-111111111111",
  company: "Acme Software",
  role_title: "Frontend Developer",
  jd_text: applicationJd,
  updated_at: "2026-07-13T08:00:00.000Z",
}]);
assert.equal(applications.length, 1);
assert.equal(applications[0].source, "application");
assert.equal(applications[0].applicationId, "11111111-1111-4111-8111-111111111111");
assert.equal(applications[0].company, "Acme Software");
assert.equal(applications[0].jobDescription, applicationJd);
assert.ok(applications[0].fit.matchedSkills.includes("React"));
assert.match(applications[0].disclaimer, /not hiring probability/i);

console.log("role discovery tests passed");
