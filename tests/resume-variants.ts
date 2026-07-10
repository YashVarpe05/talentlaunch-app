import assert from "node:assert/strict";
import { applyResumeVariantPatch, buildResumeVariantPatch, compareResumeVariant } from "../src/lib/resume-variants";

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

console.log("resume variant tests passed");
