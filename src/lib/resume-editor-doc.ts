import { blocksToMarkdown, markdownToBlocks, type Block } from "./resume-blocks";
import { synchronizeBuilderSections } from "./resume-builder-document";
import type { ResumeBuilderIdentitySection, ResumeBuilderIdentitySnapshot } from "./resume-builder-contract";
import type { CanonicalResumeDocument } from "./resume-foundation";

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

function textBlock(type: "paragraph" | "heading", text: string, attrs?: Record<string, unknown>, resumeId?: string): TiptapNode {
  return {
    type,
    ...((attrs || resumeId) ? { attrs: { ...attrs, ...(resumeId ? { resumeId } : {}) } } : {}),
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
        textBlock("paragraph", tree.block.text, undefined, tree.block.id),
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
      content.push(textBlock("heading", block.text, { level: 1 }, block.id));
    } else if (block.type === "heading") {
      content.push(textBlock("heading", block.text, { level: 2 }, block.id));
    } else {
      content.push(textBlock("paragraph", block.text, undefined, block.id));
    }
  }

  flushBullets();
  return { type: "doc", content: content.length ? content : [textBlock("paragraph", "")] };
}

function identityKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function validIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9:_-]{3,180}$/i.test(value);
}

function uniqueIdentity(candidate: string | undefined, used: Set<string>): string {
  const id = validIdentity(candidate) && !used.has(candidate) ? candidate : globalThis.crypto.randomUUID();
  used.add(id);
  return id;
}

function sectionQueues(sections: ResumeBuilderIdentitySection[]): Map<string, ResumeBuilderIdentitySection[]> {
  const queues = new Map<string, ResumeBuilderIdentitySection[]>();
  for (const section of sections) {
    const key = identityKey(section.heading);
    queues.set(key, [...(queues.get(key) ?? []), section]);
  }
  return queues;
}

export function createResumeEditorIdentitySnapshot(
  markdown: string,
  document: CanonicalResumeDocument,
  previous?: ResumeBuilderIdentitySnapshot | null,
): { blocks: Block[]; identity: ResumeBuilderIdentitySnapshot } {
  const blocks = markdownToBlocks(markdown);
  const canonical = synchronizeBuilderSections(document);
  const canonicalSections: ResumeBuilderIdentitySection[] = canonical.sections.map((section) => ({
    id: section.id,
    heading: section.heading,
    itemIds: section.items.map((item) => item.id),
  }));
  const canonicalByHeading = sectionQueues(canonicalSections);
  const previousByHeading = sectionQueues(previous?.sections ?? []);
  const used = new Set<string>();
  const headerIds: string[] = [];
  const sections: ResumeBuilderIdentitySection[] = [];
  let current: ResumeBuilderIdentitySection | null = null;
  let headerIndex = 0;
  let sectionIndex = 0;

  for (const block of blocks) {
    if (block.type === "heading") {
      const key = identityKey(block.text);
      const prior = previousByHeading.get(key)?.shift() ?? previous?.sections[sectionIndex];
      const source = canonicalByHeading.get(key)?.shift() ?? canonicalSections[sectionIndex];
      current = {
        id: uniqueIdentity(prior?.id ?? source?.id, used),
        heading: block.text,
        itemIds: [],
      };
      block.id = current.id;
      sections.push(current);
      sectionIndex += 1;
      continue;
    }

    if (!current) {
      const semanticId = block.type === "name"
        ? `${document.documentId}:basics:name`
        : `${document.documentId}:basics:${headerIndex}`;
      block.id = uniqueIdentity(previous?.headerIds[headerIndex] ?? semanticId, used);
      headerIds.push(block.id);
      headerIndex += 1;
      continue;
    }

    const previousSection = previous?.sections.find((section) => section.id === current?.id);
    const canonicalSection = canonical.sections.find((section) => section.id === current?.id)
      ?? canonical.sections.find((section) => identityKey(section.heading) === identityKey(current?.heading ?? ""));
    const itemIndex = current.itemIds.length;
    block.id = uniqueIdentity(previousSection?.itemIds[itemIndex] ?? canonicalSection?.items[itemIndex]?.id, used);
    current.itemIds.push(block.id);
  }

  return {
    blocks,
    identity: { version: "1.0", documentId: document.documentId, headerIds, sections },
  };
}

export function markdownToTiptapDoc(
  markdown: string,
  document?: CanonicalResumeDocument | null,
  identity?: ResumeBuilderIdentitySnapshot | null,
): TiptapDoc {
  if (!document) return blocksToTiptapDoc(markdownToBlocks(markdown));
  return blocksToTiptapDoc(createResumeEditorIdentitySnapshot(markdown, document, identity).blocks);
}

function listNodeToBlocks(node: TiptapNode, depth: number, blocks: Block[]) {
  for (const item of node.content ?? []) {
    if (item.type !== "listItem") continue;
    const paragraph = item.content?.find((child) => child.type === "paragraph");
    const text = inlineContentToMarkdown(paragraph?.content);
    if (text) blocks.push({ id: validIdentity(paragraph?.attrs?.resumeId) ? paragraph.attrs.resumeId : globalThis.crypto.randomUUID(), type: "bullet", text, depth });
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
        blocks.push({ id: validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID(), type: "name", text, depth: 0 });
        seenName = true;
      } else {
        blocks.push({ id: validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID(), type: "heading", text, depth: 0 });
        seenSection = true;
      }
    } else if (node.type === "paragraph") {
      const text = inlineContentToMarkdown(node.content);
      if (!text) continue;
      blocks.push({
        id: validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID(),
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

function collectListIdentity(node: TiptapNode, section: ResumeBuilderIdentitySection) {
  for (const item of node.content ?? []) {
    const paragraph = item.content?.find((child) => child.type === "paragraph");
    if (paragraph) section.itemIds.push(validIdentity(paragraph.attrs?.resumeId) ? paragraph.attrs.resumeId : globalThis.crypto.randomUUID());
    for (const child of item.content ?? []) {
      if (child.type === "bulletList" || child.type === "orderedList") collectListIdentity(child, section);
    }
  }
}

export function tiptapDocToIdentitySnapshot(doc: unknown, documentId: string): ResumeBuilderIdentitySnapshot {
  const root = doc as TiptapDoc | null;
  const headerIds: string[] = [];
  const sections: ResumeBuilderIdentitySection[] = [];
  let current: ResumeBuilderIdentitySection | null = null;

  for (const node of root?.content ?? []) {
    if (node.type === "heading" && Number(node.attrs?.level ?? 2) === 2) {
      current = {
        id: validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID(),
        heading: inlineContentToMarkdown(node.content),
        itemIds: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) {
      if (node.type === "heading" || node.type === "paragraph") {
        headerIds.push(validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID());
      }
      continue;
    }
    if (node.type === "paragraph") {
      current.itemIds.push(validIdentity(node.attrs?.resumeId) ? node.attrs.resumeId : globalThis.crypto.randomUUID());
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      collectListIdentity(node, current);
    }
  }

  return { version: "1.0", documentId, headerIds, sections };
}
