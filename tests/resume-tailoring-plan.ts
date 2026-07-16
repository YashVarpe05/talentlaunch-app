import assert from "node:assert/strict";
import { buildCanonicalResumeDocument, type CanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildResumeImprovementPlan, type ResumeBuilderEvidenceContext } from "../src/lib/resume-improvement-plan";
import type { JobMatchIntelligence } from "../src/lib/resume-job-intelligence";
import { buildResumeTailoringPlan, buildResumeTailoringRecommendations } from "../src/lib/resume-tailoring-plan";

const document = fixtureDocument();
const match = fixtureMatch();
const originalDocument = structuredClone(document);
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

const hiddenSkill = recommendations.find((item) => item.title.includes("Kubernetes"));
assert.ok(hiddenSkill, "connected evidence that is absent from the Resume should create a surface-evidence recommendation");
assert.equal(hiddenSkill.difficulty, "evidence_gathering");
assert.equal(hiddenSkill.factorIds[0], "job_skill_hidden:kubernetes");
assert.doesNotMatch(hiddenSkill.title, /needs real evidence/i);

const plan = buildResumeImprovementPlan({ document, recommendations, evidenceContext: null });
assert.equal(plan.items.find((item) => item.recommendationId === listedSkill.recommendationId)?.status, "needs_user_fact");
assert.equal(plan.items.find((item) => item.recommendationId === missingSkill.recommendationId)?.status, "needs_external_evidence");

const tailoringPlan = buildResumeTailoringPlan({ document, jobMatch: match, evidenceContext: fixtureEvidenceContext() });
const hiddenPlan = tailoringPlan.items.find((item) => item.recommendation.recommendationId === hiddenSkill.recommendationId);
const blockedPlan = tailoringPlan.items.find((item) => item.recommendation.recommendationId === missingSkill.recommendationId);
assert.equal(tailoringPlan.verification.valid, true, tailoringPlan.verification.issues.join(" "));
assert.equal(tailoringPlan.currentScore, 54);
assert.equal(tailoringPlan.potentialScore, 62);
assert.equal(tailoringPlan.sectionOpportunities.reduce((sum, item) => sum + item.potentialGain, 0), tailoringPlan.potentialGain);
assert.ok(hiddenPlan?.supportingEvidence.some((item) => item.detail.includes("Container Lab")));
assert.equal(hiddenPlan?.risk.level, "medium");
assert.equal(blockedPlan?.risk.level, "high");
assert.equal(blockedPlan?.review.status, "needs_external_evidence");
assert.ok(tailoringPlan.items.every((item) => item.recommendation.action && item.recommendation.expectedUserValue && item.time.label && item.risk.reason));
assert.ok((tailoringPlan.items.findIndex((item) => item.review.status === "needs_external_evidence")) >= tailoringPlan.items.filter((item) => item.review.status !== "needs_external_evidence").length);
assert.deepEqual(document, originalDocument, "building a plan must never mutate the canonical Resume");

assert.equal(recommendations.length <= 8, true, "the tailoring queue should remain focused");
assert.deepEqual(
  buildResumeTailoringRecommendations(document, match).map((item) => item.recommendationId),
  recommendations.map((item) => item.recommendationId),
  "tailoring recommendations should be deterministic",
);
assert.deepEqual(buildResumeTailoringRecommendations(document, null), []);

const noActionMatch: JobMatchIntelligence = {
  ...match,
  breakdown: { ...match.breakdown, contextualLanguage: 85 },
  skills: [match.skills[0]],
  requirements: [match.requirements[0]],
  missingRequiredSkills: [],
  missingPreferredSkills: [],
  hiddenSkills: [],
  unsupportedSkills: [],
  requiredExperienceYears: null,
  improvement: { currentScore: 80, potentialScore: 90, potentialGain: 10, actions: [] },
};
const noActionPlan = buildResumeTailoringPlan({ document, jobMatch: noActionMatch, evidenceContext: null });
assert.equal(noActionPlan.items.length, 0);
assert.equal(noActionPlan.potentialScore, 80, "a plan with no safe actions must not advertise an unexplained gain");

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
      signal("React", "required", true, "Built a React dashboard", "experience", "strong"),
      signal("TypeScript", "required", true, "TypeScript", "skills", "weak"),
      { ...signal("Kubernetes", "required", false, null, null, "weak"), visibility: "hidden", confidence: 76, evidenceSources: [{ source: "project_library", label: "Project Library evidence", detail: "Container Lab uses Kubernetes manifests." }] },
      signal("Docker", "required", false, null, null, "missing"),
      signal("AWS", "preferred", false, null, null, "missing"),
    ],
    requirements: [
      requirement("skill-react", "React", "required", "strong", "visible", 96, [{ source: "resume", label: "Resume / experience", detail: "Built a React dashboard for analyst workflows and improved task completion by 20%." }], 0),
      requirement("skill-typescript", "TypeScript", "required", "weak", "visible", 74, [{ source: "resume", label: "Resume / skills", detail: "TypeScript" }], 2),
      requirement("skill-kubernetes", "Kubernetes", "required", "weak", "hidden", 76, [{ source: "project_library", label: "Project Library evidence", detail: "Container Lab uses Kubernetes manifests." }], 4),
      requirement("skill-docker", "Docker", "required", "missing", "missing", 60, [], 5),
      requirement("skill-aws", "AWS", "preferred", "missing", "missing", 55, [], 2),
    ],
    matchedSkills: ["React", "TypeScript"],
    missingRequiredSkills: ["Docker"],
    missingPreferredSkills: ["AWS"],
    hiddenSkills: ["Kubernetes"],
    unsupportedSkills: ["Docker", "AWS"],
    keywordCoverage: { critical: ["React", "TypeScript", "Kubernetes", "Docker"], covered: ["React"], weak: ["TypeScript"], hidden: ["Kubernetes"], missing: ["Docker", "AWS"] },
    readiness: { match: 54, technicalSkills: 50, experience: 60, projects: 0, evidence: 45, recruiterClarity: 42, ats: 54 },
    improvement: { currentScore: 54, potentialScore: 62, potentialGain: 8, actions: [] },
    roleFocus: ["React", "TypeScript", "Docker"],
    responsibilities: [],
    requiredExperienceYears: 2,
    resumeTimelineYears: 0.5,
    degreeRequired: false,
    educationEvidenceFound: false,
  };
}

function fixtureEvidenceContext(): ResumeBuilderEvidenceContext {
  return {
    profileVersionId: "profile-version",
    resumeVersionId: "resume-version",
    claims: [{
      id: "skill-kubernetes",
      kind: "skill",
      claim: "Kubernetes",
      status: "supported",
      confidence: 76,
      explanation: "A generated project contains inspectable Kubernetes evidence.",
      nextAction: "Surface the real project in the Resume.",
      sources: [{ source: "project_library", status: "found", summary: "Container Lab", evidence: ["Container Lab uses Kubernetes manifests."] }],
    }],
  };
}

function requirement(
  id: string,
  value: string,
  priority: "required" | "preferred",
  status: "strong" | "weak" | "missing",
  visibility: "visible" | "hidden" | "missing",
  confidence: number,
  evidence: JobMatchIntelligence["requirements"][number]["evidence"],
  potentialScoreImpact: number,
): JobMatchIntelligence["requirements"][number] {
  return { id, kind: "skill", requirement: value, priority, status, visibility, confidence, evidence, why: `${priority} skill`, nextAction: status === "missing" ? `Build ${value} evidence.` : null, potentialScoreImpact };
}

function signal(skill: string, priority: "required" | "preferred", matched: boolean, evidence: string | null, evidenceSource: string | null, strength: "strong" | "weak" | "missing") {
  return {
    skill,
    priority,
    matched,
    evidence,
    evidenceSource,
    visibility: matched ? "visible" as const : "missing" as const,
    strength,
    confidence: matched ? 82 : 50,
    evidenceSources: [],
    nextAction: matched ? null : `Add evidence for ${skill}`,
    potentialScoreImpact: matched ? 0 : 3,
  };
}
