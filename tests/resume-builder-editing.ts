import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { ResumeBuilderState } from "../src/lib/resume-builder-contract";
import {
  applyBuilderIdentitySnapshot,
  builderDocumentToMarkdown,
  reconcileBuilderDocument,
  synchronizeBuilderSections,
} from "../src/lib/resume-builder-document";
import {
  createResumeEditorIdentitySnapshot,
  markdownToTiptapDoc,
  tiptapDocToIdentitySnapshot,
  tiptapDocToMarkdown,
  type TiptapNode,
} from "../src/lib/resume-editor-doc";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import {
  createResumeBuilderEditorState,
  transitionResumeBuilderState,
  validateResumeBuilderCommand,
  type ResumeBuilderSelection,
} from "../src/lib/resume-builder-state";
import { joinResumeMarkdown, splitResumeMarkdown } from "../src/lib/resume-variants";

const source = `# Yash Varpe

Software Engineer

yash@example.com | github.com/yash

## Professional Summary

Engineer building reliable products.

## Experience

**Software Engineer** | Example Labs | 2024 - Present
- Built a React dashboard used by 200 customers.
- Reduced release verification time by 35% with automated checks.

## Projects

**TalentLaunch** | TypeScript
- Built a structured resume editor.`;

const document = buildCanonicalResumeDocument(source, { source: "builder" }).document;
const markdown = builderDocumentToMarkdown(document).trim();
const firstIdentity = createResumeEditorIdentitySnapshot(markdown, document).identity;
const editorDoc = markdownToTiptapDoc(markdown, document, firstIdentity);
assert.deepEqual(
  tiptapDocToIdentitySnapshot(editorDoc, document.documentId),
  firstIdentity,
  "canonical section and block IDs must survive the Markdown to Tiptap conversion",
);

const editedDoc = structuredClone(editorDoc);
function replaceText(nodes: TiptapNode[] | undefined): boolean {
  for (const node of nodes ?? []) {
    if (node.type === "text" && node.text?.includes("200 customers")) {
      node.text = node.text.replace("200 customers", "500 customers");
      return true;
    }
    if (replaceText(node.content)) return true;
  }
  return false;
}
assert.equal(replaceText(editedDoc.content), true, "fixture must edit one Tiptap text node");
const editedMarkdown = tiptapDocToMarkdown(editedDoc);
assert.match(editedMarkdown, /500 customers/);
assert.deepEqual(
  tiptapDocToIdentitySnapshot(editedDoc, document.documentId),
  firstIdentity,
  "text edits must not replace Tiptap node identities",
);

const reorderedParts = splitResumeMarkdown(markdown);
const reorderedMarkdown = joinResumeMarkdown({ ...reorderedParts, sections: [...reorderedParts.sections].reverse() });
const reorderedIdentity = createResumeEditorIdentitySnapshot(reorderedMarkdown, document, firstIdentity).identity;
for (const section of firstIdentity.sections) {
  assert.equal(
    reorderedIdentity.sections.find((entry) => entry.heading === section.heading)?.id,
    section.id,
    `${section.heading} must keep its identity after reordering`,
  );
}

const reparsed = buildCanonicalResumeDocument(editedMarkdown, { documentId: document.documentId, source: "builder" }).document;
const identified = applyBuilderIdentitySnapshot(reparsed, firstIdentity);
const previousBulletId = synchronizeBuilderSections(document).sections.find((section) => section.type === "experience")?.items.find((item) => item.kind === "bullet")?.id;
const identifiedBulletId = synchronizeBuilderSections(identified).sections.find((section) => section.type === "experience")?.items.find((item) => item.kind === "bullet")?.id;
assert.equal(identifiedBulletId, previousBulletId, "the server identity snapshot must restore an edited bullet's exact ID before reconciliation");
const reconciled = reconcileBuilderDocument(document, identified);
assert.equal(reconciled.experience?.[0]?.bullets[0]?.id, document.experience?.[0]?.bullets[0]?.id);

const reorderedDocument = structuredClone(document);
reorderedDocument.experience![0].bullets.reverse();
const reorderedCanonical = reconcileBuilderDocument(document, reorderedDocument);
assert.deepEqual(
  reorderedCanonical.experience![0].bullets.map((bullet) => bullet.id),
  [...document.experience![0].bullets].reverse().map((bullet) => bullet.id),
  "canonical bullet IDs must follow their bullets instead of their former array indexes",
);

const duplicateKeyBase = structuredClone(document);
const duplicateExperience = structuredClone(duplicateKeyBase.experience![0]);
duplicateExperience.id = crypto.randomUUID();
duplicateExperience.bullets = duplicateExperience.bullets.map((bullet) => ({ ...bullet, id: crypto.randomUUID() }));
duplicateKeyBase.experience = [duplicateKeyBase.experience![0], duplicateExperience];
const duplicateKeyNext = structuredClone(duplicateKeyBase);
duplicateKeyNext.experience = duplicateKeyNext.experience!.map((entry) => ({
  ...entry,
  id: crypto.randomUUID(),
  bullets: entry.bullets.map((bullet) => ({ ...bullet, id: crypto.randomUUID() })),
}));
const duplicateKeyReconciled = reconcileBuilderDocument(duplicateKeyBase, duplicateKeyNext);
assert.equal(
  new Set(duplicateKeyReconciled.experience!.map((entry) => entry.id)).size,
  duplicateKeyReconciled.experience!.length,
  "duplicate semantic keys must never produce duplicate canonical IDs",
);

const firstSync = synchronizeBuilderSections(document);
const secondSync = synchronizeBuilderSections(document);
assert.deepEqual(
  firstSync.sections.map((section) => section.items.map((item) => item.id)),
  secondSync.sections.map((section) => section.items.map((item) => item.id)),
  "derived summary and description rows must not receive fresh IDs during synchronization",
);

const initialState: ResumeBuilderState = {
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
const editor = createResumeBuilderEditorState(initialState);
const experience = editor.identitySnapshot.sections.find((section) => section.heading === "Experience")!;
const selectedBlock = experience.itemIds.at(-1)!;
const selection: ResumeBuilderSelection = {
  sectionId: experience.id,
  blockId: selectedBlock,
  anchorBlockId: selectedBlock,
  headBlockId: selectedBlock,
  anchor: 12,
  head: 18,
  anchorOffset: 2,
  headOffset: 8,
  activeInspector: "content",
  hoveredBlockId: null,
  focusedBlockId: selectedBlock,
  selectedIds: [selectedBlock],
};
const selected = transitionResumeBuilderState(editor, { type: "UPDATE_SELECTION", selection }).state;
const hydrated = transitionResumeBuilderState(selected, {
  type: "HYDRATE_DRAFT",
  reason: "save",
  draft: {
    markdown,
    document,
    contentSource: "document",
    settings: selected.settings,
    hiddenSections: {},
    title: selected.title,
    targetRole: selected.targetRole,
    activeVariantId: null,
    identitySnapshot: selected.identitySnapshot,
  },
}).state;
assert.deepEqual(hydrated.selection, selection, "server hydration must preserve selection and caret state");

const structural = transitionResumeBuilderState(hydrated, {
  type: "UPDATE_MARKDOWN",
  markdown: reorderedMarkdown,
  reason: "section_reordered",
  identitySnapshot: reorderedIdentity,
  sectionId: experience.id,
}).state;
assert.equal(structural.structuralHistory.past.length, 1);
assert.equal(structural.lastEvents.some((event) => event.type === "builder.section.moved"), true);
const undone = transitionResumeBuilderState(structural, { type: "UNDO_STRUCTURAL" }).state;
assert.equal(undone.markdown, markdown, "structural undo must restore the complete editor snapshot");
assert.deepEqual(undone.selection, selection, "structural undo must restore selection");
const redone = transitionResumeBuilderState(undone, { type: "REDO_STRUCTURAL" }).state;
assert.equal(redone.markdown, reorderedMarkdown, "structural redo must restore the reordered document");
assert.equal(redone.identitySnapshot.sections[0]?.id, reorderedIdentity.sections[0]?.id);

assert.deepEqual(validateResumeBuilderCommand({ type: "UPDATE_MARKDOWN", markdown: "x".repeat(120_001), reason: "typing" }), ["Resume markdown exceeds the editor limit."]);
const duplicateIdentity = structuredClone(editor.identitySnapshot);
duplicateIdentity.sections[0].itemIds[0] = duplicateIdentity.sections[0].id;
const rejectedIdentity = transitionResumeBuilderState(editor, {
  type: "UPDATE_MARKDOWN",
  markdown: `${markdown}\n`,
  reason: "typing",
  identitySnapshot: duplicateIdentity,
});
assert.equal(rejectedIdentity.state.markdown, editor.markdown, "invalid identity snapshots must not enter Builder state");
assert.deepEqual(rejectedIdentity.events, [{ type: "builder.transaction.rejected", sequence: 1 }]);

const root = process.cwd();
const workspace = fs.readFileSync(path.join(root, "src/components/resume/builder-workspace.tsx"), "utf8");
const editorSource = fs.readFileSync(path.join(root, "src/components/resume/document-editor.tsx"), "utf8");
const repository = fs.readFileSync(path.join(root, "src/lib/resume-builder-repository.ts"), "utf8");
assert.match(workspace, /identitySnapshot: state\.identitySnapshot/, "save snapshots must capture identity together with their exact content generation");
assert.match(workspace, /type: "UNDO_STRUCTURAL"/);
assert.match(editorSource, /onSelectionUpdate/);
assert.match(editorSource, /restoreEditorSelection/);
assert.match(editorSource, /canvas\.scrollTop = scroll\.canvasTop/);
assert.match(editorSource, /lastRevision\.current = revision;\s+cancelSelectionFrame\(\);\s+cancelHydrationFrame\(\);[\s\S]*?\.setContent\(/, "hydration must cancel stale callbacks before replacing editor content");
assert.match(editorSource, /useEffect\(\(\) => \(\) => \{\s+cancelSelectionFrame\(\);\s+cancelHydrationFrame\(\);\s+improvementRequest\.current\?\.controller\.abort\(\);\s+\}, \[cancelHydrationFrame, cancelSelectionFrame, editor\]\)/, "editor remount must cancel pending selection, hydration, and AI requests");
assert.match(editorSource, /const preservedSelection = !isInitialMount && editor\.isFocused\s+\? readEditorSelection\(editor, selectionRef\.current\)\s+: selection \?\? selectionRef\.current/, "hydration must use the live focused selection while restoring a supplied initial selection");
assert.match(editorSource, /if \(selection && !editor\?\.isFocused\) selectionRef\.current = selection/, "focused editor selection must not be overwritten by delayed props");
assert.match(editorSource, /const isEditorMount = hydratedEditor\.current !== editor/, "initial editor creation must run the selection restoration path");
assert.match(editorSource, /window\.scrollTo\(scroll\.windowLeft, scroll\.windowTop\)/, "hydration must preserve page scroll as well as editor scroll");
assert.match(editorSource, /setMeta\("addToHistory", false\)/, "external synchronization must not pollute Tiptap text history");
assert.doesNotMatch(workspace, /useState<ResumeBuilderInspector>/, "the active inspector must live in the selection engine only");
assert.match(workspace, /resumeDocumentRef\.current = resumeDocument/);
assert.match(workspace, /shouldUndoBuilderStructure/);
assert.match(repository, /applyBuilderIdentitySnapshot/);

console.log("Resume Builder editing engine tests passed");
