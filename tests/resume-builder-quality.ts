import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  atsSafeBuilderSettings,
  buildResumeDocumentQualityMarkers,
  estimateScorePath,
  evaluateAtsFormat,
  nextResumeQualityBlockId,
  orderResumeSectionsForAts,
} from "../src/lib/resume-builder-quality";
import type { ResumeIntelligenceReport } from "../src/lib/resume-intelligence-types";
import {
  RESUME_TEMPLATES,
  getResumePrintLayout,
  normalizeBuilderSettings,
  resumePointsToCssPixels,
} from "../src/lib/resume-templates";
import { buildResumeTemplateModel } from "../src/lib/resume-template-model";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";

const unordered = `# Yash Varpe

yash@example.com | +91 9876543210

## Education

B.Tech Computer Science | Example University | 2021 - 2025

## Additional Information

Open source contributor.

## Projects

**TalentLaunch** | TypeScript
- Built a Resume Intelligence workflow.

## Skills

TypeScript, React, PostgreSQL

## Professional Summary

Software engineer building reliable products.
`;

const ordered = orderResumeSectionsForAts(unordered);
assert.ok(ordered.indexOf("## Professional Summary") < ordered.indexOf("## Skills"));
assert.ok(ordered.indexOf("## Skills") < ordered.indexOf("## Projects"));
assert.ok(ordered.indexOf("## Projects") < ordered.indexOf("## Education"));
assert.ok(ordered.indexOf("## Education") < ordered.indexOf("## Additional Information"));

const safeSettings = atsSafeBuilderSettings();
assert.equal(safeSettings.templateId, "ats-clean");
assert.equal(safeSettings.headingStyle, "ruled");
assert.equal(safeSettings.bulletStyle, "dot");
assert.equal(new Set(RESUME_TEMPLATES.map((template) => template.templateId)).size, RESUME_TEMPLATES.length, "template IDs must be unique");
for (const template of RESUME_TEMPLATES) {
  const normalized = normalizeBuilderSettings({ templateId: template.templateId });
  assert.equal(normalized.templateId, template.templateId);
  assert.equal(normalized.font, template.font, `${template.templateId} must inherit its own font preset`);
  assert.equal(normalized.contactAlignment, template.contactAlignment, `${template.templateId} must inherit its own header alignment`);
  assert.ok(template.bestFor.length >= 12, `${template.templateId} must explain its intended use`);
  assert.ok(template.atsNote.length >= 24, `${template.templateId} must explain its ATS tradeoff`);
  if (template.atsProfile === "strict") {
    const styleChecks = evaluateAtsFormat(ordered, normalized).filter((check) => ["layout", "headings", "typography", "bullets"].includes(check.id));
    assert.equal(styleChecks.every((check) => check.passed), true, `${template.templateId} strict preset must pass deterministic style checks`);
  }
}
const engineeringLayout = getResumePrintLayout(normalizeBuilderSettings({ templateId: "engineering" }));
assert.deepEqual(engineeringLayout, { paddingVertical: 28, paddingHorizontal: 36, bodyFontSize: 9.25, lineHeight: 1.18, sectionGap: 8, entryGap: 4 });
assert.equal(resumePointsToCssPixels(engineeringLayout.paddingVertical), 37.333);
const executiveLayout = getResumePrintLayout(normalizeBuilderSettings({ templateId: "executive-polished" }));
assert.equal(executiveLayout.paddingVertical, 56);
assert.equal(executiveLayout.paddingHorizontal, 60);

const safeChecks = evaluateAtsFormat(ordered, safeSettings, 2);
assert.equal(safeChecks.every((check) => check.passed), true, "safe layout should pass deterministic format checks");
const longResumeChecks = evaluateAtsFormat(ordered, safeSettings, 3);
assert.equal(longResumeChecks.find((check) => check.id === "length")?.passed, false);

assert.deepEqual(estimateScorePath(92, [], 90), { gap: 0, projectedScore: 92, targetReached: true });
assert.deepEqual(estimateScorePath(78, [{ expectedMechanicalDelta: { max: 4 } }, { expectedMechanicalDelta: { max: 9 } }]), { gap: 12, projectedScore: 91, targetReached: false });
assert.deepEqual(estimateScorePath(null, []), { gap: null, projectedScore: null, targetReached: false });

const qualityMarkers = buildResumeDocumentQualityMarkers({
  sectionScores: [{ sectionId: "section-experience", sectionType: "experience", heading: "Experience", score: 54, confidence: 0.88, itemCount: 2, issueCount: 1, evidenceRefs: [] }],
  recommendations: [{
    recommendationId: "recommendation-impact",
    version: "1",
    priority: 10,
    severity: "high",
    title: "Add a truthful outcome",
    action: "State who benefited or what changed; do not invent a metric.",
    categoryId: "impact_evidence",
    factorIds: ["impact.outcomes"],
    evidenceTarget: { canonicalPath: "/experience/0/bullets/0", itemId: "bullet-1", sourceLineIds: [], quote: "Built a dashboard." },
    expectedMechanicalDelta: { min: 2, max: 5 },
    expectedUserValue: "Recruiters can understand the contribution.",
    confidence: 0.91,
    effort: "5_to_20_min",
    difficulty: "evidence_gathering",
    truthConstraints: ["Do not invent evidence."],
    resolutionTest: "The line includes a supported outcome.",
  }],
} satisfies Pick<ResumeIntelligenceReport, "sectionScores" | "recommendations">);
assert.deepEqual(qualityMarkers.find((marker) => marker.blockId === "section-experience"), {
  blockId: "section-experience",
  recommendationId: null,
  tone: "issue",
  severity: null,
  categoryId: "section_quality",
  label: "Experience: 54/100",
  message: "1 open issue in this section.",
  expectedUserValue: null,
  evidence: null,
  confidence: 0.88,
  scoreImpact: null,
});
assert.deepEqual(qualityMarkers.find((marker) => marker.blockId === "bullet-1"), {
  blockId: "bullet-1",
  recommendationId: "recommendation-impact",
  tone: "issue",
  severity: "high",
  categoryId: "impact_evidence",
  label: "Add a truthful outcome",
  message: "State who benefited or what changed; do not invent a metric.",
  expectedUserValue: "Recruiters can understand the contribution.",
  evidence: "Built a dashboard.",
  confidence: 0.91,
  scoreImpact: { min: 2, max: 5 },
});
assert.equal(qualityMarkers.some((marker) => marker.blockId === "Built a dashboard."), false, "quality markers must use stable IDs instead of matching mutable text");
assert.equal(nextResumeQualityBlockId(["intro", "bullet-1", "middle", "section-experience"], qualityMarkers, "intro", 1), "bullet-1");
assert.equal(nextResumeQualityBlockId(["intro", "bullet-1", "middle", "section-experience"], qualityMarkers, "bullet-1", 1), "section-experience");
assert.equal(nextResumeQualityBlockId(["intro", "bullet-1", "middle", "section-experience"], qualityMarkers, "bullet-1", -1), "section-experience", "quality navigation must wrap in document order");

const linkDocument = buildCanonicalResumeDocument(`# Yash Varpe\nyash@example.com | linkedin.com/in/yash | github.com/yash\n\n## Skills\nTypeScript\n\n## Projects\n**Example** | github.com/yash/example\n- Built an example.`).document;
const linkModel = buildResumeTemplateModel(linkDocument);
assert.ok(linkModel.contact.some((value) => value.includes("linkedin.com/in/yash")));
assert.ok(linkModel.contact.some((value) => value.includes("github.com/yash")));
assert.equal(linkModel.contact.some((value) => value.includes("github.com/yash/example")), false);

const root = process.cwd();
const editor = fs.readFileSync(path.join(root, "src/components/resume/document-editor.tsx"), "utf8");
const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
const workspace = fs.readFileSync(path.join(root, "src/components/resume/builder-workspace.tsx"), "utf8");
const templateGallery = fs.readFileSync(path.join(root, "src/components/resume/resume-template-gallery.tsx"), "utf8");
assert.match(editor, /getResumePrintLayout/);
assert.match(css, /\.resume-tiptap h2 \{[\s\S]*font-size: 14px/);
assert.match(css, /\.resume-tiptap h1 \+ p \+ p/);
assert.match(css, /padding: var\(--resume-padding-v/);
assert.match(templateGallery, /resume-template-thumbnail/);
assert.match(css, /\.resume-template-thumbnail[\s\S]*aspect-ratio: 210 \/ 297/);
assert.match(workspace, /async function printResume\(\)[\s\S]*changeCanvasView\("preview"\)[\s\S]*window\.print/);
assert.match(workspace, /function applyTemplate[\s\S]*changeCanvasView\("preview"\)/);
assert.match(workspace, /90\+ quality target/);
assert.match(workspace, /Apply safe layout/);
assert.match(workspace, /Impacts can overlap/);
assert.match(workspace, /accepted_change/, "accepted improvements must trigger post-analysis PDF verification");
assert.match(workspace, /Best next step/, "the highest-ranked actionable recommendation must be explicit");
assert.match(workspace, /Undo last fix/, "an accepted improvement must offer one-step undo");
assert.match(workspace, /role="progressbar"/, "the quality target must expose progress semantics");
assert.match(workspace, /queue\.map/, "the complete ranked recommendation queue must remain accessible");
assert.match(workspace, /builderDocumentToMarkdown\(resumeDocumentRef\.current\)\.trim\(\) === markdown\.trim\(\)/, "canonical apply must not overwrite unreconciled canvas edits");

const improvementStudio = fs.readFileSync(path.join(root, "src/components/resume/resume-improvement-studio.tsx"), "utf8");
assert.match(improvementStudio, /Evidence interview/);
assert.match(improvementStudio, /changing recommendations clears them/);
assert.match(improvementStudio, /IntersectionObserver/, "the Studio should prepare its first suggestion only when it enters view");
assert.match(improvementStudio, /automaticGenerationAttempted/, "automatic generation must be bounded to one attempt per recommendation session");
assert.match(improvementStudio, /automaticSaveRequested/, "an approved suggestion should request one draft save without creating a version");
assert.match(improvementStudio, /saveMode !== "automatic"/, "only an automatic host may request a Studio draft save");
assert.match(workspace, /saveMode=\{activeTailoringItem[\s\S]*\? "external" : "automatic"\}/, "tailoring review decisions must own their existing save transaction");
assert.match(improvementStudio, /generationRevision/, "stale AI responses must not replace suggestions after the user changes evidence or controls");
assert.doesNotMatch(improvementStudio, />Save Draft</, "manual save should not compete with the primary review action inside the Studio");
assert.match(workspace, /key=\{selectedRecommendation\.recommendationId\}/, "recommendation-specific state must reset through a keyed studio session");
assert.match(editor, /BubbleMenu/, "selected Resume text needs a document-local action surface");
assert.match(editor, /Review AI rewrite/, "inline AI must stop at a reviewable before-and-after state");
assert.match(editor, /node\?\.attrs\.resumeId !== pendingLine\.blockId/, "inline acceptance must reject stale block positions");
assert.doesNotMatch(editor, /\.run\(\);\s*onChange\(tiptapDocToMarkdown\(editor\.getJSON\(\)\)\)/, "Tiptap acceptance must emit one canonical change event");
assert.match(css, /data-quality-map="on"/, "the canvas needs deterministic quality markers");

console.log("Resume Builder quality tests passed");
