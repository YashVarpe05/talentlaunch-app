// ─────────────────────────────────────────────────────────────────────
// Section-aware resume parsing (pure text heuristics, no AI).
//
// Turns raw extracted resume text into a structured view: contact info,
// named sections, bullets, and quality signals (quantified bullets,
// action verbs, dates). Powers the ATS report — deterministic on
// purpose so re-scores are free and reproducible.
// ─────────────────────────────────────────────────────────────────────

export type SectionKind =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "awards"
  | "publications"
  | "languages"
  | "volunteering"
  | "custom"
  | "achievements"
  | "other";

export type ResumeSection = {
  kind: SectionKind;
  heading: string; // heading as written in the resume
  lines: string[]; // non-empty content lines (heading excluded)
  bullets: string[]; // subset of lines that are bullet points
};

export type ParsedResume = {
  contact: {
    email?: string;
    phone?: string;
    linkedin?: string;
    github?: string;
  };
  sections: ResumeSection[];
  bullets: string[]; // all bullets across sections
  quantifiedBullets: number; // bullets containing a number/%/currency
  actionVerbBullets: number; // bullets starting with a strong verb
  hasDates: boolean; // year-like tokens present (experience/education dating)
  wordCount: number;
};

// Heading keyword → canonical section kind. Matched against short lines
// (headings are rarely full sentences).
const SECTION_PATTERNS: [RegExp, SectionKind][] = [
  [/^(professional\s+)?summary|^objective|^profile|^about\s*me/i, "summary"],
  [/experience|employment|work\s*history|internship/i, "experience"],
  [/education|academic/i, "education"],
  [/skills|technologies|technical\s+proficienc|tech\s+stack/i, "skills"],
  [/projects/i, "projects"],
  [/certification|licen[cs]e|courses/i, "certifications"],
  [/^awards?$|honou?rs?/i, "awards"],
  [/publications?|patents?|research\s+papers?/i, "publications"],
  [/^languages?$|language\s+proficien/i, "languages"],
  [/volunteer|community\s+service/i, "volunteering"],
  [/achievement|award|honor|accomplishment/i, "achievements"],
];

const BULLET_RE = /^\s*(?:[-*]|\u2022|\u2013|\u25AA|\u25E6|\u25CF|\u00B7)\s+/;

// Strong opening verbs recruiters/ATS guides look for at bullet starts.
const ACTION_VERBS = new Set([
  "built", "developed", "designed", "implemented", "created", "led", "launched",
  "improved", "reduced", "increased", "optimized", "automated", "migrated",
  "architected", "shipped", "delivered", "engineered", "integrated", "deployed",
  "managed", "mentored", "collaborated", "analyzed", "researched", "wrote",
  "tested", "debugged", "refactored", "scaled", "streamlined", "spearheaded",
  "achieved", "won", "published", "presented", "trained", "contributed",
]);

// Numbers, percentages, currency, or multipliers — the "measurable result"
// signal. Short bracketed placeholders ([X%], [N users]) also count: the
// optimizer writes those instead of fabricating numbers (honesty rules), so
// penalizing them would contradict our own output.
const METRIC_RE = /\d+(\.\d+)?\s*(%|percent|x\b|k\b|lakh|crore)|[₹$€]\s*\d|\b\d{2,}\b|\[[^\]]{1,20}\]/i;

function headingKind(line: string): SectionKind | null {
  // Headings are short (≤ 6 words) and not bullets/sentences.
  const trimmed = line.trim();
  if (!trimmed || BULLET_RE.test(trimmed) || trimmed.split(/\s+/).length > 6) return null;
  // Strip markdown heading markers and trailing colons before matching.
  const bare = trimmed.replace(/^#+\s*/, "").replace(/[:：]\s*$/, "");
  if (bare.split(/\s+/).length > 5) return null;
  for (const [re, kind] of SECTION_PATTERNS) {
    if (re.test(bare)) return kind;
  }
  return null;
}

export function parseResume(text: string): ParsedResume {
  const lines = text.split(/\r?\n/);

  const email = /[\w.+-]+@[\w-]+\.[\w.]+/.exec(text)?.[0];
  const phone =
    /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s-]?\d{6,12}\b/.exec(text)?.[0];
  const linkedin = /linkedin\.com\/in\/[\w%-]+/i.exec(text)?.[0];
  const github = /github\.com\/[\w-]+/i.exec(text)?.[0];

  const sections: ResumeSection[] = [];
  let current: ResumeSection | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const kind = headingKind(line);
    if (kind) {
      current = { kind, heading: line.replace(/^#+\s*/, ""), lines: [], bullets: [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      // Preamble before the first heading (name + contact block).
      current = { kind: "other", heading: "", lines: [], bullets: [] };
      sections.push(current);
    }
    current.lines.push(line);
    if (BULLET_RE.test(line)) current.bullets.push(line.replace(BULLET_RE, "").trim());
  }

  const bullets = sections.flatMap((s) => s.bullets);
  const quantifiedBullets = bullets.filter((b) => METRIC_RE.test(b)).length;
  const actionVerbBullets = bullets.filter((b) => {
    const first = b.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "");
    return first ? ACTION_VERBS.has(first) : false;
  }).length;

  return {
    contact: { email, phone, linkedin, github },
    sections,
    bullets,
    quantifiedBullets,
    actionVerbBullets,
    hasDates: /\b(19|20)\d{2}\b/.test(text),
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
}

export function hasSection(parsed: ParsedResume, kind: SectionKind): boolean {
  return parsed.sections.some((s) => s.kind === kind);
}
