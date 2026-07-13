"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Check,
  Heading1,
  Heading2,
  Indent,
  Italic,
  List,
  ListPlus,
  Link2,
  Outdent,
  Redo2,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  inlineMarkdownToTiptapContent,
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
} from "@/lib/resume-editor-doc";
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
import type { ResumeImprovementKind, ResumeImprovementTechnique } from "@/lib/resume-improvement";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export type EditorAiPreset = { label: string; kind: ResumeImprovementKind; technique: ResumeImprovementTechnique };
export type DocumentPageMetrics = { pages: number; utilization: number };
export type DocumentFocusRequest = { id: number; text: string; section?: string | null; occurrence?: number };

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

export function DocumentEditor({
  markdown,
  onChange,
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
  onPageMetrics,
  focusRequest,
}: {
  markdown: string;
  onChange: (md: string) => void;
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
  onPageMetrics?: (metrics: DocumentPageMetrics) => void;
  focusRequest?: DocumentFocusRequest | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const lastRevision = useRef(revision);
  const pageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [canvasLayout, setCanvasLayout] = useState({ scale: 1, height: 1123, offset: 0 });
  const [busy, setBusy] = useState(false);
  const [pendingLine, setPendingLine] = useState<{
    from: number;
    to: number;
    nodeType: string;
    attrs: Record<string, unknown>;
    before: string;
    after: string;
  } | null>(null);

  const commit = useCallback(
    (editor: Editor) => {
      onChange(tiptapDocToMarkdown(editor.getJSON()));
    },
    [onChange],
  );

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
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
      content: markdownToTiptapDoc(markdown),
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
    },
    [],
  );

  useEffect(() => {
    if (!editor) return;
    if (revision === lastRevision.current) return;
    lastRevision.current = revision;
    editor.commands.setContent(markdownToTiptapDoc(markdown), { emitUpdate: false });
  }, [editor, markdown, revision]);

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

  async function improveCurrentLine() {
    if (!editor || busy) return;
    const selection = editor.state.selection;
    const $from = selection.$from;
    const parent = $from.parent;
    const text = parent.textContent.trim();
    if (!text) {
      onError("Place the cursor in a resume line before using AI improvement.");
      return;
    }

    const depth = $from.depth;
    const from = $from.before(depth);
    const to = $from.after(depth);
    const kind = parent.type.name === "heading" ? "heading" : parent.type.name === "paragraph" ? "bullet" : "para";

    setBusy(true);
    onError("");
    try {
      const res = await authenticatedFetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "suggestion",
          kind: aiPreset.kind === "summary" ? "summary" : aiPreset.kind,
          technique: aiPreset.technique,
          summaryStyle: "professional",
          target: { operation: "replace", section: parent.type.name === "heading" ? "Heading" : "Selected content", currentContent: text, evidence: text },
          recommendation: { id: `builder-${aiPreset.kind}`, title: aiPreset.label, problem: `Improve the selected ${kind}.`, whyItMatters: "Clear, evidence-grounded writing improves recruiter comprehension.", action: aiPreset.label, categoryId: "content_writing", confidence: 0.7, expectedScoreIncrease: { min: 1, max: 4 } },
          resumeContext: markdown,
          targetRole: targetRole || null,
          jobDescription: jdText || null,
          missingDetails: null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data.error ?? "Couldn't improve that line.");
        return;
      }
      setPendingLine({
        from,
        to,
        nodeType: parent.type.name,
        attrs: parent.attrs,
        before: text,
        after: String(data.suggestion?.suggestedContent ?? data.improved ?? text),
      });
    } catch {
      onError("Network error while improving that line.");
    } finally {
      setBusy(false);
    }
  }

  function acceptPendingLine() {
    if (!editor || !pendingLine) return;
    const current = editor.state.doc.textBetween(pendingLine.from, pendingLine.to, " ").trim();
    if (!current.includes(pendingLine.before)) {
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
    onChange(tiptapDocToMarkdown(editor.getJSON()));
    setPendingLine(null);
  }

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-lg border border-white/10 bg-[#f4f7fb] p-3"
      data-testid="resume-document-editor"
      aria-busy={busy}
    >
      <EditorToolbar editor={editor} busy={busy} canAi={canAi} aiLabel={aiPreset.label} onImprove={improveCurrentLine} onError={onError} />
      {pendingLine && (
        <div className="mb-3 grid gap-2 rounded-md border border-blue-200 bg-white p-3 text-slate-700 sm:grid-cols-2" data-testid="editor-line-suggestion">
          <div><p className="text-[10px] font-semibold uppercase tracking-wider text-rose-600">Current</p><p className="mt-1 text-xs leading-relaxed">{pendingLine.before}</p></div>
          <div><p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Suggested</p><p className="mt-1 text-xs leading-relaxed">{pendingLine.after}</p></div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setPendingLine(null)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs hover:bg-slate-50"><X className="h-3.5 w-3.5" />Reject</button>
            <button type="button" onClick={acceptPendingLine} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"><Check className="h-3.5 w-3.5" />Accept</button>
          </div>
        </div>
      )}
      <div ref={viewportRef} className={canvasZoom === "100" ? "overflow-x-auto pb-2" : "overflow-hidden"} style={canvasZoom === "fit" ? { height: canvasLayout.height } : undefined}>
        <div
          ref={pageRef}
          className="resume-doc min-h-[1123px] w-[794px] overflow-hidden bg-[#fdfdfc] text-[#1a1a1a] shadow-[0_12px_38px_rgba(15,23,42,0.18)]"
          data-testid="resume-document-page"
          data-zoom={canvasZoom}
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
}: {
  editor: Editor | null;
  busy: boolean;
  canAi: boolean;
  aiLabel: string;
  onImprove: () => void;
  onError: (message: string) => void;
}) {
  const disabled = !editor;
  return (
    <div role="toolbar" aria-label="Resume formatting" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-slate-700">
      <div className="flex flex-wrap items-center gap-1">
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
        <ToolbarButton
          label="Undo"
          disabled={disabled}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          <Undo2 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton label="Redo" disabled={disabled} onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2 className="h-4 w-4" />
        </ToolbarButton>
      </div>
      <button
        type="button"
        onClick={onImprove}
        disabled={disabled || busy || !canAi}
        title={!canAi ? "AI improvement is not available on the current plan" : "Improve the line containing the cursor"}
        className="inline-flex items-center gap-2 rounded-md border border-blue-500/20 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Sparkles className="h-3.5 w-3.5" />
        {busy ? "Improving..." : aiLabel}
      </button>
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
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md border text-slate-600 transition-colors ${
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
