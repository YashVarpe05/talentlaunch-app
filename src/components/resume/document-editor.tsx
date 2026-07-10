"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Heading1,
  Heading2,
  Indent,
  Italic,
  List,
  ListPlus,
  Outdent,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  inlineMarkdownToTiptapContent,
  markdownToTiptapDoc,
  tiptapDocToMarkdown,
} from "@/lib/resume-editor-doc";
import type {
  EditorBulletStyle,
  EditorDensity,
  EditorFont,
  EditorHeadingCase,
  EditorHeadingStyle,
  EditorLineHeight,
  EditorMargin,
  EditorRulePosition,
} from "@/lib/resume-templates";

export type {
  EditorBulletStyle,
  EditorDensity,
  EditorFont,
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
}: {
  markdown: string;
  onChange: (md: string) => void;
  jdText: string;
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
}) {
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevision = useRef(revision);
  const [busy, setBusy] = useState(false);

  const commit = useCallback(
    (editor: Editor) => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
      commitTimer.current = setTimeout(() => {
        onChange(tiptapDocToMarkdown(editor.getJSON()));
      }, 250);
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
          ].join(" "),
        },
      },
    });
  }, [bulletStyle, centerBlock, contactLines, density, editor, font, headingCase, headingStyle, lineHeight, rulePosition]);

  useEffect(() => {
    return () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
    };
  }, []);

  async function improveCurrentLine() {
    if (!editor || busy) return;
    const selection = editor.state.selection;
    const $from = selection.$from;
    const parent = $from.parent;
    const text = parent.textContent.trim();
    if (!text) return;

    const depth = $from.depth;
    const from = $from.before(depth);
    const to = $from.after(depth);
    const kind = parent.type.name === "heading" ? "heading" : parent.type.name === "paragraph" ? "bullet" : "para";

    setBusy(true);
    onError("");
    try {
      const res = await fetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, kind, jdText }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data.error ?? "Couldn't improve that line.");
        return;
      }
      editor
        .chain()
        .focus()
        .insertContentAt(
          { from, to },
          {
            type: parent.type.name,
            attrs: parent.attrs,
            content: inlineMarkdownToTiptapContent(String(data.improved ?? text)),
          },
        )
        .run();
      onChange(tiptapDocToMarkdown(editor.getJSON()));
    } catch {
      onError("Network error while improving that line.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-[18px] border border-white/10 bg-[#f4f7fb] p-3 shadow-[0_24px_70px_rgba(0,0,0,0.28)]"
      data-testid="resume-document-editor"
    >
      <EditorToolbar editor={editor} busy={busy} canAi={canAi} onImprove={improveCurrentLine} />
      <div className={canvasZoom === "100" ? "overflow-x-auto pb-2" : "overflow-hidden"}>
        <div
          className={`resume-doc mx-auto min-h-[760px] max-w-[820px] overflow-hidden bg-[#fdfdfc] text-[#1a1a1a] shadow-[0_12px_38px_rgba(15,23,42,0.18)] ${
            canvasZoom === "100" ? "w-[794px]" : "w-full"
          }`}
          data-testid="resume-document-page"
          data-zoom={canvasZoom}
          style={{
            fontFamily: fontFamilyFor(font),
            padding: paddingFor(margin, density),
          }}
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
  onImprove,
}: {
  editor: Editor | null;
  busy: boolean;
  canAi: boolean;
  onImprove: () => void;
}) {
  const disabled = !editor;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-700">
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
      </div>
      <button
        type="button"
        onClick={onImprove}
        disabled={disabled || busy || !canAi}
        className="inline-flex items-center gap-2 rounded-full border border-blue-500/20 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Sparkles className="h-3.5 w-3.5" />
        {busy ? "Improving..." : "Improve line"}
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
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border text-slate-600 transition-colors ${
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
  if (font === "verdanaSerif") return "Verdana, Georgia, serif";
  if (font === "roboto") return "Roboto, Arial, Helvetica, sans-serif";
  return "Georgia, 'Times New Roman', serif";
}

function paddingFor(margin: EditorMargin, density: EditorDensity): string {
  const vertical = density === "compact" ? "20px" : density === "spacious" ? "34px" : "28px";
  const horizontal = margin === "narrow" ? "32px" : margin === "wide" ? "58px" : "44px";
  return `${vertical} ${horizontal}`;
}
