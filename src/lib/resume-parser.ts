import "server-only";

import { createHash, randomUUID } from "node:crypto";
import {
  extractPlainTextDocument,
  extractResumeDocument,
  normalizeExtractedText,
} from "./resume-document-extractors";
import type { SectionKind } from "./resume-parse";
import {
  findKnownResumeSkills,
  RESUME_SKILL_TAXONOMY_VERSION,
  resumeSkillCategory,
} from "./resume-skill-taxonomy";
import { hashCanonicalResume } from "./resume-hash";
import type {
  CanonicalBullet,
  CanonicalDateRange,
  CanonicalEducation,
  CanonicalExperience,
  CanonicalLink,
  CanonicalNamedEntry,
  CanonicalPartialDate,
  CanonicalProject,
  CanonicalResumeDocument,
  CanonicalSourceReference,
} from "./resume-foundation";
import type {
  ExtractedResumeDocument,
  ResumeDetectedSection,
  ResumeDirLine,
  ResumeEntity,
  ResumeFileKind,
  ResumeParseEnvelope,
  ResumeParserConfidence,
  ResumeParserIssue,
  ResumeParserValidation,
  ResumeSectionType,
  ResumeTimelineItem,
} from "./resume-parser-types";

export const RESUME_PARSER_NAME = "talentlaunch-resume-parser";
export const RESUME_PARSER_VERSION = "2.1.0";
export const RESUME_NORMALIZER_VERSION = "2.2.0";

type ParserInput = {
  documentId?: string;
  executionId?: string;
  originalName?: string | null;
  importedAt?: string;
  source?: "upload" | "builder" | "migration";
};

type EntryGroup = {
  headerLines: ResumeDirLine[];
  bulletLines: ResumeDirLine[];
  dateRange: CanonicalDateRange | null;
  dateLine: ResumeDirLine | null;
};

const SECTION_PATTERNS: Array<{ type: ResumeSectionType; pattern: RegExp }> = [
  { type: "summary", pattern: /^(?:(?:professional\s+)?(?:summary|profile)|(?:career\s+)?objective|about\s+me)$/i },
  { type: "experience", pattern: /^(?:(?:professional\s+|work\s+)?experience|employment|work\s+history|internships?)$/i },
  { type: "education", pattern: /^(?:(?:academic\s+)?education|academics?|qualifications?)$/i },
  { type: "skills", pattern: /^(?:(?:technical\s+)?skills|technologies|tech\s+stack|competencies|proficiencies)$/i },
  { type: "projects", pattern: /^(?:selected\s+|personal\s+|academic\s+)?projects?$/i },
  { type: "certifications", pattern: /^(?:(?:licenses?\s*(?:and|&)\s*)?certifications?|courses?)$/i },
  { type: "awards", pattern: /^(?:awards?|honou?rs?|recognition)$/i },
  { type: "publications", pattern: /^(?:publications?|patents?|research(?:\s+work|\s+papers?)?)$/i },
  { type: "languages", pattern: /^(?:languages?|language\s+proficiency)$/i },
  { type: "volunteering", pattern: /^(?:volunteer(?:ing)?|community\s+service|social\s+work)$/i },
  { type: "achievements", pattern: /^(?:achievements?|accomplishments?|positions?\s+of\s+responsibility)$/i },
];

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9,
  sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
};

const DATE_TOKEN_SOURCE = String.raw`(?:\d{1,2}[/.\-]\d{4}|[A-Za-z]{3,9}\.?\s+\d{4}|(?:19|20)\d{2})`;
const DATE_RANGE_RE = new RegExp(`(${DATE_TOKEN_SOURCE})\\s*(?:-|\\u2013|\\u2014|to|until|through)\\s*(present|current|now|ongoing|${DATE_TOKEN_SOURCE})`, "i");
const BULLET_RE = /^\s*(?:[-*]|\u2022|\u2013|\u25AA|\u25E6|\u25CF|\u00B7)\s+/;
const ROLE_RE = /\b(?:engineer|developer|designer|manager|analyst|scientist|consultant|intern|lead|architect|specialist|associate|founder|researcher|teacher|professor|director|officer|coordinator)\b/i;
const DEGREE_RE = /\b(?:b\.?\s?tech|m\.?\s?tech|bachelor|master|mba|bca|mca|b\.?sc|m\.?sc|ph\.?d|diploma|secondary|certificate)\b/i;
const INSTITUTION_RE = /\b(?:university|college|institute|school|academy|board)\b/i;

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function average(values: number[], fallback = 0): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableUuid(seed: string): string {
  const hash = sha256(seed).split("");
  hash[12] = "4";
  hash[16] = ["8", "9", "a", "b"][Number.parseInt(hash[16], 16) % 4];
  const value = hash.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20, 32)}`;
}

function sanitizeFilename(value?: string | null): string | null {
  if (!value) return null;
  return value.replace(/[\x00-\x1f\x7f]/g, " ").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || null;
}

function stripBullet(value: string): string {
  return value.replace(BULLET_RE, "").trim();
}

function sectionHeading(line: ResumeDirLine, semanticIndex: number): { type: ResumeSectionType; confidence: number } | null {
  const text = line.text.replace(/^#+\s*/, "").replace(/[:\s]+$/, "").trim();
  if (!text || text.split(/\s+/).length > 8 || /@|https?:|\b(?:19|20)\d{2}\b/.test(text)) return null;
  for (const candidate of SECTION_PATTERNS) {
    if (candidate.pattern.test(text)) return { type: candidate.type, confidence: 0.98 };
  }
  if (semanticIndex < 2) return null;
  const styleHeading = /(?:heading|title)/i.test(line.styleName ?? "");
  const letters = text.replace(/[^A-Za-z]/g, "");
  const upperHeading = letters.length >= 3
    && letters === letters.toUpperCase()
    && text.split(/\s+/).length <= 5
    && !/[|,]/.test(text);
  if (styleHeading || upperHeading) return { type: "custom", confidence: styleHeading ? 0.86 : 0.72 };
  return null;
}

function shouldMergeWrappedPdfLine(previous: ResumeDirLine, current: ResumeDirLine, index: number): boolean {
  if (previous.method !== "pdf_native" || current.method !== "pdf_native" || previous.pageNumber !== current.pageNumber) return false;
  if (!previous.boundingBox || !current.boundingBox || current.isListItem) return false;
  if (sectionHeading(previous, Math.max(0, index - 1)) || sectionHeading(current, index)) return false;
  if (extractDateRange(current.text)) return false;
  if (previous.fontSize != null && current.fontSize != null) {
    const fontDelta = Math.abs(previous.fontSize - current.fontSize);
    if (fontDelta > Math.max(0.8, Math.min(previous.fontSize, current.fontSize) * 0.12)) return false;
  }

  const previousBottom = previous.boundingBox.y + previous.boundingBox.height;
  const verticalGap = current.boundingBox.y - previousBottom;
  const maximumGap = Math.max(0.018, previous.boundingBox.height * 1.45);
  if (verticalGap < -0.004 || verticalGap > maximumGap) return false;

  const horizontalDelta = current.boundingBox.x - previous.boundingBox.x;
  if (previous.isListItem || BULLET_RE.test(previous.text)) {
    return horizontalDelta >= 0.004 && horizontalDelta <= 0.085;
  }
  return Math.abs(horizontalDelta) <= 0.018;
}

function mergeWrappedPdfLines(lines: ResumeDirLine[]): ResumeDirLine[] {
  const merged: ResumeDirLine[] = [];
  for (const line of lines) {
    const previous = merged.at(-1);
    if (!previous || !shouldMergeWrappedPdfLine(previous, line, merged.length)) {
      merged.push(line);
      continue;
    }

    const previousBox = previous.boundingBox!;
    const currentBox = line.boundingBox!;
    const x = Math.min(previousBox.x, currentBox.x);
    const y = Math.min(previousBox.y, currentBox.y);
    const right = Math.max(previousBox.x + previousBox.width, currentBox.x + currentBox.width);
    const bottom = Math.max(previousBox.y + previousBox.height, currentBox.y + currentBox.height);
    const text = `${previous.text.trimEnd()} ${line.text.trimStart()}`.replace(/\s+/g, " ").trim();
    merged[merged.length - 1] = {
      ...previous,
      text,
      normalizedText: text.toLowerCase(),
      confidence: average([previous.confidence, line.confidence], previous.confidence),
      boundingBox: { x, y, width: right - x, height: bottom - y },
      linkTargets: [...new Set([...previous.linkTargets, ...line.linkTargets])],
    };
  }
  return merged.map((line, order) => ({ ...line, order }));
}

function semanticLines(extracted: ExtractedResumeDocument): ResumeDirLine[] {
  const all = extracted.dir.pages.flatMap((page) => page.lines).sort((left, right) => left.pageNumber - right.pageNumber || left.order - right.order);
  const occurrences = new Map<string, Set<number>>();
  for (const line of all) {
    if (!line.normalizedText) continue;
    const pages = occurrences.get(line.normalizedText) ?? new Set<number>();
    pages.add(line.pageNumber);
    occurrences.set(line.normalizedText, pages);
  }
  const filtered = all.filter((line) => {
    if (/^\d{1,3}$/.test(line.text.trim()) && line.region === "footer") return false;
    const repeats = occurrences.get(line.normalizedText)?.size ?? 0;
    if (repeats < 2) return true;
    if (line.region === "footer") return false;
    return !(line.region === "header" && line.pageNumber > 1);
  });
  return mergeWrappedPdfLines(filtered);
}

export function detectResumeSections(lines: ResumeDirLine[]): ResumeDetectedSection[] {
  const sections: ResumeDetectedSection[] = [];
  let current: ResumeDetectedSection | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const heading = sectionHeading(line, index);
    if (heading) {
      current = {
        id: stableUuid(`section:${line.id}:${heading.type}`),
        type: heading.type,
        heading: line.text.replace(/^#+\s*/, "").replace(/:\s*$/, "").trim(),
        confidence: heading.confidence,
        lineIds: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { id: stableUuid(`section:preamble:${line.id}`), type: "other", heading: "", confidence: 0.9, lineIds: [] };
      sections.push(current);
    }
    current.lineIds.push(line.id);
  }
  return sections.filter((section) => section.lineIds.length || section.heading);
}

function sourceRef(line: ResumeDirLine, fileHash: string): CanonicalSourceReference {
  return {
    id: `source-${line.id}`,
    fileHash,
    pageNumber: line.pageNumber,
    lineId: line.id,
    locator: line.boundingBox ? `page:${line.pageNumber};box:${line.boundingBox.x},${line.boundingBox.y},${line.boundingBox.width},${line.boundingBox.height}` : `page:${line.pageNumber};line:${line.order + 1}`,
    extractionMethod: line.method,
    confidence: line.confidence,
  };
}

function candidateName(lines: ResumeDirLine[], headingLineIds: Set<string>): { value: string; line: ResumeDirLine; confidence: number } | null {
  for (const line of lines.slice(0, 10)) {
    const text = line.text.trim();
    if (!text || headingLineIds.has(line.id) || line.isListItem || text.length > 100) continue;
    if (/@|https?:|www\.|linkedin|github|\d{3,}/i.test(text)) continue;
    const words = text.replace(/^[#*\s]+/, "").split(/\s+/).filter(Boolean);
    const letters = text.replace(/[^\p{L}]/gu, "").length;
    if (words.length < 1 || words.length > 6 || letters / Math.max(1, text.length) < 0.55) continue;
    if (/^(?:resume|curriculum\s+vitae|profile|contact)$/i.test(text)) continue;
    return { value: text.replace(/^[#*\s]+/, "").trim(), line, confidence: words.length >= 2 ? 0.92 : 0.7 };
  }
  return null;
}

function normalizeUrl(raw: string): string | null {
  const trimmed = raw.replace(/[),.;]+$/, "").trim();
  const withScheme = /^(?:https?:\/\/)/i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^www\./i, "")}`;
  try {
    const url = new URL(withScheme);
    if (!/^https?:$/.test(url.protocol)) return null;
    url.protocol = "https:";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

function linkType(url: string): CanonicalLink["type"] {
  const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  if (host === "linkedin.com") return "linkedin";
  if (host === "github.com") return "github";
  if (host === "x.com" || host === "twitter.com") return "x";
  if (host === "dev.to") return "devto";
  if (host === "hashnode.com" || host.endsWith(".hashnode.dev")) return "hashnode";
  if (host === "medium.com") return "medium";
  if (host === "youtube.com" || host === "youtu.be") return "youtube";
  if (host === "kaggle.com") return "kaggle";
  if (host === "leetcode.com") return "leetcode";
  if (host === "codeforces.com") return "codeforces";
  if (host === "hackerrank.com") return "hackerrank";
  if (host === "codechef.com") return "codechef";
  return "website";
}

function extractLinks(lines: ResumeDirLine[], dirLinks: string[], fileHash: string): CanonicalLink[] {
  const candidates: Array<{ raw: string; line: ResumeDirLine | null }> = [];
  const urlRe = /(?:(?:https?:\/\/|www\.)[^\s<>]+|(?:linkedin\.com\/in|github\.com|x\.com|twitter\.com|leetcode\.com|kaggle\.com|medium\.com|dev\.to)\/[^\s<>]+)/gi;
  for (const line of lines) {
    for (const match of line.text.matchAll(urlRe)) candidates.push({ raw: match[0], line });
    for (const target of line.linkTargets) candidates.push({ raw: target, line });
  }
  for (const raw of dirLinks) candidates.push({ raw, line: null });
  const byUrl = new Map<string, CanonicalLink>();
  for (const candidate of candidates) {
    const url = normalizeUrl(candidate.raw);
    if (!url || byUrl.has(url)) continue;
    const type = linkType(url);
    byUrl.set(url, {
      id: stableUuid(`link:${fileHash}:${url}`),
      type,
      url,
      label: type === "website" ? new URL(url).hostname : type[0].toUpperCase() + type.slice(1),
      verificationStatus: "extracted",
      sourceRefs: candidate.line ? [sourceRef(candidate.line, fileHash).id] : [],
    });
  }
  return [...byUrl.values()];
}

function parsePartialDate(token: string): CanonicalPartialDate | null {
  const text = token.trim().replace(/\.$/, "");
  let match = /^(\d{1,2})[/.\-](\d{4})$/.exec(text);
  if (match) {
    const month = Number(match[1]);
    if (month >= 1 && month <= 12) return { value: `${match[2]}-${String(month).padStart(2, "0")}`, precision: "month" };
  }
  match = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(text);
  if (match) {
    const month = MONTHS[match[1].toLowerCase()];
    if (month) return { value: `${match[2]}-${String(month).padStart(2, "0")}`, precision: "month" };
  }
  if (/^(?:19|20)\d{2}$/.test(text)) return { value: text, precision: "year" };
  return null;
}

function extractDateRange(text: string): CanonicalDateRange | null {
  const match = DATE_RANGE_RE.exec(text);
  if (!match) return null;
  const start = parsePartialDate(match[1]);
  const isCurrent = /^(?:present|current|now|ongoing)$/i.test(match[2]);
  const end = isCurrent ? null : parsePartialDate(match[2]);
  if (!start || (!isCurrent && !end)) return null;
  return { start, end, isCurrent, display: match[0].replace(/\s+/g, " ").trim() };
}

function removeDateRange(text: string): string {
  return text
    .replace(DATE_RANGE_RE, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/[*_`]/g, "")
    .replace(/\s*[|,;\u00b7\u2022\u2013\u2014-]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function groupSectionEntries(lines: ResumeDirLine[]): EntryGroup[] {
  const groups: EntryGroup[] = [];
  let current: EntryGroup | null = null;
  const push = () => {
    if (current && (current.headerLines.length || current.bulletLines.length)) groups.push(current);
    current = null;
  };
  for (const line of lines) {
    const range = extractDateRange(line.text);
    if (range) {
      const carry: ResumeDirLine[] = current && !current.dateRange && !current.bulletLines.length ? current.headerLines : [];
      if (current && !carry.length) push();
      current = { headerLines: [...carry, line], bulletLines: [], dateRange: range, dateLine: line };
      continue;
    }
    if (line.isListItem || BULLET_RE.test(line.text)) {
      current ??= { headerLines: [], bulletLines: [], dateRange: null, dateLine: null };
      current.bulletLines.push(line);
      continue;
    }
    if (!current) {
      current = { headerLines: [line], bulletLines: [], dateRange: null, dateLine: null };
    } else if (current.bulletLines.length) {
      push();
      current = { headerLines: [line], bulletLines: [], dateRange: null, dateLine: null };
    } else {
      current.headerLines.push(line);
    }
  }
  push();
  return groups;
}

function splitHeader(text: string, discriminator: RegExp): { primary: string | null; secondary: string | null; location: string | null } {
  const at = /^(.+?)\s+at\s+(.+)$/i.exec(text);
  if (at) return { primary: at[1].trim(), secondary: at[2].trim(), location: null };
  const parts = text.split(/\s*(?:\||\u2013|\u2014|\t)\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const primaryIndex = parts.findIndex((part) => discriminator.test(part));
    if (primaryIndex >= 0) {
      return { primary: parts[primaryIndex], secondary: parts.find((_, index) => index !== primaryIndex) ?? null, location: parts.length > 2 ? parts.at(-1) ?? null : null };
    }
    return { primary: parts[0], secondary: parts[1], location: parts.length > 2 ? parts.at(-1) ?? null : null };
  }
  return { primary: text || null, secondary: null, location: null };
}

function canonicalBullets(lines: ResumeDirLine[], seed: string, fileHash: string): CanonicalBullet[] {
  return lines.map((line, index) => ({
    id: stableUuid(`${seed}:bullet:${index}:${line.id}`),
    text: stripBullet(line.text),
    evidenceRefs: [sourceRef(line, fileHash).id],
    sourceRefs: [sourceRef(line, fileHash).id],
  })).filter((bullet) => bullet.text.length > 0);
}

function sectionLines(section: ResumeDetectedSection, byId: Map<string, ResumeDirLine>): ResumeDirLine[] {
  return section.lineIds.map((id) => byId.get(id)).filter((line): line is ResumeDirLine => Boolean(line));
}

function buildExperience(sections: ResumeDetectedSection[], byId: Map<string, ResumeDirLine>, fileHash: string, type: "experience" | "volunteering"): CanonicalExperience[] {
  return sections.filter((section) => section.type === type).flatMap((section) => groupSectionEntries(sectionLines(section, byId))).map((group, index) => {
    const header = group.headerLines.map((line) => removeDateRange(line.text)).filter(Boolean).join(" | ");
    const split = splitHeader(header, ROLE_RE);
    const sourceLines = [...group.headerLines, ...group.bulletLines];
    const id = stableUuid(`${fileHash}:${type}:${index}:${header}`);
    return {
      id,
      organization: split.secondary,
      role: split.primary,
      location: split.location,
      dateRange: group.dateRange,
      summary: null,
      bullets: canonicalBullets(group.bulletLines, id, fileHash),
      skills: findKnownResumeSkills(sourceLines.map((line) => line.text).join(" ")),
      links: extractLinks(sourceLines, [], fileHash),
      sourceRefs: sourceLines.map((line) => sourceRef(line, fileHash).id),
    };
  }).filter((entry) => entry.role || entry.organization || entry.bullets.length);
}

function buildEducation(sections: ResumeDetectedSection[], byId: Map<string, ResumeDirLine>, fileHash: string): CanonicalEducation[] {
  return sections.filter((section) => section.type === "education").flatMap((section) => groupSectionEntries(sectionLines(section, byId))).map((group, index) => {
    const parts = group.headerLines.map((line) => removeDateRange(line.text)).filter(Boolean).flatMap((line) => line.split(/\s*(?:\||\u2013|\u2014|\t)\s*/)).filter(Boolean);
    let credential = parts.find((part) => DEGREE_RE.test(part)) ?? null;
    let institution = parts.find((part) => INSTITUTION_RE.test(part)) ?? parts.find((part) => part !== credential) ?? null;
    let fieldOfStudy = parts.find((part) => part !== credential && part !== institution && /(?:computer|engineering|science|business|arts|commerce|technology|design|economics|mathematics)/i.test(part)) ?? null;
    if (parts.length === 1) {
      const degree = DEGREE_RE.exec(parts[0]);
      if (degree && degree.index > 0) {
        const institutionCandidate = parts[0].slice(0, degree.index).replace(/[\s,;|\u00b7-]+$/, "").trim();
        const degreeParts = parts[0].slice(degree.index).split(/\s*[,|\u00b7]\s*/).filter(Boolean);
        institution = INSTITUTION_RE.test(institutionCandidate) ? institutionCandidate : institution;
        credential = degreeParts[0] ?? credential;
        fieldOfStudy = degreeParts.slice(1).find((part) => /(?:computer|engineering|science|business|arts|commerce|technology|design|economics|mathematics)/i.test(part)) ?? fieldOfStudy;
      }
    }
    const gradeMatch = group.headerLines.map((line) => line.text).join(" ").match(/\b(?:CGPA|GPA|percentage)\s*[:\-]?\s*([\d.]+\s*(?:\/\s*10|%?))/i);
    const sourceLines = [...group.headerLines, ...group.bulletLines];
    const id = stableUuid(`${fileHash}:education:${index}:${parts.join("|")}`);
    return {
      id, institution, credential, fieldOfStudy, location: null, dateRange: group.dateRange,
      grade: gradeMatch?.[1] ?? null, honors: [], coursework: [], bullets: canonicalBullets(group.bulletLines, id, fileHash),
      sourceRefs: sourceLines.map((line) => sourceRef(line, fileHash).id),
    };
  }).filter((entry) => entry.institution || entry.credential || entry.bullets.length);
}

function buildProjects(sections: ResumeDetectedSection[], byId: Map<string, ResumeDirLine>, fileHash: string): CanonicalProject[] {
  return sections.filter((section) => section.type === "projects").flatMap((section) => groupSectionEntries(sectionLines(section, byId))).map((group, index) => {
    const headers = group.headerLines.map((line) => removeDateRange(line.text)).filter(Boolean);
    const name = headers[0] ?? `Project ${index + 1}`;
    const sourceLines = [...group.headerLines, ...group.bulletLines];
    const text = sourceLines.map((line) => line.text).join(" ");
    const id = stableUuid(`${fileHash}:project:${index}:${name}`);
    return {
      id, name, role: null, organization: null, dateRange: group.dateRange,
      description: headers.slice(1).join(" ") || null,
      bullets: canonicalBullets(group.bulletLines, id, fileHash),
      technologies: findKnownResumeSkills(text), links: extractLinks(sourceLines, [], fileHash),
      sourceRefs: sourceLines.map((line) => sourceRef(line, fileHash).id),
    };
  }).filter((entry) => entry.name || entry.bullets.length);
}

function buildNamedEntries(type: ResumeSectionType, sections: ResumeDetectedSection[], byId: Map<string, ResumeDirLine>, fileHash: string): CanonicalNamedEntry[] {
  return sections.filter((section) => section.type === type).flatMap((section) => groupSectionEntries(sectionLines(section, byId))).map((group, index) => {
    const headers = group.headerLines.map((line) => removeDateRange(line.text)).filter(Boolean);
    const name = headers[0] ?? stripBullet(group.bulletLines[0]?.text ?? "");
    const dateToken = group.dateRange?.start ?? parsePartialDate(group.headerLines.map((line) => line.text).join(" ").match(new RegExp(DATE_TOKEN_SOURCE, "i"))?.[0] ?? "");
    const sourceLines = [...group.headerLines, ...group.bulletLines];
    return {
      id: stableUuid(`${fileHash}:${type}:${index}:${name}`), name, issuer: headers[1] ?? null, date: dateToken,
      description: group.bulletLines.map((line) => stripBullet(line.text)).join(" ") || null,
      links: [], sourceRefs: sourceLines.map((line) => sourceRef(line, fileHash).id),
    };
  }).filter((entry) => entry.name);
}

function buildSkills(sections: ResumeDetectedSection[], byId: Map<string, ResumeDirLine>, allLines: ResumeDirLine[], fileHash: string) {
  const explicitLines = sections.filter((section) => section.type === "skills").flatMap((section) => sectionLines(section, byId));
  const known = findKnownResumeSkills(allLines.map((line) => line.text).join(" "));
  const explicitCandidates = explicitLines.flatMap((line) => line.text
    .replace(/^[^:]{1,30}:\s*/, "")
    .split(/[,;|\u2022\u00B7]/)
    .map((value) => value.trim())
    .filter((value) => value.length >= 1 && value.length <= 60 && value.split(/\s+/).length <= 6 && !/[.!?]$/.test(value)));
  const names = new Map<string, string>();
  for (const skill of [...known, ...explicitCandidates]) names.set(skill.toLowerCase(), skill);
  return [...names.values()].map((name) => {
    const sourceLines = allLines.filter((line) => line.text.toLowerCase().includes(name.toLowerCase()));
    const explicitSource = explicitLines.filter((line) => line.text.toLowerCase().includes(name.toLowerCase()));
    return {
      id: stableUuid(`${fileHash}:skill:${name.toLowerCase()}`), canonicalName: name, displayName: name,
      category: resumeSkillCategory(name),
      evidenceRefs: sourceLines.filter((line) => !explicitSource.includes(line)).map((line) => sourceRef(line, fileHash).id),
      sourceRefs: sourceLines.map((line) => sourceRef(line, fileHash).id), verificationStatus: "extracted" as const,
    };
  });
}

function timelineFromDocument(document: CanonicalResumeDocument): ResumeTimelineItem[] {
  const items: ResumeTimelineItem[] = [];
  const add = (type: ResumeTimelineItem["type"], id: string, label: string, range: CanonicalDateRange | null, sourceRefs: string[]) => {
    if (!range) return;
    items.push({ id: stableUuid(`timeline:${id}`), type, label, start: range.start?.value ?? null, end: range.end?.value ?? null, isCurrent: range.isCurrent, confidence: range.start ? 0.9 : 0.65, sourceLineIds: sourceRefs.map((ref) => ref.replace(/^source-/, "")) });
  };
  for (const entry of document.experience ?? []) add("experience", entry.id, [entry.role, entry.organization].filter(Boolean).join(" at "), entry.dateRange, entry.sourceRefs);
  for (const entry of document.education ?? []) add("education", entry.id, [entry.credential, entry.institution].filter(Boolean).join(" at "), entry.dateRange, entry.sourceRefs);
  for (const entry of document.projects ?? []) add("project", entry.id, entry.name, entry.dateRange, entry.sourceRefs);
  for (const entry of document.certifications ?? []) {
    if (entry.date) items.push({ id: stableUuid(`timeline:${entry.id}`), type: "certification", label: entry.name, start: entry.date.value, end: null, isCurrent: false, confidence: 0.85, sourceLineIds: entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")) });
  }
  return items;
}

function buildEntities(input: {
  name: { value: string; line: ResumeDirLine; confidence: number } | null;
  email: { value: string; line: ResumeDirLine } | null;
  phone: { value: string; line: ResumeDirLine } | null;
  links: CanonicalLink[];
  document: CanonicalResumeDocument;
  skills: NonNullable<CanonicalResumeDocument["skills"]>;
}): ResumeEntity[] {
  const entities: ResumeEntity[] = [];
  const add = (type: ResumeEntity["type"], text: string | null, confidence: number, lineIds: string[]) => {
    if (!text) return;
    const normalizedValue = text.normalize("NFKC").replace(/\s+/g, " ").trim();
    entities.push({ id: stableUuid(`entity:${type}:${normalizedValue.toLowerCase()}:${lineIds.join(":")}`), type, text, normalizedValue, confidence, sourceLineIds: lineIds });
  };
  add("person", input.name?.value ?? null, input.name?.confidence ?? 0, input.name ? [input.name.line.id] : []);
  add("email", input.email?.value ?? null, 0.99, input.email ? [input.email.line.id] : []);
  add("phone", input.phone?.value ?? null, 0.94, input.phone ? [input.phone.line.id] : []);
  for (const link of input.links) add("url", link.url, 0.94, link.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
  for (const entry of input.document.experience ?? []) {
    add("role", entry.role, 0.72, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
    add("organization", entry.organization, 0.68, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
  }
  for (const entry of input.document.education ?? []) {
    add("institution", entry.institution, 0.74, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
    add("degree", entry.credential, 0.78, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
  }
  for (const skill of input.skills) add("skill", skill.displayName, skill.category === "other" ? 0.72 : 0.9, skill.sourceRefs.map((ref) => ref.replace(/^source-/, "")));
  return entities;
}

function computeConfidence(input: {
  extracted: ExtractedResumeDocument;
  sections: ResumeDetectedSection[];
  nameConfidence: number;
  hasContact: boolean;
  entities: ResumeEntity[];
  skillsCount: number;
  timeline: ResumeTimelineItem[];
}): ResumeParserConfidence {
  const extraction = average(input.extracted.dir.pages.map((page) => page.extractionConfidence), 0);
  const layout = average(input.extracted.dir.pages.map((page) => page.layout === "structured_import" ? 0.96 : page.layout === "single_column" ? 0.9 : page.layout === "two_column" ? 0.68 : 0.58), 0.58);
  const knownSections = input.sections.filter((section) => !["other", "custom"].includes(section.type));
  const sections = clamp(average(knownSections.map((section) => section.confidence), 0.45) * Math.min(1, 0.45 + knownSections.length * 0.18));
  const entities = clamp(0.35 + Math.min(0.65, input.entities.length * 0.045));
  const skills = input.skillsCount ? clamp(0.65 + Math.min(0.3, input.skillsCount * 0.02)) : 0.4;
  const timeline = input.timeline.length ? average(input.timeline.map((item) => item.confidence), 0.65) : 0.55;
  const contact = input.hasContact ? 0.96 : 0.35;
  const overall = clamp(extraction * 0.28 + layout * 0.14 + sections * 0.2 + entities * 0.14 + skills * 0.1 + timeline * 0.08 + ((input.nameConfidence + contact) / 2) * 0.06);
  return { overall, extraction, layout, sections, entities, skills, timeline, criticalFields: { name: input.nameConfidence, contact } };
}

function validateDocument(input: { document: CanonicalResumeDocument; text: string; confidence: ResumeParserConfidence; timeline: ResumeTimelineItem[]; dirWarnings: string[] }): ResumeParserValidation {
  const issues: ResumeParserIssue[] = [];
  if (input.text.replace(/\s/g, "").length < 50) issues.push({ code: "INSUFFICIENT_READABLE_TEXT", severity: "error", message: "The file contains too little readable resume text." });
  if (!input.document.basics.name) issues.push({ code: "NAME_REVIEW_REQUIRED", severity: "warning", message: "A candidate name could not be identified confidently.", canonicalPath: "/basics/name" });
  if (!input.document.basics.email && !input.document.basics.phone) issues.push({ code: "CONTACT_REVIEW_REQUIRED", severity: "warning", message: "No email address or phone number was identified.", canonicalPath: "/basics" });
  if (input.confidence.extraction < 0.55) issues.push({ code: "LOW_EXTRACTION_CONFIDENCE", severity: "warning", message: "Some source text may need review because extraction confidence is low." });
  if (input.confidence.layout < 0.7) issues.push({ code: "READING_ORDER_REVIEW", severity: "warning", message: "The document layout may have an ambiguous reading order." });
  if (!(input.document.sections ?? []).some((section) => !["other", "custom"].includes(section.type))) issues.push({ code: "SECTION_REVIEW_REQUIRED", severity: "warning", message: "Standard resume sections were not identified confidently." });
  for (const item of input.timeline) {
    if (item.start && item.end && item.start > item.end) issues.push({ code: "REVERSED_DATE_RANGE", severity: "warning", message: `The date range for ${item.label || "an entry"} appears reversed.`, sourceLineIds: item.sourceLineIds });
  }
  for (const warning of input.dirWarnings) issues.push({ code: "EXTRACTION_WARNING", severity: "warning", message: warning });
  const schemaValid = input.document.schemaVersion === "1.0" && typeof input.document.documentId === "string" && Array.isArray(input.document.sections);
  if (!schemaValid) issues.push({ code: "CANONICAL_SCHEMA_INVALID", severity: "error", message: "The normalized Resume Object is invalid." });
  const status: ResumeParserValidation["status"] = issues.some((issue) => issue.severity === "error")
    ? "failed"
    : input.dirWarnings.length
      ? "partial"
      : issues.some((issue) => issue.severity === "warning")
        ? "needs_review"
        : "ready";
  return { status, schemaValid, issues };
}

function adapterManifest(extracted: ExtractedResumeDocument) {
  const methods = new Set(extracted.routeSummary.map((route) => route.selectedMethod));
  const adapters: Array<{ name: string; version: string }> = [];
  if (methods.has("pdf_native")) adapters.push({ name: "unpdf", version: "1.6.2" });
  if (methods.has("pdf_ocr")) adapters.push({ name: "tesseract.js", version: "7.0.0" });
  if (methods.has("docx_ooxml")) adapters.push({ name: "ooxml-dom", version: "1.0.0" });
  if (methods.has("plain_text")) adapters.push({ name: "plain-text", version: "1.0.0" });
  return adapters;
}

export function normalizeResumeDocument(extracted: ExtractedResumeDocument, input: ParserInput = {}): ResumeParseEnvelope<CanonicalResumeDocument> {
  const startedAt = new Date().toISOString();
  const lines = semanticLines(extracted);
  const documentText = normalizeExtractedText(lines.map((line) => line.text).join("\n"));
  const sections = detectResumeSections(lines);
  const byId = new Map(lines.map((line) => [line.id, line]));
  const headingLineIds = new Set(lines.filter((line, index) => Boolean(sectionHeading(line, index))).map((line) => line.id));
  const name = candidateName(lines, headingLineIds);
  const firstHeadingIndex = lines.findIndex((line) => headingLineIds.has(line.id));
  const contactLines = lines.slice(0, firstHeadingIndex > 0 ? firstHeadingIndex : 12);
  const emailMatch = contactLines.map((line) => ({ line, match: line.text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] })).find((entry) => entry.match);
  const phoneMatch = contactLines
    .map((line) => ({ line, match: line.text.match(/(?:\+\d{1,3}[\s().-]?)?(?:\d[\s().-]?){7,14}\d/)?.[0]?.trim() }))
    .find((entry) => entry.match && entry.match.replace(/\D/g, "").length >= 10 && entry.match.replace(/\D/g, "").length <= 15);
  const email = emailMatch?.match ? { value: emailMatch.match.toLowerCase(), line: emailMatch.line } : null;
  const phone = phoneMatch?.match ? { value: phoneMatch.match.replace(/\s+/g, " "), line: phoneMatch.line } : null;
  const allLinks = extractLinks(lines, extracted.dir.links, extracted.dir.fileHash);
  const contactLinks = extractLinks(contactLines, [], extracted.dir.fileHash);
  const unlocatedProfileLinks = allLinks.filter((link) => {
    if (link.sourceRefs.length) return false;
    const url = new URL(link.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    return link.type === "linkedin" ? pathParts[0]?.toLowerCase() === "in" && pathParts.length === 2 : link.type === "github" && pathParts.length === 1;
  });
  const links = [...new Map([...contactLinks, ...unlocatedProfileLinks].map((link) => [link.url, link])).values()];
  const linkedIn = links.find((link) => link.type === "linkedin")?.url.replace(/^https?:\/\/(?:www\.)?/i, "") ?? null;
  const github = links.find((link) => link.type === "github")?.url.replace(/^https?:\/\/(?:www\.)?/i, "") ?? null;
  const nameIndex = name ? lines.findIndex((line) => line.id === name.line.id) : -1;
  const headlineLine = nameIndex >= 0 ? lines.slice(nameIndex + 1, firstHeadingIndex > nameIndex ? firstHeadingIndex : nameIndex + 4).find((line) => {
    const value = line.text.replace(/^#+\s*/, "").trim();
    return /[A-Za-z0-9]/.test(value)
      && !/@|https?:|www\.|\d{5,}/i.test(value)
      && value.split(/\s+/).length <= 12
      && !SECTION_PATTERNS.some((section) => section.pattern.test(value));
  }) : null;
  const experience = buildExperience(sections, byId, extracted.dir.fileHash, "experience");
  const volunteering = buildExperience(sections, byId, extracted.dir.fileHash, "volunteering");
  const education = buildEducation(sections, byId, extracted.dir.fileHash);
  const projects = buildProjects(sections, byId, extracted.dir.fileHash);
  const skills = buildSkills(sections, byId, lines, extracted.dir.fileHash);
  const summarySection = sections.find((section) => section.type === "summary");
  const summaryLines = summarySection ? sectionLines(summarySection, byId) : [];
  const sourceByLineId = new Map(lines.map((line) => [line.id, sourceRef(line, extracted.dir.fileHash)]));
  const provenance: NonNullable<CanonicalResumeDocument["provenance"]> = {};
  const addProvenance = (path: string, sourceLineIds: string[], confidence: number) => {
    provenance[path] = {
      sourceRefs: sourceLineIds.map((id) => sourceByLineId.get(id)).filter((ref): ref is CanonicalSourceReference => Boolean(ref)),
      confidence,
      confirmationStatus: "extracted",
    };
  };
  if (name) addProvenance("/basics/name", [name.line.id], name.confidence);
  if (email) addProvenance("/basics/email", [email.line.id], 0.99);
  if (phone) addProvenance("/basics/phone", [phone.line.id], 0.94);
  experience.forEach((entry, index) => addProvenance(`/experience/${index}`, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")), 0.76));
  education.forEach((entry, index) => addProvenance(`/education/${index}`, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")), 0.78));
  projects.forEach((entry, index) => addProvenance(`/projects/${index}`, entry.sourceRefs.map((ref) => ref.replace(/^source-/, "")), 0.74));

  const documentId = input.documentId ?? randomUUID();
  const parseResultId = stableUuid(`parse:${input.executionId ?? `${extracted.dir.fileHash}:${documentId}`}:${RESUME_PARSER_VERSION}`);
  const importedAt = input.importedAt ?? startedAt;
  const genericSections = sections.map((section, sectionIndex) => ({
    id: section.id,
    type: (section.type === "custom" ? "custom" : section.type) as SectionKind,
    heading: section.heading,
    position: sectionIndex,
    items: sectionLines(section, byId).map((line, itemIndex) => ({
      id: stableUuid(`${section.id}:item:${line.id}`),
      kind: line.isListItem || BULLET_RE.test(line.text) ? "bullet" as const : "line" as const,
      text: line.isListItem || BULLET_RE.test(line.text) ? stripBullet(line.text) : line.text,
      position: itemIndex,
    })),
  }));
  const document: CanonicalResumeDocument = {
    schemaVersion: "1.0",
    documentId,
    metadata: {
      source: input.source ?? "upload",
      originalName: sanitizeFilename(input.originalName),
      importedAt,
      language: "en",
      parser: { name: RESUME_PARSER_NAME, version: RESUME_PARSER_VERSION },
      normalizerVersion: RESUME_NORMALIZER_VERSION,
    },
    basics: {
      name: name?.value ?? null,
      email: email?.value ?? null,
      phone: phone?.value ?? null,
      linkedin: linkedIn,
      github,
      headline: headlineLine?.text.replace(/^#+\s*/, "").trim() || null,
      location: null,
      links,
    },
    summary: summaryLines.length ? {
      id: stableUuid(`${documentId}:summary`),
      text: summaryLines.map((line) => stripBullet(line.text)).join(" "),
      evidenceRefs: summaryLines.map((line) => sourceRef(line, extracted.dir.fileHash).id),
      sourceRefs: summaryLines.map((line) => sourceRef(line, extracted.dir.fileHash).id),
    } : null,
    experience,
    education,
    skills,
    projects,
    certifications: buildNamedEntries("certifications", sections, byId, extracted.dir.fileHash),
    awards: buildNamedEntries("awards", sections, byId, extracted.dir.fileHash),
    publications: buildNamedEntries("publications", sections, byId, extracted.dir.fileHash),
    languages: buildNamedEntries("languages", sections, byId, extracted.dir.fileHash),
    volunteering,
    customSections: sections.filter((section) => ["custom", "achievements"].includes(section.type)).map((section, position) => ({
      id: section.id, title: section.heading, position,
      items: genericSections.find((candidate) => candidate.id === section.id)?.items ?? [],
      sourceRefs: section.lineIds.map((id) => sourceByLineId.get(id)?.id).filter((id): id is string => Boolean(id)),
    })),
    sections: genericSections,
    presentation: {},
    provenance,
    aiMetadata: {},
    extensions: {},
  };
  const timeline = timelineFromDocument(document);
  const entities = buildEntities({ name, email, phone, links: allLinks, document, skills });
  const confidence = computeConfidence({ extracted, sections, nameConfidence: name?.confidence ?? 0.2, hasContact: Boolean(email || phone), entities, skillsCount: skills.length, timeline });
  const validation = validateDocument({ document, text: documentText, confidence, timeline, dirWarnings: extracted.dir.warnings });
  document.metadata.qualityStatus = validation.status;
  document.extensions["talentlaunch:parser"] = { parseResultId, parserSchemaVersion: "1.0.0", confidence, validation, routeSummary: extracted.routeSummary };
  const fieldProvenance = Object.fromEntries(Object.entries(provenance).map(([path, value]) => [path, {
    sourceLineIds: value.sourceRefs.map((ref) => ref.lineId), confidence: value.confidence, confirmationStatus: value.confirmationStatus,
  }]));
  const { documentHash, contentHash } = hashCanonicalResume(document);
  return {
    parseResultId,
    parserSchemaVersion: "1.0.0",
    canonicalSchemaVersion: "1.0",
    status: validation.status,
    fileHash: extracted.dir.fileHash,
    documentHash,
    contentHash,
    documentText,
    pipelineManifest: {
      parser: { name: RESUME_PARSER_NAME, version: RESUME_PARSER_VERSION },
      normalizerVersion: RESUME_NORMALIZER_VERSION,
      adapters: adapterManifest(extracted),
      taxonomyVersion: RESUME_SKILL_TAXONOMY_VERSION,
      policyVersion: "resume-parser-policy-1.0.0",
    },
    routeSummary: extracted.routeSummary,
    document,
    fieldProvenance,
    entities,
    timeline,
    sections,
    validation,
    confidence,
    ambiguities: validation.issues.filter((issue) => issue.severity === "warning"),
    dir: extracted.dir,
    createdAt: startedAt,
    completedAt: new Date().toISOString(),
  };
}

export function parseResumeTextDocument(text: string, input: ParserInput = {}): ResumeParseEnvelope<CanonicalResumeDocument> {
  return normalizeResumeDocument(extractPlainTextDocument(text), input);
}

export async function parseResumeFile(bytes: Uint8Array, kind: ResumeFileKind, input: ParserInput = {}): Promise<ResumeParseEnvelope<CanonicalResumeDocument>> {
  return normalizeResumeDocument(await extractResumeDocument(bytes, kind), input);
}
