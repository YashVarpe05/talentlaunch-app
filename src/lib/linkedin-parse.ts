// ─────────────────────────────────────────────────────────────────────
// LinkedIn profile parsing + deterministic audit (pure, no AI).
//
// Input is the text of LinkedIn's own "Save to PDF" export (Profile →
// More → Save to PDF), which has a stable layout: a sidebar (Contact,
// Top Skills, Languages, Certifications) followed by the main column
// (Name, Headline, Location, Summary, Experience, Education).
//
// The audit scores profile structure + evidence-backed keyword coverage
// deterministically from 0–100. The LLM
// layers rewrites and a checklist on top — it never decides the score.
// ─────────────────────────────────────────────────────────────────────

import { textHasSkill } from "./skill-match";

export type ParsedLinkedIn = {
  name?: string;
  headline?: string;
  profileSlug?: string; // linkedin.com/in/<slug>
  hasCustomUrl: boolean; // custom slug vs auto-generated (trailing digits)
  topSkills: string[];
  skills: string[];
  summary: string; // "" when absent
  experienceText: string; // raw text of the Experience section
  experienceCount: number; // company/role blocks detected
  hasEducation: boolean;
  certificationsCount: number;
};

// Section headers as they appear in LinkedIn's PDF export (standalone lines).
const SECTION_RE =
  /^(Contact|Top Skills|Skills|Languages|Certifications|Licenses(?: and Certifications)?|Honors-Awards|Publications|Patents|Projects|Featured|Rich Media|Volunteer(?:ing| Experience)?|Organizations|Recommendations(?: Received)?|Summary|About|Experience|Positions|Education)$/i;

export function parseLinkedIn(text: string): ParsedLinkedIn {
  const lines = text.split(/\r?\n/).map((l) => l.trim());

  // Split into sections keyed by the standard headers.
  const sections = new Map<string, string[]>();
  let current = "_preamble";
  for (const line of lines) {
    if (!line) continue;
    if (SECTION_RE.test(line)) {
      const heading = line.toLowerCase();
      current = heading === "about"
        ? "summary"
        : heading === "positions"
          ? "experience"
          : heading === "skills"
            ? "top skills"
            : heading.startsWith("licenses")
              ? "certifications"
              : heading;
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    (sections.get(current) ?? sections.set(current, []).get(current)!).push(line);
  }

  const slugMatch = /linkedin\.com\/in\/([\w%-]+)/i.exec(text);
  const profileSlug = slugMatch?.[1];
  // Auto-generated slugs end in long digit runs (name-1a2b3c456); vanity
  // URLs are a small credibility/searchability win recruiters notice.
  const hasCustomUrl = !!profileSlug && !/\d{4,}|-{0,1}[0-9a-f]{6,}$/i.test(profileSlug);

  // LinkedIn's sidebar lists exactly the top 3 skills — anything beyond that
  // is the main column bleeding in (PDF text extraction interleaves columns).
  const skills = (sections.get("top skills") ?? []).filter((l) => l.length < 60).slice(0, 100);
  const topSkills = skills.slice(0, 3);

  // Name + headline + location print as the 2-4 lines immediately BEFORE the
  // "Summary" (or "Experience") header. Scan backwards from that anchor —
  // more robust than trusting where the sidebar text lands in extraction order.
  let name: string | undefined;
  let headline: string | undefined;
  const nonEmpty = lines.filter(Boolean);
  const anchor = nonEmpty.findIndex((l) => /^(Summary|Experience)$/i.test(l));
  if (anchor > 0) {
    const block = nonEmpty.slice(Math.max(0, anchor - 5), anchor).filter((l) => !SECTION_RE.test(l));
    // Names are 2–5 words, title-case, no punctuation — this also rejects
    // single-word skill lines ("TypeScript") bleeding in from the sidebar.
    const nameIdx = block.findIndex((l) => {
      const words = l.split(" ");
      return (
        l.length >= 5 && l.length < 45 && !/[@\d|,]/.test(l) && /^[A-Z]/.test(l) &&
        words.length >= 2 && words.length <= 5
      );
    });
    if (nameIdx !== -1) {
      name = block[nameIdx];
      // Between the name and the trailing location line sits the headline
      // (it can wrap to two lines). Location lines carry commas/regions.
      const after = block.slice(nameIdx + 1);
      const isLocation = (l: string) => /,/.test(l) && l.length < 60 && !/\|/.test(l);
      const headlineLines = after.length > 1 && isLocation(after[after.length - 1]) ? after.slice(0, -1) : after;
      if (headlineLines.length) headline = headlineLines.join(" ").slice(0, 300);
    }
  }

  const summary = (sections.get("summary") ?? []).join(" ").trim();
  const expLines = sections.get("experience") ?? [];
  const experienceText = expLines.join("\n");
  // Blocks are separated by date-range lines in the export.
  const experienceCount = expLines.filter((l) =>
    /(?:[a-z]{3,9}\s+)?\d{4}\s*[-–—]\s*(?:present|(?:[a-z]{3,9}\s+)?\d{4})|\(\d+\s+(year|month)/i.test(l),
  ).length;

  return {
    name,
    headline,
    profileSlug,
    hasCustomUrl,
    topSkills,
    skills,
    summary,
    experienceText,
    experienceCount,
    hasEducation: (sections.get("education") ?? []).length > 0,
    certificationsCount: (sections.get("certifications") ?? []).length,
  };
}

// ── Deterministic audit ──────────────────────────────────────────────

export type LinkedInCheck = {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
};

export type LinkedInBreakdownRow = { section: string; score: number; max: number };

export type LinkedInAudit = {
  score: number; // 0–100
  breakdown: LinkedInBreakdownRow[];
  checks: LinkedInCheck[];
};

/** Word-boundary skill matching — same matcher the resume scorer uses. */
const contains = textHasSkill;

export function auditLinkedIn(profileText: string, evidenceSkills: string[] = []): LinkedInAudit {
  const p = parseLinkedIn(profileText);
  const full = profileText.toLowerCase();
  const professionalSkills = [...new Set([...evidenceSkills, ...p.skills].map((skill) => skill.trim()).filter(Boolean))];

  const checks: LinkedInCheck[] = [];
  const add = (id: string, label: string, passed: boolean, detail?: string) =>
    checks.push({ id, label, passed, detail: passed ? undefined : detail });

  // Headline — 20. Recruiters search & filter by it (weighs heaviest).
  const headline = p.headline ?? "";
  const headlineKeyworded = professionalSkills.some((skill) => contains(headline, skill));
  const headlineGeneric = /^(student|fresher|graduate)\b/i.test(headline) || headline.length < 12;
  const headlineScore = (headline ? 8 : 0) + (headlineKeyworded ? 8 : 0) + (!headlineGeneric && headline ? 4 : 0);
  add("headline", "Headline present", !!headline, "No headline detected — it's the first thing recruiters see and search.");
  add(
    "headline-keywords",
    "Headline carries supported skills",
    headlineKeyworded,
    "Your headline does not surface any skills supported by your profile evidence.",
  );
  add(
    "headline-specific",
    "Headline is specific (not just “Student at…”)",
    !!headline && !headlineGeneric,
    'Generic headlines ("Student at X University") are invisible. Format: Role | key skills | hook.',
  );

  // About/Summary — 20. Prime keyword real estate, read in the first seconds.
  const aboutKeyworded = professionalSkills.some((skill) => contains(p.summary, skill));
  const aboutScore = (p.summary ? 10 : 0) + (p.summary.length >= 150 ? 5 : 0) + (aboutKeyworded ? 5 : 0);
  add("about", "About section present", !!p.summary, "No About/Summary section — add 3–5 keyword-rich sentences in first person.");
  add(
    "about-depth",
    "About is substantial (150+ chars)",
    p.summary.length >= 150,
    "Your About is thin — recruiters read it right after the headline; use 3–5 sentences.",
  );

  // Skills — 20. LinkedIn's recruiter search leans on the Skills section.
  const skillOverlap = professionalSkills.filter((skill) => p.skills.some((listed) => contains(listed, skill) || contains(skill, listed)));
  const skillsScore =
    (p.topSkills.length >= 3 ? 8 : p.topSkills.length > 0 ? 4 : 0) +
    Math.round((professionalSkills.length ? skillOverlap.length / professionalSkills.length : 0) * 12);
  add("skills", "Top Skills listed", p.topSkills.length >= 3, "Fewer than 3 Top Skills — pin your strongest evidence-backed skills (LinkedIn allows 50, top 3 show).");
  add(
    "skills-match",
    "Top Skills match professional evidence",
    skillOverlap.length > 0,
    "None of your pinned Top Skills align with skills detected in your LinkedIn, Resume, or GitHub evidence.",
  );

  // Experience — 20. Entries with real descriptions, not bare titles.
  const expScore = (p.experienceCount >= 1 ? 10 : 0) + (p.experienceText.length >= 200 ? 10 : p.experienceText.length > 0 ? 5 : 0);
  add("experience", "Experience/internships listed", p.experienceCount >= 1, "No dated experience entries found — add internships, freelance work or college roles.");
  add(
    "experience-depth",
    "Experience entries have descriptions",
    p.experienceText.length >= 200,
    "Your roles read as bare titles — add 2–3 achievement bullets under each (recruiters read these before interviews).",
  );

  // Education — 5.
  const eduScore = p.hasEducation ? 5 : 0;
  add("education", "Education listed", p.hasEducation, "Add your degree, college and graduation year.");

  // Evidence-backed keyword coverage across the whole profile — 10.
  const covered = professionalSkills.filter((skill) => contains(full, skill));
  const coverageScore = Math.round((professionalSkills.length ? covered.length / professionalSkills.length : 0) * 10);

  // Custom URL — 5. Small but visible credibility/searchability win.
  const urlScore = p.hasCustomUrl ? 5 : 0;
  add(
    "custom-url",
    "Custom profile URL",
    p.hasCustomUrl,
    "Claim a vanity URL (linkedin.com/in/yourname) — Settings → Public profile → Edit URL.",
  );

  const breakdown: LinkedInBreakdownRow[] = [
    { section: "Headline", score: headlineScore, max: 20 },
    { section: "About", score: aboutScore, max: 20 },
    { section: "Skills", score: skillsScore, max: 20 },
    { section: "Experience", score: expScore, max: 20 },
    { section: "Education", score: eduScore, max: 5 },
    { section: "Evidence keyword coverage", score: coverageScore, max: 10 },
    { section: "Custom URL", score: urlScore, max: 5 },
  ];
  const score = Math.min(100, breakdown.reduce((sum, b) => sum + b.score, 0));

  return { score, breakdown, checks };
}
