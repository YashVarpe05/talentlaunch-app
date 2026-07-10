import assert from "node:assert/strict";
import { RESUME_TEMPLATES, getResumeTemplate, normalizeBuilderSettings } from "../src/lib/resume-templates";
import { applyResumeVariantPatch, buildPresentationPatch, buildResumeVariantPatch, compareResumeVariant } from "../src/lib/resume-variants";

const base = `# Yash Varpe

yash@example.com

## Summary

Full stack developer.

## Skills

React, Node.js

## Projects

- Built an application.
`;

const tailored = `# Yash Varpe

yash@example.com | github.com/yash

## Summary

Full stack developer focused on reliable APIs.

## Projects

- Built an application with tested REST APIs.

## Skills

React, Node.js, SQL
`;

const patch = buildResumeVariantPatch(base, tailored);
assert.ok(patch.header, "changed header is sparse");
assert.ok(patch.sections?.["summary:1"]);
assert.ok(patch.sectionOrder, "reordering is represented separately");
assert.equal(applyResumeVariantPatch(base, patch), tailored);
const comparison = compareResumeVariant(base, patch);
assert.equal(comparison.changedHeader, true);
assert.deepEqual(comparison.changedSections.sort(), ["Projects", "Skills", "Summary"]);
assert.equal(comparison.reordered, true);
assert.equal(JSON.stringify(patch).includes("Full stack developer.\n\n## Skills"), false, "patch does not store the full base document");

assert.equal(RESUME_TEMPLATES.length, 10, "all supported builder themes are registered");
assert.deepEqual(
  new Set(RESUME_TEMPLATES.map((template) => template.label)),
  new Set(["Professional", "Modern", "Minimal", "Executive Polished", "Startup", "Classic", "Engineering", "Student", "Academic", "Designer"]),
);
const engineering = normalizeBuilderSettings({ templateId: "engineering", accentColor: "#123456" });
assert.equal(engineering.templateId, "engineering");
assert.equal(engineering.accentColor, "#123456");
assert.equal(getResumeTemplate("unknown").templateId, "ats-clean");
const presentationPatch = buildPresentationPatch(engineering, normalizeBuilderSettings({ templateId: "ats-clean" }));
assert.equal(presentationPatch.templateId, "engineering");
assert.equal(JSON.stringify(presentationPatch).includes("Full stack developer"), false, "presentation patch contains no resume content");

console.log("resume variant tests passed");
