// ─────────────────────────────────────────────────────────────────────
// Canonical markdown ↔ block model for resume documents.
//
// One parser shared by the live document editor and the PDF exporter, so
// what you edit is exactly what exports. Blocks carry markdown inline
// syntax (**bold**) in `text`.
// ─────────────────────────────────────────────────────────────────────

import { marked } from "marked";

type BlockType = "name" | "contact" | "heading" | "para" | "bullet";

export type Block = {
  id: string; // stable key for React lists
  type: BlockType;
  text: string; // markdown inline syntax preserved (** __ etc.)
  depth: number; // bullets only: 0 = top level, 1-2 = nested
};

export const newBlockId = () => globalThis.crypto.randomUUID();

const normalize = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

type ListLike = { items: { text: string; tokens: unknown[] }[] };

function pushListItems(list: ListLike, depth: number, blocks: Block[]) {
  for (const item of list.items) {
    const toks = item.tokens as { type: string; text?: string }[];
    const own = toks.filter((t) => t.type !== "list").map((t) => t.text ?? "").join(" ");
    const text = normalize(own || item.text);
    if (text) blocks.push({ id: newBlockId(), type: "bullet", text, depth });
    for (const t of toks) {
      if (t.type === "list") pushListItems(t as unknown as ListLike, Math.min(depth + 1, 2), blocks);
    }
  }
}

/** Markdown → blocks. First h1 = name; paragraphs before the first section
 *  heading = contact line(s); everything else headings/paras/bullets. */
export function markdownToBlocks(markdown: string): Block[] {
  const tokens = marked.lexer(markdown);
  const blocks: Block[] = [];
  let seenName = false;
  let seenSection = false;

  for (const t of tokens) {
    if (t.type === "heading") {
      if (t.depth === 1 && !seenName) {
        blocks.push({ id: newBlockId(), type: "name", text: normalize(t.text), depth: 0 });
        seenName = true;
      } else {
        blocks.push({ id: newBlockId(), type: "heading", text: normalize(t.text), depth: 0 });
        seenSection = true;
      }
    } else if (t.type === "paragraph") {
      blocks.push({
        id: newBlockId(),
        type: seenName && !seenSection ? "contact" : "para",
        text: normalize(t.text),
        depth: 0,
      });
    } else if (t.type === "list") {
      pushListItems(t as unknown as ListLike, 0, blocks);
    } else if (t.type !== "space" && "text" in t && typeof t.text === "string" && t.text.trim()) {
      blocks.push({ id: newBlockId(), type: "para", text: normalize(t.text), depth: 0 });
    }
  }
  return blocks;
}

/** Blocks → markdown. Inverse of markdownToBlocks for all block shapes. */
export function blocksToMarkdown(blocks: Block[]): string {
  const lines: string[] = [];
  let prevType: BlockType | null = null;

  for (const b of blocks) {
    const text = b.text.trim();
    if (!text) continue;
    switch (b.type) {
      case "name":
        lines.push(`# ${text}`, "");
        break;
      case "contact":
        lines.push(text, "");
        break;
      case "heading":
        lines.push(`## ${text}`, "");
        break;
      case "para":
        if (prevType === "bullet") lines.push("");
        lines.push(text, "");
        break;
      case "bullet":
        lines.push(`${"  ".repeat(b.depth)}- ${text}`);
        break;
    }
    prevType = b.type;
  }
  // Bullets don't push their own trailing blank line — add one at the end.
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}
