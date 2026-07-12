import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildOnboardingResumeMarkdown,
  EMPTY_RESUME_ONBOARDING,
  missingOnboardingSections,
  onboardingAnswerIsValid,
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

const workspace = fs.readFileSync(path.join(process.cwd(), "src/components/resume/builder-workspace.tsx"), "utf8");
assert.match(workspace, /TALENT LAUNCH PREVIEW/);
assert.match(workspace, /if \(!canExport\) event\.preventDefault\(\)/);
assert.match(workspace, /disabled=\{busy \|\| !canExport\}/);
assert.match(workspace, /Builder workspace views/);
assert.match(workspace, /Unsaved changes/);
assert.match(workspace, /warnBeforeUnsavedExit/);
assert.match(workspace, /aspect-\[0\.77\]/);
assert.match(workspace, /data-save-state=\{state\}/);

const editor = fs.readFileSync(path.join(process.cwd(), "src/components/resume/document-editor.tsx"), "utf8");
assert.match(editor, /font === "verdanaSerif"\) return "Georgia/);
assert.match(editor, /return "'Droid Sans', Arial, Helvetica, sans-serif"/);

const pdf = fs.readFileSync(path.join(process.cwd(), "src/lib/resume-pdf.tsx"), "utf8");
assert.match(pdf, /if \(font === "verdanaSerif"\)/);
assert.doesNotMatch(pdf, /font === "droid" \|\| font === "verdanaSerif"/);

console.log("resume builder onboarding tests passed");
