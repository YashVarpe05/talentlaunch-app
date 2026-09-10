"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Extension } from "@tiptap/core";
import { redoDepth, undoDepth } from "@tiptap/pm/history";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Check,
  ChevronLeft,
  ChevronRight,
  Heading1,
  Heading2,
  Indent,
  Italic,
  List,
  ListPlus,
  Link2,
  LoaderCircle,
  Outdent,
  ScanSearch,
  Sparkles,
  X,
} from "lucide-react";
import {
  inlineMarkdownToTiptapContent,
  markdownToTiptapDoc,
  tiptapDocToIdentitySnapshot,
  tiptapDocToMarkdown,
} from "@/lib/resume-editor-doc";
import { ResumeNodeIdentity } from "@/lib/resume-editor-node-identity";
import type { ResumeBuilderIdentitySnapshot } from "@/lib/resume-builder-contract";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import type { ResumeBuilderSelection } from "@/lib/resume-builder-state";
import { getResumePrintLayout, resumePointsToCssPixels } from "@/lib/resume-templates";
import type {
  EditorBulletStyle,
  EditorContactAlignment,
  EditorDensity,
  EditorFont,
  EditorFontSize,
  EditorHeadingCase,
  EditorHeadingStyle,
  EditorLineHeight,
  EditorMargin,
  EditorRulePosition,
} from "@/lib/resume-templates";
import { buildResumeWordDiff, type ResumeImprovementKind, type ResumeImprovementTechnique } from "@/lib/resume-improvement";
import { nextResumeQualityBlockId, type ResumeDocumentQualityMarker } from "@/lib/resume-builder-quality";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export type EditorAiPreset = { label: string; kind: ResumeImprovementKind; technique: ResumeImprovementTechnique };
export type DocumentPageMetrics = { pages: number; utilization: number };
export type DocumentQualityState = "waiting" | "analyzing" | "ready" | "error";
export type DocumentFocusRequest = { id: number; text: string; section?: string | null; occurrence?: number };
export type DocumentEditorCommand = { id: number; type: "undo" | "redo" | "improve" };
export type DocumentEditorHistoryState = { canUndo: boolean; canRedo: boolean; undoDepth: number; redoDepth: number };
export type DocumentEditorChange = {
  identitySnapshot: ResumeBuilderIdentitySnapshot;
  selection: ResumeBuilderSelection;
};

export type {
  EditorBulletStyle,
  EditorContactAlignment,
  EditorDensity,
  EditorFont,
  EditorFontSize,
  EditorHeadingCase,
  EditorHeadingStyle,
  EditorLineHeight,
  EditorMargin,
  EditorRulePosition,
} from "@/lib/resume-templates";

type EditorBlockRange = { id: string; sectionId: string | null; from: number; to: number };

const INLINE_AI_ACTIONS = [
  ["Improve bullet", "Rewrite"],
  ["XYZ bullet", "Show impact"],
  ["Improve ATS", "ATS"],
  ["Improve grammar", "Grammar"],
] as const;

const resumeActiveSelectionKey = new PluginKey("resumeActiveSelection");
const ResumeActiveSelection = Extension.create({
  name: "resumeActiveSelection",
  addProseMirrorPlugins() {
    return [new Plugin({
      key: resumeActiveSelectionKey,
      props: {
        decorations(state) {
          const { $from } = state.selection;
          const node = $from.parent;
          if (!node.isTextblock || typeof node.attrs.resumeId !== "string") return DecorationSet.empty;
          const position = $from.before($from.depth);
          return DecorationSet.create(state.doc, [
            Decoration.node(position, position + node.nodeSize, { "data-editor-active": "true" }),
          ]);
        },
      },
    })];
  },
});

function inlineAiActions(actions: EditorAiPreset[]): Array<{ label: string; preset: EditorAiPreset }> {
  return INLINE_AI_ACTIONS.flatMap(([presetLabel, label]) => {
    const preset = actions.find((action) => action.label === presetLabel);
    return preset ? [{ label, preset }] : [];
  });
}

function qualityCategoryLabel(categoryId: string): string {
  if (categoryId === "section_quality") return "Sections";
  return categoryId.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function editorBlockRanges(editor: Editor): EditorBlockRange[] {
  const ranges: EditorBlockRange[] = [];
  let sectionId: string | null = null;
  editor.state.doc.descendants((node, position) => {
    if (!node.isTextblock) return true;
    const id = typeof node.attrs.resumeId === "string" ? node.attrs.resumeId : null;
    if (!id) return true;
    if (node.type.name === "heading" && Number(node.attrs.level) === 2) sectionId = id;
    ranges.push({ id, sectionId, from: position + 1, to: position + 1 + node.content.size });
    return true;
  });
  return ranges;
}

function readEditorSelection(editor: Editor, previous: ResumeBuilderSelection | null): ResumeBuilderSelection {
  const selection = editor.state.selection;
  const ranges = editorBlockRanges(editor);
  const anchorRange = ranges.find((range) => selection.anchor >= range.from && selection.anchor <= range.to) ?? null;
  const headRange = ranges.find((range) => selection.head >= range.from && selection.head <= range.to) ?? anchorRange;
  const low = Math.min(selection.from, selection.to);
  const high = Math.max(selection.from, selection.to);
  const selectedIds = ranges.filter((range) => range.to >= low && range.from <= high).map((range) => range.id);
  return {
    sectionId: anchorRange?.sectionId ?? null,
    blockId: anchorRange?.id ?? null,
    anchorBlockId: anchorRange?.id ?? null,
    headBlockId: headRange?.id ?? null,
    anchor: selection.anchor,
    head: selection.head,
    anchorOffset: anchorRange ? Math.max(0, selection.anchor - anchorRange.from) : 0,
    headOffset: headRange ? Math.max(0, selection.head - headRange.from) : 0,
    activeInspector: previous?.activeInspector ?? "document",
    hoveredBlockId: previous?.hoveredBlockId ?? null,
    focusedBlockId: editor.isFocused ? anchorRange?.id ?? null : previous?.focusedBlockId ?? null,
    selectedIds,
  };
}

function restoreEditorSelection(editor: Editor, selection: ResumeBuilderSelection): ResumeBuilderSelection {
  const ranges = editorBlockRanges(editor);
  const anchor = ranges.find((range) => range.id === (selection.anchorBlockId ?? selection.blockId))
    ?? ranges.find((range) => range.sectionId === selection.sectionId)
    ?? ranges[0];
  const head = ranges.find((range) => range.id === (selection.headBlockId ?? selection.blockId)) ?? anchor;
  if (!anchor || !head) {
    return {
      ...selection,
      sectionId: null,
      blockId: null,
      anchorBlockId: null,
      headBlockId: null,
      anchor: 0,
      head: 0,
      anchorOffset: 0,
      headOffset: 0,
      focusedBlockId: null,
      selectedIds: [],
    };
  }
  const anchorPosition = Math.min(anchor.to, anchor.from + selection.anchorOffset);
  const headPosition = Math.min(head.to, head.from + selection.headOffset);
  const transaction = editor.state.tr.setSelection(TextSelection.create(editor.state.doc, anchorPosition, headPosition));
  editor.view.dispatch(transaction.setMeta("addToHistory", false));
  return readEditorSelection(editor, selection);
}

export function DocumentEditor({
  markdown,
  onChange,
  document,
  identitySnapshot,
  selection,
  onSelectionChange,
  onHoverChange,
  onFocusChange,
  jdText,
  targetRole = "",
  canAi,
  onError,
  revision = 0,
  density = "comfortable",
  font = "droid",
  bulletStyle = "dot",
  margin = "normal",
  lineHeight = "normal",
  headingCase = "uppercase",
  headingStyle = "ruled",
  rulePosition = "below",
  contactLines = "4",
  centerBlock = "2",
  canvasZoom = "fit",
  accentColor = "#1a5aa8",
  fontSize = "normal",
  contactAlignment = "center",
  aiPreset = { label: "Improve line", kind: "bullet", technique: "direct" },
  aiActions = [],
  onAiPresetChange,
  qualityMarkers = [],
  qualityState = "waiting",
  onQualityMarkerActivate,
  onPageMetrics,
  focusRequest,
  commandRequest,
  onHistoryStateChange,
}: {
  markdown: string;
  onChange: (md: string, change?: DocumentEditorChange) => void;
  document?: CanonicalResumeDocument | null;
  identitySnapshot?: ResumeBuilderIdentitySnapshot | null;
  selection?: ResumeBuilderSelection | null;
  onSelectionChange?: (selection: ResumeBuilderSelection) => void;
  onHoverChange?: (blockId: string | null) => void;
  onFocusChange?: (blockId: string | null) => void;
  jdText: string;
  targetRole?: string;
  canAi: boolean;
  onError: (msg: string) => void;
  revision?: number;
  density?: EditorDensity;
  font?: EditorFont;
  bulletStyle?: EditorBulletStyle;
  margin?: EditorMargin;
  lineHeight?: EditorLineHeight;
  headingCase?: EditorHeadingCase;
  headingStyle?: EditorHeadingStyle;
  rulePosition?: EditorRulePosition;
  contactLines?: string;
  centerBlock?: string;
  canvasZoom?: "fit" | "100";
  accentColor?: string;
  fontSize?: EditorFontSize;
  contactAlignment?: EditorContactAlignment;
  aiPreset?: EditorAiPreset;
  aiActions?: EditorAiPreset[];
  onAiPresetChange?: (preset: EditorAiPreset) => void;
  qualityMarkers?: ResumeDocumentQualityMarker[];
  qualityState?: DocumentQualityState;
  onQualityMarkerActivate?: (recommendationId: string) => void;
  onPageMetrics?: (metrics: DocumentPageMetrics) => void;
  focusRequest?: DocumentFocusRequest | null;
  commandRequest?: DocumentEditorCommand | null;
  onHistoryStateChange?: (state: DocumentEditorHistoryState) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const lastRevision = useRef(revision);
  const pageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const lastCommandRequest = useRef(0);
  const improvementRequest = useRef<{ id: number; controller: AbortController } | null>(null);
  const historyStateChangeRef = useRef(onHistoryStateChange);
  const onChangeRef = useRef(onChange);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const onHoverChangeRef = useRef(onHoverChange);
  const onFocusChangeRef = useRef(onFocusChange);
  const selectionRef = useRef(selection ?? null);
  const documentRef = useRef(document ?? null);
  const identityRef = useRef(identitySnapshot ?? null);
  const selectionFrame = useRef(0);
  const hydrationFrame = useRef(0);
  const hydratedEditor = useRef<Editor | null>(null);
  const lastHoveredBlock = useRef<string | null>(null);
  const lastHistoryState = useRef<DocumentEditorHistoryState>({ canUndo: false, canRedo: false, undoDepth: 0, redoDepth: 0 });
  const [canvasLayout, setCanvasLayout] = useState({ scale: 1, height: 1123, offset: 0 });
  const [busy, setBusy] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState(selection?.blockId ?? null);
  const [qualityMapEnabled, setQualityMapEnabled] = useState(true);
  const [qualityCategory, setQualityCategory] = useState("all");
  const [pendingLine, setPendingLine] = useState<{
    blockId: string;
    from: number;
    to: number;
    nodeType: string;
    attrs: Record<string, unknown>;
    before: string;
    after: string;
    marker: ResumeDocumentQualityMarker | null;
  } | null>(null);
  const qualityCategories = useMemo(
    () => [...new Set(qualityMarkers.map((marker) => marker.categoryId))],
    [qualityMarkers],
  );
  const activeQualityCategory = qualityCategory === "all" || qualityCategories.includes(qualityCategory) ? qualityCategory : "all";
  const visibleQualityMarkers = useMemo(
    () => activeQualityCategory === "all" ? qualityMarkers : qualityMarkers.filter((marker) => marker.categoryId === activeQualityCategory),
    [activeQualityCategory, qualityMarkers],
  );
  const qualityCounts = useMemo(() => ({
    issue: visibleQualityMarkers.filter((marker) => marker.tone === "issue").length,
    watch: visibleQualityMarkers.filter((marker) => marker.tone === "watch").length,
    strong: visibleQualityMarkers.filter((marker) => marker.tone === "strong").length,
  }), [visibleQualityMarkers]);
  const selectedQuality = activeBlockId
    ? visibleQualityMarkers.find((marker) => marker.blockId === activeBlockId) ?? null
    : null;
  const displayedQuality = qualityMapEnabled ? selectedQuality : null;
  const quickAiActions = inlineAiActions(aiActions);
  const pendingDiff = useMemo(
    () => pendingLine ? buildResumeWordDiff(pendingLine.before, pendingLine.after) : [],
    [pendingLine],
  );

  const cancelSelectionFrame = useCallback(() => {
    window.cancelAnimationFrame(selectionFrame.current);
    selectionFrame.current = 0;
  }, []);

  const cancelHydrationFrame = useCallback(() => {
    window.cancelAnimationFrame(hydrationFrame.current);
    hydrationFrame.current = 0;
  }, []);

  const commit = useCallback((nextEditor: Editor) => {
    const nextSelection = readEditorSelection(nextEditor, selectionRef.current);
    const documentId = documentRef.current?.documentId ?? identityRef.current?.documentId ?? "resume-editor";
    const nextIdentity = tiptapDocToIdentitySnapshot(nextEditor.getJSON(), documentId);
    identityRef.current = nextIdentity;
    selectionRef.current = nextSelection;
    onChangeRef.current(tiptapDocToMarkdown(nextEditor.getJSON()), { identitySnapshot: nextIdentity, selection: nextSelection });
  }, []);

  const reportHistoryState = useCallback((nextEditor: Editor) => {
    const next = {
      canUndo: nextEditor.can().undo(),
      canRedo: nextEditor.can().redo(),
      undoDepth: undoDepth(nextEditor.state),
      redoDepth: redoDepth(nextEditor.state),
    };
    if (next.canUndo === lastHistoryState.current.canUndo
      && next.canRedo === lastHistoryState.current.canRedo
      && next.undoDepth === lastHistoryState.current.undoDepth
      && next.redoDepth === lastHistoryState.current.redoDepth) return;
    lastHistoryState.current = next;
    historyStateChangeRef.current?.(next);
  }, []);

  const synchronizeSelection = useCallback((nextEditor: Editor) => {
    const previous = selectionRef.current;
    const nextSelection = readEditorSelection(nextEditor, previous);
    const changed = previous?.blockId !== nextSelection.blockId
      || previous?.anchor !== nextSelection.anchor
      || previous?.head !== nextSelection.head;
    selectionRef.current = nextSelection;
    setActiveBlockId((current) => current === nextSelection.blockId ? current : nextSelection.blockId);
    if (changed) {
      cancelSelectionFrame();
      selectionFrame.current = window.requestAnimationFrame(() => {
        selectionFrame.current = 0;
        onSelectionChangeRef.current?.(nextSelection);
      });
    }
    return nextSelection;
  }, [cancelSelectionFrame]);

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        ResumeNodeIdentity,
        ResumeActiveSelection,
        StarterKit.configure({
          heading: { levels: [1, 2] },
          bulletList: { keepMarks: true, keepAttributes: false },
          orderedList: false,
          codeBlock: false,
          blockquote: false,
          horizontalRule: false,
        }),
        Placeholder.configure({
          placeholder: ({ node }) => {
            if (node.type.name === "heading") return "Section title";
            return "Add a resume line...";
          },
        }),
      ],
      content: markdownToTiptapDoc(markdown, document, identitySnapshot),
      editorProps: {
        attributes: {
          class: [
            "resume-tiptap",
            `resume-density-${density}`,
            `resume-font-${font}`,
            `resume-bullets-${bulletStyle}`,
            `resume-line-${lineHeight}`,
            `resume-heading-case-${headingCase}`,
            `resume-heading-style-${headingStyle}`,
            `resume-rule-${rulePosition}`,
            `resume-contact-lines-${contactLines}`,
            `resume-center-block-${centerBlock}`,
            `resume-size-${fontSize}`,
            `resume-contact-${contactAlignment}`,
          ].join(" "),
        },
      },
      onUpdate: ({ editor: nextEditor }) => commit(nextEditor),
      onSelectionUpdate: ({ editor: nextEditor }) => { synchronizeSelection(nextEditor); },
      onFocus: ({ editor: nextEditor }) => {
        const nextSelection = synchronizeSelection(nextEditor);
        selectionRef.current = { ...nextSelection, focusedBlockId: nextSelection.blockId };
        onFocusChangeRef.current?.(nextSelection.blockId);
      },
      onBlur: () => onFocusChangeRef.current?.(null),
      onTransaction: ({ editor: nextEditor }) => {
        synchronizeSelection(nextEditor);
        reportHistoryState(nextEditor);
      },
    },
    [],
  );

  useEffect(() => {
    onChangeRef.current = onChange;
    onSelectionChangeRef.current = onSelectionChange;
    onHoverChangeRef.current = onHoverChange;
    onFocusChangeRef.current = onFocusChange;
    if (selection && !editor?.isFocused) selectionRef.current = selection;
    documentRef.current = document ?? documentRef.current;
    identityRef.current = identitySnapshot ?? identityRef.current;
  }, [document, editor, identitySnapshot, onChange, onFocusChange, onHoverChange, onSelectionChange, selection]);

  useEffect(() => () => {
    cancelSelectionFrame();
    cancelHydrationFrame();
    improvementRequest.current?.controller.abort();
  }, [cancelHydrationFrame, cancelSelectionFrame, editor]);

  useEffect(() => {
    historyStateChangeRef.current = onHistoryStateChange;
    if (editor) {
      lastHistoryState.current = {
        canUndo: editor.can().undo(),
        canRedo: editor.can().redo(),
        undoDepth: undoDepth(editor.state),
        redoDepth: redoDepth(editor.state),
      };
      historyStateChangeRef.current?.(lastHistoryState.current);
    }
  }, [editor, onHistoryStateChange]);

  useEffect(() => {
    if (!editor) return;
    const isInitialMount = hydratedEditor.current === null;
    const isEditorMount = hydratedEditor.current !== editor;
    if (!isEditorMount && revision === lastRevision.current) return;
    hydratedEditor.current = editor;
    lastRevision.current = revision;
    cancelSelectionFrame();
    cancelHydrationFrame();
    const viewport = viewportRef.current;
    const canvas = viewport?.closest<HTMLElement>(".builder-canvas-region") ?? null;
    const scroll = {
      windowLeft: window.scrollX,
      windowTop: window.scrollY,
      viewportLeft: viewport?.scrollLeft ?? 0,
      viewportTop: viewport?.scrollTop ?? 0,
      canvasLeft: canvas?.scrollLeft ?? 0,
      canvasTop: canvas?.scrollTop ?? 0,
    };
    const preservedSelection = !isInitialMount && editor.isFocused
      ? readEditorSelection(editor, selectionRef.current)
      : selection ?? selectionRef.current ?? readEditorSelection(editor, null);
    editor
      .chain()
      .setContent(markdownToTiptapDoc(markdown, documentRef.current, identityRef.current), { emitUpdate: false })
      .setMeta("addToHistory", false)
      .run();
    const restoredSelection = restoreEditorSelection(editor, preservedSelection);
    cancelSelectionFrame();
    selectionRef.current = restoredSelection;
    setActiveBlockId(restoredSelection.blockId);
    onSelectionChangeRef.current?.(restoredSelection);
    reportHistoryState(editor);
    const restoreScroll = () => {
      if (viewport) {
        viewport.scrollLeft = scroll.viewportLeft;
        viewport.scrollTop = scroll.viewportTop;
      }
      if (canvas) {
        canvas.scrollLeft = scroll.canvasLeft;
        canvas.scrollTop = scroll.canvasTop;
      }
      window.scrollTo(scroll.windowLeft, scroll.windowTop);
    };
    restoreScroll();
    hydrationFrame.current = window.requestAnimationFrame(() => {
      hydrationFrame.current = 0;
      restoreScroll();
      const mountedSelection = readEditorSelection(editor, selectionRef.current);
      selectionRef.current = mountedSelection;
      setActiveBlockId(mountedSelection.blockId);
    });
  }, [cancelHydrationFrame, cancelSelectionFrame, editor, markdown, reportHistoryState, revision, selection]);

  useEffect(() => {
    if (!editor || !focusRequest?.text.trim()) return;
    const needle = focusRequest.text.trim().toLowerCase();
    const requestedSection = focusRequest.section?.trim().toLowerCase() ?? "";
    const requestedOccurrence = Math.max(0, focusRequest.occurrence ?? 0);
    let inSection = !requestedSection;
    let seen = 0;
    let match: { from: number; to: number } | null = null;
    editor.state.doc.descendants((node, position) => {
      if (match || !node.isTextblock) return !match;
      if (node.type.name === "heading" && Number(node.attrs.level) === 2) {
        inSection = !requestedSection || node.textContent.trim().toLowerCase() === requestedSection;
        return true;
      }
      if (!inSection) return true;
      const haystack = node.textContent.toLowerCase();
      let offset = 0;
      while (offset <= haystack.length - needle.length) {
        const index = haystack.indexOf(needle, offset);
        if (index < 0) break;
        if (seen === requestedOccurrence) {
          match = { from: position + 1 + index, to: position + 1 + index + needle.length };
          return false;
        }
        seen += 1;
        offset = index + needle.length;
      }
      return !match;
    });
    if (match) editor.chain().focus().setTextSelection(match).scrollIntoView().run();
  }, [editor, focusRequest]);

  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        attributes: {
          class: [
            "resume-tiptap",
            `resume-density-${density}`,
            `resume-font-${font}`,
            `resume-bullets-${bulletStyle}`,
            `resume-line-${lineHeight}`,
            `resume-heading-case-${headingCase}`,
            `resume-heading-style-${headingStyle}`,
            `resume-rule-${rulePosition}`,
            `resume-contact-lines-${contactLines}`,
            `resume-center-block-${centerBlock}`,
            `resume-size-${fontSize}`,
            `resume-contact-${contactAlignment}`,
          ].join(" "),
        },
      },
    });
  }, [bulletStyle, centerBlock, contactAlignment, contactLines, density, editor, font, fontSize, headingCase, headingStyle, lineHeight, rulePosition]);

  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const markers = new Map((qualityMapEnabled ? visibleQualityMarkers : []).map((marker) => [marker.blockId, marker]));
    const nodes = page.querySelectorAll<HTMLElement>("[data-resume-id]");
    for (const node of nodes) {
      node.removeAttribute("data-quality");
      node.removeAttribute("data-quality-label");
      if (node.dataset.qualityTitle === "true") node.removeAttribute("title");
      delete node.dataset.qualityTitle;
      const marker = markers.get(node.dataset.resumeId ?? "");
      if (marker) {
        node.dataset.quality = marker.tone;
        node.dataset.qualityLabel = marker.label;
        node.dataset.qualityTitle = "true";
        node.title = `${marker.label}. ${marker.message} Confidence ${Math.round(marker.confidence * 100)}%.`;
      }
    }
  }, [editor, qualityMapEnabled, revision, visibleQualityMarkers]);

  useEffect(() => {
    const page = pageRef.current;
    const viewport = viewportRef.current;
    const content = page?.querySelector<HTMLElement>(".resume-tiptap");
    if (!page || !viewport || !content || typeof ResizeObserver === "undefined") return;

    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const pageWidth = 794;
        const pageHeight = pageWidth * (297 / 210);
        const style = window.getComputedStyle(page);
        const contentHeight = content.scrollHeight + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
        const pages = Math.max(1, Math.ceil(contentHeight / pageHeight - 0.01));
        const finalPageHeight = contentHeight - (pages - 1) * pageHeight;
        const utilization = Math.max(1, Math.min(100, Math.round((finalPageHeight / pageHeight) * 100)));
        onPageMetrics?.({ pages, utilization });

        const availableWidth = viewport.clientWidth;
        const scale = canvasZoom === "fit" ? Math.min(1, availableWidth / pageWidth) : 1;
        const renderedHeight = Math.max(page.scrollHeight, pageHeight) * scale;
        const offset = canvasZoom === "fit" ? Math.max(0, (availableWidth - pageWidth * scale) / 2) : 0;
        setCanvasLayout((current) => current.scale === scale && current.height === renderedHeight && current.offset === offset
          ? current
          : { scale, height: renderedHeight, offset });
      });
    };

    const observer = new ResizeObserver(measure);
    observer.observe(page);
    observer.observe(viewport);
    observer.observe(content);
    measure();
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [canvasZoom, editor, onPageMetrics]);

  const improveCurrentLine = useCallback(async (preset: EditorAiPreset = aiPreset) => {
    if (!editor || busy) return;
    const selection = editor.state.selection;
    const $from = selection.$from;
    const parent = $from.parent;
    const text = parent.textContent.trim();
    const blockId = typeof parent.attrs.resumeId === "string" ? parent.attrs.resumeId : null;
    if (!text) {
      onError("Place the cursor in a resume line before using AI improvement.");
      return;
    }
    if (!blockId) {
      onError("This line is still initializing. Try the improvement again.");
      return;
    }

    const depth = $from.depth;
    const from = $from.before(depth);
    const to = $from.after(depth);
    const kind = parent.type.name === "heading" ? "heading" : parent.type.name === "paragraph" ? "bullet" : "para";
    const marker = selectedQuality?.blockId === blockId ? selectedQuality : null;
    const requestId = (improvementRequest.current?.id ?? 0) + 1;
    improvementRequest.current?.controller.abort();
    const controller = new AbortController();
    improvementRequest.current = { id: requestId, controller };

    setBusy(true);
    onError("");
    try {
      const res = await authenticatedFetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "suggestion",
          kind: preset.kind === "summary" ? "summary" : preset.kind,
          technique: preset.technique,
          summaryStyle: "professional",
          target: { operation: "replace", section: parent.type.name === "heading" ? "Heading" : "Selected content", currentContent: text, evidence: text, canonicalPath: null, itemId: blockId },
          recommendation: { id: marker?.recommendationId ?? `builder-${preset.kind}`, title: marker?.label ?? preset.label, problem: `Improve the selected ${kind}.`, whyItMatters: marker?.message ?? "Clear, evidence-grounded writing improves recruiter comprehension.", action: preset.label, categoryId: "content_writing", confidence: marker?.confidence ?? 0.5, expectedScoreIncrease: marker?.scoreImpact ?? { min: 0, max: 0 } },
          resumeContext: markdown,
          targetRole: targetRole || null,
          jobDescription: jdText || null,
          missingDetails: null,
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (controller.signal.aborted || improvementRequest.current?.id !== requestId) return;
      if (!res.ok) {
        onError(data.error ?? "Couldn't improve that line.");
        return;
      }
      if (readEditorSelection(editor, selectionRef.current).blockId !== blockId) return;
      setPendingLine({
        blockId,
        from,
        to,
        nodeType: parent.type.name,
        attrs: parent.attrs,
        before: text,
        after: String(data.suggestion?.suggestedContent ?? data.improved ?? text),
        marker,
      });
    } catch {
      if (controller.signal.aborted) return;
      onError("Network error while improving that line.");
    } finally {
      if (improvementRequest.current?.id === requestId) {
        improvementRequest.current = null;
        setBusy(false);
      }
    }
  }, [aiPreset, authenticatedFetch, busy, editor, jdText, markdown, onError, selectedQuality, targetRole]);

  useEffect(() => {
    if (!editor || !commandRequest || commandRequest.id === lastCommandRequest.current) return;
    lastCommandRequest.current = commandRequest.id;
    if (commandRequest.type === "undo") {
      editor.chain().focus().undo().run();
      reportHistoryState(editor);
      return;
    }
    if (commandRequest.type === "redo") {
      editor.chain().focus().redo().run();
      reportHistoryState(editor);
      return;
    }
    window.queueMicrotask(() => { void improveCurrentLine(); });
  }, [commandRequest, editor, improveCurrentLine, reportHistoryState]);

  const cancelImprovement = useCallback(() => {
    improvementRequest.current?.controller.abort();
    improvementRequest.current = null;
    setBusy(false);
  }, []);

  const rejectPendingLine = useCallback(() => setPendingLine(null), []);

  const acceptPendingLine = useCallback(() => {
    if (!editor || !pendingLine) return;
    const node = editor.state.doc.nodeAt(pendingLine.from);
    const current = editor.state.doc.textBetween(pendingLine.from, pendingLine.to, " ").trim();
    if (node?.attrs.resumeId !== pendingLine.blockId || !current.includes(pendingLine.before)) {
      setPendingLine(null);
      onError("That line changed after the suggestion was generated. Generate it again.");
      return;
    }
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: pendingLine.from, to: pendingLine.to },
        {
          type: pendingLine.nodeType,
          attrs: pendingLine.attrs,
          content: inlineMarkdownToTiptapContent(pendingLine.after),
        },
      )
      .run();
    setPendingLine(null);
  }, [editor, onError, pendingLine]);

  useEffect(() => {
    if (!editor) return;
    const frame = window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      // BubbleMenu ignores a transaction that changes neither the selection nor
      // the document — its updateHandler returns on `isSame` before shouldShow
      // is ever consulted. A no-op "refresh" transaction therefore could not
      // wake it, so the review popover never appeared for a collapsed cursor:
      // pendingLine is React state, and asking for an AI rewrite moves neither
      // the caret nor the doc. "show" and "hide" are the plugin's documented
      // metas for exactly this, and they bypass that gate.
      // Only ever force the menu OPEN, never closed. Dispatching "hide" from
      // here raced BubbleMenu's own update and closed the toolbar on a fresh
      // text selection.
      if (!pendingLine && !busy && !displayedQuality) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta("resumeInlineAi", "show")
          .setMeta("addToHistory", false),
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [busy, displayedQuality, editor, pendingLine]);

  // Selection-driven visibility is nominally BubbleMenu's own job, and on a
  // developer machine it does it. On CI it does not: with a non-empty selection,
  // the editor focused and the document focused, the toolbar was simply absent
  // from the DOM —
  //
  //   {"selectionCollapsed":false,"activeInEditor":true,"hasFocus":true,
  //    "toolbarInDom":false}
  //
  // The effect above stopped covering this when it was narrowed to React state,
  // which fixed one spec and broke another. Forcing "show" on selectionUpdate
  // closes that gap without reintroducing the race, because this only ever
  // opens the menu — hiding stays entirely with the plugin.
  useEffect(() => {
    if (!editor) return;
    const showOnSelection = () => {
      if (editor.isDestroyed || editor.state.selection.empty) return;
      editor.view.dispatch(
        editor.state.tr.setMeta("resumeInlineAi", "show").setMeta("addToHistory", false),
      );
    };
    editor.on("selectionUpdate", showOnSelection);
    return () => {
      editor.off("selectionUpdate", showOnSelection);
    };
  }, [editor]);

  const jumpToQualityMarker = useCallback((direction: 1 | -1) => {
    if (!editor) return;
    const ranges = editorBlockRanges(editor);
    const current = readEditorSelection(editor, selectionRef.current).blockId;
    const blockId = nextResumeQualityBlockId(ranges.map((range) => range.id), visibleQualityMarkers, current, direction);
    const range = ranges.find((item) => item.id === blockId);
    if (!range) return;
    editor.chain().focus().setTextSelection({ from: range.from, to: range.to }).scrollIntoView().run();
  }, [editor, visibleQualityMarkers]);

  useEffect(() => {
    if (!editor) return;
    const editorDom = editor.view.dom;
    const handleEditorShortcut = (event: KeyboardEvent) => {
      if (event.repeat || !editorDom.contains(window.document.activeElement)) return;
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && pendingLine) {
        event.preventDefault();
        acceptPendingLine();
        return;
      }
      if (event.key === "Escape" && (pendingLine || busy)) {
        event.preventDefault();
        if (pendingLine) rejectPendingLine();
        if (busy) cancelImprovement();
        return;
      }
      if (event.altKey && event.key === "Enter" && !pendingLine && !busy) {
        event.preventDefault();
        void improveCurrentLine();
      }
    };
    editorDom.addEventListener("keydown", handleEditorShortcut, { capture: true });
    return () => editorDom.removeEventListener("keydown", handleEditorShortcut, { capture: true });
  }, [acceptPendingLine, busy, cancelImprovement, editor, improveCurrentLine, pendingLine, rejectPendingLine]);

  return (
    <div
      className="resume-document-editor w-full max-w-full overflow-hidden rounded-lg border border-ui bg-[#f4f7fb] p-3"
      data-testid="resume-document-editor"
      aria-busy={busy}
    >
      <EditorToolbar
        editor={editor}
        busy={busy}
        canAi={canAi}
        aiLabel={aiPreset.label}
        onImprove={() => { void improveCurrentLine(); }}
        onError={onError}
        qualityMapEnabled={qualityMapEnabled}
        qualityCount={qualityMarkers.length}
        qualityState={qualityState}
        onToggleQualityMap={() => setQualityMapEnabled((current) => !current)}
      />
      {qualityMapEnabled && qualityMarkers.length > 0 && (
        <QualityNavigator
          categories={qualityCategories}
          category={activeQualityCategory}
          counts={qualityCounts}
          visibleCount={visibleQualityMarkers.length}
          state={qualityState}
          onCategory={setQualityCategory}
          onPrevious={() => jumpToQualityMarker(-1)}
          onNext={() => jumpToQualityMarker(1)}
        />
      )}
      <div ref={viewportRef} className={canvasZoom === "100" ? "overflow-x-auto pb-2" : "overflow-hidden"} style={canvasZoom === "fit" ? { height: canvasLayout.height } : undefined}>
        <div
          ref={pageRef}
          className="resume-document-paper resume-doc min-h-[1123px] w-[794px] overflow-hidden bg-[#fdfdfc] text-[#1a1a1a] shadow-[0_12px_38px_rgba(15,23,42,0.18)]"
          data-testid="resume-document-page"
          data-zoom={canvasZoom}
          data-quality-map={qualityMapEnabled ? "on" : "off"}
          data-active-block-id={activeBlockId ?? undefined}
          onMouseOver={(event) => {
            const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-resume-id]") : null;
            const blockId = target?.dataset.resumeId ?? null;
            if (blockId === lastHoveredBlock.current) return;
            lastHoveredBlock.current = blockId;
            onHoverChangeRef.current?.(blockId);
          }}
          onMouseLeave={() => {
            if (lastHoveredBlock.current === null) return;
            lastHoveredBlock.current = null;
            onHoverChangeRef.current?.(null);
          }}
          style={{
            fontFamily: fontFamilyFor(font),
            padding: paddingFor(margin, density),
            marginLeft: canvasZoom === "fit" ? canvasLayout.offset : "auto",
            transform: canvasZoom === "fit" ? `scale(${canvasLayout.scale})` : undefined,
            transformOrigin: "top left",
            "--resume-accent": /^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : "#1a5aa8",
          } as CSSProperties}
        >
          <EditorContent editor={editor} />
        </div>
        {editor && (
          <BubbleMenu
            editor={editor}
            pluginKey="resumeInlineAi"
            updateDelay={80}
            resizeDelay={80}
            options={{ placement: "top", offset: 10, flip: true, shift: { padding: 12 } }}
            shouldShow={({ state }) => Boolean(pendingLine || busy || displayedQuality || !state.selection.empty)}
            className="resume-inline-ai-menu"
            onMouseDown={(event) => event.preventDefault()}
          >
            {/*
              The test id sits on this wrapper rather than on BubbleMenu itself.
              BubbleMenu builds its element imperatively and syncs props onto it,
              and data-testid does not survive that trip — the rendered element
              carries only class, tabindex and style. An assertion looking for the
              test id therefore never matched, which read as "the toolbar does not
              mount in CI" and cost four fixes aimed at forcing open a menu that
              was already open. Children are ordinary React DOM and cannot fail the
              same way, which is why editor-line-suggestion below always matched.
            */}
            <div data-testid="resume-inline-ai-toolbar">
            {pendingLine ? (
              <div className="resume-inline-review" data-testid="editor-line-suggestion" role="dialog" aria-label="Review AI rewrite">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">Review AI rewrite</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      {pendingLine.marker?.severity && <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-medium capitalize text-amber-800">{pendingLine.marker.severity}</span>}
                      {pendingLine.marker && <span>{qualityCategoryLabel(pendingLine.marker.categoryId)}</span>}
                    </div>
                  </div>
                  <span className="max-w-36 text-right text-[10px] leading-4 text-slate-500">Nothing changes until accepted</span>
                </div>
                <div className="grid gap-2 p-3 sm:grid-cols-2">
                  <div className="rounded border border-rose-200 bg-rose-50 p-2"><p className="text-[10px] font-semibold text-rose-700">Current</p><p className="mt-1 text-xs leading-relaxed text-slate-700">{pendingLine.before}</p></div>
                  <div className="rounded border border-emerald-200 bg-emerald-50 p-2"><p className="text-[10px] font-semibold text-emerald-700">Suggested</p><p className="mt-1 text-xs leading-relaxed text-slate-700">{pendingLine.after}</p></div>
                </div>
                <div className="border-t border-slate-200 px-3 py-2.5">
                  <p className="text-[10px] font-semibold text-slate-600">Highlighted changes</p>
                  <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700" data-testid="editor-line-diff">
                    {pendingDiff.map((chunk, index) => <span key={`${chunk.type}-${index}`} className={`resume-diff-${chunk.type}`}>{chunk.text}</span>)}
                  </p>
                  {pendingLine.marker?.expectedUserValue && <p className="mt-2 text-[10px] leading-4 text-slate-500"><span className="font-semibold text-slate-600">Why it matters:</span> {pendingLine.marker.expectedUserValue}</p>}
                  {pendingLine.marker && <p className="mt-1 text-[10px] font-medium text-slate-500">Confidence {Math.round(pendingLine.marker.confidence * 100)}%{pendingLine.marker.scoreImpact ? ` | Estimated +${pendingLine.marker.scoreImpact.min}-${pendingLine.marker.scoreImpact.max} points` : ""}</p>}
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-200 px-3 py-2">
                  <button type="button" onClick={rejectPendingLine} className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 px-3 text-xs text-slate-700 hover:bg-slate-50"><X className="h-3.5 w-3.5" />Reject <kbd className="resume-key-hint">Esc</kbd></button>
                  <button type="button" onClick={acceptPendingLine} className="inline-flex h-8 items-center gap-1.5 rounded bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700"><Check className="h-3.5 w-3.5" />Accept <kbd className="resume-key-hint resume-key-hint-inverse">Ctrl Enter</kbd></button>
                </div>
              </div>
            ) : busy ? (
              <div className="w-72 px-3 py-2.5" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-800"><LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />Preparing a reviewable rewrite</div>
                  <button type="button" onClick={cancelImprovement} className="text-[10px] font-medium text-slate-500 hover:text-slate-800">Cancel</button>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-slate-500">Checking the selected line against your Resume context and requested writing action.</p>
                <div className="mt-2 h-1.5 w-full animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
              </div>
            ) : (
              <div role="toolbar" aria-label="Selected text actions">
                {displayedQuality && (
                  <div className="border-b border-slate-200 px-3 py-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-slate-800">{displayedQuality.label}</p>
                        <p className="mt-0.5 text-[9px] font-medium text-slate-500">{displayedQuality.severity ? `${displayedQuality.severity} | ` : ""}{qualityCategoryLabel(displayedQuality.categoryId)}</p>
                      </div>
                      {displayedQuality.recommendationId && onQualityMarkerActivate && (
                        <button type="button" onClick={() => onQualityMarkerActivate(displayedQuality.recommendationId!)} className="shrink-0 text-[10px] font-semibold text-blue-700 hover:underline">Review fix</button>
                      )}
                    </div>
                    <p className="mt-0.5 max-w-72 text-[10px] leading-4 text-slate-500">{displayedQuality.message}</p>
                    {displayedQuality.expectedUserValue && <p className="mt-1 max-w-72 text-[10px] leading-4 text-slate-600"><span className="font-semibold">Why:</span> {displayedQuality.expectedUserValue}</p>}
                    <p className="mt-1 text-[9px] font-medium text-slate-500">Confidence {Math.round(displayedQuality.confidence * 100)}%{displayedQuality.scoreImpact ? ` | Expected +${displayedQuality.scoreImpact.min}-${displayedQuality.scoreImpact.max} points` : ""}</p>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1 p-1.5">
                  <button type="button" onClick={() => editor.chain().focus().toggleBold().run()} aria-label="Bold selected text" aria-pressed={editor.isActive("bold")} className="resume-inline-command"><Bold className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => editor.chain().focus().toggleItalic().run()} aria-label="Italicize selected text" aria-pressed={editor.isActive("italic")} className="resume-inline-command"><Italic className="h-3.5 w-3.5" /></button>
                  <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />
                  {quickAiActions.map(({ label, preset }) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={!canAi}
                      title={!canAi ? "AI optimization is not available on the current plan" : preset.label}
                      onClick={() => {
                        onAiPresetChange?.(preset);
                        void improveCurrentLine(preset);
                      }}
                      className="resume-inline-ai-action"
                    >
                      <Sparkles className="h-3 w-3" />{label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            </div>
          </BubbleMenu>
        )}
      </div>
    </div>
  );
}

function QualityNavigator({
  categories,
  category,
  counts,
  visibleCount,
  state,
  onCategory,
  onPrevious,
  onNext,
}: {
  categories: string[];
  category: string;
  counts: { issue: number; watch: number; strong: number };
  visibleCount: number;
  state: DocumentQualityState;
  onCategory: (category: string) => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="resume-quality-navigator" aria-label="Document quality map controls">
      <div className="resume-quality-legend" aria-label="Visible quality signals">
        <span><i aria-hidden="true" data-tone="issue" />Needs fix {counts.issue}</span>
        <span><i aria-hidden="true" data-tone="watch" />Review {counts.watch}</span>
        <span><i aria-hidden="true" data-tone="strong" />Strong {counts.strong}</span>
        {state === "analyzing" && <span role="status" aria-live="polite" className="resume-quality-updating"><LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" />Updating</span>}
      </div>
      <div className="resume-quality-filters" aria-label="Filter quality signals by category">
        {["all", ...categories].map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => onCategory(item)}
            className="resume-quality-filter"
          >
            {item === "all" ? "All" : qualityCategoryLabel(item)}
          </button>
        ))}
      </div>
      <div className="resume-quality-navigation">
        <span className="tabular-nums text-slate-500">{visibleCount} visible</span>
        <button type="button" onClick={onPrevious} disabled={!visibleCount} aria-label="Previous quality signal" title="Previous quality signal"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <button type="button" onClick={onNext} disabled={!visibleCount} aria-label="Next quality signal" title="Next quality signal"><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

function EditorToolbar({
  editor,
  busy,
  canAi,
  aiLabel,
  onImprove,
  onError,
  qualityMapEnabled,
  qualityCount,
  qualityState,
  onToggleQualityMap,
}: {
  editor: Editor | null;
  busy: boolean;
  canAi: boolean;
  aiLabel: string;
  onImprove: () => void;
  onError: (message: string) => void;
  qualityMapEnabled: boolean;
  qualityCount: number;
  qualityState: DocumentQualityState;
  onToggleQualityMap: () => void;
}) {
  const disabled = !editor;
  return (
    <div role="toolbar" aria-label="Resume formatting" className="resume-editor-toolbar mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-slate-700">
      <div className="resume-format-actions flex flex-wrap items-center gap-1">
        <ToolbarButton
          label="Name heading"
          disabled={disabled}
          active={editor?.isActive("heading", { level: 1 })}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Section heading"
          disabled={disabled}
          active={editor?.isActive("heading", { level: 2 })}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Bold"
          disabled={disabled}
          active={editor?.isActive("bold")}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          disabled={disabled}
          active={editor?.isActive("italic")}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Link"
          disabled={disabled}
          active={editor?.isActive("link")}
          onClick={() => {
            if (!editor) return;
            const current = String(editor.getAttributes("link").href ?? "");
            const href = window.prompt("Link URL", current)?.trim();
            if (href === undefined) return;
            if (!href) { editor.chain().focus().unsetLink().run(); return; }
            if (!/^(https?:\/\/|mailto:)/i.test(href)) { onError("Use an https:// or mailto: link."); return; }
            editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
          }}
        >
          <Link2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Bullet list"
          disabled={disabled}
          active={editor?.isActive("bulletList")}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Add bullet"
          disabled={disabled}
          onClick={() => editor?.chain().focus().insertContent({ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }).run()}
        >
          <ListPlus className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Outdent"
          disabled={disabled}
          onClick={() => editor?.chain().focus().liftListItem("listItem").run()}
        >
          <Outdent className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Indent"
          disabled={disabled}
          onClick={() => editor?.chain().focus().sinkListItem("listItem").run()}
        >
          <Indent className="h-4 w-4" />
        </ToolbarButton>
      </div>
      <div className="resume-editor-assists flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onToggleQualityMap}
          aria-pressed={qualityMapEnabled}
          title="Show or hide document quality markers"
          className="resume-quality-toggle inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50"
        >
          {qualityState === "analyzing"
            ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
            : <ScanSearch className="h-3.5 w-3.5" />}
          {qualityState === "analyzing" ? "Analyzing" : `Quality map ${qualityCount}`}
        </button>
        <button
          type="button"
          onClick={onImprove}
          disabled={disabled || busy || !canAi}
          title={!canAi ? "AI improvement is not available on the current plan" : "Improve the line containing the cursor (Alt+Enter)"}
          className="resume-improve-action inline-flex h-8 items-center gap-2 rounded-md border border-blue-500/20 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {busy ? "Improving..." : aiLabel}
          {!busy && canAi && <kbd className="resume-key-hint">Alt Enter</kbd>}
        </button>
      </div>
    </div>
  );
}

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`resume-format-command inline-flex h-8 w-8 items-center justify-center rounded-md border text-slate-600 transition-colors ${
        active
          ? "border-blue-300 bg-blue-50 text-blue-700"
          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
      } disabled:cursor-not-allowed disabled:opacity-45`}
    >
      {children}
    </button>
  );
}

function fontFamilyFor(font: EditorFont): string {
  if (font === "verdanaSans") return "Verdana, Arial, sans-serif";
  if (font === "verdanaSerif") return "Georgia, 'Times New Roman', serif";
  if (font === "roboto") return "Roboto, Arial, Helvetica, sans-serif";
  return "'Droid Sans', Arial, Helvetica, sans-serif";
}

function paddingFor(margin: EditorMargin, density: EditorDensity): string {
  const layout = getResumePrintLayout({ margin, density, fontSize: "normal", lineHeight: "normal" });
  return `${resumePointsToCssPixels(layout.paddingVertical)}px ${resumePointsToCssPixels(layout.paddingHorizontal)}px`;
}
