import type { CanonicalResumeDocument } from "./resume-foundation";
import { isResumeBuilderIdentitySnapshot, type ResumeBuilderIdentitySnapshot, type ResumeBuilderState } from "./resume-builder-contract";
import { createResumeEditorIdentitySnapshot } from "./resume-editor-doc";
import { DEFAULT_BUILDER_SETTINGS, normalizeBuilderSettings, type ResumeBuilderSettings } from "./resume-templates";

export type ResumeBuilderContentSource = "document" | "markdown";
export type ResumeBuilderContentReason =
  | "typing"
  | "structured_edit"
  | "section_added"
  | "section_duplicated"
  | "section_hidden"
  | "section_removed"
  | "section_renamed"
  | "section_reordered"
  | "section_restored"
  | "suggestion"
  | "undo"
  | "ats_layout"
  | "server_reconcile"
  | "variant_restore";

export type ResumeBuilderInspector = "document" | "review" | "content" | "design" | "ai" | "versions";

export type ResumeBuilderSelection = {
  sectionId: string | null;
  blockId: string | null;
  anchorBlockId: string | null;
  headBlockId: string | null;
  anchor: number;
  head: number;
  anchorOffset: number;
  headOffset: number;
  activeInspector: ResumeBuilderInspector;
  hoveredBlockId: string | null;
  focusedBlockId: string | null;
  selectedIds: string[];
};

export type ResumeBuilderStructuralSnapshot = {
  markdown: string;
  document: CanonicalResumeDocument;
  contentSource: ResumeBuilderContentSource;
  hiddenSections: Record<string, string>;
  identitySnapshot: ResumeBuilderIdentitySnapshot;
  selection: ResumeBuilderSelection;
  textUndoDepth: number;
};

export type ResumeBuilderStructuralHistory = {
  past: ResumeBuilderStructuralSnapshot[];
  future: ResumeBuilderStructuralSnapshot[];
};

export type ResumeBuilderEditorState = {
  markdown: string;
  document: CanonicalResumeDocument;
  contentSource: ResumeBuilderContentSource;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  title: string;
  targetRole: string;
  activeVariantId: string | null;
  identitySnapshot: ResumeBuilderIdentitySnapshot;
  selection: ResumeBuilderSelection;
  structuralHistory: ResumeBuilderStructuralHistory;
  lastEvents: ResumeBuilderEvent[];
  lastTransactionId: string | null;
  commandSequence: number;
};

type DraftSnapshot = Pick<
  ResumeBuilderEditorState,
  "markdown" | "document" | "contentSource" | "settings" | "hiddenSections" | "title" | "targetRole" | "activeVariantId"
> & { identitySnapshot?: ResumeBuilderIdentitySnapshot };

export type ResumeBuilderCommand =
  | { type: "UPDATE_MARKDOWN"; markdown: string; reason: ResumeBuilderContentReason; identitySnapshot?: ResumeBuilderIdentitySnapshot; selection?: ResumeBuilderSelection; sectionId?: string; textUndoDepth?: number }
  | { type: "REPLACE_DOCUMENT"; document: CanonicalResumeDocument; markdown: string; reason: ResumeBuilderContentReason; identitySnapshot?: ResumeBuilderIdentitySnapshot; textUndoDepth?: number }
  | { type: "UPDATE_TITLE"; title: string }
  | { type: "UPDATE_TARGET_ROLE"; targetRole: string }
  | { type: "UPDATE_SETTINGS"; settings: ResumeBuilderSettings }
  | { type: "UPDATE_SELECTION"; selection: ResumeBuilderSelection }
  | { type: "UPDATE_HOVER"; blockId: string | null }
  | { type: "UPDATE_FOCUS"; blockId: string | null }
  | { type: "HIDE_SECTION"; key: string; sectionId: string; sectionMarkdown: string; markdown: string; identitySnapshot: ResumeBuilderIdentitySnapshot; textUndoDepth?: number }
  | { type: "RESTORE_SECTION"; key: string; sectionId: string; markdown: string; identitySnapshot: ResumeBuilderIdentitySnapshot; textUndoDepth?: number }
  | { type: "SELECT_VARIANT"; variantId: string | null }
  | { type: "HYDRATE_DRAFT"; draft: DraftSnapshot; reason: "save" | "variant_restore" }
  | { type: "RESET_TO_BASE"; document: CanonicalResumeDocument; markdown: string }
  | { type: "UNDO_STRUCTURAL" }
  | { type: "REDO_STRUCTURAL" }
  | { type: "AUTOSAVE_STARTED" }
  | { type: "AUTOSAVE_COMPLETED" }
  | { type: "CONFLICT_DETECTED" };

export type ResumeBuilderTransaction = {
  type: "TRANSACT";
  id: string;
  command: ResumeBuilderCommand;
};

export type ResumeBuilderAction = ResumeBuilderCommand | ResumeBuilderTransaction;

export type ResumeBuilderEvent =
  | { type: "builder.content.changed"; sequence: number; source: ResumeBuilderContentSource; reason: ResumeBuilderContentReason }
  | { type: "builder.block.edited"; sequence: number; blockId: string }
  | { type: "builder.section.moved"; sequence: number; sectionId: string }
  | { type: "builder.section.hidden"; sequence: number; sectionId: string }
  | { type: "builder.section.restored"; sequence: number; sectionId: string }
  | { type: "builder.selection.changed"; sequence: number; sectionId: string | null; blockId: string | null }
  | { type: "builder.resume.changed"; sequence: number; source: ResumeBuilderContentSource }
  | { type: "builder.history.updated"; sequence: number; canUndo: boolean; canRedo: boolean }
  | { type: "builder.metadata.changed"; sequence: number; field: "title" | "target_role" | "settings" }
  | { type: "builder.variant.selected"; sequence: number; selected: boolean }
  | { type: "builder.draft.hydrated"; sequence: number; reason: "save" | "variant_restore" }
  | { type: "builder.draft.reset"; sequence: number }
  | { type: "builder.autosave.started"; sequence: number }
  | { type: "builder.autosave.completed"; sequence: number }
  | { type: "builder.conflict.detected"; sequence: number }
  | { type: "builder.transaction.rejected"; sequence: number };

export type ResumeBuilderTransition = {
  state: ResumeBuilderEditorState;
  events: ResumeBuilderEvent[];
};

const EMPTY_SELECTION: ResumeBuilderSelection = {
  sectionId: null,
  blockId: null,
  anchorBlockId: null,
  headBlockId: null,
  anchor: 0,
  head: 0,
  anchorOffset: 0,
  headOffset: 0,
  activeInspector: "document",
  hoveredBlockId: null,
  focusedBlockId: null,
  selectedIds: [],
};

const MAX_STRUCTURAL_HISTORY = 50;

function structuralSnapshot(state: ResumeBuilderEditorState, textUndoDepth: number): ResumeBuilderStructuralSnapshot {
  return {
    markdown: state.markdown,
    document: state.document,
    contentSource: state.contentSource,
    hiddenSections: state.hiddenSections,
    identitySnapshot: state.identitySnapshot,
    selection: state.selection,
    textUndoDepth,
  };
}

function pushStructuralHistory(state: ResumeBuilderEditorState, textUndoDepth = 0): ResumeBuilderStructuralHistory {
  return {
    past: [...state.structuralHistory.past, structuralSnapshot(state, textUndoDepth)].slice(-MAX_STRUCTURAL_HISTORY),
    future: [],
  };
}

function isStructuralReason(reason: ResumeBuilderContentReason): boolean {
  return reason !== "typing" && reason !== "server_reconcile";
}

function sameSelection(left: ResumeBuilderSelection, right: ResumeBuilderSelection): boolean {
  return left.sectionId === right.sectionId
    && left.blockId === right.blockId
    && left.anchorBlockId === right.anchorBlockId
    && left.headBlockId === right.headBlockId
    && left.anchor === right.anchor
    && left.head === right.head
    && left.anchorOffset === right.anchorOffset
    && left.headOffset === right.headOffset
    && left.activeInspector === right.activeInspector
    && left.hoveredBlockId === right.hoveredBlockId
    && left.focusedBlockId === right.focusedBlockId
    && left.selectedIds.join("|") === right.selectedIds.join("|");
}

export function createResumeBuilderEditorState(state: ResumeBuilderState): ResumeBuilderEditorState {
  const markdown = state.draft?.markdown ?? state.baseMarkdown;
  const document = state.draft?.document ?? state.baseDocument;
  return {
    markdown,
    document,
    contentSource: "document",
    settings: normalizeBuilderSettings(state.draft?.settings ?? state.baseDocument.presentation ?? DEFAULT_BUILDER_SETTINGS),
    hiddenSections: state.draft?.hiddenSections ?? {},
    title: state.draft?.title ?? "Master Resume Draft",
    targetRole: state.targetRole ?? state.baseDocument.basics.headline ?? "",
    activeVariantId: state.draft?.activeVariantId ?? null,
    identitySnapshot: createResumeEditorIdentitySnapshot(markdown, document).identity,
    selection: EMPTY_SELECTION,
    structuralHistory: { past: [], future: [] },
    lastEvents: [],
    lastTransactionId: null,
    commandSequence: 0,
  };
}

function validBuilderId(value: string | null): boolean {
  return value === null || /^[a-z0-9:_-]{3,180}$/i.test(value);
}

export function validateResumeBuilderCommand(command: ResumeBuilderCommand, documentId?: string): string[] {
  const errors: string[] = [];
  if ("markdown" in command && command.markdown.length > 120_000) errors.push("Resume markdown exceeds the editor limit.");
  if (command.type === "UPDATE_TITLE" && command.title.length > 100) errors.push("Resume title exceeds the editor limit.");
  if (command.type === "UPDATE_TARGET_ROLE" && command.targetRole.length > 160) errors.push("Target role exceeds the editor limit.");
  const selection = command.type === "UPDATE_SELECTION" ? command.selection : command.type === "UPDATE_MARKDOWN" ? command.selection : undefined;
  if (selection && (
    [selection.anchor, selection.head, selection.anchorOffset, selection.headOffset].some((value) => !Number.isInteger(value) || value < 0 || value > 500_000)
    || ![selection.sectionId, selection.blockId, selection.anchorBlockId, selection.headBlockId, selection.hoveredBlockId, selection.focusedBlockId].every(validBuilderId)
    || selection.selectedIds.length > 200
    || !selection.selectedIds.every((id) => validBuilderId(id))
    || new Set(selection.selectedIds).size !== selection.selectedIds.length
  )) errors.push("Editor selection is invalid.");
  const identitySnapshot = "identitySnapshot" in command ? command.identitySnapshot : undefined;
  const expectedDocumentId = command.type === "REPLACE_DOCUMENT" ? command.document.documentId : documentId;
  if (identitySnapshot && !isResumeBuilderIdentitySnapshot(identitySnapshot, expectedDocumentId)) errors.push("Editor identity snapshot is invalid.");
  if ("textUndoDepth" in command && command.textUndoDepth !== undefined && (!Number.isInteger(command.textUndoDepth) || command.textUndoDepth < 0 || command.textUndoDepth > 100_000)) errors.push("Editor history depth is invalid.");
  return errors;
}

export function shouldUndoBuilderStructure(history: ResumeBuilderStructuralHistory, textUndoDepth: number): boolean {
  const boundary = history.past.at(-1)?.textUndoDepth;
  return boundary !== undefined && textUndoDepth <= boundary;
}

export function shouldRedoBuilderStructure(history: ResumeBuilderStructuralHistory, textRedoDepth: number): boolean {
  return history.future.length > 0 && textRedoDepth === 0;
}

export function createResumeBuilderTransaction(
  command: ResumeBuilderCommand,
): ResumeBuilderTransaction {
  return { type: "TRANSACT", id: globalThis.crypto.randomUUID(), command };
}

export function transitionResumeBuilderState(
  state: ResumeBuilderEditorState,
  command: ResumeBuilderCommand,
  transactionId = `builder:${state.commandSequence + 1}`,
): ResumeBuilderTransition {
  const sequence = state.commandSequence + 1;
  const finish = (
    next: ResumeBuilderEditorState,
    events: ResumeBuilderEvent[],
  ): ResumeBuilderTransition => ({
    state: { ...next, commandSequence: sequence, lastEvents: events, lastTransactionId: transactionId },
    events,
  });

  if (validateResumeBuilderCommand(command, state.document.documentId).length) {
    const events: ResumeBuilderEvent[] = [{ type: "builder.transaction.rejected", sequence }];
    return finish(state, events);
  }

  switch (command.type) {
    case "UPDATE_MARKDOWN": {
      if (state.markdown === command.markdown && (!command.selection || sameSelection(state.selection, command.selection))) return { state, events: [] };
      const structural = isStructuralReason(command.reason);
      const selection = command.selection ?? state.selection;
      const next = {
        ...state,
        markdown: command.markdown,
        contentSource: "markdown" as const,
        identitySnapshot: command.identitySnapshot ?? state.identitySnapshot,
        selection,
        structuralHistory: structural ? pushStructuralHistory(state, command.textUndoDepth) : state.structuralHistory,
      };
      const events: ResumeBuilderEvent[] = [
        { type: "builder.content.changed", sequence, source: "markdown", reason: command.reason },
        { type: "builder.resume.changed", sequence, source: "markdown" },
      ];
      if (selection.blockId && command.reason === "typing") events.push({ type: "builder.block.edited", sequence, blockId: selection.blockId });
      if (command.reason === "section_reordered" && command.sectionId) events.push({ type: "builder.section.moved", sequence, sectionId: command.sectionId });
      if (structural) events.push({ type: "builder.history.updated", sequence, canUndo: true, canRedo: false });
      return finish(next, events);
    }
    case "REPLACE_DOCUMENT": {
      const structuralHistory = isStructuralReason(command.reason) ? pushStructuralHistory(state, command.textUndoDepth) : state.structuralHistory;
      const identitySnapshot = command.identitySnapshot
        ?? createResumeEditorIdentitySnapshot(command.markdown, command.document, state.identitySnapshot).identity;
      const events: ResumeBuilderEvent[] = [
        { type: "builder.content.changed", sequence, source: "document", reason: command.reason },
        { type: "builder.resume.changed", sequence, source: "document" },
        { type: "builder.history.updated", sequence, canUndo: structuralHistory.past.length > 0, canRedo: false },
      ];
      return finish({ ...state, document: command.document, markdown: command.markdown, contentSource: "document", identitySnapshot, structuralHistory }, events);
    }
    case "UPDATE_TITLE": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.metadata.changed", sequence, field: "title" }];
      return finish({ ...state, title: command.title }, events);
    }
    case "UPDATE_TARGET_ROLE": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.metadata.changed", sequence, field: "target_role" }];
      return finish({ ...state, targetRole: command.targetRole }, events);
    }
    case "UPDATE_SETTINGS": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.metadata.changed", sequence, field: "settings" }];
      return finish({ ...state, settings: normalizeBuilderSettings(command.settings) }, events);
    }
    case "UPDATE_SELECTION": {
      if (sameSelection(state.selection, command.selection)) return { state, events: [] };
      const events: ResumeBuilderEvent[] = [{ type: "builder.selection.changed", sequence, sectionId: command.selection.sectionId, blockId: command.selection.blockId }];
      return finish({ ...state, selection: command.selection }, events);
    }
    case "UPDATE_HOVER":
      return transitionResumeBuilderState(state, { type: "UPDATE_SELECTION", selection: { ...state.selection, hoveredBlockId: command.blockId } }, transactionId);
    case "UPDATE_FOCUS":
      return transitionResumeBuilderState(state, { type: "UPDATE_SELECTION", selection: { ...state.selection, focusedBlockId: command.blockId } }, transactionId);
    case "HIDE_SECTION": {
      const structuralHistory = pushStructuralHistory(state, command.textUndoDepth);
      const selection = state.selection.sectionId === command.sectionId ? { ...state.selection, sectionId: null, blockId: null, anchorBlockId: null, headBlockId: null, selectedIds: [], activeInspector: "document" as const } : state.selection;
      const events: ResumeBuilderEvent[] = [
        { type: "builder.content.changed", sequence, source: "markdown", reason: "section_hidden" },
        { type: "builder.section.hidden", sequence, sectionId: command.sectionId },
        { type: "builder.resume.changed", sequence, source: "markdown" },
        { type: "builder.history.updated", sequence, canUndo: true, canRedo: false },
      ];
      return finish({ ...state, markdown: command.markdown, contentSource: "markdown", hiddenSections: { ...state.hiddenSections, [command.key]: command.sectionMarkdown }, identitySnapshot: command.identitySnapshot, selection, structuralHistory }, events);
    }
    case "RESTORE_SECTION": {
      const hiddenSections = { ...state.hiddenSections };
      delete hiddenSections[command.key];
      const structuralHistory = pushStructuralHistory(state, command.textUndoDepth);
      const events: ResumeBuilderEvent[] = [
        { type: "builder.content.changed", sequence, source: "markdown", reason: "section_restored" },
        { type: "builder.section.restored", sequence, sectionId: command.sectionId },
        { type: "builder.resume.changed", sequence, source: "markdown" },
        { type: "builder.history.updated", sequence, canUndo: true, canRedo: false },
      ];
      return finish({ ...state, markdown: command.markdown, contentSource: "markdown", hiddenSections, identitySnapshot: command.identitySnapshot, structuralHistory }, events);
    }
    case "SELECT_VARIANT": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.variant.selected", sequence, selected: command.variantId !== null }];
      return finish({ ...state, activeVariantId: command.variantId }, events);
    }
    case "HYDRATE_DRAFT": {
      const identitySnapshot = command.draft.identitySnapshot
        ?? createResumeEditorIdentitySnapshot(command.draft.markdown, command.draft.document, state.identitySnapshot).identity;
      const events: ResumeBuilderEvent[] = [{ type: "builder.draft.hydrated", sequence, reason: command.reason }];
      return finish({ ...state, ...command.draft, identitySnapshot }, events);
    }
    case "RESET_TO_BASE": {
      const identitySnapshot = createResumeEditorIdentitySnapshot(command.markdown, command.document).identity;
      const events: ResumeBuilderEvent[] = [{ type: "builder.draft.reset", sequence }];
      const settings = normalizeBuilderSettings(command.document.presentation ?? DEFAULT_BUILDER_SETTINGS);
      return finish({ ...state, markdown: command.markdown, document: command.document, contentSource: "document", settings, hiddenSections: {}, activeVariantId: null, identitySnapshot, selection: EMPTY_SELECTION, structuralHistory: { past: [], future: [] } }, events);
    }
    case "UNDO_STRUCTURAL": {
      const previous = state.structuralHistory.past.at(-1);
      if (!previous) return { state, events: [] };
      const structuralHistory = { past: state.structuralHistory.past.slice(0, -1), future: [structuralSnapshot(state, previous.textUndoDepth), ...state.structuralHistory.future].slice(0, MAX_STRUCTURAL_HISTORY) };
      const events: ResumeBuilderEvent[] = [{ type: "builder.history.updated", sequence, canUndo: structuralHistory.past.length > 0, canRedo: true }];
      return finish({ ...state, ...previous, structuralHistory }, events);
    }
    case "REDO_STRUCTURAL": {
      const nextSnapshot = state.structuralHistory.future[0];
      if (!nextSnapshot) return { state, events: [] };
      const structuralHistory = { past: [...state.structuralHistory.past, structuralSnapshot(state, nextSnapshot.textUndoDepth)].slice(-MAX_STRUCTURAL_HISTORY), future: state.structuralHistory.future.slice(1) };
      const events: ResumeBuilderEvent[] = [{ type: "builder.history.updated", sequence, canUndo: true, canRedo: structuralHistory.future.length > 0 }];
      return finish({ ...state, ...nextSnapshot, structuralHistory }, events);
    }
    case "AUTOSAVE_STARTED": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.autosave.started", sequence }];
      return finish(state, events);
    }
    case "AUTOSAVE_COMPLETED": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.autosave.completed", sequence }];
      return finish(state, events);
    }
    case "CONFLICT_DETECTED": {
      const events: ResumeBuilderEvent[] = [{ type: "builder.conflict.detected", sequence }];
      return finish(state, events);
    }
  }
}

export function resumeBuilderEditorReducer(
  state: ResumeBuilderEditorState,
  action: ResumeBuilderAction,
): ResumeBuilderEditorState {
  const command = action.type === "TRANSACT" ? action.command : action;
  const transactionId = action.type === "TRANSACT" ? action.id : undefined;
  return transitionResumeBuilderState(state, command, transactionId).state;
}
