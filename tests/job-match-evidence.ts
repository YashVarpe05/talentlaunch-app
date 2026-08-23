import assert from "node:assert/strict";
import { matchResumeDeterministic } from "../src/lib/ai";
import { CAREER_EVIDENCE_SCHEMA_VERSION, type CareerEvidenceGraph } from "../src/lib/career-evidence";
import { buildCanonicalResumeDocument, resumeDocumentToMarkdown } from "../src/lib/resume-foundation";
import { buildJobMatchIntelligence } from "../src/lib/resume-job-intelligence";

const document = buildCanonicalResumeDocument(`# Yash Varpe

## Summary
Frontend engineer building reliable customer products.

## Skills
React, TypeScript

## Experience
### Software Engineer | Example Labs | Jan 2024 - Present
- Built scalable React APIs and maintained automated tests for production releases.
`).document;

const jobDescription = `
Required: React, Docker, and AWS experience.
You will build scalable APIs and maintain reliable production services.
Preferred: Kubernetes and PostgreSQL.
`;

const evidenceGraph: CareerEvidenceGraph = {
  schemaVersion: CAREER_EVIDENCE_SCHEMA_VERSION,
  generatedAt: "2026-07-16T00:00:00.000Z",
  claims: [
    {
      id: "react",
      kind: "skill",
      claim: "React",
      status: "verified",
      confidence: 96,
      explanation: "React is visible across Resume and GitHub evidence.",
      nextAction: null,
      sources: [
        { source: "resume", status: "found", count: 1, summary: "React appears in Experience.", evidence: ["Built scalable React APIs"] },
        { source: "github", status: "found", count: 3, summary: "React repositories found.", evidence: ["dashboard-ui", "customer-portal"] },
      ],
    },
    {
      id: "docker",
      kind: "skill",
      claim: "Docker",
      status: "supported",
      confidence: 72,
      explanation: "Docker appears in connected project evidence but not the Resume.",
      nextAction: "Review the project evidence.",
      sources: [
        { source: "project_library", status: "found", count: 1, summary: "Docker project found.", evidence: ["Containerized an Express service with Docker Compose"] },
      ],
    },
    {
      id: "aws-linkedin-only",
      kind: "skill",
      claim: "AWS",
      status: "needs_evidence",
      confidence: 15,
      explanation: "AWS is listed only in imported LinkedIn evidence.",
      nextAction: "Add inspectable evidence before using this claim.",
      sources: [
        { source: "linkedin", status: "found", count: 1, summary: "AWS appears in imported LinkedIn skills.", evidence: ["AWS"] },
      ],
    },
  ],
  summary: { totalClaims: 2, verifiedClaims: 1, supportedClaims: 1, needsEvidenceClaims: 0, conflictingClaims: 0, averageConfidence: 84 },
};

const resumeText = resumeDocumentToMarkdown(document);
const intelligence = buildJobMatchIntelligence({
  document,
  jobDescription,
  targetRole: "Software Engineer",
  evidenceGraph,
  match: matchResumeDeterministic({ resumeText, jdText: jobDescription }),
});

const react = intelligence.skills.find((skill) => skill.skill === "React");
assert.equal(react?.visibility, "visible");
assert.equal(react?.strength, "strong");
assert.ok(react?.evidenceSources.some((source) => source.source === "github"));

const docker = intelligence.skills.find((skill) => skill.skill === "Docker");
assert.equal(docker?.matched, false, "external evidence must not become an ATS Resume match");
assert.equal(docker?.visibility, "hidden");
assert.ok(intelligence.keywordCoverage.hidden.includes("Docker"));

const aws = intelligence.skills.find((skill) => skill.skill === "AWS");
assert.equal(aws?.visibility, "missing");
assert.ok(!aws?.evidenceSources.some((source) => source.source === "linkedin"), "LinkedIn consistency must not become independent job-match proof");
assert.ok(intelligence.unsupportedSkills.includes("AWS"));
assert.ok(intelligence.keywordCoverage.missing.includes("AWS"));

const responsibility = intelligence.requirements.find((item) => item.kind === "responsibility" && /scalable APIs/i.test(item.requirement));
assert.ok(responsibility);
assert.equal(responsibility.visibility, "visible");
assert.ok(responsibility.evidence.some((item) => /scalable React APIs/i.test(item.detail)));
assert.ok(intelligence.readiness.evidence >= 0 && intelligence.readiness.evidence <= 100);
assert.ok(intelligence.improvement.potentialScore >= intelligence.improvement.currentScore);
assert.ok(intelligence.improvement.potentialGain <= 15);

console.log("job match evidence tests passed");
