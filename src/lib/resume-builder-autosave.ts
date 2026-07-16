import type { ResumeBuilderSelection } from "./resume-builder-state";
import { splitResumeMarkdown } from "./resume-variants";

export type ResumeBuilderSaveState =
  | "saved"
  | "saved_just_now"
  | "unsaved"
  | "saving"
  | "offline"
  | "sync_pending"
  | "conflict"
  | "save_failed";

export type ResumeBuilderRecoveryContext = {
  version: "1.0";
  documentId: string;
  selection: ResumeBuilderSelection;
  mobileSurface: "outline" | "document" | "tools";
  contentSection: "basics" | "summary" | "experience" | "education" | "projects" | "skills" | "credentials";
  versionView: "variants" | "history";
  canvasView: "preview" | "edit";
  zoom: "fit" | "100";
  canvasScrollTop: number;
  canvasScrollLeft: number;
  savedAt: string;
};

export type ResumeBuilderConflictSummary = {
  localWordCount: number;
  remoteWordCount: number;
  changedSections: string[];
  onlyLocalSections: string[];
  onlyRemoteSections: string[];
  headerChanged: boolean;
};

const TRANSIENT_SAVE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);
const BASE_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 30_000;
const MAX_RECOVERY_CONTEXT_LENGTH = 64_000;
const MAX_CANVAS_SCROLL = 500_000;
const BUILDER_ID_PATTERN = /^[a-z0-9:_-]{3,180}$/i;
const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const RECOVERY_KEYS: (keyof ResumeBuilderRecoveryContext)[] = [
  "version",
  "documentId",
  "selection",
  "mobileSurface",
  "contentSection",
  "versionView",
  "canvasView",
  "zoom",
  "canvasScrollTop",
  "canvasScrollLeft",
  "savedAt",
];

const SELECTION_KEYS: (keyof ResumeBuilderSelection)[] = [
  "sectionId",
  "blockId",
  "anchorBlockId",
  "headBlockId",
  "anchor",
  "head",
  "anchorOffset",
  "headOffset",
  "activeInspector",
  "hoveredBlockId",
  "focusedBlockId",
  "selectedIds",
];

export function isResumeBuilderDraftDirtyState(state: ResumeBuilderSaveState): boolean {
  return state !== "saved" && state !== "saved_just_now";
}

export function shouldRetryResumeBuilderSave(status: number | null, retryable?: boolean): boolean {
  if (status === null) return retryable !== false;
  return retryable !== false && TRANSIENT_SAVE_STATUSES.has(status);
}

function retryAfterDelayMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > 128) return null;

  if (/^\d+$/.test(normalized)) {
    const seconds = Number(normalized);
    if (!Number.isSafeInteger(seconds)) return null;
    return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
  }

  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp)) return null;
  return Math.min(Math.max(0, timestamp - Date.now()), MAX_RETRY_DELAY_MS);
}

export function resumeBuilderRetryDelayMs(attempt: number, retryAfterHeader?: string | null): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  const backoff = Math.min(BASE_RETRY_DELAY_MS * 2 ** Math.min(safeAttempt, 30), MAX_RETRY_DELAY_MS);
  const retryAfter = retryAfterDelayMs(retryAfterHeader);
  return retryAfter === null ? backoff : Math.max(backoff, retryAfter);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys<T extends string>(value: Record<string, unknown>, keys: readonly T[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.includes(value as T);
}

function isBuilderId(value: unknown): value is string {
  return typeof value === "string" && BUILDER_ID_PATTERN.test(value);
}

function isNullableBuilderId(value: unknown): value is string | null {
  return value === null || isBuilderId(value);
}

function isSelectionOffset(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 500_000;
}

function parseSelection(value: unknown): ResumeBuilderSelection | null {
  if (!isRecord(value) || !hasExactKeys(value, SELECTION_KEYS)) return null;
  if (!isNullableBuilderId(value.sectionId)
    || !isNullableBuilderId(value.blockId)
    || !isNullableBuilderId(value.anchorBlockId)
    || !isNullableBuilderId(value.headBlockId)
    || !isSelectionOffset(value.anchor)
    || !isSelectionOffset(value.head)
    || !isSelectionOffset(value.anchorOffset)
    || !isSelectionOffset(value.headOffset)
    || !isOneOf(value.activeInspector, ["document", "review", "content", "design", "ai", "versions"])
    || !isNullableBuilderId(value.hoveredBlockId)
    || !isNullableBuilderId(value.focusedBlockId)
    || !Array.isArray(value.selectedIds)
    || value.selectedIds.length > 200
    || !value.selectedIds.every(isBuilderId)
    || new Set(value.selectedIds).size !== value.selectedIds.length) return null;

  return {
    sectionId: value.sectionId,
    blockId: value.blockId,
    anchorBlockId: value.anchorBlockId,
    headBlockId: value.headBlockId,
    anchor: value.anchor,
    head: value.head,
    anchorOffset: value.anchorOffset,
    headOffset: value.headOffset,
    activeInspector: value.activeInspector,
    hoveredBlockId: value.hoveredBlockId,
    focusedBlockId: value.focusedBlockId,
    selectedIds: value.selectedIds,
  };
}

function isCanvasScroll(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_CANVAS_SCROLL;
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

export function parseResumeBuilderRecoveryContext(
  raw: string | null,
  expectedDocumentId: string,
): ResumeBuilderRecoveryContext | null {
  if (!raw
    || raw.length > MAX_RECOVERY_CONTEXT_LENGTH
    || !isBuilderId(expectedDocumentId)) return null;

  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)
      || !hasExactKeys(value, RECOVERY_KEYS)
      || value.version !== "1.0"
      || value.documentId !== expectedDocumentId
      || !isBuilderId(value.documentId)
      || !isOneOf(value.mobileSurface, ["outline", "document", "tools"])
      || !isOneOf(value.contentSection, ["basics", "summary", "experience", "education", "projects", "skills", "credentials"])
      || !isOneOf(value.versionView, ["variants", "history"])
      || !isOneOf(value.canvasView, ["preview", "edit"])
      || !isOneOf(value.zoom, ["fit", "100"])
      || !isCanvasScroll(value.canvasScrollTop)
      || !isCanvasScroll(value.canvasScrollLeft)
      || !isIsoTimestamp(value.savedAt)) return null;

    const selection = parseSelection(value.selection);
    if (!selection) return null;

    return {
      version: "1.0",
      documentId: value.documentId,
      selection,
      mobileSurface: value.mobileSurface,
      contentSection: value.contentSection,
      versionView: value.versionView,
      canvasView: value.canvasView,
      zoom: value.zoom,
      canvasScrollTop: value.canvasScrollTop,
      canvasScrollLeft: value.canvasScrollLeft,
      savedAt: value.savedAt,
    };
  } catch {
    return null;
  }
}

function resumeMarkdownWordCount(markdown: string): number {
  return markdown.replace(/[#*_`>|-]/g, " ").trim().split(/\s+/).filter(Boolean).length;
}

export function summarizeResumeBuilderConflict(
  localMarkdown: string,
  remoteMarkdown: string,
): ResumeBuilderConflictSummary {
  const local = splitResumeMarkdown(localMarkdown);
  const remote = splitResumeMarkdown(remoteMarkdown);
  const localSections = new Map(local.sections.map((section) => [section.key, section]));
  const remoteSections = new Map(remote.sections.map((section) => [section.key, section]));

  return {
    localWordCount: resumeMarkdownWordCount(localMarkdown),
    remoteWordCount: resumeMarkdownWordCount(remoteMarkdown),
    changedSections: local.sections
      .filter((section) => remoteSections.has(section.key) && remoteSections.get(section.key)?.markdown !== section.markdown)
      .map((section) => section.heading),
    onlyLocalSections: local.sections
      .filter((section) => !remoteSections.has(section.key))
      .map((section) => section.heading),
    onlyRemoteSections: remote.sections
      .filter((section) => !localSections.has(section.key))
      .map((section) => section.heading),
    headerChanged: local.header !== remote.header,
  };
}
