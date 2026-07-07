"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Block,
  blocksToMarkdown,
  inlineHtmlToMd,
  inlineMdToHtml,
  markdownToBlocks,
  newBlockId,
} from "@/lib/resume-blocks";

/**
 * Live WYSIWYG resume editor. Renders the markdown as an editable resume
 * document (name / contact / sections / bullets) and serializes edits back
 * to markdown, so the parent's live re-score, PDF/DOCX export and history
 * all keep working. Each block has inline actions incl. "✨ Improve with AI".
 */
export function DocumentEditor({
  markdown,
  onChange,
  jdText,
  canAi,
  onError,
}: {
  markdown: string;
  onChange: (md: string) => void;
  jdText: string;
  canAi: boolean;
  onError: (msg: string) => void;
}) {
  // Blocks hold structure (order/type/depth/id); live text lives in textMap so
  // typing never triggers a re-render that would drop the caret.
  const [blocks, setBlocks] = useState<Block[]>(() => markdownToBlocks(markdown));
  // Live per-block text (keyed by id). Absent keys fall back to block.text, so
  // no up-front seeding is needed — only edited blocks get an entry.
  const textMap = useRef<Record<string, string>>({});
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const serialize = useCallback(
    (list: Block[]) => list.map((b) => ({ ...b, text: textMap.current[b.id] ?? b.text })),
    [],
  );

  // Debounced commit up to the parent (drives re-score + export).
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useCallback(
    (list: Block[]) => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
      commitTimer.current = setTimeout(() => onChange(blocksToMarkdown(serialize(list))), 300);
    },
    [onChange, serialize],
  );

  const onEditText = useCallback(
    (id: string, md: string) => {
      textMap.current[id] = md;
      commit(blocks);
    },
    [blocks, commit],
  );

  async function improve(block: Block) {
    if (busyId) return;
    const text = textMap.current[block.id] ?? block.text;
    if (!text.trim()) return;
    setBusyId(block.id);
    onError("");
    try {
      const res = await fetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          kind: block.type === "heading" ? "heading" : block.type === "bullet" ? "bullet" : "para",
          jdText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data.error ?? "Couldn't improve that line.");
        return;
      }
      // Programmatic change → bump the block's identity-version so its editable
      // re-initializes with the new text (caret reset here is expected).
      textMap.current[block.id] = data.improved;
      const next = blocks.map((b) => (b.id === block.id ? { ...b, text: data.improved } : b));
      setBlocks(next);
      onChange(blocksToMarkdown(serialize(next)));
    } catch {
      onError("Network error — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  function addBulletAfter(id: string) {
    const idx = blocks.findIndex((b) => b.id === id);
    const depth = blocks[idx]?.depth ?? 0;
    const nb: Block = { id: newBlockId(), type: "bullet", text: "", depth };
    textMap.current[nb.id] = "";
    setFocusId(nb.id);
    const next = [...blocks.slice(0, idx + 1), nb, ...blocks.slice(idx + 1)];
    setBlocks(next);
    commit(next);
  }

  function deleteBlock(id: string) {
    const next = blocks.filter((b) => b.id !== id);
    delete textMap.current[id];
    setBlocks(next);
    onChange(blocksToMarkdown(serialize(next)));
  }

  return (
    <div className="resume-doc rounded-xl border border-white/10 bg-[#fdfdfc] px-8 py-7 text-[#1a1a1a] shadow-sm">
      {blocks.map((block) => (
        <BlockRow
          key={block.id}
          block={block}
          busy={busyId === block.id}
          disabledAi={busyId !== null || !canAi}
          autoFocus={focusId === block.id}
          onEdit={onEditText}
          onImprove={() => improve(block)}
          onAddBullet={() => addBulletAfter(block.id)}
          onDelete={() => deleteBlock(block.id)}
        />
      ))}
      {blocks.length === 0 && <p className="text-sm text-[#888]">Empty document.</p>}
    </div>
  );
}

function BlockRow({
  block,
  busy,
  disabledAi,
  autoFocus,
  onEdit,
  onImprove,
  onAddBullet,
  onDelete,
}: {
  block: Block;
  busy: boolean;
  disabledAi: boolean;
  autoFocus: boolean;
  onEdit: (id: string, md: string) => void;
  onImprove: () => void;
  onAddBullet: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Set innerHTML on mount and whenever the block's text changes externally
  // (AI improve). Typing does NOT change block.text, so the caret is safe.
  useEffect(() => {
    const el = ref.current;
    if (el && el.innerHTML !== inlineMdToHtml(block.text)) {
      el.innerHTML = inlineMdToHtml(block.text);
    }
  }, [block.text]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const cls =
    block.type === "name"
      ? "text-center text-2xl font-bold"
      : block.type === "contact"
        ? "text-center text-[11px] text-[#555] mt-0.5"
        : block.type === "heading"
          ? "mt-4 border-b border-[#333] pb-1 text-[11px] font-bold uppercase tracking-wider text-[#1a5aa8]"
          : block.type === "bullet"
            ? "text-[13px] leading-snug"
            : "text-[13px] leading-snug mt-1";

  const editable = (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      onInput={() => onEdit(block.id, inlineHtmlToMd(ref.current?.innerHTML ?? ""))}
      className={`outline-none focus:bg-[#1a5aa8]/5 ${cls}`}
      data-placeholder={block.type === "bullet" ? "New bullet…" : ""}
    />
  );

  const showAi = block.type === "bullet" || block.type === "para" || block.type === "contact";
  const canDelete = block.type !== "name";

  return (
    <div className={`group relative ${block.type === "bullet" ? "flex gap-2 pl-1" : ""} ${block.type !== "name" && block.type !== "contact" ? "mt-1.5" : ""}`}>
      {block.type === "bullet" && (
        <span className="mt-[3px] select-none text-[#1a5aa8]" style={{ marginLeft: block.depth * 14 }}>
          {block.depth === 0 ? "•" : "–"}
        </span>
      )}
      <div className="min-w-0 flex-1">{editable}</div>

      {/* Hover toolbar */}
      <div className="absolute -right-1 top-0 flex translate-x-full items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        {showAi && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onImprove}
            disabled={disabledAi}
            title="Improve with AI"
            className="rounded-md border border-brand/30 bg-brand/10 px-1.5 py-0.5 text-xs text-brand-light hover:bg-brand/20 disabled:opacity-40"
          >
            {busy ? "…" : "✨"}
          </button>
        )}
        {block.type === "bullet" && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onAddBullet}
            title="Add bullet below"
            className="rounded-md border border-white/15 bg-white/70 px-1.5 py-0.5 text-xs text-[#555] hover:bg-white"
          >
            +
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onDelete}
            title="Delete line"
            className="rounded-md border border-white/15 bg-white/70 px-1.5 py-0.5 text-xs text-rose-500 hover:bg-white"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
