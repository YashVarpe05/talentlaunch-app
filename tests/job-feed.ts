import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { aggregateSkillDemand, rankSkillsByFrequency } from "../src/lib/job-demand";
import { orderSourcesForSync, postingRow, shouldCloseMissingPostings, titleSeniority } from "../src/lib/job-ingestion";
import { rankJobPostings, type JobFeedPostingDetail } from "../src/lib/job-recommendations";
import { classifyJobLocation, htmlToPlainText } from "../src/lib/job-sources/normalize";
import { parseAdzunaResults, parseAshbyJobs, parseGreenhouseJobs, parseLeverPostings } from "../src/lib/job-sources/parsers";
import { isValidBoardToken, type JobSource } from "../src/lib/job-sources/types";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const DESCRIPTION = "We are hiring a frontend engineer to build React and TypeScript interfaces for millions of users. You will work with designers, write tests, and ship accessible product features every week.";

// ── Location rules: India and remote-open-to-India only ─────────────
assert.deepEqual(classifyJobLocation({ locations: ["Bengaluru-VTP, India"] }), { include: true, country: "IN", isRemote: false }, "an Indian city is included as IN");
assert.equal(classifyJobLocation({ locations: ["Bangalore"] }).include, true, "city spelling variants are recognised");
assert.equal(classifyJobLocation({ locations: ["San Francisco, CA"] }).include, false, "a US office role is excluded");
assert.equal(classifyJobLocation({ locations: ["Remote - US"] }).include, false, "remote roles scoped to another country are excluded");
assert.deepEqual(classifyJobLocation({ locations: ["Remote, APAC"] }), { include: true, country: null, isRemote: true }, "remote APAC roles are open to India");
assert.equal(classifyJobLocation({ locations: ["Bengaluru"], countryCode: "IN" }).country, "IN", "Lever country codes are honoured");
assert.equal(classifyJobLocation({ locations: ["Delhi"], countryCode: "India" }).country, "IN", "Ashby country names are honoured");

// ── HTML is reduced to readable plain text ─────────────────────────
const escaped = "&lt;div&gt;&lt;strong&gt;About us&lt;/strong&gt;&lt;/div&gt;&lt;ul&gt;&lt;li&gt;Build APIs&lt;/li&gt;&lt;li&gt;Data &amp;amp; AI&lt;/li&gt;&lt;/ul&gt;&lt;script&gt;alert(1)&lt;/script&gt;";
const plain = htmlToPlainText(escaped, { entityEncoded: true });
assert.match(plain, /About us/, "entity-encoded Greenhouse HTML is decoded");
assert.match(plain, /- Build APIs/, "list items keep a readable bullet");
assert.match(plain, /Data & AI/, "double-encoded entities are decoded");
assert.doesNotMatch(plain, /<|&lt;|alert\(1\)/, "markup and scripts never reach stored descriptions");

// ── Adapters normalise each board shape ────────────────────────────
const greenhouse = parseGreenhouseJobs({
  jobs: [
    { id: 101, title: "Frontend Engineer", updated_at: "2026-11-01T10:00:00Z", first_published: "2026-10-30T10:00:00Z", location: { name: "Pune, India" }, absolute_url: "https://job-boards.greenhouse.io/example/jobs/101", content: `&lt;p&gt;${DESCRIPTION}&lt;/p&gt;`, departments: [{ name: "Engineering" }], offices: [] },
    { id: 102, title: "Account Executive", location: { name: "New York, NY" }, absolute_url: "https://job-boards.greenhouse.io/example/jobs/102", content: `&lt;p&gt;${DESCRIPTION}&lt;/p&gt;` },
    { id: 103, title: "Unsafe link", location: { name: "Pune, India" }, absolute_url: "http://example.test/jobs/103", content: `&lt;p&gt;${DESCRIPTION}&lt;/p&gt;` },
  ],
}, { companyName: "Example Labs" });
assert.equal(greenhouse.length, 1, "non-India roles and non-HTTPS links are dropped");
assert.equal(greenhouse[0].company, "Example Labs", "the configured company name is used");
assert.equal(greenhouse[0].department, "Engineering");
assert.equal(greenhouse[0].postedAt, "2026-10-30T10:00:00.000Z", "first publication date wins over update date");

const lever = parseLeverPostings([
  { id: "lv-1", text: "Software Engineer Intern", createdAt: Date.parse("2026-11-02T00:00:00Z"), workplaceType: "onsite", country: "IN", categories: { commitment: "Intern", location: "Bengaluru", team: "Engineering", allLocations: ["Bengaluru"] }, hostedUrl: "https://jobs.lever.co/example/lv-1", applyUrl: "https://jobs.lever.co/example/lv-1/apply", descriptionPlain: DESCRIPTION, lists: [{ text: "Requirements", content: "<li>React</li><li>TypeScript</li>" }], additionalPlain: "" },
], { companyName: "Example Labs" });
assert.equal(lever.length, 1);
assert.equal(lever[0].employmentType, "Internship", "Lever commitments normalise to the shared vocabulary");
assert.equal(lever[0].applyUrl, "https://jobs.lever.co/example/lv-1", "the posting page is the apply link so students read the role first");
assert.match(lever[0].description, /Requirements\n- React/, "Lever list sections are kept as text");

const ashby = parseAshbyJobs({
  jobs: [
    { id: "ab-1", title: "ML Engineer", department: "AI", employmentType: "FullTime", location: "Delhi", secondaryLocations: [], isRemote: false, publishedAt: "2026-11-03T00:00:00Z", isListed: true, jobUrl: "https://jobs.ashbyhq.com/example/ab-1", address: { postalAddress: { addressCountry: "India" } }, descriptionPlain: DESCRIPTION },
    { id: "ab-2", title: "Hidden role", location: "Delhi", isListed: false, jobUrl: "https://jobs.ashbyhq.com/example/ab-2", descriptionPlain: DESCRIPTION },
  ],
}, { companyName: "Example Labs" });
assert.deepEqual(ashby.map((job) => job.externalId), ["ab-1"], "unlisted Ashby roles are never shown");
assert.equal(ashby[0].employmentType, "Full-time");

const adzuna = parseAdzunaResults({ results: [{ id: "az-1", title: "Data Analyst", company: { display_name: "Example Analytics" }, location: { display_name: "Hyderabad, Telangana", area: ["India", "Telangana"] }, redirect_url: "https://www.adzuna.in/land/ad/az-1", description: DESCRIPTION, created: "2026-11-01T00:00:00Z", contract_time: "full_time" }] });
assert.equal(adzuna[0]?.company, "Example Analytics", "Adzuna carries the employer name per result");

// ── Ingestion rules ────────────────────────────────────────────────
assert.equal(titleSeniority("Software Engineer Intern"), "intern");
assert.equal(titleSeniority("Associate Director, Sales"), "manager", "management titles win over 'associate'");
assert.equal(titleSeniority("Senior Associate"), "senior");
assert.equal(titleSeniority("Associate Software Engineer"), "entry");
assert.equal(titleSeniority("Staff Engineer"), "lead");
assert.equal(titleSeniority("Software Engineer"), null);

assert.equal(shouldCloseMissingPostings(120, 0), false, "a large board that suddenly returns nothing keeps its roles open");
assert.equal(shouldCloseMissingPostings(4, 0), true, "a small board can legitimately close every role");
assert.equal(shouldCloseMissingPostings(120, 80), true, "normal syncs close roles that disappeared");

const source = (id: string, lastSyncedAt: string | null): JobSource => ({
  id, kind: "greenhouse", boardToken: id, companyName: id, country: "IN", enabled: true, lastSyncedAt,
  lastStatus: "ok", lastError: null, lastJobCount: 0, consecutiveFailures: 0, addedBy: "seed",
});
assert.deepEqual(
  orderSourcesForSync([source("b", "2026-11-07T00:00:00Z"), source("c", null), source("a", "2026-11-01T00:00:00Z")]).map((item) => item.id),
  ["c", "a", "b"],
  "never-synced and stalest sources sync first",
);

const row = postingRow(source("example", null), greenhouse[0], "2026-11-08T00:00:00.000Z");
assert.ok(row.skills.includes("React") && row.skills.includes("TypeScript"), "skills come from the shared taxonomy");
assert.match(row.content_hash, /^[0-9a-f]{64}$/);
assert.equal(row.closed_at, null, "a seen posting is reopened");
assert.equal("first_seen_at" in row, false, "upserts never overwrite the first-seen date");
assert.equal(postingRow(source("example", null), greenhouse[0], "2026-11-09T00:00:00.000Z").content_hash, row.content_hash, "the content hash ignores sync time");

assert.equal(isValidBoardToken("groww"), true);
assert.equal(isValidBoardToken("../etc"), false, "board tokens cannot carry path segments");

// ── Ranking is deterministic and early-career aware ────────────────
const resume = buildCanonicalResumeDocument(`# Aarav Example
Frontend Developer

## Skills
React, TypeScript, JavaScript, CSS, Git

## Projects
### Campus Events Portal
- Built a React and TypeScript portal with automated tests used by 800 students.

## Education
B.Tech Computer Science | Example Institute of Technology | 2022 - 2026
`, { source: "upload" }).document;

const posting = (id: string, title: string, overrides: Partial<JobFeedPostingDetail> = {}): JobFeedPostingDetail => ({
  id, title, company: "Example Labs", location: "Pune, India", isRemote: false, employmentType: "Full-time", department: null,
  applyUrl: `https://jobs.example.test/${id}`, postedAt: "2026-11-05T00:00:00.000Z", seniority: titleSeniority(title),
  requiredExperienceYears: null, skills: [], sourceKind: "greenhouse", descriptionPreview: "", description: DESCRIPTION, ...overrides,
});
const now = new Date("2026-11-08T00:00:00.000Z");
const ranked = rankJobPostings(resume, [
  posting("staff", "Staff Frontend Engineer", { requiredExperienceYears: 8 }),
  posting("junior", "Junior Frontend Engineer"),
  posting("data", "Data Engineer", { description: "We are hiring a data engineer to build Spark, Airflow and Snowflake pipelines with dbt, Kafka and Scala for analytics teams across the company." }),
], { targetRole: "Frontend Developer", now });
assert.equal(ranked[0].id, "junior", "an entry-level role with matching skills ranks first for a student");
assert.ok(ranked.findIndex((job) => job.id === "staff") > ranked.findIndex((job) => job.id === "junior"), "senior roles are ranked below equivalent entry roles");
assert.ok(ranked[0].matchedSkills.includes("React"), "matched skills come from the Job Match methodology");
assert.ok(ranked[0].reasons.includes("Open to early-career candidates"));
assert.ok(ranked.every((job) => ["Strong fit", "Possible fit", "Stretch target"].includes(job.fitLabel)));
assert.equal("description" in ranked[0], false, "ranked items never carry the full description");
assert.deepEqual(
  rankJobPostings(resume, [posting("junior", "Junior Frontend Engineer"), posting("data", "Data Engineer")], { now }).map((job) => job.rankScore),
  rankJobPostings(resume, [posting("junior", "Junior Frontend Engineer"), posting("data", "Data Engineer")], { now }).map((job) => job.rankScore),
  "ranking is reproducible",
);

// ── Journey connections: demand and deep links ─────────────────────
const demand = aggregateSkillDemand([
  { missingRequiredSkills: ["Docker", "SQL"], missingPreferredSkills: ["AWS"] },
  { missingRequiredSkills: ["Docker"], missingPreferredSkills: ["docker", "Kubernetes"] },
  { missingRequiredSkills: [], missingPreferredSkills: [] },
]);
assert.deepEqual(demand.Docker, { count: 2, total: 3 }, "a skill counts once per job, however many lists name it");
assert.deepEqual(demand.SQL, { count: 1, total: 3 });
assert.equal(Object.keys(demand).length, 4, "case variants of one skill are not counted separately");
assert.deepEqual(aggregateSkillDemand([]), {}, "no matched jobs means no demand claims");
assert.deepEqual(
  rankSkillsByFrequency([["React", "SQL"], ["React", "Docker", "React"], ["sql"]], 2),
  ["React", "SQL"],
  "in-demand skills rank by how many postings ask for them, once per posting",
);

const repoFile = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const jobCard = repoFile("src/components/jobs/job-feed.tsx");
assert.match(jobCard, /\/dashboard\/applications" : "\/dashboard\/interviews"\}\?applicationId=/, "job cards open Applications and the interview coach with the saved application selected");
assert.match(jobCard, /SkillLearningPicks skills=/, "the job card skill gap opens learning for that job's own skills");
assert.doesNotMatch(jobCard, /href="\/dashboard\/career"[^>]*>\s*See how to close/, "the job card no longer sends gaps to an unrelated Career view");
assert.match(repoFile("src/app/dashboard/applications/page.tsx"), /initialSelectedId/, "the Applications page selects the requested application");
const career = repoFile("src/lib/career-intelligence.ts");
assert.doesNotMatch(career, /id: "interview"[^\n]*href: "\/dashboard\/checker"/, "the interview roadmap step does not point at the Resume Checker");
assert.doesNotMatch(career, /id: "practice-interview"[^\n]*href: "\/dashboard\/checker"/, "the practice-interview recommendation does not point at the Resume Checker");
assert.match(repoFile("src/components/resume/checker-flow.tsx"), /data-testid="checker-see-jobs"/, "the checker report hands off to matching jobs");

console.log("Job feed tests passed.");
