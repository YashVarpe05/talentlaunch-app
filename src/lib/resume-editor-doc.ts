import { blocksToMarkdown, markdownToBlocks, type Block } from "./resume-blocks";

export type TiptapMark = { type: "bold" | "italic" | "link"; attrs?: { href?: string } };
export type TiptapNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TiptapMark[];
  content?: TiptapNode[];
};
export type TiptapDoc = {
  type: "doc";
  content: TiptapNode[];
};

type BulletTree = {
  block: Block;
  children: BulletTree[];
};

function plainNode(text: string, marks?: TiptapMark[]): TiptapNode {
  return marks?.length ? { type: "text", text, marks } : { type: "text", text };
}

export function inlineMarkdownToTiptapContent(text: string): TiptapNode[] {
  const nodes: TiptapNode[] = [];
  const pattern = /(\[[^\]]+\]\((?:https?:\/\/|mailto:)[^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/gi;
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(plainNode(text.slice(lastIndex, index)));
    const token = match[0];
    const link = /^\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)$/i.exec(token);
    if (link) {
      nodes.push(plainNode(link[1], [{ type: "link", attrs: { href: link[2] } }]));
    } else if (token.startsWith("**")) {
      nodes.push(plainNode(token.slice(2, -2), [{ type: "bold" }]));
    } else {
      nodes.push(plainNode(token.slice(1, -1), [{ type: "italic" }]));
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < text.length) nodes.push(plainNode(text.slice(lastIndex)));
  return nodes.filter((node) => node.text !== "");
}

function inlineContentToMarkdown(content: TiptapNode[] | undefined): string {
  return (content ?? [])
    .map((node) => {
      if (node.type === "hardBreak") return " ";
      if (node.type !== "text") return inlineContentToMarkdown(node.content);
      const raw = node.text ?? "";
      const marks = node.marks ?? [];
      let formatted = raw;
      if (marks.some((mark) => mark.type === "bold")) formatted = `**${formatted}**`;
      if (marks.some((mark) => mark.type === "italic")) formatted = `*${formatted}*`;
      const href = marks.find((mark) => mark.type === "link")?.attrs?.href;
      return href && /^(?:https?:\/\/|mailto:)/i.test(href) ? `[${formatted}](${href})` : formatted;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function textBlock(type: "paragraph" | "heading", text: string, attrs?: Record<string, unknown>): TiptapNode {
  return {
    type,
    ...(attrs ? { attrs } : {}),
    content: inlineMarkdownToTiptapContent(text),
  };
}

function bulletTrees(blocks: Block[]): BulletTree[] {
  const roots: BulletTree[] = [];
  const stack: BulletTree[] = [];

  for (const block of blocks) {
    const depth = Math.max(0, Math.min(2, block.depth));
    const node: BulletTree = { block: { ...block, depth }, children: [] };

    if (depth === 0 || stack.length === 0) {
      roots.push(node);
    } else {
      const parent = stack[Math.min(depth - 1, stack.length - 1)];
      parent.children.push(node);
    }

    stack[depth] = node;
    stack.length = depth + 1;
  }

  return roots;
}

function treesToList(trees: BulletTree[]): TiptapNode {
  return {
    type: "bulletList",
    content: trees.map((tree) => ({
      type: "listItem",
      content: [
        textBlock("paragraph", tree.block.text),
        ...(tree.children.length ? [treesToList(tree.children)] : []),
      ],
    })),
  };
}

export function blocksToTiptapDoc(blocks: Block[]): TiptapDoc {
  const content: TiptapNode[] = [];
  let pendingBullets: Block[] = [];

  function flushBullets() {
    if (pendingBullets.length === 0) return;
    content.push(treesToList(bulletTrees(pendingBullets)));
    pendingBullets = [];
  }

  for (const block of blocks) {
    if (block.type === "bullet") {
      pendingBullets.push(block);
      continue;
    }

    flushBullets();
    if (block.type === "name") {
      content.push(textBlock("heading", block.text, { level: 1 }));
    } else if (block.type === "heading") {
      content.push(textBlock("heading", block.text, { level: 2 }));
    } else {
      content.push(textBlock("paragraph", block.text));
    }
  }

  flushBullets();
  return { type: "doc", content: content.length ? content : [textBlock("paragraph", "")] };
}

export function markdownToTiptapDoc(markdown: string): TiptapDoc {
  return blocksToTiptapDoc(markdownToBlocks(markdown));
}

function listNodeToBlocks(node: TiptapNode, depth: number, blocks: Block[]) {
  for (const item of node.content ?? []) {
    if (item.type !== "listItem") continue;
    const paragraph = item.content?.find((child) => child.type === "paragraph");
    const text = inlineContentToMarkdown(paragraph?.content);
    if (text) blocks.push({ id: "tiptap", type: "bullet", text, depth });
    for (const child of item.content ?? []) {
      if (child.type === "bulletList" || child.type === "orderedList") {
        listNodeToBlocks(child, Math.min(depth + 1, 2), blocks);
      }
    }
  }
}

export function tiptapDocToBlocks(doc: unknown): Block[] {
  const root = doc as TiptapDoc | null;
  const blocks: Block[] = [];
  let seenName = false;
  let seenSection = false;

  for (const node of root?.content ?? []) {
    if (node.type === "heading") {
      const text = inlineContentToMarkdown(node.content);
      if (!text) continue;
      const level = Number(node.attrs?.level ?? 2);
      if (level === 1 && !seenName) {
        blocks.push({ id: "tiptap", type: "name", text, depth: 0 });
        seenName = true;
      } else {
        blocks.push({ id: "tiptap", type: "heading", text, depth: 0 });
        seenSection = true;
      }
    } else if (node.type === "paragraph") {
      const text = inlineContentToMarkdown(node.content);
      if (!text) continue;
      blocks.push({
        id: "tiptap",
        type: seenName && !seenSection ? "contact" : "para",
        text,
        depth: 0,
      });
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      listNodeToBlocks(node, 0, blocks);
    }
  }

  return blocks;
}

export function tiptapDocToMarkdown(doc: unknown): string {
  return blocksToMarkdown(tiptapDocToBlocks(doc));
}
