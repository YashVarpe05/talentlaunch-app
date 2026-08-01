import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { finalizeLinkedInResult, type LinkedInResult } from "../src/lib/ai";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { buildLinkedInGuidedCaptureText } from "../src/lib/linkedin-guided-capture";
import {
  buildLinkedInIntelligence,
  buildLinkedInReportChecks,
  buildLinkedInScoreBreakdown,
  linkedInSourceConfidence,
  normalizeLinkedInCorroboration,
  normalizeLinkedInEvidenceMetrics,
  normalizeLinkedInIntelligenceProjection,
  normalizeLinkedInSourceConfidence,
  toLinkedInIntelligenceProjection,
  withLinkedInCoachSuggestions,
} from "../src/lib/linkedin-intelligence";
import { linkedInPdfItemsToProfileText } from "../src/lib/linkedin-pdf";
import { auditLinkedIn, parseLinkedIn } from "../src/lib/linkedin-parse";
import type { GithubPublicScan } from "../src/lib/github-public-scan";

const document = buildCanonicalResumeDocument(`
Yash Varpe
yash@example.com | linkedin.com/in/yash-varpe | github.com/yash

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

Certifications
AWS Cloud Practitioner
`, { source: "upload" }).document;

const profileText = `
Yash Varpe
Full Stack Developer | React | TypeScript
Pune, India

Summary
Full Stack Developer building reliable web products with React, TypeScript, Node.js, and PostgreSQL. Built an analytics dashboard for Example Labs and focused on measurable product delivery.

Experience
Software Engineer Intern at Example Labs
January 2025 - June 2025
Built a React analytics dashboard using TypeScript.

Top Skills
React
TypeScript
Node.js
PostgreSQL

Projects
Launch Tracker
Application tracker built with Node.js and PostgreSQL.

Education
Bachelor of Engineering

Featured
Launch Tracker demo

Contact
linkedin.com/in/yash-varpe
`;

const githubScan = {
  topLanguages: [
    { name: "TypeScript", lang: "TypeScript", repos: 2, pct: 70 },
    { name: "JavaScript", lang: "JavaScript", repos: 1, pct: 30 },
  ],
} as GithubPublicScan;

const columnAwareText = linkedInPdfItemsToProfileText([{
  width: 600,
  items: [
    { str: "Contact", x: 20, y: 780, width: 50 },
    { str: "Yash Varpe", x: 220, y: 780, width: 100 },
    { str: "yash@example.com", x: 20, y: 760, width: 120 },
    { str: "Full Stack Developer | React", x: 220, y: 750, width: 210 },
    { str: "Pune, India", x: 220, y: 730, width: 90 },
    { str: "Summary", x: 220, y: 700, width: 70 },
    { str: "Top Skills", x: 20, y: 680, width: 80 },
    { str: "I build reliable web products with React and TypeScript.", x: 220, y: 670, width: 330 },
    { str: "React", x: 20, y: 660, width: 40 },
    { str: "TypeScript", x: 20, y: 640, width: 70 },
    { str: "Experience", x: 220, y: 620, width: 90 },
    { str: "Software Engineer", x: 220, y: 600, width: 120 },
    { str: "January 2025 - Present (1 year)", x: 220, y: 580, width: 210 },
    { str: "Page 1 of 1", x: 400, y: 20, width: 70 },
  ],
}]);
const columnAwareProfile = parseLinkedIn(columnAwareText);
assert.equal(columnAwareProfile.name, "Yash Varpe");
assert.equal(columnAwareProfile.headline, "Full Stack Developer | React");
assert.match(columnAwareProfile.summary, /reliable web products/i);
assert.deepEqual(columnAwareProfile.topSkills, ["React", "TypeScript"]);
assert.equal(columnAwareProfile.experienceCount, 1);
assert.ok(columnAwareText.indexOf("Experience") < columnAwareText.indexOf("Contact"), "sidebar sections must not interrupt main-column text");

const browserPrintText = linkedInPdfItemsToProfileText([{
  width: 600,
  items: [
    { str: "Avery Morgan", x: 32, y: 780, width: 110 },
    { str: "Frontend Developer | React | TypeScript", x: 32, y: 755, width: 260 },
    { str: "Pune, India", x: 32, y: 730, width: 90 },
    { str: "About", x: 32, y: 690, width: 55 },
    { str: "I build accessible web products with React and TypeScript.", x: 32, y: 665, width: 340 },
    { str: "Experience", x: 32, y: 620, width: 90 },
    { str: "Frontend Developer at Example Labs", x: 32, y: 595, width: 230 },
    { str: "January 2025 - Present", x: 32, y: 570, width: 170 },
    { str: "Skills", x: 32, y: 525, width: 45 },
    { str: "React", x: 32, y: 500, width: 40 },
    { str: "TypeScript", x: 32, y: 475, width: 70 },
    { str: "Page 1 of 1", x: 460, y: 20, width: 70 },
  ],
}]);
const browserPrintProfile = parseLinkedIn(browserPrintText);
assert.equal(browserPrintProfile.name, "Avery Morgan");
assert.equal(browserPrintProfile.headline, "Frontend Developer | React | TypeScript");
assert.match(browserPrintProfile.summary, /accessible web products/i);
assert.equal(browserPrintProfile.experienceCount, 1);
assert.doesNotMatch(browserPrintText, /Page 1 of 1/, "browser-print PDF footers should be removed");

const guidedCaptureText = buildLinkedInGuidedCaptureText({
  profileHeader: "Avery Morgan\nFrontend Developer | React | TypeScript\nPune, India",
  about: "I build accessible web products with React and TypeScript.",
  experience: "Frontend Developer at Example Labs\nJanuary 2025 - Present\nBuilt responsive product workflows.",
  education: "Bachelor of Engineering - Example University",
  skills: "React\nTypeScript",
  projects: "Project Atlas\nBuilt an accessible design-system workbench.",
  certifications: "Web Accessibility Specialist - Example Institute",
  recommendations: "Avery consistently shipped clear and reliable product work.",
});
const guidedCaptureProfile = parseLinkedIn(guidedCaptureText);
assert.equal(guidedCaptureProfile.name, "Avery Morgan");
assert.equal(guidedCaptureProfile.headline, "Frontend Developer | React | TypeScript");
assert.deepEqual(guidedCaptureProfile.skills, ["React", "TypeScript"]);
assert.equal(guidedCaptureProfile.experienceCount, 1);
assert.equal(guidedCaptureProfile.hasEducation, true);
assert.equal(guidedCaptureProfile.hasProjects, true);
assert.equal(guidedCaptureProfile.certificationsCount, 1);

const report = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/yash-varpe",
  source: "manual",
  resumeDocument: document,
  githubScan,
  now: new Date("2026-07-11T00:00:00.000Z"),
});

assert.equal(report.schemaVersion, "1.0");
assert.equal(report.profile.source, "manual");
assert.equal(report.confidence, 0.55, "independent sources must not inflate manual import confidence");
assert.deepEqual(report.corroboration?.availableSources, ["resume", "github"]);
assert.equal(report.corroboration?.supportedProfileSkills, report.profile.skills.length);
assert.equal(report.corroboration?.profileSkillsCompared, report.profile.skills.length);
assert.equal(report.corroboration?.resumeComparisonIssues, report.comparison.length);
assert.equal(report.corroboration?.score, 1);
assert.equal(report.profile.customUrl, true);
assert.equal(report.profile.accessibility, "unknown");
assert.equal(report.profile.publicInformationAvailable, true);
assert.equal(report.profile.sections.experience.present, true);
assert.ok(report.scores.every((score) => score.score >= 0 && score.score <= 100));
assert.deepEqual(report.sectionScores?.map((section) => section.section), ["Headline", "About", "Experience", "Skills", "Credentials", "Completeness"]);
assert.equal(report.sectionScores?.reduce((sum, section) => sum + section.max, 0), 100);
assert.equal(report.sectionScores?.reduce((sum, section) => sum + section.score, 0), report.overallScore);
assert.equal(report.reportSummary?.projectedScore, report.overallScore + (report.reportSummary?.projectedGain ?? 0));
assert.equal(report.reportSummary?.targetScore, 90);
assert.equal(report.reportSummary?.pointsNeeded, Math.max(0, 90 - report.overallScore));
assert.equal(report.reportSummary?.targetReached, report.overallScore >= 90);
if ((report.reportSummary?.pointsNeeded ?? 0) > 0) {
  assert.ok((report.reportSummary?.targetPlan.length ?? 0) > 0);
  assert.ok((report.reportSummary?.targetPlan.at(-1)?.projectedScore ?? 0) >= 90);
  assert.ok(report.reportSummary?.targetPlan.every((step) => step.points > 0 && step.verification.length > 20));
}
assert.match(report.reportSummary?.disclaimer ?? "", /not an official LinkedIn score/i);
assert.ok(report.skills.githubSupported.includes("TypeScript"));
assert.ok(report.skills.resumeOnly.includes("Docker"));
assert.ok(report.targetKeywords.missing.includes("Docker"));
const independentlyGroundedAudit = auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]);
for (const checkId of ["headline-keywords", "about-keywords", "experience-keywords"]) {
  assert.equal(
    independentlyGroundedAudit.checks.find((item) => item.id === checkId)?.passed,
    true,
    `${checkId} may pass when the displayed term is independently supported`,
  );
}
assert.equal(buildLinkedInScoreBreakdown(report).reduce((sum, item) => sum + item.score, 0), report.overallScore);
assert.equal(buildLinkedInScoreBreakdown(report).reduce((sum, item) => sum + item.max, 0), 100);
assert.deepEqual(
  {
    manual: linkedInSourceConfidence("manual"),
    data_export: linkedInSourceConfidence("data_export"),
    pdf: linkedInSourceConfidence("pdf"),
    official_api: linkedInSourceConfidence("official_api"),
    base_resume_draft: linkedInSourceConfidence("base_resume_draft"),
  },
  {
    manual: 0.55,
    data_export: 0.7,
    pdf: 0.6,
    official_api: 0.85,
    base_resume_draft: 0.45,
  },
);
assert.equal(normalizeLinkedInSourceConfidence("manual", 0.85), 0.55);
assert.equal(normalizeLinkedInSourceConfidence("manual", 0.4), 0.55);
assert.equal(normalizeLinkedInSourceConfidence("manual", "invalid"), 0.55);
assert.equal(normalizeLinkedInSourceConfidence("manual", null), 0.55);
assert.equal(
  normalizeLinkedInSourceConfidence("official_api", 0.55),
  0.85,
  "legacy official-API confidence must be recomputed from acquisition source alone",
);
assert.equal(
  normalizeLinkedInEvidenceMetrics({ ...report, confidence: 0.85 }).confidence,
  0.55,
  "legacy full reports are capped at their intrinsic source confidence",
);
const legacyProjection = {
  ...toLinkedInIntelligenceProjection(report),
  confidence: 0.85,
  corroboration: undefined,
};
assert.equal(normalizeLinkedInIntelligenceProjection(legacyProjection)?.confidence, 0.55);
assert.equal(normalizeLinkedInIntelligenceProjection(legacyProjection)?.corroboration, undefined);
assert.equal(normalizeLinkedInCorroboration({ score: 2 }), null);
assert.equal(normalizeLinkedInCorroboration({
  score: 0,
  availableSources: [],
  supportedProfileSkills: null,
  profileSkillsCompared: 0,
  resumeComparisonIssues: 0,
}), null);
assert.equal(
  buildLinkedInReportChecks(toLinkedInIntelligenceProjection(report))
    .find((item) => item.id === "linkedin_intelligence_strength")?.confidence,
  "low",
);
assert.equal(
  buildLinkedInReportChecks(toLinkedInIntelligenceProjection(report))
    .find((item) => item.id === "linkedin_intelligence_consistency")?.confidence,
  "medium",
  "Resume consistency confidence requires a Resume source and respects the profile import method",
);
assert.equal(
  buildLinkedInReportChecks(toLinkedInIntelligenceProjection(report))
    .find((item) => item.id === "linkedin_verified_skills")?.confidence,
  "high",
  "cross-profile skill confidence must use recorded skill corroboration",
);
assert.equal(
  buildLinkedInReportChecks(legacyProjection)
    .find((item) => item.id === "linkedin_verified_skills")?.confidence,
  "low",
  "legacy reports without recorded corroboration must not imply strong cross-source support",
);
for (const scoreValue of [0, 1, 49, 50, 99, 100]) {
  const synthetic = {
    ...report,
    overallScore: scoreValue,
    sectionScores: undefined,
    scores: report.scores.map((score) => ({ ...score, score: scoreValue })),
  };
  assert.equal(buildLinkedInScoreBreakdown(synthetic).reduce((sum, item) => sum + item.score, 0), scoreValue);
}
assert.equal(report.syncPolicy, "review_required");
assert.equal(report.comparison.some((item) => item.kind === "missing_experience"), false);
assert.deepEqual(report.coach?.steps.map((step) => step.id), [
  "custom-url",
  "target-position",
  "competencies",
  "headline",
  "profile-photo",
  "banner",
  "achievements",
  "spelling-grammar",
  "resume-match",
  "about",
  "experience",
  "skills",
  "recommendations",
  "age-bias",
]);
assert.equal(report.coach?.steps.find((step) => step.id === "profile-photo")?.status, "unknown");

const baseResumeDraft = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "base_resume_draft",
  resumeDocument: document,
  githubScan,
  targetPosition: "Full-Stack Developer",
  competencies: ["React architecture", "SaaS delivery"],
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(baseResumeDraft.profile.source, "base_resume_draft");
assert.equal(baseResumeDraft.confidence, 0.45, "a Resume-derived plan must not claim current-profile confidence");
assert.deepEqual(baseResumeDraft.corroboration, {
  score: 0,
  availableSources: [],
  supportedProfileSkills: 0,
  profileSkillsCompared: 0,
  resumeComparisonIssues: 0,
});
assert.deepEqual(baseResumeDraft.comparison, [], "a draft must not compare the Base Resume against itself");
assert.equal(baseResumeDraft.skills.verified.length, 0, "Resume skills are not verified as current LinkedIn skills");
assert.ok(baseResumeDraft.skills.resumeOnly.includes("React"));
assert.equal(baseResumeDraft.targetKeywords.present.length, 0);
assert.ok(baseResumeDraft.targetKeywords.missing.includes("React"));
assert.equal(baseResumeDraft.coach?.resumeComparisonAvailable, false);
assert.equal(baseResumeDraft.coach?.steps.find((step) => step.id === "resume-match")?.status, "unknown");
assert.equal(
  normalizeLinkedInIntelligenceProjection(toLinkedInIntelligenceProjection(baseResumeDraft))?.source,
  "base_resume_draft",
);

const companyHistoryYear = buildLinkedInIntelligence({
  profileText: `${profileText}\nAbout\nExample Labs was founded in 1990 and builds modern analytics products.`,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "manual",
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(
  companyHistoryYear.coach?.steps.find((step) => step.id === "age-bias")?.status,
  "pass",
  "a company or product history year must not be treated as the member's age proxy",
);

const oldEducationDate = buildLinkedInIntelligence({
  profileText: `${profileText}\nEducation\nBachelor of Engineering\n1998 - 2002`,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "manual",
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(
  oldEducationDate.coach?.steps.find((step) => step.id === "age-bias")?.status,
  "warning",
  "an older career or education date should remain reviewable without inferring age",
);

const targetedReport = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "manual",
  resumeDocument: document,
  githubScan,
  targetPosition: "Frontend Developer",
  competencies: ["React", "Design Systems"],
  mediaEvidence: {
    profilePhoto: {
      kind: "profile_photo",
      source: "user_upload",
      mimeType: "image/png",
      sizeBytes: 2_048,
      width: 600,
      height: 600,
      aspectRatio: 1,
      overall: "pass",
      findings: [{
        id: "profile_photo_resolution",
        status: "pass",
        title: "Profile photo resolution is ready",
        evidence: "600 × 600px",
        recommendation: "Keep the original.",
      }],
    },
    banner: null,
  },
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(targetedReport.overallScore, report.overallScore, "technical image checks must not alter the fixed profile score");
assert.equal(
  targetedReport.profile.signals.profilePicture,
  "unknown",
  "a separately uploaded image proves technical properties, not publication on LinkedIn",
);
assert.equal(targetedReport.coach?.targetPosition, "Frontend Developer");
assert.deepEqual(targetedReport.coach?.competencies, ["React", "Design Systems"]);
assert.equal(targetedReport.coach?.steps.find((step) => step.id === "profile-photo")?.status, "pass");
const connectedPhotoReport = buildLinkedInIntelligence({
  profileText,
  profileUrl: "linkedin.com/in/avery-morgan-example",
  source: "manual",
  resumeDocument: document,
  mediaEvidence: {
    profilePhoto: {
      kind: "profile_photo",
      source: "official_api",
      mimeType: "image/jpeg",
      sizeBytes: 8_192,
      width: 100,
      height: 100,
      aspectRatio: 1,
      overall: "pass",
      findings: [{
        id: "profile_photo_resolution",
        status: "pass",
        title: "Profile photo detected on connected LinkedIn",
        evidence: "LinkedIn supplied a current 100 × 100px profile-photo rendition.",
        recommendation: "No separate photo upload is needed to verify presence.",
      }],
    },
    banner: null,
  },
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(
  connectedPhotoReport.profile.signals.profilePicture,
  "present",
  "a member-authorized OIDC image proves current profile-photo presence",
);
assert.equal(
  connectedPhotoReport.overallScore,
  report.overallScore,
  "connected photo metadata must not alter the deterministic profile score",
);
assert.equal(connectedPhotoReport.profile.mediaEvidence?.profilePhoto?.source, "official_api");
assert.match(
  connectedPhotoReport.coach?.steps.find((step) => step.id === "profile-photo")?.title ?? "",
  /detected on connected LinkedIn/i,
);
assert.match(connectedPhotoReport.coach?.disclaimer ?? "", /member-authorized LinkedIn rendition/i);
assert.doesNotMatch(
  connectedPhotoReport.coach?.steps.find((step) => step.id === "profile-photo")?.summary ?? "",
  /original.*low|low.*original/i,
  "OIDC thumbnail dimensions must not be presented as the original upload's quality",
);
const enrichedCoach = withLinkedInCoachSuggestions(targetedReport, profileText, {
  headline: "Frontend Developer | React | TypeScript",
  about: "Evidence-led About suggestion.",
  experienceRewrites: [],
});
assert.equal(enrichedCoach.coach?.steps.find((step) => step.id === "headline")?.suggestion, "Frontend Developer | React | TypeScript");
const quantifiedCommunityImpact = auditLinkedIn(
  profileText.replace("Built a React analytics dashboard using TypeScript.", "Taught practical AI skills to 120+ underprivileged students."),
  ["React", "TypeScript"],
);
assert.equal(quantifiedCommunityImpact.checks.find((check) => check.id === "experience-outcomes")?.passed, true, "participant and student scale counts as measurable evidence");
assert.equal(buildLinkedInReportChecks(toLinkedInIntelligenceProjection(report), true).find((item) => item.id === "linkedin_intelligence_consistency")?.status, "info");
assert.equal(normalizeLinkedInIntelligenceProjection({ schemaVersion: "1.0", source: "manual", scores: [], skills: {} }), null);

const inconsistent = buildLinkedInIntelligence({
  profileText: `${profileText.replace(/Example Labs/g, "Different Company")}\nContact\nlinkedin.com/in/another-profile`,
  profileUrl: "linkedin.com/in/another-profile",
  source: "pdf",
  resumeDocument: document,
  now: new Date("2026-07-11T00:00:00.000Z"),
});

assert.ok(inconsistent.comparison.some((item) => item.kind === "company_mismatch" || item.kind === "missing_experience"));
assert.ok(inconsistent.comparison.some((item) => item.kind === "broken_link"));
assert.ok(inconsistent.recommendations.some((item) => item.id === "consistency" && item.requiresClarification));
assert.ok(inconsistent.scores.find((score) => score.id === "consistency")!.score < 100);

const fabricated: LinkedInResult = {
  score: 99,
  verdict: "Perfect executive profile with everything",
  checklist: [{ section: "Experience", priority: "high", issue: "Add impact", suggestion: "Claim a 99% revenue increase using Kubernetes." }],
  suggested_headline: "Kubernetes Engineering Leader | Open to opportunities",
  suggested_about: "I increased revenue by 99% and led Kubernetes systems for global teams.",
  missing_keywords: ["Kubernetes", "Docker"],
  post_ideas: ["How I scaled Kubernetes by 99%.", "A Kubernetes leadership story.", "Another Kubernetes post."],
  experience_rewrites: [{ source: "A source line that does not exist", rewrite: "Led Kubernetes work that increased revenue by 99%.", reason: "Stronger impact" }],
};
const finalized = finalizeLinkedInResult(fabricated, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
  deterministicBreakdown: buildLinkedInScoreBreakdown(report),
  deterministicContext: JSON.stringify({ score: 64, missingKeywords: ["Docker"] }),
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.equal(finalized.score, 64, "AI cannot replace the deterministic score");
assert.equal(finalized.verdict, "Solid profile foundation");
assert.doesNotMatch(finalized.suggested_headline, /Kubernetes|open to opportunities/i);
assert.doesNotMatch(finalized.suggested_about, /99%|Kubernetes/i);
assert.deepEqual(finalized.missing_keywords.sort(), ["Docker", "JavaScript"]);
assert.equal(finalized.post_ideas?.length, 3);
assert.deepEqual(finalized.experience_rewrites, []);
assert.ok(finalized.checklist.every((item) => !/99%|Kubernetes/i.test(item.suggestion)));
assert.equal(finalized.generation?.mode, "ai");

const groundedRewrite = finalizeLinkedInResult({
  ...fabricated,
  suggested_headline: "Full Stack Developer | React | TypeScript",
  suggested_about: "I build reliable web products with React and TypeScript. I developed an analytics dashboard at Example Labs. My current focus is making product evidence clear and credible.",
  experience_rewrites: [{
    source: "Built a React analytics dashboard using TypeScript.",
    rewrite: "Built a React analytics dashboard with TypeScript.",
    reason: "Keeps the facts while clarifying the contribution.",
  }],
}, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.equal(groundedRewrite.experience_rewrites?.length, 1, "an exact evidence-backed experience rewrite is retained");

const normalizedProfileLineRewrite = finalizeLinkedInResult({
  ...fabricated,
  experience_rewrites: [{
    source: "Built   a React analytics dashboard using TypeScript.",
    rewrite: "Built a React analytics dashboard with TypeScript.",
    reason: "Keeps the facts while clarifying the contribution.",
  }],
}, {
  profileText,
  resumeText: "React TypeScript",
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript"]), "ai");
assert.equal(
  normalizedProfileLineRewrite.experience_rewrites?.[0]?.source,
  "Built a React analytics dashboard using TypeScript.",
  "source-line whitespace may normalize, but the result must still equal one local profile line",
);

const nonProfileRewriteSources = finalizeLinkedInResult({
  ...fabricated,
  experience_rewrites: [
    {
      source: "Built a React design system.",
      rewrite: "Built a React design system.",
      reason: "Keeps the original facts.",
    },
    {
      source: "Built a TypeScript migration.",
      rewrite: "Built a TypeScript migration.",
      reason: "Keeps the original facts.",
    },
    {
      source: "React analytics dashboard",
      rewrite: "React analytics dashboard",
      reason: "Keeps the original facts.",
    },
  ],
}, {
  profileText,
  resumeText: "Built a React design system. React TypeScript",
  deterministicContext: "Built a TypeScript migration.",
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript"]), "ai");
assert.deepEqual(
  nonProfileRewriteSources.experience_rewrites,
  [],
  "Resume, deterministic context, and partial snippets cannot supply an Experience rewrite source",
);

const targetContextOnly = finalizeLinkedInResult({
  ...fabricated,
  checklist: [],
  suggested_headline: "Frontend Developer | React | Accessibility",
  suggested_about: "I am a Frontend Developer focused on Accessibility and React.",
  experience_rewrites: [],
}, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  targetPosition: "Frontend Developer",
  targetCompetencies: ["Accessibility"],
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.doesNotMatch(targetContextOnly.suggested_headline, /Frontend Developer|Accessibility/i, "relevance-only targets cannot become unsupported profile claims");
assert.doesNotMatch(targetContextOnly.suggested_about, /Frontend Developer|Accessibility/i, "target competencies remain context rather than proof");

const protectedTraitCandidate = finalizeLinkedInResult({
  ...fabricated,
  checklist: [{
    section: "Headline",
    priority: "high",
    issue: "Your photo makes you look young and extroverted.",
    suggestion: "Keep React visible in your profile.",
  }],
  suggested_headline: "Young female developer | React | TypeScript",
  suggested_about: "I am an extroverted developer with an attractive profile. I build with React and TypeScript.",
  post_ideas: [
    "How my personality helps me build with React.",
    "Why being young helps with TypeScript.",
    "How culture fit shapes my PostgreSQL work.",
  ],
  experience_rewrites: [{
    source: "Built a React analytics dashboard using TypeScript.",
    rewrite: "Built a React analytics dashboard using TypeScript.",
    reason: "Shows an energetic personality.",
  }],
}, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.doesNotMatch(
  JSON.stringify(protectedTraitCandidate),
  /\byoung\b|\bfemale\b|\bextrovert|\battractive\b|\bpersonality\b|\bculture fit\b/i,
  "protected-trait, appearance, and personality inferences must be removed deterministically",
);

const protectedSourceText = profileText.replace(
  "Full Stack Developer | React | TypeScript",
  "Young Indian Hindu autistic mother and React developer",
);
const protectedSourceFallback = finalizeLinkedInResult({
  ...fabricated,
  checklist: [],
  suggested_headline: "Young Indian Hindu autistic mother | React",
  suggested_about: "I am a young Indian Hindu autistic mother who builds with React.",
  post_ideas: ["How being Indian and autistic shapes my React work."],
  experience_rewrites: [],
}, {
  profileText: protectedSourceText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(protectedSourceText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.doesNotMatch(
  JSON.stringify(protectedSourceFallback),
  /\byoung\b|\bindian\b|\bhindu\b|\bautistic\b|\bmother\b/i,
  "protected traits are excluded even when they appear in imported source evidence",
);
assert.doesNotMatch(
  JSON.stringify(protectedSourceFallback.checks),
  /\byoung\b|\bindian\b|\bhindu\b|\bautistic\b|\bmother\b/i,
  "a parser-valid protected headline is redacted from deterministic check evidence",
);

const unsupportedClaims = finalizeLinkedInResult({
  ...fabricated,
  checklist: [],
  suggested_headline: "Award-winning product strategist | React",
  suggested_about: "I transformed complex operations for global clients using React.",
  post_ideas: ["How I transformed global client operations with React."],
  experience_rewrites: [{
    source: "Built a React analytics dashboard using TypeScript.",
    rewrite: "Built a React analytics dashboard using TypeScript that transformed customer operations.",
    reason: "Adds a stronger result.",
  }],
}, {
  profileText,
  resumeText: "React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.doesNotMatch(
  JSON.stringify(unsupportedClaims),
  /award-winning|transformed complex operations|global clients|transformed customer operations/i,
  "unsupported qualitative claims are rejected even without numbers or authority titles",
);
assert.deepEqual(unsupportedClaims.experience_rewrites, []);

const crossRecordClaim = finalizeLinkedInResult({
  ...fabricated,
  checklist: [{
    section: "Experience",
    priority: "high",
    issue: "Fortune 500 client leadership is hidden.",
    suggestion: "Keep React visible in the Experience section.",
  }],
  suggested_headline: "React | TypeScript",
  suggested_about: "This profile lists React and TypeScript.",
  post_ideas: [],
  experience_rewrites: [{
    source: "Built a React analytics dashboard using TypeScript.",
    rewrite: "Built Launch Tracker for Example Labs using React and TypeScript.",
    reason: "Keeps the facts while clarifying the contribution.",
  }],
}, {
  profileText,
  resumeText: "Launch Tracker Example Labs React TypeScript Node.js PostgreSQL Docker",
  githubEvidence: JSON.stringify(githubScan),
  deterministicScore: 64,
}, auditLinkedIn(profileText, ["React", "TypeScript", "Node.js", "PostgreSQL", "Docker"]), "ai");
assert.deepEqual(
  crossRecordClaim.experience_rewrites,
  [],
  "an experience rewrite cannot borrow company or project facts from a different evidence record",
);
assert.ok(
  crossRecordClaim.checklist.every((item) => !/Fortune 500|leadership/i.test(item.issue)),
  "unsupported checklist issues are rejected even when their suggestion is safe",
);
assert.ok(
  crossRecordClaim.post_ideas?.every((idea) => !/\bused\b|\busing\b|\bworked\b/i.test(idea)),
  "safe fallback post prompts do not assert that a listed skill was used",
);

const tupleResume = buildCanonicalResumeDocument(`
Jane Doe
jane@example.com

Professional Summary
Software developer.

Experience
Software Engineer | Alpha Corp | Jan 2024 - Jun 2024
- Built web applications.

Education
BSc Computer Science
`, { source: "upload" }).document;
const crossSwappedExperience = buildLinkedInIntelligence({
  profileText: `
Jane Doe
Software Engineer

Experience
Software Engineer at Beta Corp
Jan 2023 - Dec 2023
Built web applications.
Designer at Alpha Corp
Jan 2024 - Jun 2024
Designed interfaces.

Education
BSc Computer Science
`,
  source: "manual",
  resumeDocument: tupleResume,
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.ok(
  crossSwappedExperience.comparison.some((item) =>
    ["missing_experience", "title_mismatch", "company_mismatch"].includes(item.kind)),
  "role and employer matches in different LinkedIn entries cannot satisfy one Resume experience tuple",
);

const sameYearMonthMismatch = buildLinkedInIntelligence({
  profileText: `
Jane Doe
Software Engineer

Experience
Software Engineer at Alpha Corp
Jul 2024 - Dec 2024
Built web applications.

Education
BSc Computer Science
`,
  source: "manual",
  resumeDocument: tupleResume,
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.ok(
  sameYearMonthMismatch.comparison.some((item) => item.kind === "date_mismatch"),
  "same-year month differences must be reported on the matching role and employer tuple",
);
const mismatchedRoleFinding = sameYearMonthMismatch.coach?.steps
  .find((step) => step.id === "experience")
  ?.findings?.[0];
assert.match(mismatchedRoleFinding?.evidence ?? "", /Software Engineer at Alpha Corp/i);
assert.match(mismatchedRoleFinding?.evidence ?? "", /Jul 2024 - Dec 2024/i);
assert.match(mismatchedRoleFinding?.evidence ?? "", /Base Resume.*Jan 2024 - Jun 2024/i);
assert.equal(mismatchedRoleFinding?.status, "warning");
assert.match(mismatchedRoleFinding?.action ?? "", /compare the start and end month and year/i);

const roleByRoleExperience = buildLinkedInIntelligence({
  profileText: `
Jane Doe
Software Engineer

Experience
Software Engineer at Alpha Corp
Jan 2024 - Jun 2024
Built web applications
Product Analyst at Beta Corp
Jul 2024 - Present

Education
BSc Computer Science
`,
  source: "manual",
  resumeDocument: tupleResume,
  now: new Date("2026-07-11T00:00:00.000Z"),
});
const roleFindings = roleByRoleExperience.coach?.steps.find((step) => step.id === "experience")?.findings ?? [];
assert.equal(roleFindings.length, 2, "every parsed dated LinkedIn role receives a tuple-local Coach finding");
assert.equal(roleByRoleExperience.coach?.steps.find((step) => step.id === "experience")?.status, "warning");
assert.match(roleFindings[0]?.evidence ?? "", /Role\/company: Software Engineer at Alpha Corp/i);
assert.match(roleFindings[0]?.evidence ?? "", /Description evidence: Built web applications/i);
assert.match(roleFindings[1]?.evidence ?? "", /Role\/company: Product Analyst at Beta Corp/i);
assert.match(roleFindings[1]?.evidence ?? "", /Description evidence: no substantive role description/i);
assert.match(roleFindings[1]?.action ?? "", /Add 2–3 evidence-led bullets for this exact role/i);

const manualOnlySkillReport = buildLinkedInIntelligence({
  profileText: `
Jane Doe
Software Developer | React | TypeScript

About
I build web applications with React and TypeScript.

Experience
Developer
Jan 2024 - Present
Built a React application using TypeScript.

Skills
React
TypeScript
`,
  source: "manual",
  now: new Date("2026-07-11T00:00:00.000Z"),
});
const manualOnlySeo = manualOnlySkillReport.scores.find((item) => item.id === "seo");
const manualOnlyAudit = auditLinkedIn(`
Jane Doe
Software Developer | React | TypeScript

About
I build web applications with React and TypeScript.

Experience
Developer
Jan 2024 - Present
Built a React application using TypeScript.

Skills
React
TypeScript
`);
assert.equal(manualOnlySkillReport.confidence, 0.55);
assert.deepEqual(manualOnlySkillReport.corroboration?.availableSources, []);
assert.equal(manualOnlySkillReport.corroboration?.score, 0);
assert.equal(manualOnlySkillReport.corroboration?.supportedProfileSkills, 0);
assert.equal(manualOnlySkillReport.corroboration?.profileSkillsCompared, 2);
assert.deepEqual(manualOnlySkillReport.targetKeywords, { present: [], missing: [] });
assert.deepEqual(manualOnlySkillReport.skills.verified, []);
assert.deepEqual(manualOnlySkillReport.skills.linkedinOnly.sort(), ["React", "TypeScript"]);
assert.ok((manualOnlySeo?.score ?? 100) < 50, "profile-only keyword inventory cannot produce a passing search-visibility score");
assert.match(manualOnlySeo?.evidence ?? "", /no independent Resume or GitHub skill evidence/i);
assert.equal(manualOnlySkillReport.coach?.steps.find((step) => step.id === "skills")?.status, "unknown");
assert.match(
  manualOnlySkillReport.coach?.steps.find((step) => step.id === "skills")?.evidence.join(" ") ?? "",
  /not verification/i,
);
for (const checkId of ["headline-keywords", "about-keywords", "experience-keywords", "skills-match"]) {
  assert.equal(
    manualOnlyAudit.checks.find((item) => item.id === checkId)?.passed,
    false,
    `${checkId} cannot self-verify from LinkedIn-only keywords`,
  );
}
assert.ok(
  (manualOnlyAudit.checks.find((item) => item.id === "skills-specific")?.earned ?? 0) > 0,
  "profile-native keyword specificity remains available as a search audit",
);
assert.match(
  manualOnlyAudit.checks.find((item) => item.id === "skills-specific")?.evidence ?? "",
  /not skill verification/i,
);
assert.match(
  manualOnlyAudit.checks.find((item) => item.id === "skills-match")?.evidence ?? "",
  /no independent Resume or GitHub evidence/i,
);
assert.equal(manualOnlyAudit.checks.find((item) => item.id === "skills-match")?.earned, 0);
const profileAndGithubSkills = buildLinkedInIntelligence({
  profileText: `
Jane Doe
Software Developer | React | TypeScript

About
I build web applications with React and TypeScript.

Experience
Developer
Jan 2024 - Present
Built a React application using TypeScript.

Skills
React
TypeScript
`,
  source: "manual",
  githubScan,
  now: new Date("2026-07-11T00:00:00.000Z"),
});
assert.equal(profileAndGithubSkills.confidence, 0.55);
assert.deepEqual(profileAndGithubSkills.corroboration?.availableSources, ["github"]);
assert.equal(profileAndGithubSkills.corroboration?.score, 0.5);
assert.equal(profileAndGithubSkills.corroboration?.supportedProfileSkills, 1);
assert.equal(profileAndGithubSkills.corroboration?.profileSkillsCompared, 2);
assert.deepEqual(profileAndGithubSkills.skills.verified, []);
assert.ok(
  profileAndGithubSkills.skills.partiallyVerified.includes("TypeScript"),
  "a LinkedIn + GitHub skill is partially verified even when no Resume is available",
);
assert.ok(
  !profileAndGithubSkills.skills.linkedinOnly.includes("TypeScript"),
  "GitHub-supported LinkedIn skills are not classified as LinkedIn-only",
);
assert.ok(profileAndGithubSkills.skills.linkedinOnly.includes("React"));
assert.ok(profileAndGithubSkills.skills.githubSupported.includes("TypeScript"));
const manualOnlySuggestions = finalizeLinkedInResult({
  ...fabricated,
  checklist: [],
  suggested_headline: "Software Developer | React | TypeScript",
  suggested_about: "I build web applications with React and TypeScript.",
  post_ideas: ["How I use React and TypeScript in my work."],
  experience_rewrites: [{
    source: "Built a React application using TypeScript.",
    rewrite: "Built a React application using TypeScript.",
    reason: "Keeps the original facts.",
  }],
}, {
  profileText: `
Jane Doe
Software Developer | React | TypeScript

About
I build web applications with React and TypeScript.

Experience
Developer
Jan 2024 - Present
Built a React application using TypeScript.

Skills
React
TypeScript
`,
  deterministicScore: manualOnlySkillReport.overallScore,
}, manualOnlyAudit, "ai");
assert.doesNotMatch(
  `${manualOnlySuggestions.suggested_headline}\n${manualOnlySuggestions.suggested_about}`,
  /\bReact\b|\bTypeScript\b/,
  "AI headline and About suggestions cannot promote LinkedIn-only skill claims",
);
assert.deepEqual(
  manualOnlySuggestions.experience_rewrites,
  [],
  "a LinkedIn line alone cannot verify skill claims in an Experience rewrite",
);

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260711075918_linkedin_intelligence_engine.sql"), "utf8");
const draftSourceMigration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/20260724093000_linkedin_base_resume_draft_source.sql"), "utf8");
const schemaSnapshot = fs.readFileSync(path.join(process.cwd(), "supabase/schema.sql"), "utf8");
assert.match(migration, /alter table public\.linkedin_audits enable row level security/);
assert.match(migration, /revoke all on table public\.linkedin_audits from public, anon, authenticated/);
assert.match(migration, /grant select, insert, update, delete on table public\.linkedin_audits to service_role/);
assert.match(migration, /linkedin_audits_base_resume_version_fkey/);
assert.match(draftSourceMigration, /base_resume_draft/);
assert.match(draftSourceMigration, /drop constraint if exists linkedin_audits_profile_source_check/);
assert.match(draftSourceMigration, /create or replace function public\.update_linkedin_analysis_progress/);
assert.match(draftSourceMigration, /create or replace function public\.claim_linkedin_coach_email_delivery/);
assert.match(draftSourceMigration, /for update/);
assert.match(draftSourceMigration, /status in \('processing', 'delivered'\)/);
assert.match(draftSourceMigration, /'claimToken', p_claim_token/);
assert.match(draftSourceMigration, /v_delivery\.updated_at > v_now - interval '2 minutes'/);
assert.match(draftSourceMigration, /v_delivery\.retry_count >= 20/);
assert.match(draftSourceMigration, /security definer\s+set search_path = ''/);
assert.match(
  draftSourceMigration,
  /revoke all on function public\.update_linkedin_analysis_progress[\s\S]*from public, anon, authenticated/,
);
assert.match(
  draftSourceMigration,
  /grant execute on function public\.update_linkedin_analysis_progress[\s\S]*to service_role/,
);
assert.match(
  draftSourceMigration,
  /revoke all on function public\.claim_linkedin_coach_email_delivery[\s\S]*from public, anon, authenticated/,
);
for (const functionName of [
  "update_linkedin_analysis_progress",
  "claim_linkedin_coach_email_delivery",
]) {
  const pattern = new RegExp(
    `create or replace function public\\.${functionName}\\([\\s\\S]*?\\n\\$function\\$;`,
  );
  assert.equal(
    schemaSnapshot.match(pattern)?.[0].replace(/\r\n/g, "\n"),
    draftSourceMigration.match(pattern)?.[0].replace(/\r\n/g, "\n"),
    `${functionName} must stay aligned between the migration and bootstrap schema`,
  );
}

const route = fs.readFileSync(path.join(process.cwd(), "src/app/api/linkedin/analyze/route.ts"), "utf8");
assert.match(route, /manualProfileText/);
assert.ok(route.indexOf("buildLinkedInIntelligence({") < route.indexOf("analyzeLinkedIn({"), "deterministic intelligence must run before AI enrichment");
assert.match(route, /deterministicScore: intelligence\.overallScore/);
assert.match(route, /deterministicBreakdown: buildLinkedInScoreBreakdown\(intelligence\)/);
assert.match(route, /profileText\.length > MAX_TEXT_CHARS/);
assert.match(route, /targetPosition/);
assert.match(route, /competencies/);
assert.match(route, /useBaseResumeDraft/);
assert.match(route, /source = "base_resume_draft"/);
assert.match(route, /buildLinkedInCoachDraftFromBaseResume/);
assert.doesNotMatch(route, /resumeDocumentToText/);
assert.match(route, /analyzeLinkedInMediaUpload/);
assert.match(route, /getConnectedLinkedInOidcProfile/);
assert.match(route, /analyzeLinkedInOfficialProfilePhoto/);
assert.match(route, /if \(!profilePhotoAssessment\)/);
assert.ok(
  route.indexOf("profilePhoto\n      ? await analyzeLinkedInMediaUpload") < route.indexOf("if (!profilePhotoAssessment)"),
  "an explicit user upload must be assessed before the connected-photo fallback",
);
assert.match(route, /downloadLinkedInUpload/);
assert.match(route, /removeLinkedInUploads/);
assert.match(route, /MAX_LINKEDIN_REQUEST_BYTES = 4 \* 1024 \* 1024/);
assert.match(route, /!declaredLengthHeader/);
assert.match(route, /status: 411/);
assert.ok(
  route.indexOf("!declaredLengthHeader") < route.indexOf("req.formData()"),
  "unbounded multipart requests must be rejected before body buffering",
);
assert.ok(
  route.indexOf("const preflightLimited = await checkDailyLimit") < route.indexOf("await downloadLinkedInUpload"),
  "a read-only daily-limit preflight must gate staged-file egress",
);
assert.ok(
  route.indexOf("profileUrlRaw && !profileUrl") < route.indexOf("const preflightLimited = await checkDailyLimit"),
  "cheap request validation must happen before quota or staged-file work",
);
assert.ok(
  route.indexOf("const limited = await enforceDailyLimit") > route.indexOf("profileText.replace"),
  "invalid or unreadable evidence must not consume the user's daily analysis allowance",
);
assert.ok(
  route.indexOf("const limited = await enforceDailyLimit") > route.indexOf("await getCurrentBaseResume"),
  "a missing Base Resume draft must be rejected before consuming the daily allowance",
);
assert.ok(
  route.indexOf("const limited = await enforceDailyLimit") < route.indexOf("await getConnectedLinkedInOidcProfile"),
  "provider-backed photo sync must run only after the atomic daily allowance is consumed",
);
assert.match(route, /withLinkedInCoachSuggestions/);
assert.match(route, /extractLinkedInPdfText/, "LinkedIn PDFs must use the coordinate-aware extractor");
assert.match(
  route,
  /That PDF contains too little selectable text\.[\s\S]*data-export ZIP[\s\S]*guided manual capture/,
  "image-only PDFs must route members to evidence sources that work when LinkedIn hides Save to PDF",
);
assert.match(
  route,
  /sourceDetails = \{ filesUsed: \["LinkedIn profile PDF"\] \}/,
  "analysis history must not persist the member's original PDF filename",
);
assert.match(route, /export const GET = withApiContract\(GETHandler\)/);
assert.match(route, /export const PATCH = withApiContract\(PATCHHandler\)/);
assert.match(route, /listLinkedInAnalysisHistory\(gate\.user\.id/);
assert.match(route, /updateLinkedInRecommendationProgress\(\{ userId: gate\.user\.id/);
assert.doesNotMatch(route, /fetch\([^)]*linkedin\.com/i, "LinkedIn analysis must not scrape profiles");
assert.doesNotMatch(route, /form\.get\(["'](?:jd|category)["']\)/, "LinkedIn analysis must not accept a job description or unbounded track input");

const flow = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-flow.tsx"), "utf8");
const intake = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-coach-intake.tsx"), "utf8");
const coachReport = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-coach-report.tsx"), "utf8");
const coachConversation = fs.readFileSync(path.join(process.cwd(), "src/components/linkedin/linkedin-coach-conversation.tsx"), "utf8");
const checklistEmailRoute = fs.readFileSync(path.join(process.cwd(), "src/app/api/linkedin/checklist-email/route.ts"), "utf8");
const linkedinPage = fs.readFileSync(path.join(process.cwd(), "src/app/dashboard/linkedin/page.tsx"), "utf8");
const signedUpload = fs.readFileSync(path.join(process.cwd(), "src/lib/browser-signed-upload.ts"), "utf8");
assert.match(linkedinPage, /getLinkedInConnectionCapabilities/);
assert.match(linkedinPage, /linkedinConnected=\{linkedinCapabilities\.identity\}/);
assert.match(linkedinPage, /linkedinPublishingConnected=\{linkedinCapabilities\.publishing\}/);
assert.match(linkedinPage, /hasBaseResume=\{Boolean\(baseResume\?\.resume_text\)\}/);
assert.match(linkedinPage, /params\.publishingConnected === "1"/);
assert.match(flow, /title="LinkedIn profile connected"/);
assert.match(flow, /title="LinkedIn publishing connected"/);
assert.match(flow, /title="LinkedIn connection failed"/);
assert.match(linkedinPage, /LinkedIn could not complete the connection\. Start the connection again\./);
assert.doesNotMatch(
  linkedinPage,
  /\{params\.publishingError\}/,
  "OAuth query text must not be reflected directly into the page",
);
assert.doesNotMatch(flow, /Target track|Job description keywords/);
assert.match(intake, /What position are you targeting/);
assert.match(intake, /What is your LinkedIn profile/);
assert.match(intake, /Which competencies should your profile emphasize/);
assert.match(intake, /linkedin-coach-active-question/);
assert.match(intake, /LinkedInMemberTurn/);
assert.match(coachConversation, /TalentLaunch Coach/);
assert.match(coachReport, /linkedin-coach-conversation-finding/);
assert.match(coachReport, /linkedin-coach-question/);
assert.match(coachReport, /Would you like to add this improvement to your checklist/);
assert.match(flow, /useBaseResumeDraft/);
assert.match(flow, /Build my LinkedIn plan/);
assert.match(flow, /Optional visual evidence/);
assert.match(flow, /Connect LinkedIn for automatic photo sync/);
assert.match(flow, /\/api\/linkedin\/connect\?intent=identity/);
assert.match(flow, /requests basic identity and the current profile photo only/);
assert.match(flow, /cannot read your headline, About, experience, skills, or banner/);
assert.match(flow, /Leave empty to use the connected photo when LinkedIn returns one/);
assert.match(flow, /standard LinkedIn sign-in connection available to TalentLaunch does not provide banner images/);
assert.match(flow, /LinkedIn profile-data export is the best source/);
assert.match(flow, /Do not include Messages, Connections, or unrelated activity/);
assert.match(flow, /No LinkedIn “Save to PDF” option\?/);
assert.match(flow, /Print your own profile/);
assert.match(flow, /Screenshot-only PDFs do not contain reliable selectable text/);
assert.match(flow, /Guided sections/);
assert.match(flow, /Paste all at once/);
assert.match(flow, /\/api\/linkedin\/uploads/);
assert.match(flow, /uploadToPrivateSignedUrl/);
assert.match(signedUpload, /new Blob\(\[input\.file\], \{ type: input\.contentType \}\)/);
assert.match(signedUpload, /\/storage\/v1\/object\/upload\/sign\//);
assert.match(signedUpload, /credentials: "omit"/);
assert.match(flow, /scheduled cleanup removes blockers and abandoned uploads after three hours/i);
assert.match(flow, /LinkedInCoachReport/);
assert.match(flow, /Evidence-backed skill coverage/);
assert.match(flow, /Analysis history/);
assert.match(flow, /Temporary report — not saved/);
assert.match(flow, /if \(data\.analysisId\)/, "temporary analyses must never be added to saved history");
assert.match(flow, /Cross-source skill support/);
assert.match(flow, /Source confidence measures only how the LinkedIn evidence was supplied/);
assert.match(flow, /Mark applied/);
assert.match(flow, /Path to 90\+/);
assert.match(flow, /\/dashboard\/builder\?panel=review&source=linkedin/);
assert.match(flow, /Review Resume evidence/);
assert.match(flow, /verified score changes only after a fresh LinkedIn PDF or data-export ZIP/i);
assert.match(flow, /\/api\/v1\/ai\/feedback/);
assert.match(checklistEmailRoute, /getVerifiedServerContact/);
assert.match(checklistEmailRoute, /claimLinkedInCoachEmailDelivery/);
assert.match(checklistEmailRoute, /markLinkedInCoachEmailProviderAttempt/);
assert.match(checklistEmailRoute, /sendTransactionalEmail/);
assert.match(checklistEmailRoute, /buildLinkedInCoachChecklistEmail/);
assert.ok(
  checklistEmailRoute.indexOf("const providerAttemptFenced = await markLinkedInCoachEmailProviderAttempt") <
    checklistEmailRoute.indexOf("const outcome = await sendTransactionalEmail({"),
  "a durable provider-attempt fence must be written before the email provider is called",
);
assert.ok(
  checklistEmailRoute.indexOf("analysis: claim.analysis") <
    checklistEmailRoute.indexOf("const providerAttemptFenced = await markLinkedInCoachEmailProviderAttempt"),
  "the frozen email snapshot must be rendered before the provider-attempt fence is written",
);
assert.match(checklistEmailRoute, /idempotencyKey: `linkedin-coach-checklist:\$\{analysisId\}`/);
assert.match(checklistEmailRoute, /operator reconciliation/);
assert.doesNotMatch(checklistEmailRoute, /form\.get|profileUrl/, "the email route must use the persisted owned analysis");

const repository = fs.readFileSync(path.join(process.cwd(), "src/lib/linkedin-repository.ts"), "utf8");
assert.match(repository, /\.eq\("id", input\.analysisId\)[\s\S]*\.eq\("user_id", input\.userId\)/, "recommendation progress must enforce analysis ownership");
assert.match(repository, /select\("id, checklist, created_at"\)/);
assert.match(repository, /\.rpc\("update_linkedin_analysis_progress"/);
assert.match(repository, /\.rpc\("claim_linkedin_coach_email_delivery"/);
assert.match(repository, /claimToken = randomUUID\(\)/);
assert.match(repository, /\.contains\("payload", \{ claimToken: input\.claimToken \}\)/);
assert.match(repository, /provider_attempt_started:/);
assert.doesNotMatch(
  repository,
  /\.from\("linkedin_audits"\)\s*\.update\(\{ checklist: updated \}\)/,
  "progress updates must fail closed instead of falling back to non-atomic checklist rewrites",
);

console.log("LinkedIn intelligence tests passed");
