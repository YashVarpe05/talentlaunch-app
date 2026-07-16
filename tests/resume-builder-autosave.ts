import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isResumeBuilderDraftDirtyState,
  parseResumeBuilderRecoveryContext,
  resumeBuilderRetryDelayMs,
  shouldRetryResumeBuilderSave,
  summarizeResumeBuilderConflict,
  type ResumeBuilderRecoveryContext,
  type ResumeBuilderSaveState,
} from "../src/lib/resume-builder-autosave";
import { normalizeResumeBuilderHiddenSections, ResumeBuilderError } from "../src/lib/resume-builder-repository";

const cleanStates: ResumeBuilderSaveState[] = ["saved", "saved_just_now"];
const dirtyStates: ResumeBuilderSaveState[] = ["unsaved", "saving", "offline", "sync_pending", "conflict", "save_failed"];
for (const state of cleanStates) assert.equal(isResumeBuilderDraftDirtyState(state), false);
for (const state of dirtyStates) assert.equal(isResumeBuilderDraftDirtyState(state), true);

assert.equal(shouldRetryResumeBuilderSave(null), true, "network failures should retry");
assert.equal(shouldRetryResumeBuilderSave(408), true);
assert.equal(shouldRetryResumeBuilderSave(429), true);
assert.equal(shouldRetryResumeBuilderSave(503), true);
assert.equal(shouldRetryResumeBuilderSave(503, false), false, "an explicit permanent failure should not retry");
assert.equal(shouldRetryResumeBuilderSave(409, true), false, "revision conflicts require resolution rather than retries");
assert.equal(shouldRetryResumeBuilderSave(501), false);

assert.equal(resumeBuilderRetryDelayMs(0), 1_000);
assert.equal(resumeBuilderRetryDelayMs(1), 2_000);
assert.equal(resumeBuilderRetryDelayMs(5), 30_000, "exponential backoff must be capped");
assert.equal(resumeBuilderRetryDelayMs(0, "3"), 3_000, "Retry-After seconds should be respected");
assert.equal(resumeBuilderRetryDelayMs(2, "0"), 4_000, "Retry-After must not shorten the backoff");
assert.equal(resumeBuilderRetryDelayMs(1, "not-a-date"), 2_000);
assert.equal(resumeBuilderRetryDelayMs(0, "999999999999999999999"), 1_000, "unsafe numeric headers should be ignored");
assert.equal(resumeBuilderRetryDelayMs(0, new Date(Date.now() + 60_000).toUTCString()), 30_000);

const recovery: ResumeBuilderRecoveryContext = {
  version: "1.0",
  documentId: "document-1",
  selection: {
    sectionId: "section:summary",
    blockId: "block:summary",
    anchorBlockId: "block:summary",
    headBlockId: "block:summary",
    anchor: 12,
    head: 18,
    anchorOffset: 2,
    headOffset: 8,
    activeInspector: "content",
    hoveredBlockId: null,
    focusedBlockId: "block:summary",
    selectedIds: ["block:summary"],
  },
  mobileSurface: "document",
  contentSection: "summary",
  versionView: "variants",
  canvasView: "edit",
  zoom: "fit",
  canvasScrollTop: 412.5,
  canvasScrollLeft: 8,
  savedAt: "2026-07-14T10:30:00.000Z",
};

assert.deepEqual(
  parseResumeBuilderRecoveryContext(JSON.stringify(recovery), recovery.documentId),
  recovery,
  "valid UI-only recovery state should round-trip",
);
assert.equal(parseResumeBuilderRecoveryContext(null, recovery.documentId), null);
assert.equal(parseResumeBuilderRecoveryContext("{", recovery.documentId), null);
assert.equal(parseResumeBuilderRecoveryContext(JSON.stringify(recovery), "document-2"), null);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({ ...recovery, markdown: "private resume content" }), recovery.documentId),
  null,
  "resume content must never enter recovery context",
);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({ ...recovery, canvasScrollTop: 500_001 }), recovery.documentId),
  null,
  "canvas coordinates must stay bounded",
);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({ ...recovery, savedAt: "yesterday" }), recovery.documentId),
  null,
);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({ ...recovery, savedAt: "2026-02-31T10:30:00.000Z" }), recovery.documentId),
  null,
);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({
    ...recovery,
    selection: { ...recovery.selection, selectedIds: ["block:summary", "block:summary"] },
  }), recovery.documentId),
  null,
  "selection IDs must be valid and unique",
);
assert.equal(
  parseResumeBuilderRecoveryContext(JSON.stringify({
    ...recovery,
    selection: { ...recovery.selection, markdown: "private resume content" },
  }), recovery.documentId),
  null,
  "unknown selection fields must be rejected",
);

const localMarkdown = `# Jane Doe

Engineer

## Summary

Local summary text.

## Experience

Built reliable systems.

## Projects

TalentLaunch platform.`;

const remoteMarkdown = `# Jane Doe

Staff Engineer

## Summary

Remote summary text now.

## Experience

Built reliable systems.

## Education

BSc Computer Science.`;

assert.deepEqual(summarizeResumeBuilderConflict(localMarkdown, remoteMarkdown), {
  localWordCount: 14,
  remoteWordCount: 17,
  changedSections: ["Summary"],
  onlyLocalSections: ["Projects"],
  onlyRemoteSections: ["Education"],
  headerChanged: true,
});

const validHiddenSections = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`section:${index}`, `## Section ${index}`]));
assert.deepEqual(normalizeResumeBuilderHiddenSections(validHiddenSections), validHiddenSections);
assert.throws(
  () => normalizeResumeBuilderHiddenSections({ ...validHiddenSections, "section:overflow": "## Overflow" }),
  (error: unknown) => error instanceof ResumeBuilderError && error.code === "DRAFT_INVALID" && error.status === 400,
  "hidden sections must be rejected rather than truncated",
);
assert.throws(
  () => normalizeResumeBuilderHiddenSections({ "section:summary": 42 }),
  (error: unknown) => error instanceof ResumeBuilderError && error.code === "DRAFT_INVALID",
  "malformed hidden section content must not be silently dropped",
);
assert.throws(
  () => normalizeResumeBuilderHiddenSections({ "section:large": "x".repeat(120_001) }),
  (error: unknown) => error instanceof ResumeBuilderError && error.status === 413,
  "hidden section payloads must remain bounded",
);

const root = process.cwd();
const workspace = fs.readFileSync(path.join(root, "src/components/resume/builder-workspace.tsx"), "utf8");
const builderRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-builder/route.ts"), "utf8");
const variantRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/route.ts"), "utf8");
const variantItemRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/[variantId]/route.ts"), "utf8");
const restoreRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/[variantId]/restore/route.ts"), "utf8");
const repository = fs.readFileSync(path.join(root, "src/lib/resume-builder-repository.ts"), "utf8");
const applicationBoard = fs.readFileSync(path.join(root, "src/components/applications/application-board.tsx"), "utf8");

assert.match(workspace, /data-private data-resume-editor/, "the complete Builder workspace must be excluded from session replay capture");
assert.match(workspace, /document\.addEventListener\("visibilitychange"/, "hidden tabs must flush the current draft");
assert.match(workspace, /window\.addEventListener\("pagehide"/, "page lifecycle exit must request a keepalive flush");
assert.match(workspace, /const keepalive = new TextEncoder\(\)\.encode\(body\)\.byteLength <= 60_000/, "eligible saves must remain durable even when navigation begins during an active request");
assert.match(workspace, /window\.addEventListener\("online"/, "reconnect must resume synchronization");
assert.match(workspace, /pendingSaveRef\.current = latest/, "the pending queue must retain only the newest immutable snapshot");
assert.match(workspace, /Save my work as copy/);
assert.match(workspace, /Reload latest/);
assert.match(workspace, /Retry save/);
assert.match(workspace, /draftRevisionRef\.current = remoteRevision/, "an explicit conflict retry must adopt the reviewed server revision");
assert.match(workspace, /currentGenerationRef\.current !== restoreGeneration/, "variant hydration must not erase edits made while restore is in flight");
assert.match(workspace, /setDraftConflict\(\(current\) => current/, "remote conflict loading must preserve the newest local snapshot");
assert.match(workspace, /privacy="resume-editor"/, "Builder dialogs containing Resume data must be private portal subtrees");
assert.match(workspace, /Object\.keys\(hiddenSections\)\.length >= MAX_RESUME_BUILDER_HIDDEN_SECTIONS/, "the editor must enforce the shared hidden-section limit before changing the draft");
assert.match(workspace, /window\.sessionStorage\.setItem\(builderRecoveryKey/, "recovery context should be session-scoped");
assert.doesNotMatch(workspace, /localStorage\.setItem\([^\n]*(?:markdown|document|hiddenSections)/i, "Resume content must not be persisted in durable browser storage");

assert.match(builderRoute, /expectedRevision must be a non-negative integer/);
assert.match(builderRoute, /searchParams\.get\("expectedRevision"\)/, "discard must require a revision precondition");
assert.match(restoreRoute, /expectedRevision: Number\(input\.expectedRevision\)/, "variant restore must retain the same concurrency boundary");
assert.match(applicationBoard, /authenticatedFetch\("\/api\/v1\/resume-builder"\)/, "application handoff must read the current draft precondition");
assert.match(applicationBoard, /JSON\.stringify\(\{ expectedRevision \}\)/, "application handoff must send the observed precondition to restore");
assert.match(variantRoute, /activateDraft = body\.activateDraft === true/, "variant creation must not activate a draft implicitly");
assert.match(variantRoute, /expectedDraftRevision/, "explicit variant activation must require a draft precondition");
assert.match(variantItemRoute, /expectedDraftRevision/, "variant update activation must require a draft precondition");
assert.match(repository, /if \(unchanged\) return storedBuilderDraft\(current, base\.version\.document\)/, "lost-response retries must be idempotent");
assert.ok(
  repository.indexOf("if (unchanged) return storedBuilderDraft") < repository.indexOf("input.expectedRevision !== currentRevision"),
  "an identical retry must be reconciled before stale-revision conflict detection",
);
assert.match(repository, /\.eq\("revision", revision\)/, "discard must use compare-and-delete semantics");
assert.match(repository, /revision: draftRevision/, "stale drafts must expose only their opaque revision precondition");
assert.match(repository, /active_variant_id: variantId, revision: revision \+ 1/, "variant activation must advance the draft revision");
assert.match(repository, /A Resume Draft can hide at most/, "hidden section overflow must be rejected instead of truncated");
assert.doesNotMatch(repository, /\.slice\(0, 30\)/, "hidden Resume sections must never be silently truncated");

console.log("Resume Builder autosave utility tests passed");
