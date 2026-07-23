import assert from "node:assert/strict";
import {
  isAtsSafe,
  isAtsStandardHeading,
  normalizeHeadingToAtsStandard,
  suggestStandardHeading,
  validateAtsFormat,
} from "../src/lib/ats-format";

const safeBase = { headings: ["Experience", "Education", "Skills"], contactInBody: true };

// ── heading dictionary ──
assert.equal(normalizeHeadingToAtsStandard("Work Experience"), "Experience");
assert.equal(normalizeHeadingToAtsStandard("PROFESSIONAL EXPERIENCE"), "Experience");
assert.equal(normalizeHeadingToAtsStandard("Technical Skills"), "Skills");
assert.equal(normalizeHeadingToAtsStandard("Academic Projects"), "Projects");
assert.equal(normalizeHeadingToAtsStandard("Profile"), "Summary");
assert.equal(normalizeHeadingToAtsStandard("My Journey"), null, "creative headings are not parser-safe");
assert.ok(isAtsStandardHeading("education"));
assert.ok(!isAtsStandardHeading("What I Bring"));

// Punctuation and spacing should not break recognition.
assert.equal(normalizeHeadingToAtsStandard("  Work   Experience:  "), "Experience");
assert.equal(normalizeHeadingToAtsStandard("Licenses & Certifications"), "Certifications");

// ── suggestions name a concrete replacement ──
assert.equal(suggestStandardHeading("Relevant Work"), "Experience");
assert.equal(suggestStandardHeading("Side Projects"), "Projects");
assert.equal(suggestStandardHeading("qqqq"), null);

// ── clean document produces no violations ──
assert.deepEqual(validateAtsFormat(safeBase), []);
assert.ok(isAtsSafe(safeBase));

// ── non-standard heading is flagged with a named fix ──
const heading = validateAtsFormat({ ...safeBase, headings: ["My Journey"] });
assert.equal(heading.length, 1);
assert.equal(heading[0].code, "NONSTANDARD_HEADING");
assert.equal(heading[0].severity, "warning");
assert.match(heading[0].message, /not a heading applicant tracking systems recognise/);
// A warning alone must not mark the resume unsafe.
assert.ok(isAtsSafe({ ...safeBase, headings: ["My Journey"] }));

// ── contact in the page header is critical ──
const contact = validateAtsFormat({ ...safeBase, contactInBody: false });
assert.equal(contact.length, 1);
assert.equal(contact[0].code, "CONTACT_IN_HEADER");
assert.equal(contact[0].severity, "critical");
assert.ok(!isAtsSafe({ ...safeBase, contactInBody: false }));

// ── text trapped in an image is critical ──
const image = validateAtsFormat({ ...safeBase, hasImageTrappedText: true });
assert.equal(image[0].code, "IMAGE_TRAPPED_TEXT");
assert.ok(!isAtsSafe({ ...safeBase, hasImageTrappedText: true }));

// ── multi-column needs a verified reading order ──
assert.equal(validateAtsFormat({ ...safeBase, columns: 2 })[0].code, "AMBIGUOUS_COLUMN_ORDER");
assert.deepEqual(validateAtsFormat({ ...safeBase, columns: 2, readingOrderVerified: true }), []);
assert.deepEqual(validateAtsFormat({ ...safeBase, columns: 1 }), []);

// ── every violation carries an actionable fix ──
for (const violation of validateAtsFormat({ headings: ["My Journey"], contactInBody: false, hasImageTrappedText: true, columns: 2 })) {
  assert.ok(violation.fix.length > 10, `${violation.code} needs an actionable fix`);
}

console.log("ATS format tests passed");
