import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveResumeBuilderJourneyRecommendation, type ResumeBuilderJourneyContext } from "../src/lib/resume-builder-contract";
import type { IntelligenceRecommendation } from "../src/lib/resume-intelligence-types";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const workspace = read("src/components/resume/builder-workspace.tsx");
const editor = read("src/components/resume/document-editor.tsx");
const styles = read("src/app/globals.css");
const page = read("src/app/dashboard/builder/page.tsx");
const checker = read("src/components/resume/checker-flow.tsx");

for (const landmark of [
  "Resume Builder command bar",
  "Resume outline",
  "Resume canvas",
  "Resume inspector",
  "Builder status",
]) {
  assert.match(workspace, new RegExp(landmark), `Builder layout is missing ${landmark}`);
}

for (const testId of [
  "standalone-resume-builder",
  "builder-resume-canvas",
  "builder-contextual-inspector",
  "builder-document-inspector",
]) {
  assert.match(workspace, new RegExp(testId), `Builder layout is missing ${testId}`);
}

assert.match(workspace, /const \[canvasView, setCanvasView\] = useState<"preview" \| "edit">\("edit"\)/, "the editable Resume must be the default canvas");
assert.match(workspace, /commandRequest=\{editorCommand\}/, "the command bar must control the existing editor history");
assert.match(workspace, /onHistoryStateChange=\{setEditorHistory\}/, "undo and redo capability must come from Tiptap");
assert.match(editor, /export type DocumentEditorCommand = \{ id: number; type: "undo" \| "redo" \| "improve" \}/);
assert.match(editor, /nextEditor\.can\(\)\.undo\(\)/);
assert.match(editor, /nextEditor\.can\(\)\.redo\(\)/);
assert.match(editor, /void improveCurrentLine\(\)/, "the contextual AI inspector must invoke the existing reviewable line-improvement flow");
assert.match(workspace, /Alt plus arrow keys reorder/, "outline reordering needs a keyboard alternative");
assert.match(workspace, /setFocusRequest\(\(current\) => \(\{ id: \(current\?\.id \?\? 0\) \+ 1, text: section\.heading \}\)\)/, "outline selection must focus the matching document section");
assert.match(workspace, /Search resume \(Ctrl\+F\)/, "Builder search needs a discoverable keyboard shortcut");
assert.match(workspace, /data-testid="builder-ai-workspace"/, "Builder needs a contextual AI workspace");
for (const trustField of ["What to change", "Why it matters", "Evidence", "Expected improvement", "Confidence"]) {
  assert.match(workspace, new RegExp(trustField), `AI recommendations must explain ${trustField}`);
}
assert.match(workspace, /Preview on selected line/, "AI actions must begin with a reviewable preview instead of silently changing the Resume");
assert.match(workspace, /qualityMarkers=\{documentQualityMarkers\}/, "the canvas must receive quality signals from the shared Resume Intelligence result");
assert.match(workspace, /onQualityMarkerActivate=\{\(recommendationId\)/, "inline diagnostics must hand off to the existing recommendation review workflow");
assert.match(editor, /data-testid="resume-inline-ai-toolbar"/, "selected text needs an anchored document-local toolbar");
assert.match(editor, /Nothing changes until accepted/, "inline AI must communicate the explicit approval boundary");
assert.match(editor, /improvementRequest\.current\?\.controller\.abort\(\)/, "obsolete inline AI requests must be cancelled");
assert.match(editor, /buildResumeWordDiff/, "inline review must reuse the shared word-level diff");
assert.match(editor, /data-testid="editor-line-diff"/, "inline review must visually identify changed words");
assert.match(editor, /event\.altKey && event\.key === "Enter"/, "the selected line needs a keyboard-first AI action");
assert.match(editor, /event\.key === "Escape" && \(pendingLine \|\| busy\)/, "AI generation and review must be cancellable from the keyboard");
assert.match(editor, /nextResumeQualityBlockId/, "quality signals need deterministic previous and next navigation");
assert.match(editor, /Filter quality signals by category/, "the heatmap needs category filtering");

for (const selector of [
  ".builder-shell",
  ".builder-command-bar",
  ".builder-workspace-grid",
  ".builder-outline-region",
  ".builder-canvas-region",
  ".builder-inspector-region",
  ".builder-status-bar",
  ".resume-inline-ai-menu",
  ".resume-quality-navigator",
]) {
  assert.match(styles, new RegExp(selector.replace(".", "\\.")), `missing Builder style ${selector}`);
}

assert.match(styles, /@container builder-shell \(max-width: 1019px\)/, "tablet drawers must be container-responsive");
assert.match(styles, /@container builder-shell \(max-width: 699px\)/, "mobile tabs must be container-responsive");
assert.match(styles, /grid-template-columns: minmax\(188px, 204px\) minmax\(540px, 1fr\) minmax\(276px, 304px\)/, "desktop layout must keep the Resume canvas dominant while preserving both rails");
assert.match(styles, /\.resume-format-actions[\s\S]*overflow-x: auto/, "mobile formatting controls must remain reachable without making the document toolbar taller");
assert.match(styles, /\.builder-panel-heading \.builder-panel-close,[\s\S]*display: none/, "drawer controls must stay hidden in the desktop workspace");
assert.match(workspace, /builder-export-bar/, "Builder exports must use the shared workspace visual rhythm");
assert.match(styles, /prefers-reduced-motion: reduce/, "the application must preserve reduced-motion behavior");
assert.match(styles, /data-editor-active="true"/, "the selected Resume block needs a visible active state");
assert.match(page, /<h1 className="sr-only">Resume Builder<\/h1>/, "the route needs one accessible page heading");
assert.doesNotMatch(page, /Visual editing, AI suggestions/, "the working surface should not repeat a marketing-style page header");
assert.match(page, /getCheckerReport\(userId, reportId\)/, "Resume Check handoff must verify report ownership on the server");
assert.match(page, /journeyContext=\{journeyContext\}/, "the Builder route must pass validated report context into the workspace");
assert.match(checker, /recommendationId: primaryRecommendation\.recommendationId/, "the checker must carry the exact recommendation into the Builder");
assert.match(workspace, /data-testid="builder-journey"/, "the Builder needs a visible Resume Check arrival state");
assert.match(workspace, /Nothing changes until you review and accept the suggestion/, "the handoff must preserve explicit user approval");

const sourceRecommendation: IntelligenceRecommendation = {
  recommendationId: "report-recommendation",
  version: "1.0.0",
  priority: 90,
  severity: "high",
  title: "Strengthen outcome evidence",
  action: "Make the result explicit.",
  categoryId: "impact_evidence",
  factorIds: ["impact.outcomes"],
  evidenceTarget: {
    canonicalPath: "/experience/0/bullets/0",
    itemId: "bullet-1",
    sourceLineIds: ["line-1"],
    quote: "Built a dashboard for students.",
  },
  expectedMechanicalDelta: { min: 2, max: 5 },
  expectedUserValue: "Recruiters can verify the outcome.",
  confidence: 0.85,
  effort: "under_5_min",
  difficulty: "simple_edit",
  truthConstraints: ["Do not invent facts."],
  resolutionTest: "The bullet contains an outcome.",
};
const journeyContext: ResumeBuilderJourneyContext = {
  baseVersionId: "00000000-0000-4000-8000-000000000002",
  scoreBefore: 78,
  targetRole: "Frontend Engineer",
  recommendation: sourceRecommendation,
};
const refreshedRecommendation = {
  ...sourceRecommendation,
  recommendationId: "refreshed-recommendation",
};
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [sourceRecommendation]),
  sourceRecommendation,
  "the exact report recommendation should survive the handoff",
);
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [refreshedRecommendation]),
  refreshedRecommendation,
  "a regenerated recommendation may match the same canonical evidence item",
);
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [{
    ...refreshedRecommendation,
    evidenceTarget: { ...refreshedRecommendation.evidenceTarget!, itemId: "different-bullet", quote: "A different line." },
  }]),
  null,
  "the Builder must not focus a different line when report context is stale",
);

console.log("Resume Builder layout tests passed");
