import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildOnboardingResumeMarkdown,
  detectedResumeFieldCount,
  EMPTY_RESUME_ONBOARDING,
  mergeDetectedResumeAnswers,
  missingOnboardingSections,
  onboardingAnswerIsValid,
  type ResumeBuilderSourceContext,
} from "../src/lib/resume-builder-onboarding";

const answers = {
  ...EMPTY_RESUME_ONBOARDING,
  fullName: "Yash Varpe",
  email: "yash@example.com",
  phone: "+91 98765 43210",
  location: "Pune, India",
  linkedin: "https://linkedin.com/in/yash",
  github: "https://github.com/yash",
  targetRole: "Software Engineer",
  skills: "TypeScript, React, Node.js",
  projects: "Resume Intelligence Platform\n- Built a versioned ATS analysis workflow.",
  education: "B.Tech in Computer Science | 2026",
};

const markdown = buildOnboardingResumeMarkdown(answers);
assert.match(markdown, /^# Yash Varpe/m);
assert.match(markdown, /^Software Engineer$/m);
assert.match(markdown, /## Skills/);
assert.match(markdown, /## Projects/);
assert.doesNotMatch(markdown, /## Experience/);
assert.doesNotMatch(markdown, /IIT|Patna|roll number|institute/i);
assert.deepEqual(missingOnboardingSections(answers), ["Professional Summary", "Experience"]);
assert.equal(onboardingAnswerIsValid("email", "yash@example.com"), true);
assert.equal(onboardingAnswerIsValid("email", "not-an-email"), false);
assert.equal(onboardingAnswerIsValid("linkedin", "https://linkedin.com/in/yash"), true);
assert.equal(onboardingAnswerIsValid("linkedin", "https://example.com/yash"), false);
assert.equal(onboardingAnswerIsValid("github", "github.com/yash"), true);
assert.equal(onboardingAnswerIsValid("portfolio", "javascript:alert(1)"), false);

const detected: ResumeBuilderSourceContext = {
  generatedAt: "2026-07-12T00:00:00.000Z",
  detectedAnswers: {
    ...EMPTY_RESUME_ONBOARDING,
    fullName: "Detected Name",
    email: "detected@example.com",
    github: "github.com/detected",
    targetRole: "Backend Engineer",
    skills: "TypeScript, PostgreSQL",
  },
  sources: [],
  recommendations: [],
  coverage: 38,
};
const merged = mergeDetectedResumeAnswers({ ...EMPTY_RESUME_ONBOARDING, fullName: "Confirmed Name", targetRole: "Frontend Engineer" }, detected.detectedAnswers);
assert.equal(merged.fullName, "Confirmed Name", "confirmed answers must not be overwritten by detected data");
assert.equal(merged.targetRole, "Frontend Engineer", "user-selected role must remain authoritative");
assert.equal(merged.github, "github.com/detected", "missing fields should be filled from detected evidence");
assert.equal(detectedResumeFieldCount(detected.detectedAnswers), 5);

const workspace = fs.readFileSync(path.join(process.cwd(), "src/components/resume/builder-workspace.tsx"), "utf8");
const templateGallery = fs.readFileSync(path.join(process.cwd(), "src/components/resume/resume-template-gallery.tsx"), "utf8");
assert.match(workspace, /TALENT LAUNCH PREVIEW/);
assert.match(workspace, /if \(!canExport\) event\.preventDefault\(\)/);
assert.match(workspace, /disabled=\{busy \|\| !canExport\}/);
assert.match(workspace, /Builder workspace views/);
assert.match(workspace, /Unsaved changes/);
assert.match(workspace, /warnBeforeUnsavedExit/);
assert.match(templateGallery, /resume-template-thumbnail/);
assert.match(workspace, /ResumeTemplatePreview/);
assert.match(workspace, /data-save-state=\{state\}/);
assert.match(workspace, /PageFitStatus/);
assert.match(workspace, /fontSize=\{settings\.fontSize\}/);
assert.match(workspace, /contactAlignment=\{settings\.contactAlignment\}/);
assert.match(workspace, /Custom accent color/);
assert.match(workspace, /BuilderReviewPanel/);
assert.match(workspace, /ResumeImprovementStudio/);
assert.match(workspace, /applyResumeImprovementSuggestion/);
assert.match(workspace, /The score is optimization guidance|This score is optimization guidance/);
assert.match(workspace, /evidenceTarget\?\.quote/);
assert.match(workspace, /signal: controller\.signal/);

const onboarding = fs.readFileSync(path.join(process.cwd(), "src/components/resume/builder-onboarding.tsx"), "utf8");
assert.match(onboarding, /Nothing is applied until you approve it/);
assert.match(onboarding, /LinkedIn profiles are never scraped/);
assert.match(onboarding, /Review detected details/);

const sources = fs.readFileSync(path.join(process.cwd(), "src/lib/resume-builder-sources.ts"), "utf8");
assert.match(sources, /getLatestLinkedInAnalysis/);
assert.match(sources, /scanGithubPublicProfile/);
assert.doesNotMatch(sources, /fetch\([^)]*linkedin/i);

const sourceRoute = fs.readFileSync(path.join(process.cwd(), "src/app/api/v1/resume-builder/sources/route.ts"), "utf8");
assert.match(sourceRoute, /withApiContract/);
assert.match(sourceRoute, /getAuthUserId/);
assert.match(sourceRoute, /enforceFixedWindowLimit/);

const editor = fs.readFileSync(path.join(process.cwd(), "src/components/resume/document-editor.tsx"), "utf8");
assert.match(editor, /font === "verdanaSerif"\) return "Georgia/);
assert.match(editor, /return "'Droid Sans', Arial, Helvetica, sans-serif"/);
assert.match(editor, /pageWidth = 794/);
assert.match(editor, /min-h-\[1123px\] w-\[794px\]/);
assert.match(editor, /transformOrigin: "top left"/);
assert.match(editor, /setTextSelection\(match\)\.scrollIntoView/);
assert.match(editor, /targetRole: targetRole \|\| null/);

const builderRoute = fs.readFileSync(path.join(process.cwd(), "src/app/api/v1/resume-builder/route.ts"), "utf8");
assert.match(builderRoute, /export const POST = withApiContract\(POSTHandler\)/);
assert.match(builderRoute, /parseResumeTextDocument/);
assert.match(builderRoute, /analyzeResumeBuilderDocument/);
assert.match(builderRoute, /resume_builder_analysis/);
assert.match(builderRoute, /recommendations: intelligence\.recommendations/);

const pdf = fs.readFileSync(path.join(process.cwd(), "src/lib/resume-pdf.tsx"), "utf8");
assert.match(pdf, /font === "verdanaSerif"[\s\S]*Times-Roman/);
assert.doesNotMatch(pdf, /font === "droid" \|\| font === "verdanaSerif"/);

console.log("resume builder onboarding tests passed");
