import assert from "node:assert/strict";
import type { ResumeBuilderState } from "../src/lib/resume-builder-contract";
import {
  createResumeBuilderEditorState,
  resumeBuilderEditorReducer,
  shouldRedoBuilderStructure,
  shouldUndoBuilderStructure,
  transitionResumeBuilderState,
  type ResumeBuilderCommand,
} from "../src/lib/resume-builder-state";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import { DEFAULT_BUILDER_SETTINGS, normalizeBuilderSettings } from "../src/lib/resume-templates";

const markdown = `Yash Varpe
yash@example.com

## Summary
Software engineer building reliable products.

## Experience
- Built a dashboard used by 200 customers.`;
const document = buildCanonicalResumeDocument(markdown, { source: "builder" }).document;
const initial: ResumeBuilderState = {
  baseResumeId: "resume-1",
  baseVersionId: "version-1",
  baseVersionNumber: 1,
  baseMarkdown: markdown,
  baseDocument: document,
  baseContentHash: "hash-1",
  draft: null,
  staleDraft: false,
  variants: [],
  versions: [],
  profileSuggestions: [],
  evidenceContext: null,
  jobTargets: [],
  revision: 0,
  targetRole: "Software Engineer",
};

const editor = createResumeBuilderEditorState(initial);
assert.equal(editor.document, document, "the canonical Resume document must remain the initial authority");
assert.equal(editor.markdown, markdown);
assert.equal(editor.targetRole, "Software Engineer");
assert.equal(editor.selection.activeInspector, "document");

const publishedSettings = normalizeBuilderSettings({ templateId: "engineering" });
const publishedDocument = { ...structuredClone(document), presentation: publishedSettings };
const publishedEditor = createResumeBuilderEditorState({ ...initial, baseDocument: publishedDocument });
assert.deepEqual(
  publishedEditor.settings,
  publishedSettings,
  "opening a Base Resume without a draft must preserve its published presentation",
);

const editedMarkdown = markdown.replace("200 customers", "500 customers");
const textTransition = transitionResumeBuilderState(editor, {
  type: "UPDATE_MARKDOWN",
  markdown: editedMarkdown,
  reason: "typing",
});
assert.equal(textTransition.state.markdown, editedMarkdown);
assert.equal(textTransition.state.document, document, "text editing must not silently replace the canonical document");
assert.equal(textTransition.state.contentSource, "markdown");
assert.deepEqual(textTransition.events, [
  { type: "builder.content.changed", sequence: 1, source: "markdown", reason: "typing" },
  { type: "builder.resume.changed", sequence: 1, source: "markdown" },
]);
assert.doesNotMatch(JSON.stringify(textTransition.events), /yash@example\.com|500 customers/, "events must not contain Resume content or contact data");

const hidden = transitionResumeBuilderState(textTransition.state, {
  type: "HIDE_SECTION",
  key: "experience",
  sectionId: editor.identitySnapshot.sections.find((section) => section.heading === "Experience")!.id,
  sectionMarkdown: "## Experience\n- Built a dashboard used by 500 customers.",
  markdown: markdown.split("## Experience")[0].trim(),
  identitySnapshot: { ...editor.identitySnapshot, sections: editor.identitySnapshot.sections.filter((section) => section.heading !== "Experience") },
  textUndoDepth: 2,
});
assert.equal(hidden.state.hiddenSections.experience.includes("500 customers"), true);
assert.equal(hidden.events.some((event) => event.type === "builder.section.hidden"), true);
assert.equal(hidden.state.structuralHistory.past[0]?.textUndoDepth, 2);
assert.equal(shouldUndoBuilderStructure(hidden.state.structuralHistory, 2), true, "structural undo should run at its Tiptap history boundary");
assert.equal(shouldUndoBuilderStructure(hidden.state.structuralHistory, 3), false, "newer text edits must be undone before an older structural change");

const restored = transitionResumeBuilderState(hidden.state, {
  type: "RESTORE_SECTION",
  key: "experience",
  sectionId: editor.identitySnapshot.sections.find((section) => section.heading === "Experience")!.id,
  markdown: editedMarkdown,
  identitySnapshot: editor.identitySnapshot,
});
assert.equal("experience" in restored.state.hiddenSections, false);
assert.equal(restored.events.some((event) => event.type === "builder.section.restored"), true);
const undoneRestore = transitionResumeBuilderState(restored.state, { type: "UNDO_STRUCTURAL" }).state;
assert.equal(shouldRedoBuilderStructure(undoneRestore.structuralHistory, 0), true);
assert.equal(shouldRedoBuilderStructure(undoneRestore.structuralHistory, 1), false, "text redo must run before structural redo");

const changedDocument = structuredClone(document);
changedDocument.basics.headline = "Senior Software Engineer";
const documentTransition = transitionResumeBuilderState(restored.state, {
  type: "REPLACE_DOCUMENT",
  document: changedDocument,
  markdown: editedMarkdown,
  reason: "structured_edit",
});
assert.equal(documentTransition.state.document.basics.headline, "Senior Software Engineer");
assert.equal(documentTransition.state.contentSource, "document");

const replayCommands: ResumeBuilderCommand[] = [
  { type: "UPDATE_TITLE", title: "Frontend Resume" },
  { type: "UPDATE_TARGET_ROLE", targetRole: "Frontend Engineer" },
  { type: "UPDATE_SETTINGS", settings: { ...DEFAULT_BUILDER_SETTINGS, density: "compact" } },
  { type: "SELECT_VARIANT", variantId: "variant-1" },
];
const replay = (commands: ResumeBuilderCommand[]) => commands.reduce(resumeBuilderEditorReducer, editor);
assert.deepEqual(replay(replayCommands), replay(replayCommands), "replaying the same commands must be deterministic");
assert.equal(replay(replayCommands).commandSequence, replayCommands.length);
assert.equal(replay(replayCommands).settings.density, "compact");

const hydrated = transitionResumeBuilderState(documentTransition.state, {
  type: "HYDRATE_DRAFT",
  reason: "save",
  draft: {
    markdown: editedMarkdown,
    document: changedDocument,
    contentSource: "document",
    settings: DEFAULT_BUILDER_SETTINGS,
    hiddenSections: {},
    title: "Saved Resume",
    targetRole: "Software Engineer",
    activeVariantId: null,
  },
});
assert.equal(hydrated.state.title, "Saved Resume");
assert.deepEqual(hydrated.events, [{ type: "builder.draft.hydrated", sequence: 5, reason: "save" }]);

const reset = transitionResumeBuilderState(hydrated.state, {
  type: "RESET_TO_BASE",
  markdown,
  document,
});
assert.equal(reset.state.document, document);
assert.equal(reset.state.markdown, markdown);
assert.deepEqual(reset.state.hiddenSections, {});
assert.equal(reset.state.activeVariantId, null);

const resetToPublished = transitionResumeBuilderState(hydrated.state, {
  type: "RESET_TO_BASE",
  markdown,
  document: publishedDocument,
});
assert.deepEqual(
  resetToPublished.state.settings,
  publishedSettings,
  "resetting to Base must restore the Base Resume presentation instead of the global default",
);

console.log("Resume Builder state tests passed");
