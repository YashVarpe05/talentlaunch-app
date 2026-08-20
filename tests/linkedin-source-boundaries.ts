import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { finalizeLinkedInResult, type LinkedInResult } from "../src/lib/ai";
import { buildCareerEvidenceGraph } from "../src/lib/career-evidence";
import { runCareerIntelligence, type CareerIntelligenceInput } from "../src/lib/career-intelligence";
import { buildLinkedInCoachDraftFromBaseResume } from "../src/lib/linkedin-coach-draft";
import {
  buildLinkedInIntelligence,
  toLinkedInIntelligenceProjection,
} from "../src/lib/linkedin-intelligence";
import { auditLinkedIn, parseLinkedIn } from "../src/lib/linkedin-parse";
import {
  isLinkedInPlanningDraftValue,
  normalizeObservedLinkedInIntelligenceProjection,
  observedLinkedInIntelligence,
} from "../src/lib/linkedin-source-policy";
import { buildUnifiedCareerProfile } from "../src/lib/profile-sync";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const now = new Date("2026-07-24T00:00:00.000Z");
const document = buildCanonicalResumeDocument(`
Avery Morgan
avery.morgan@example.com | linkedin.com/in/avery-morgan-example | github.com/avery-morgan-example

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

Education
Bachelor of Engineering | Example University | 2021 - 2025
`, { source: "upload", importedAt: now.toISOString() }).document;

const draftText = buildLinkedInCoachDraftFromBaseResume(document);
const parsedDraft = parseLinkedIn(draftText);

assert.equal(parsedDraft.name, "Avery Morgan");
assert.equal(parsedDraft.headline, "Software Engineer Intern");
assert.match(parsedDraft.summary, /Full Stack Developer building reliable web products/);
assert.equal(parsedDraft.experienceCount, 1);
assert.deepEqual(parsedDraft.skills, (document.skills ?? []).map((skill) => skill.displayName));
assert.ok(["TypeScript", "React", "Node.js", "PostgreSQL", "Docker"].every((skill) => parsedDraft.skills.includes(skill)));
assert.equal(parsedDraft.hasEducation, true);
assert.equal(parsedDraft.hasProjects, true);
assert.doesNotMatch(draftText, /avery\.morgan@example\.com/, "the planning draft should not add contact data the coach does not need");

const draftIntelligence = buildLinkedInIntelligence({
  profileText: draftText,
  profileUrl: "https://linkedin.com/in/avery-morgan-example",
  source: "base_resume_draft",
  resumeDocument: document,
  now,
});
const observedIntelligence = buildLinkedInIntelligence({
  profileText: draftText,
  profileUrl: "https://linkedin.com/in/avery-morgan-example",
  source: "manual",
  resumeDocument: document,
  now,
});
const draftProjection = toLinkedInIntelligenceProjection(draftIntelligence);
const observedProjection = toLinkedInIntelligenceProjection(observedIntelligence);
assert.deepEqual(draftProjection.profileSkills, [], "planning drafts must not become observed LinkedIn skill evidence");
assert.ok(observedProjection.profileSkills.includes("React"), "observed projections retain member-supplied profile skills for consistency checks");

assert.equal(isLinkedInPlanningDraftValue(draftIntelligence), true);
assert.equal(isLinkedInPlanningDraftValue(draftProjection), true);
assert.equal(normalizeObservedLinkedInIntelligenceProjection(draftProjection), null);
assert.equal(observedLinkedInIntelligence(draftIntelligence), null);
assert.equal(normalizeObservedLinkedInIntelligenceProjection(observedProjection)?.source, "manual");
assert.equal(observedLinkedInIntelligence(observedIntelligence)?.profile.source, "manual");

const fabricatedCurrentProfileClaims: LinkedInResult = {
  score: 99,
  verdict: "Almost perfect",
  checklist: [{
    section: "Skills",
    priority: "high",
    issue: "Docker is missing from your current LinkedIn profile.",
    suggestion: "Add Docker to LinkedIn now.",
  }],
  suggested_headline: "Full Stack Developer | React | TypeScript",
  suggested_about: "Full Stack Developer building reliable web products with React and TypeScript.",
  missing_keywords: ["Docker"],
  post_ideas: [],
  experience_rewrites: [],
};
const planningAudit = auditLinkedIn(draftText, (document.skills ?? []).map((skill) => skill.displayName));
const planningResult = finalizeLinkedInResult(
  fabricatedCurrentProfileClaims,
  {
    profileText: draftText,
    profileSource: "base_resume_draft",
    resumeText: draftText,
    deterministicScore: draftIntelligence.overallScore,
  },
  planningAudit,
  "ai",
);

assert.equal(planningResult.score, draftIntelligence.overallScore, "AI cannot replace the deterministic planning score");
assert.equal(planningResult.verdict, "Proposed LinkedIn plan");
assert.deepEqual(planningResult.missing_keywords, []);
assert.ok(planningResult.checklist.length > 0);
assert.ok(planningResult.checklist.every((item) => /review|proposed/i.test(`${item.issue} ${item.suggestion}`)));
assert.ok(planningResult.checklist.every((item) => !/missing from (?:your )?(?:current )?linkedin/i.test(item.issue)));

const profileFromDraft = buildUnifiedCareerProfile({
  sourceFingerprint: "d".repeat(64),
  generatedAt: now.toISOString(),
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 1,
  document,
  github: null,
  linkedin: draftIntelligence,
  applications: [],
  generatedProjects: [],
});
assert.equal(profileFromDraft.sourceFreshness.linkedin, undefined);
assert.ok(profileFromDraft.completeness.missing.includes("LinkedIn evidence"));
assert.ok(profileFromDraft.skills.every((skill) => !skill.sources.includes("linkedin")));
assert.ok(profileFromDraft.experiences.every((experience) => experience.evidence.every((item) => item.source !== "linkedin")));
assert.ok(profileFromDraft.evidenceGraph.claims.every((claim) => (
  claim.sources.find((source) => source.source === "linkedin")?.status === "not_connected"
)));

const directDraftGraph = buildCareerEvidenceGraph({
  document,
  github: null,
  linkedin: draftIntelligence,
  applications: [],
  generatedProjects: [],
  generatedAt: now.toISOString(),
});
assert.ok(directDraftGraph.claims.every((claim) => (
  claim.sources.find((source) => source.source === "linkedin")?.status === "not_connected"
)));

const applicationOnlyDemandGraph = buildCareerEvidenceGraph({
  document,
  github: null,
  linkedin: null,
  applications: [{
    id: "application-rust",
    company: "Example Systems",
    role_title: "Rust Developer",
    jd_text: "Production Rust experience is required.",
    status: "saved",
  }],
  generatedProjects: [],
  generatedAt: now.toISOString(),
});
assert.equal(
  applicationOnlyDemandGraph.claims.some((claim) => claim.kind === "skill" && claim.claim === "Rust"),
  false,
  "application demand cannot create a candidate skill claim or become proof",
);

const profileFromObservedEvidence = buildUnifiedCareerProfile({
  sourceFingerprint: "o".repeat(64),
  generatedAt: now.toISOString(),
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeVersionNumber: 1,
  document,
  github: null,
  linkedin: observedIntelligence,
  applications: [],
  generatedProjects: [],
});
assert.equal(profileFromObservedEvidence.sourceFreshness.linkedin, now.toISOString());
assert.ok(profileFromObservedEvidence.skills.find((skill) => skill.name === "React")?.sources.includes("linkedin"));
assert.ok(!profileFromObservedEvidence.completeness.missing.includes("LinkedIn evidence"));

const careerInput: CareerIntelligenceInput = {
  document,
  resumeId: "11111111-1111-4111-8111-111111111111",
  resumeVersionId: "22222222-2222-4222-8222-222222222222",
  resumeReport: null,
  targetRole: "Full Stack Developer",
  githubScan: null,
  linkedinScan: draftProjection,
  applications: [],
  interviews: [],
  generatedProjects: [],
  projectCatalog: [],
  previousSnapshots: [],
  now,
};
const careerFromDraft = runCareerIntelligence(careerInput);
assert.equal(careerFromDraft.evidenceSummary.linkedin, false);
assert.ok(careerFromDraft.skills.every((skill) => !skill.linkedinEvidence));
assert.ok(!careerFromDraft.insights.some((insight) => insight.id === "linkedin-seo-gap"));

const careerFromObservedEvidence = runCareerIntelligence({
  ...careerInput,
  linkedinScan: observedProjection,
});
assert.equal(careerFromObservedEvidence.evidenceSummary.linkedin, true);
assert.equal(careerFromObservedEvidence.skills.find((skill) => skill.name === "React")?.linkedinEvidence, true);
const careerFromRejectedLegacyEvidence = runCareerIntelligence({
  ...careerInput,
  linkedinScan: {
    schemaVersion: "1.0",
    source: "manual",
    profileSkills: ["React"],
  } as unknown as CareerIntelligenceInput["linkedinScan"],
});
assert.equal(careerFromRejectedLegacyEvidence.evidenceSummary.linkedin, false);
assert.equal(
  careerFromRejectedLegacyEvidence.skills.find((skill) => skill.name === "React")?.linkedinEvidence,
  false,
  "rejected legacy or malformed scan JSON cannot become downstream LinkedIn skill evidence",
);

const analyzeRoute = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/linkedin/analyze/route.ts"),
  "utf8",
);
const linkedinRepository = fs.readFileSync(
  path.join(process.cwd(), "src/lib/linkedin-repository.ts"),
  "utf8",
);
assert.match(analyzeRoute, /buildLinkedInCoachDraftFromBaseResume\(resumeDocument!\)/);
assert.doesNotMatch(analyzeRoute, /resumeDocumentToText/);
assert.match(analyzeRoute, /profileSource:\s*source/);
assert.match(
  linkedinRepository,
  /export type LinkedInAnalysisPersistenceOutcome = \{[\s\S]*reportSaved: boolean;[\s\S]*projectionSynced: boolean;/,
  "LinkedIn persistence must distinguish the canonical audit from its derived projections",
);
assert.match(
  linkedinRepository,
  /if \(!supabase\) \{[\s\S]*reportSaved: isLocalPlaywrightRuntime\(\),[\s\S]*projectionSynced: false/,
  "only the explicit local Playwright fixture may simulate a saved analysis without database storage",
);
assert.match(
  linkedinRepository,
  /if \(error\) throw error;[\s\S]*reportSaved: true/,
  "the canonical audit insert must succeed before database persistence reports a saved analysis",
);
assert.match(
  linkedinRepository,
  /reportSaved: true,[\s\S]*projectionSynced: userProjectionSynced && baseProjectionSynced/,
  "projection-only failure must preserve the identity of an already-saved audit",
);
assert.match(
  linkedinRepository,
  /catch \(error\) \{[\s\S]*logProjectionException\("combined", error\);[\s\S]*return \{ reportSaved: true, projectionSynced: false \};/,
  "a thrown projection dependency failure must not erase a successfully inserted audit",
);
assert.match(
  analyzeRoute,
  /function temporaryLinkedInAnalysis[\s\S]*analysisId: undefined/,
  "an unsaved analysis response must not expose a phantom analysis ID",
);
assert.match(
  analyzeRoute,
  /persistenceOutcome\.reportSaved[\s\S]*\? persistedResult[\s\S]*: temporaryLinkedInAnalysis\(persistedResult\)/,
  "the response must expose saved identity only after canonical persistence succeeds",
);
assert.match(
  analyzeRoute,
  /if \(persistenceOutcome\.reportSaved && source !== "base_resume_draft"\)/,
  "Career Memory refresh must not run for an unsaved LinkedIn analysis",
);
assert.match(
  fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-flow.tsx"), "utf8"),
  /Temporary report — not saved[\s\S]*report storage was unavailable/,
  "the UI must explain that a temporary analysis was not saved",
);

const aiModule = fs.readFileSync(path.join(process.cwd(), "src/lib/ai.ts"), "utf8");
assert.match(aiModule, /profile_source:\s*input\.profileSource/);
assert.match(aiModule, /analysis_mode:\s*isLinkedInPlanningDraft\(input\)/);

console.log("linkedin-source-boundaries: ok");
