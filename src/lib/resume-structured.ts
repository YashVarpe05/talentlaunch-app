// ─────────────────────────────────────────────────────────────────────
// Structured resume extraction (pure, no AI) — builds on parseResume to
// pull dated experience entries, education, projects and skills. This is
// what powers the deterministic HR-red-flag checks (future-dated roles,
// overlaps, employment gaps) and feeds the LLM credibility/interview
// checks a clean structured view instead of raw text.
//
// Date parsing is the hard part: PDF text extraction mangles layout, so we
// scan for date-range patterns rather than trusting line structure.
// ─────────────────────────────────────────────────────────────────────

import { parseResume, type ParsedResume, type ResumeSection } from "./resume-parse";
import type { CanonicalPartialDate, CanonicalResumeDocument } from "./resume-foundation";

/** A year/month point. month is 1–12, or null when only a year was given. */
export type YearMonth = { year: number; month: number | null };

export type DateRange = {
  start: YearMonth;
  end: YearMonth | null; // null when "Present"/"Current"
  isPresent: boolean;
  raw: string; // the matched text, e.g. "01/2026 - 03/2026"
};

export type ExperienceEntry = {
  header: string; // company/title line(s) as written
  range: DateRange | null;
  bullets: string[];
};

export type ResumeAnalysisProjection = {
  parsed: ParsedResume; // the underlying flat parse (reuse, don't duplicate)
  experience: ExperienceEntry[];
  educationText: string;
  projectsText: string;
  skills: string[]; // individual skills from the Skills section
  graduationYear: number | null;
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9,
  sept: 9, oct: 10, nov: 11, dec: 12, january: 1, february: 2, march: 3,
  april: 4, june: 6, july: 7, august: 8, september: 9, october: 10,
  november: 11, december: 12,
};

const PRESENT_RE = /^(present|current|now|ongoing|till\s*date|to\s*date)$/i;

/** Parse one date token ("01/2026", "Jan 2025", "2022") → YearMonth | null. */
export function parseDateToken(token: string): YearMonth | null {
  const t = token.trim();
  // MM/YYYY or MM-YYYY or M/YYYY
  let m = /^(\d{1,2})[/\-.](\d{4})$/.exec(t);
  if (m) {
    const month = Number(m[1]);
    return { year: Number(m[2]), month: month >= 1 && month <= 12 ? month : null };
  }
  // Mon YYYY / Month YYYY
  m = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(t);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) return { year: Number(m[2]), month };
  }
  // Bare year
  m = /^(19|20)\d{2}$/.exec(t);
  if (m) return { year: Number(t), month: null };
  return null;
}

// One "date range" span: two date tokens joined by a dash/"to", the second
// possibly "Present". Kept permissive because extraction spacing is noisy.
const RANGE_RE =
  /((?:\d{1,2}[/\-.]\d{4})|(?:[A-Za-z]{3,9}\.?\s+\d{4})|(?:(?:19|20)\d{2}))\s*(?:-|\u2013|\u2014|to|until|\bthrough\b)\s*((?:\d{1,2}[/\-.]\d{4})|(?:[A-Za-z]{3,9}\.?\s+\d{4})|(?:present|current|now|ongoing)|(?:(?:19|20)\d{2}))/gi;

export function extractDateRanges(text: string): DateRange[] {
  const ranges: DateRange[] = [];
  for (const m of text.matchAll(RANGE_RE)) {
    const start = parseDateToken(m[1]);
    if (!start) continue;
    const isPresent = PRESENT_RE.test(m[2].trim());
    const end = isPresent ? null : parseDateToken(m[2]);
    if (!isPresent && !end) continue;
    ranges.push({ start, end, isPresent, raw: m[0].replace(/\s+/g, " ").trim() });
  }
  return ranges;
}

/** Comparable ordinal (months since year 0); unknown month → mid-year. */
export function ymOrdinal(ym: YearMonth): number {
  return ym.year * 12 + ((ym.month ?? 6) - 1);
}

export function nowOrdinal(now = new Date()): number {
  return now.getFullYear() * 12 + now.getMonth(); // getMonth() is 0-based
}

/** Split an experience section into entries anchored on date ranges. */
function entriesFromSection(section: ResumeSection): ExperienceEntry[] {
  const entries: ExperienceEntry[] = [];
  let current: ExperienceEntry | null = null;
  let pendingHeader: string[] = [];

  for (const line of section.lines) {
    const isBullet = section.bullets.some((b) => line.includes(b));
    const ranges = extractDateRanges(line);
    if (ranges.length > 0) {
      // A dated line starts a new entry; its non-date text + any buffered
      // lines above form the header (company/title).
      current = { header: [...pendingHeader, line].join(" ").trim(), range: ranges[0], bullets: [] };
      entries.push(current);
      pendingHeader = [];
    } else if (isBullet) {
      const text = line.replace(/^\s*(?:[-*]|\u2022|\u2013|\u25AA|\u25E6|\u25CF|\u00B7)\s+/, "").trim();
      if (current) current.bullets.push(text);
    } else {
      // Non-dated, non-bullet line: buffer as a potential header for the
      // next dated line, or append to the current entry's header.
      if (current && current.bullets.length === 0) current.header += ` ${line}`;
      else pendingHeader.push(line);
    }
  }
  return entries;
}

export function structureResume(text: string): ResumeAnalysisProjection {
  const parsed = parseResume(text);
  const experience = parsed.sections
    .filter((s) => s.kind === "experience")
    .flatMap(entriesFromSection);

  const sectionText = (kind: ResumeSection["kind"]) =>
    parsed.sections.filter((s) => s.kind === kind).flatMap((s) => s.lines).join("\n");

  // Skills: split the Skills section on commas / bullets / pipes.
  const skillsRaw = sectionText("skills");
  const skills = skillsRaw
    .split(/[,\u2022|\u00B7\n]+/)
    .map((s) => s.replace(/^\s*[-*]\s*/, "").trim())
    .filter((s) => s.length > 0 && s.length < 40);

  const gradMatch = sectionText("education").match(/\b(20\d{2})\b/g);
  const graduationYear = gradMatch
    ? Math.max(...gradMatch.map(Number))
    : null;

  return {
    parsed,
    experience,
    educationText: sectionText("education"),
    projectsText: sectionText("projects"),
    skills,
    graduationYear,
  };
}

function canonicalYearMonth(value: CanonicalPartialDate | null): YearMonth | null {
  if (!value) return null;
  const match = /^(\d{4})(?:-(\d{2}))?/.exec(value.value);
  if (!match) return null;
  const month = match[2] ? Number(match[2]) : null;
  return { year: Number(match[1]), month: month && month >= 1 && month <= 12 ? month : null };
}

function canonicalText(document: CanonicalResumeDocument): string {
  return [
    document.basics.name,
    document.basics.headline,
    document.basics.email,
    document.basics.phone,
    document.basics.linkedin,
    document.basics.github,
    ...document.sections.flatMap((section) => [section.heading, ...section.items.map((item) => item.text)]),
  ].filter(Boolean).join("\n");
}

export function structureCanonicalResume(document: CanonicalResumeDocument): ResumeAnalysisProjection {
  const sections: ResumeSection[] = document.sections.map((section) => ({
    kind: section.type,
    heading: section.heading,
    lines: section.items.map((item) => item.text),
    bullets: section.items.filter((item) => item.kind === "bullet").map((item) => item.text),
  }));
  const bullets = sections.flatMap((section) => section.bullets);
  const text = canonicalText(document);
  const actionVerb = /^(built|developed|designed|implemented|created|led|launched|improved|reduced|increased|optimized|automated|migrated|architected|shipped|delivered|engineered|integrated|deployed|managed|mentored|collaborated|analyzed|researched|tested|debugged|refactored|scaled|streamlined|achieved|published|presented|trained|contributed)\b/i;
  const metric = /\d+(?:\.\d+)?\s*(?:%|percent|x\b|k\b|lakh|crore)|[₹$€]\s*\d|\b\d{2,}\b|\[[^\]]{1,20}\]/i;
  const parsed: ParsedResume = {
    contact: {
      ...(document.basics.email ? { email: document.basics.email } : {}),
      ...(document.basics.phone ? { phone: document.basics.phone } : {}),
      ...(document.basics.linkedin ? { linkedin: document.basics.linkedin } : {}),
      ...(document.basics.github ? { github: document.basics.github } : {}),
    },
    sections,
    bullets,
    quantifiedBullets: bullets.filter((bullet) => metric.test(bullet)).length,
    actionVerbBullets: bullets.filter((bullet) => actionVerb.test(bullet)).length,
    hasDates: /\b(?:19|20)\d{2}\b/.test(text),
    wordCount: text.split(/\s+/).filter(Boolean).length,
  };
  const experience: ExperienceEntry[] = (document.experience ?? []).map((entry) => {
    const start = canonicalYearMonth(entry.dateRange?.start ?? null);
    const end = canonicalYearMonth(entry.dateRange?.end ?? null);
    return {
      header: [entry.role, entry.organization, entry.location].filter(Boolean).join(" — "),
      range: start ? {
        start,
        end,
        isPresent: Boolean(entry.dateRange?.isCurrent),
        raw: entry.dateRange?.display ?? [entry.dateRange?.start?.value, entry.dateRange?.end?.value].filter(Boolean).join(" - "),
      } : null,
      bullets: entry.bullets.map((bullet) => bullet.text),
    };
  });
  const sectionText = (kind: ResumeSection["kind"]) => sections.filter((section) => section.kind === kind).flatMap((section) => section.lines).join("\n");
  const educationText = sectionText("education");
  const graduationYears = (document.education ?? []).flatMap((entry) => [entry.dateRange?.end?.value, entry.dateRange?.start?.value]).filter((value): value is string => Boolean(value)).map((value) => Number(value.slice(0, 4))).filter(Number.isFinite);
  return {
    parsed,
    experience,
    educationText,
    projectsText: sectionText("projects"),
    skills: (document.skills ?? []).map((skill) => skill.displayName),
    graduationYear: graduationYears.length ? Math.max(...graduationYears) : (educationText.match(/\b20\d{2}\b/g)?.map(Number).sort((a, b) => b - a)[0] ?? null),
  };
}

// ── Deterministic timeline checks ────────────────────────────────────

export type TimelineFinding = {
  kind: "future_dated" | "overlap" | "gap";
  detail: string;
  raw: string;
};

/**
 * Future-dated roles, overlapping ranges, and unexplained gaps (> 6 months)
 * between consecutive roles. Pure — the "credibility" facts the LLM would
 * otherwise have to be trusted to compute correctly.
 */
export function analyzeTimeline(experience: ExperienceEntry[], now = new Date()): TimelineFinding[] {
  const findings: TimelineFinding[] = [];
  const nowOrd = nowOrdinal(now);

  const dated = experience
    .filter((e): e is ExperienceEntry & { range: DateRange } => e.range !== null)
    .map((e) => ({
      header: e.header.slice(0, 80),
      range: e.range,
      startOrd: ymOrdinal(e.range.start),
      endOrd: e.range.isPresent ? nowOrd : ymOrdinal(e.range.end!),
    }));

  // Future-dated
  for (const d of dated) {
    if (d.startOrd > nowOrd) {
      findings.push({
        kind: "future_dated",
        detail: `A role is dated in the future (${d.range.raw}) relative to today.`,
        raw: `${d.header} — ${d.range.raw}`,
      });
    }
  }

  // Sort by start for overlap + gap analysis. Only fixed-term roles are
  // considered: an ongoing "Present" role (e.g. a club lead) legitimately
  // overlaps concurrent internships, so it must not raise a red flag.
  const fixed = dated.filter((d) => !d.range.isPresent).sort((a, b) => a.startOrd - b.startOrd);
  for (let i = 1; i < fixed.length; i++) {
    const prev = fixed[i - 1];
    const cur = fixed[i];
    if (cur.startOrd < prev.endOrd - 1) {
      findings.push({
        kind: "overlap",
        detail: `Two fixed-term roles overlap in time (${prev.range.raw} and ${cur.range.raw}).`,
        raw: `${prev.header} (${prev.range.raw}) & ${cur.header} (${cur.range.raw})`,
      });
    } else {
      const gap = cur.startOrd - prev.endOrd;
      if (gap > 6) {
        findings.push({
          kind: "gap",
          detail: `About a ${gap}-month gap between ${prev.range.raw} and ${cur.range.raw}.`,
          raw: `${prev.header} → ${cur.header}`,
        });
      }
    }
  }

  return findings;
}
