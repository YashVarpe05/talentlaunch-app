import { blocksToMarkdown, markdownToBlocks, type Block } from "./resume-blocks";

const SECTION_HEADINGS = new Set([
  "summary",
  "professional summary",
  "profile",
  "objective",
  "experience",
  "work experience",
  "professional experience",
  "internship",
  "internships",
  "projects",
  "skills",
  "technical skills",
  "education",
  "certifications",
  "certification",
  "achievements",
  "awards",
  "leadership",
  "positions of responsibility",
  "volunteering",
  "publications",
]);

const ORDERED_SECTION_HEADINGS = [
  "professional summary",
  "work experience",
  "professional experience",
  "technical skills",
  "positions of responsibility",
  "certifications",
  "certification",
  "achievements",
  "leadership",
  "publications",
  "volunteering",
  "internships",
  "internship",
  "education",
  "experience",
  "projects",
  "summary",
  "profile",
  "objective",
  "skills",
  "awards",
].sort((a, b) => b.length - a.length);

const ACTION_OPENERS = [
  "accelerated",
  "achieved",
  "automated",
  "built",
  "collaborated",
  "created",
  "delivered",
  "designed",
  "developed",
  "drove",
  "implemented",
  "improved",
  "increased",
  "integrated",
  "launched",
  "led",
  "managed",
  "optimized",
  "organized",
  "reduced",
  "shipped",
  "spearheaded",
  "supported",
].sort((a, b) => b.length - a.length);

const TYPO_FIXES: Record<string, string> = {
  accomodate: "accommodate",
  acheive: "achieve",
  adress: "address",
  colaborated: "collaborated",
  commited: "committed",
  seperate: "separate",
  recieve: "receive",
  responsibile: "responsible",
  teh: "the",
  occured: "occurred",
  definately: "definitely",
  enviroment: "environment",
  managment: "management",
  sucess: "success",
};

const WEAK_OPENERS: Record<string, string> = {
  "worked on": "Built",
  helped: "Supported",
  assisted: "Supported",
  made: "Built",
  added: "Implemented",
  did: "Delivered",
  handled: "Managed",
  "responsible for": "Owned",
  participated: "Contributed",
};

const BUZZWORD_REPLACEMENTS: Record<string, string> = {
  hardworking: "delivery-focused",
  "go-getter": "initiative-led",
  "team player": "cross-functional collaborator",
  "detail oriented": "quality-focused",
  "detail-oriented": "quality-focused",
  "self starter": "self-directed",
  "self-starter": "self-directed",
  "results driven": "outcome-focused",
  "results-driven": "outcome-focused",
  "responsible for": "owned",
  passionate: "focused",
  "fast learner": "quickly ramped",
};

export type ApplyFixInput = {
  evidence: string;
  checkId?: string;
  fix?: string;
};

export type ApplyFixResult = {
  markdown: string;
  changed: boolean;
  message: string;
  blockId?: string;
  before?: string;
  after?: string;
};

export type LocalCheckerFixPreview = {
  before: string;
  after: string;
};

const DETERMINISTIC_CHECK_IDS = new Set([
  "action_verbs",
  "bullet_length",
  "buzzwords",
  "personal_pronouns",
  "writing_hygiene",
]);

export function isDeterministicCheckerFix(checkId?: string): boolean {
  return Boolean(checkId && DETERMINISTIC_CHECK_IDS.has(checkId));
}

function findBlockIndex(blocks: Block[], evidence: string): number {
  const target = normalizeResumeLine(evidence);
  if (!target) return -1;
  const exact = blocks.findIndex((block) => normalizeResumeLine(block.text) === target);
  if (exact >= 0) return exact;
  return blocks.findIndex((block) => {
    const line = normalizeResumeLine(block.text);
    return line.includes(target) || target.includes(line);
  });
}

function cleanLine(line: string): string {
  return line
    .replace(/[\u2022\u25e6\u2043]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCaseSection(line: string): string {
  return line
    .trim()
    .replace(/[:\-]+$/g, "")
    .split(/\s+/)
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(" ");
}

function looksLikeSection(line: string): boolean {
  const clean = line.replace(/[:\-]+$/g, "").trim();
  if (!clean || clean.length > 44) return false;
  const lower = clean.toLowerCase();
  if (SECTION_HEADINGS.has(lower)) return true;
  return /^[A-Z][A-Z\s/&-]{2,}$/.test(clean);
}

function looksLikeContact(line: string): boolean {
  return /@|linkedin\.com|github\.com|\+?\d[\d\s().-]{7,}/i.test(line);
}

function looksLikeBullet(line: string): boolean {
  return /^(\s*[-*]\s+|\s*\d+[.)]\s+)/.test(line);
}

function stripBullet(line: string): string {
  return line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sectionMarkerRegex(flags = "gi"): RegExp {
  return new RegExp(`\\b(${ORDERED_SECTION_HEADINGS.map(escapeRegex).join("|")})\\b\\s*:?`, flags);
}

function actionOpenerRegex(flags = "i"): RegExp {
  return new RegExp(`\\b(${ACTION_OPENERS.map(escapeRegex).join("|")})\\b`, flags);
}

function normalizeSourceText(text: string): string {
  return text
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\u2022\u25e6\u2043\u25aa\u25cf\u00b7]/g, "\n- ")
    .replace(/[ \t]+/g, " ");
}

function insertCollapsedSectionBreaks(text: string): string {
  return text.replace(sectionMarkerRegex("gi"), (match, marker: string, offset: number, full: string) => {
    const before = full.slice(Math.max(0, offset - 64), offset);
    const atLineStart = offset === 0 || /\n\s*$/.test(full.slice(0, offset));
    const markerLooksLikeHeading = marker === marker.toUpperCase();
    const followsHeaderLinks = /(@|linkedin\.com|github\.com|https?:\/\/|www\.|[|])\s*$/i.test(before);

    if (!atLineStart && !markerLooksLikeHeading && !followsHeaderLinks) return match;
    return `\n${titleCaseSection(marker)}\n`;
  });
}

function splitNameAndContact(line: string): string[] {
  const contactStart = line.search(/(?:\+?\d[\d\s().-]{7,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|linkedin\.com|github\.com)/i);
  if (contactStart <= 0) return [line];

  const name = line.slice(0, contactStart).replace(/[|,;:-]+$/g, "").trim();
  const contact = line.slice(contactStart).trim();
  if (!name || !looksLikeContact(contact) || name.split(/\s+/).length > 7) return [line];
  return [name, contact];
}

function splitLeadingSection(line: string): string[] {
  for (const heading of ORDERED_SECTION_HEADINGS) {
    const re = new RegExp(`^${escapeRegex(heading)}\\b\\s*:?\\s*(.*)$`, "i");
    const match = re.exec(line);
    if (!match) continue;
    const title = titleCaseSection(heading);
    const rest = match[1]?.trim();
    return rest ? [title, rest] : [title];
  }
  return [line];
}

function splitActionSentences(text: string): string[] {
  const clean = stripBullet(text);
  if (!clean) return [];

  const opener = actionOpenerRegex("ig");
  const startsWithAction = new RegExp(`^(${ACTION_OPENERS.map(escapeRegex).join("|")})\\b`, "i").test(clean);
  const matches = Array.from(clean.matchAll(opener)).filter((match) => match.index !== undefined);

  if (!startsWithAction && matches.length <= 1) return [text];
  if (matches.length <= 1) return [`- ${clean}`];

  const starts = matches
    .map((match) => match.index ?? 0)
    .filter((index, position) => index === 0 || position > 0);

  if (starts[0] !== 0) return [text];

  const parts = starts.map((start, index) => clean.slice(start, starts[index + 1] ?? clean.length).trim());
  return parts.filter(Boolean).map((part) => `- ${part.replace(/^[,;:.]\s*/, "")}`);
}

function splitWorkOrProjectLine(line: string, section: string): string[] {
  if (looksLikeBullet(line)) return splitActionSentences(line);

  const opener = actionOpenerRegex("ig");
  const splitAfter = section.includes("project") ? 8 : 24;
  const matches = Array.from(line.matchAll(opener)).filter((match) => (match.index ?? 0) > splitAfter);
  const firstAction = matches[0]?.index ?? -1;
  const header = firstAction > 0 ? line.slice(0, firstAction).trim() : "";
  const rest = firstAction > 0 ? line.slice(firstAction).trim() : line;
  const headerLooksLikeRole =
    /\b(?:19|20)\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|present|current|remote|intern|developer|engineer|manager|lead/i.test(header);
  const headerLooksLikeProject = section.includes("project") && header.split(/\s+/).length >= 2 && header.split(/\s+/).length <= 8;

  if (firstAction > 0 && (headerLooksLikeRole || headerLooksLikeProject)) {
    return [header, ...splitActionSentences(rest)];
  }

  return splitActionSentences(line);
}

// Flattened PDF extraction often merges a skills block into one long line, e.g.
// "Languages: Java, C++ Frameworks: React, Node Tools: Git". Split it back into
// one line per "Category: …" group so the builder shows grouped, ATS-readable
// skills instead of a single unreadable blob. Lines without category labels
// (a plain skill list) are returned unchanged.
function splitSkillCategories(line: string): string[] {
  // Split before each single-word "Category:" label. The label must be one
  // capitalized word immediately before the colon (no spaces in the class),
  // so a trailing skill like "…, Express Databases:" splits only before
  // "Databases:", never before "Express".
  const parts = line.split(/\s+(?=[A-Z][A-Za-z/&+]{1,20}:\s)/);
  return parts.length > 1 ? parts.map((part) => part.trim()).filter(Boolean) : [line];
}

function segmentResumeText(text: string): string[] {
  const rough = insertCollapsedSectionBreaks(normalizeSourceText(text))
    .split(/\n+/)
    .flatMap((line) => splitNameAndContact(line.trim()))
    .flatMap(splitLeadingSection)
    .map(cleanLine)
    .filter(Boolean);

  const lines: string[] = [];
  let currentSection = "";

  for (const raw of rough) {
    const line = cleanLine(raw);
    if (!line) continue;

    if (looksLikeSection(line)) {
      currentSection = titleCaseSection(line);
      lines.push(currentSection);
      continue;
    }

    const lowerSection = currentSection.toLowerCase();
    if (lowerSection.includes("experience") || lowerSection.includes("project") || lowerSection.includes("internship")) {
      lines.push(...splitWorkOrProjectLine(line, lowerSection).map(cleanLine).filter(Boolean));
    } else if (lowerSection.includes("skill")) {
      lines.push(...splitSkillCategories(line).map(cleanLine).filter(Boolean));
    } else {
      lines.push(line);
    }
  }

  return lines;
}

export function resumeTextToMarkdown(text: string): string {
  const lines = segmentResumeText(text);

  if (lines.length === 0) return "";

  const out: string[] = [];
  let sawName = false;
  let sawSection = false;
  let pendingContact: string[] = [];

  for (const raw of lines) {
    if (!sawName) {
      out.push(`# ${raw}`, "");
      sawName = true;
      continue;
    }

    if (!sawSection && looksLikeContact(raw)) {
      pendingContact.push(raw);
      continue;
    }

    if (looksLikeSection(raw)) {
      if (pendingContact.length > 0) {
        out.push(pendingContact.join(" | "), "");
        pendingContact = [];
      }
      // A heading directly after a bullet (no blank line) can be swallowed into
      // the list by markdown parsers — always separate the section.
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      out.push(`## ${titleCaseSection(raw)}`, "");
      sawSection = true;
      continue;
    }

    if (pendingContact.length > 0) {
      out.push(pendingContact.join(" | "), "");
      pendingContact = [];
    }

    if (looksLikeBullet(raw)) {
      out.push(`- ${stripBullet(raw)}`);
    } else if (sawSection && /^(built|created|developed|implemented|managed|led|designed|optimized|integrated|improved|organized|automated)\b/i.test(raw)) {
      out.push(`- ${raw}`);
    } else {
      out.push(raw, "");
    }
  }

  if (pendingContact.length > 0) out.splice(2, 0, pendingContact.join(" | "), "");
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

function normalizeResumeLine(text: string): string {
  return text
    .replace(/[*_`]/g, "")
    .replace(/^[\s\-*\u2022\u2013\u2014]+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function findBlockForEvidence(markdown: string, evidence: string): Block | null {
  const blocks = markdownToBlocks(markdown);
  const index = findBlockIndex(blocks, evidence);
  return index >= 0 ? blocks[index] : null;
}

export function getResumeEvidenceMatches(markdown: string, evidence: string[]): Map<string, string> {
  const blocks = markdownToBlocks(markdown);
  return new Map(evidence.flatMap((item) => {
    const index = findBlockIndex(blocks, item);
    return index >= 0 ? [[item, blocks[index].text] as const] : [];
  }));
}

function applyTypoFixes(text: string): string {
  let next = text;
  for (const [bad, good] of Object.entries(TYPO_FIXES)) {
    next = next.replace(new RegExp(`\\b${bad}\\b`, "gi"), good);
  }
  return next;
}

function applyBuzzwordFixes(text: string): string {
  let next = text;
  for (const [bad, good] of Object.entries(BUZZWORD_REPLACEMENTS)) {
    next = next.replace(new RegExp(`\\b${bad}\\b`, "gi"), good);
  }
  return next;
}

function removePersonalPronouns(text: string): string {
  return text
    .replace(/^\s*(i|we)\s+(built|created|developed|implemented|managed|led|designed|optimized|integrated|improved|organized|automated)\b/i, (_m, _p, verb) => {
      const v = String(verb);
      return `${v.slice(0, 1).toUpperCase()}${v.slice(1)}`;
    })
    .replace(/\b(my|our)\s+/gi, "")
    .replace(/\b(i|me|we|us)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function strengthenOpener(text: string): string {
  const original = text.trim();
  const trimmed = removePersonalPronouns(original);
  const lower = trimmed.toLowerCase();
  for (const [weak, strong] of Object.entries(WEAK_OPENERS)) {
    if (lower.startsWith(weak)) {
      return `${strong}${trimmed.slice(weak.length)}`.replace(/\s+/g, " ").trim();
    }
  }
  if (ACTION_OPENERS.some((opener) => lower.startsWith(opener))) return trimmed;
  if (trimmed !== original) return trimmed;
  return `Delivered ${trimmed.replace(/^\s*to\s+/i, "")}`.trim();
}

function shortenBullet(text: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 28) return text;
  return `${words.slice(0, 28).join(" ").replace(/[.;,\s]+$/, "")}.`;
}

function createLocalFixText(text: string, checkId?: string): string {
  let next = text.trim();
  if (!next) return next;

  switch (checkId) {
    case "writing_hygiene":
      next = applyTypoFixes(next);
      break;
    case "personal_pronouns":
      next = removePersonalPronouns(next);
      break;
    case "buzzwords":
      next = applyBuzzwordFixes(next);
      break;
    case "action_verbs":
      next = strengthenOpener(next);
      break;
    case "bullet_length":
      next = shortenBullet(next);
      break;
    default:
      break;
  }

  return next.replace(/\s+/g, " ").trim();
}

export function previewLocalCheckerFix(text: string, checkId?: string): LocalCheckerFixPreview | null {
  if (!isDeterministicCheckerFix(checkId)) return null;
  const before = text.trim();
  const after = createLocalFixText(before, checkId);
  return after && normalizeResumeLine(before) !== normalizeResumeLine(after) ? { before, after } : null;
}

// Uses the same matcher as replaceResumeEvidenceText, so "present" here always means the
// replacement below can find the line.
export function resumeEvidenceTextIsPresent(markdown: string, evidence: string): boolean {
  return findBlockIndex(markdownToBlocks(markdown), evidence) >= 0;
}

export function replaceResumeEvidenceText(markdown: string, evidence: string, text: string): ApplyFixResult {
  const blocks = markdownToBlocks(markdown);
  const index = findBlockIndex(blocks, evidence);
  if (index < 0) {
    return {
      markdown,
      changed: false,
      message: "No exact matching line found. Copy the fix and edit it manually.",
    };
  }
  const before = blocks[index].text;
  const after = text.trim();
  if (!after || normalizeResumeLine(before) === normalizeResumeLine(after)) {
    return {
      markdown,
      changed: false,
      message: "The rewritten line matches the current draft.",
      blockId: blocks[index].id,
      before,
      after,
    };
  }
  const next = blocks.map((block, i) => (i === index ? { ...block, text: after } : block));
  return {
    markdown: blocksToMarkdown(next),
    changed: true,
    message: "Updated one matching line.",
    blockId: blocks[index].id,
    before,
    after,
  };
}

export function applyLocalCheckerFix(markdown: string, input: ApplyFixInput): ApplyFixResult {
  const blocks = markdownToBlocks(markdown);
  const index = findBlockIndex(blocks, input.evidence);
  if (index < 0) {
    return {
      markdown,
      changed: false,
      message: "No exact matching line found. Copy the fix and edit it manually.",
    };
  }

  if (!isDeterministicCheckerFix(input.checkId)) {
    return {
      markdown,
      changed: false,
      message: "This fix needs a manual or AI rewrite.",
      blockId: blocks[index].id,
      before: blocks[index].text,
    };
  }

  const block = blocks[index];
  const preview = previewLocalCheckerFix(block.text, input.checkId);
  if (!preview) {
    return {
      markdown,
      changed: false,
      message: "This fix needs a manual or AI rewrite.",
      blockId: block.id,
      before: block.text,
    };
  }

  const next = blocks.map((item, i) => (i === index ? { ...item, text: preview.after } : item));
  return {
    markdown: blocksToMarkdown(next),
    changed: true,
    message: "Updated one matching line.",
    blockId: block.id,
    before: preview.before,
    after: preview.after,
  };
}

export function getMarkdownSections(markdown: string): string[] {
  const sections = markdownToBlocks(markdown)
    .filter((block) => block.type === "heading")
    .map((block) => block.text.trim())
    .filter(Boolean);
  return Array.from(new Set(sections));
}

export function moveMarkdownSection(
  markdown: string,
  section: string,
  direction: "up" | "down",
): { markdown: string; changed: boolean } {
  const blocks = markdownToBlocks(markdown);
  const starts = blocks.flatMap((block, index) => (block.type === "heading" ? [index] : []));
  const current = starts.findIndex((start) => normalizeResumeLine(blocks[start].text) === normalizeResumeLine(section));
  const target = direction === "up" ? current - 1 : current + 1;
  if (current < 0 || target < 0 || target >= starts.length) return { markdown, changed: false };

  const sections = starts.map((start, index) => blocks.slice(start, starts[index + 1] ?? blocks.length));
  [sections[current], sections[target]] = [sections[target], sections[current]];
  return {
    markdown: blocksToMarkdown([...blocks.slice(0, starts[0]), ...sections.flat()]),
    changed: true,
  };
}

export function filterMarkdownSections(markdown: string, hiddenSections: string[]): string {
  if (hiddenSections.length === 0) return markdown;
  const hidden = new Set(hiddenSections.map(normalizeResumeLine));
  const blocks = markdownToBlocks(markdown);
  let hide = false;
  const kept: Block[] = [];

  for (const block of blocks) {
    if (block.type === "heading") {
      hide = hidden.has(normalizeResumeLine(block.text));
    }
    if (!hide) kept.push(block);
  }

  return blocksToMarkdown(kept);
}

export function resumeCheckerBuilderHref(
  reportId: string | null | undefined,
  recommendationId: string | null | undefined,
): string | null {
  const savedReportId = reportId?.trim();
  const exactRecommendationId = recommendationId?.trim();
  if (!savedReportId || !exactRecommendationId) return null;

  const query = new URLSearchParams([
    ["panel", "review"],
    ["reportId", savedReportId],
    ["recommendationId", exactRecommendationId],
  ]);
  return `/dashboard/builder?${query.toString()}`;
}
