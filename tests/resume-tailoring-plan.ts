import assert from "node:assert/strict";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildResumeImprovementPlan } from "../src/lib/resume-improvement-plan";
import type { JobMatchIntelligence } from "../src/lib/resume-job-intelligence";
import { buildResumeTailoringRecommendations } from "../src/lib/resume-tailoring-plan";

const document = fixtureDocument();
const match = fixtureMatch();
const recommendations = buildResumeTailoringRecommendations(document, match);

assert.equal(
  recommendations.some((item) => item.title.includes("React")),
  false,
  "a skill already supported by a project or experience statement should not create placement work",
);

const listedSkill = recommendations.find((item) => item.title.includes("TypeScript"));
assert.ok(listedSkill, "a list-only required skill should create a placement recommendation");
assert.equal(listedSkill.difficulty, "evidence_gathering");
assert.equal(listedSkill.evidenceTarget?.canonicalPath, "/skills/1");

const missingSkill = recommendations.find((item) => item.title.includes("Docker"));
assert.ok(missingSkill, "a missing required skill should remain visible as an evidence gap");
assert.equal(missingSkill.difficulty, "new_work");
assert.equal(missingSkill.evidenceTarget, null);
assert.match(missingSkill.action, /Do not add Docker as a keyword yet/i);
assert.ok(missingSkill.truthConstraints.every((constraint) => /not|only/i.test(constraint)));

const plan = buildResumeImprovementPlan({ document, recommendations, evidenceContext: null });
assert.equal(plan.items.find((item) => item.recommendationId === listedSkill.recommendationId)?.status, "needs_user_fact");
assert.equal(plan.items.find((item) => item.recommendationId === missingSkill.recommendationId)?.status, "needs_external_evidence");

assert.equal(recommendations.length <= 6, true, "the tailoring queue should remain focused");
assert.deepEqual(
  buildResumeTailoringRecommendations(document, match).map((item) => item.recommendationId),
  recommendations.map((item) => item.recommendationId),
  "tailoring recommendations should be deterministic",
);
assert.deepEqual(buildResumeTailoringRecommendations(document, null), []);

console.log("resume tailoring plan tests passed");

function fixtureDocument(): CanonicalResumeDocument {
  const base = buildCanonicalResumeDocument("Yash Varpe\nyash@example.com\n\nProfessional Summary\nFrontend engineer building accessible products.").document;
  return {
    ...base,
    summary: { id: "summary-1", text: "Frontend engineer building accessible products.", evidenceRefs: [], sourceRefs: [] },
    skills: [skill("React", 0), skill("TypeScript", 1)],
    experience: [{
      id: "experience-1",
      organization: "Example Labs",
      role: "Frontend Intern",
      location: null,
      dateRange: null,
      summary: null,
      bullets: [{ id: "bullet-1", text: "Built a React dashboard for analyst workflows and improved task completion by 20%.", evidenceRefs: [], sourceRefs: [] }],
      skills: [],
      links: [],
      sourceRefs: [],
    }],
    projects: [],
  };
}

function skill(name: string, index: number) {
  return {
    id: `skill-${index}`,
    canonicalName: name.toLowerCase(),
    displayName: name,
    category: "technical",
    evidenceRefs: [],
    sourceRefs: [],
    verificationStatus: "extracted" as const,
  };
}

function fixtureMatch(): JobMatchIntelligence {
  return {
    score: 54,
    confidence: "high",
    targetRole: "Frontend Engineer",
    breakdown: { skills: 50, contextualLanguage: 42, keywordCoverage: 55, experience: 60 },
    skills: [
      { skill: "React", priority: "required", matched: true, evidence: "Built a React dashboard", evidenceSource: "experience" },
      { skill: "TypeScript", priority: "required", matched: true, evidence: "TypeScript", evidenceSource: "skills" },
      { skill: "Docker", priority: "required", matched: false, evidence: null, evidenceSource: null },
      { skill: "AWS", priority: "preferred", matched: false, evidence: null, evidenceSource: null },
    ],
    matchedSkills: ["React", "TypeScript"],
    missingRequiredSkills: ["Docker"],
    missingPreferredSkills: ["AWS"],
    responsibilities: [],
    requiredExperienceYears: 2,
    resumeTimelineYears: 0.5,
    degreeRequired: false,
    educationEvidenceFound: false,
  };
}
