// ─────────────────────────────────────────────────────────────────────
// Resume Checker — Enhancv-style intelligence report (rule engine).
//
// Produces a 0–100 score split into weighted categories, each expanding
// into individual checks. Every check has the same anatomy: status +
// plain-language summary + evidence (real resume text, never paraphrased)
// + a concrete fix + a small always-present FAQ. Deterministic and free;
// the LLM-based HR Red Flags (credibility, interview risks) are computed
// separately in ai.ts and merged in by the route.
// ─────────────────────────────────────────────────────────────────────

import { hasSection } from "./resume-parse";
import { structureResume, analyzeTimeline, type StructuredResume } from "./resume-structured";
import { textHasSkill } from "./skill-match";
import { benchmarkResume } from "./peer-benchmark";

export type CheckStatus = "pass" | "warning" | "fail" | "info";

export type CheckCategoryId =
  | "content"
  | "sections"
  | "ats_essentials"
  | "hr_red_flags"
  | "linkedin_compat"
  | "discrimination"
  | "seniority";

export type Evidence = { text: string; note?: string };

// A sub-card inside a check (used by HR Red Flags / Interview Risks, which
// show several findings each with its own evidence + fix, Enhancv-style).
export type CheckItem = {
  title?: string;
  evidence?: string; // exact resume text that triggered it
  question?: string; // recruiter role-play question (interview risks)
  compare?: { resume: string; linkedin: string }; // two-column diff (LinkedIn compat)
  fix?: string;
  status?: CheckStatus;
};

export type CheckResult = {
  id: string;
  category: CheckCategoryId;
  title: string;
  status: CheckStatus;
  engine: "rule" | "llm";
  summary: string; // one-line verdict
  detail?: string; // why it matters
  evidence?: Evidence[];
  items?: CheckItem[];
  fix?: string;
  faqs: { q: string; a: string }[];
  weight: number; // contribution to its category score
};

export type CategoryReport = {
  id: CheckCategoryId;
  name: string;
  score: number; // 0–100
  issues: number; // count of fail+warning
  checks: CheckResult[];
};

export type ResumeReport = {
  overallScore: number;
  categories: CategoryReport[];
  usingLlm: boolean;
  generatedAt: string;
};

export type FileMeta = { filename?: string; sizeBytes?: number; mime?: string };

export type CheckerInput = {
  resumeText: string;
  file?: FileMeta;
  now?: Date;
};

// Weights need not sum to 1 — the overall score normalizes by the weight of
// the categories that actually have checks (linkedin_compat only when a
// LinkedIn PDF is provided; hr_red_flags only when the LLM ran).
const CATEGORY_META: { id: CheckCategoryId; name: string; weight: number }[] = [
  { id: "content", name: "Content", weight: 0.28 },
  { id: "sections", name: "Sections", weight: 0.14 },
  { id: "ats_essentials", name: "ATS Essentials", weight: 0.18 },
  { id: "hr_red_flags", name: "HR Red Flags", weight: 0.22 },
  { id: "linkedin_compat", name: "LinkedIn Match", weight: 0.12 },
  { id: "discrimination", name: "Discrimination", weight: 0.08 },
  { id: "seniority", name: "Seniority", weight: 0.10 },
];

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

// ── Rule checks ──────────────────────────────────────────────────────
// Each returns a CheckResult. Pure functions of the structured resume.

function contentChecks(s: StructuredResume, text: string): CheckResult[] {
  const p = s.parsed;
  const checks: CheckResult[] = [];

  // ATS parse rate — fraction of non-empty lines that landed inside a
  // recognized section (a rough proxy for how cleanly a parser reads it).
  const totalLines = text.split(/\r?\n/).filter((l) => l.trim()).length || 1;
  const parsedLines = p.sections
    .filter((sec) => sec.kind !== "other")
    .reduce((n, sec) => n + sec.lines.length + 1, 0);
  const parseRate = Math.min(100, Math.round((parsedLines / totalLines) * 100));
  checks.push({
    id: "ats_parse_rate",
    category: "content",
    title: "ATS Parse Rate",
    status: parseRate >= 80 ? "pass" : parseRate >= 60 ? "warning" : "fail",
    engine: "rule",
    summary: `About ${parseRate}% of your resume maps cleanly to standard sections.`,
    detail:
      "Applicant Tracking Systems scan resumes at scale. A high parse rate means the ATS reads your experience and skills clearly, so more recruiters see you.",
    fix:
      parseRate >= 80
        ? undefined
        : "Use standard section headings (Experience, Education, Skills, Projects) and avoid tables, columns, headers/footers and text boxes — ATS parsers skip them.",
    faqs: [
      {
        q: "What is an ATS-compliant resume?",
        a: "One an applicant tracking system can read cleanly — a single-column layout, standard headings, and selectable text (not an image).",
      },
      { q: "What if my resume is not parsed properly?", a: "Switch to a simple one-column layout and re-export as a text-based PDF." },
    ],
    weight: 3,
  });

  // Quantify impact — bullets without any number/metric.
  const weak = p.bullets.filter((b) => !/\d|\[[^\]]{1,20}\]/.test(b));
  const quantRatio = p.bullets.length ? (p.bullets.length - weak.length) / p.bullets.length : 1;
  checks.push({
    id: "quantify_impact",
    category: "content",
    title: "Quantifying Impact",
    status: quantRatio >= 0.5 ? "pass" : quantRatio >= 0.25 ? "warning" : "fail",
    engine: "rule",
    summary: weak.length
      ? `${weak.length} of ${p.bullets.length} bullets have no measurable result.`
      : "Your bullets consistently show measurable impact.",
    detail:
      "Recruiters are far more likely to invite you in when your bullets show impact — a number, %, time saved, or scale.",
    evidence: weak.slice(0, 4).map((b) => ({ text: b })),
    fix: weak.length
      ? "Add a metric to each flagged bullet. If you don't have the exact figure, use a placeholder like “reduced review time by {XX}%” and fill it in — never invent a number."
      : undefined,
    faqs: [
      {
        q: "What if I'm not in a number-focused role?",
        a: "Every role has something to quantify — team size, users served, time saved, tasks automated, % improvement. “Worked in a team” becomes “worked in a team of 8”.",
      },
      { q: "How do I add numbers to my bullets?", a: "Estimate honestly from what you did: how many, how much faster, how much less effort, how large the scale." },
    ],
    weight: 4,
  });

  // Repetition — overused opening verbs.
  const openers = p.bullets
    .map((b) => b.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, ""))
    .filter(Boolean) as string[];
  const counts = new Map<string, number>();
  for (const o of openers) counts.set(o, (counts.get(o) ?? 0) + 1);
  const overused = [...counts.entries()].filter(([, n]) => n >= 3).map(([w, n]) => `“${w}” (${n}×)`);
  checks.push({
    id: "repetition",
    category: "content",
    title: "Repetition",
    status: overused.length ? "warning" : "pass",
    engine: "rule",
    summary: overused.length ? `Some opening verbs repeat: ${overused.join(", ")}.` : "No frequently repeated opening verbs found.",
    detail: "Repeating the same words signals a limited vocabulary and reads flat. Vary your action verbs to sharpen each achievement.",
    fix: overused.length ? "Swap repeated verbs for stronger synonyms — Built → Engineered / Shipped / Architected; Managed → Led / Directed / Coordinated." : undefined,
    faqs: [
      { q: "Why does repetition matter?", a: "Varied, strong verbs make each bullet land harder and show range." },
      { q: "How many times is too many?", a: "Starting three or more bullets with the same verb is worth varying." },
    ],
    weight: 2,
  });

  // Bullet length — 10–35 words is the readable band.
  const badLen = p.bullets.filter((b) => {
    const w = wordCount(b);
    return w < 6 || w > 40;
  });
  checks.push({
    id: "bullet_length",
    category: "content",
    title: "Bullets Consistency",
    status: badLen.length === 0 ? "pass" : badLen.length <= 2 ? "warning" : "fail",
    engine: "rule",
    summary: badLen.length ? `${badLen.length} bullet(s) are too short or too long.` : "Your bullets are a consistent, readable length.",
    detail: "Aim for roughly 10–35 words per bullet — long enough to show context and result, short enough to scan.",
    evidence: badLen.slice(0, 3).map((b) => ({ text: b, note: `${wordCount(b)} words` })),
    fix: badLen.length ? "Trim overlong bullets to one achievement each; expand one-liners with the action and the result." : undefined,
    faqs: [
      { q: "How long should a bullet be?", a: "About 10–35 words — one clear accomplishment with its impact." },
      { q: "Should every bullet be the same length?", a: "No, but avoid extremes — very short bullets look thin, very long ones don't get read." },
    ],
    weight: 2,
  });

  return checks;
}

function sectionChecks(s: StructuredResume): CheckResult[] {
  const p = s.parsed;
  const checks: CheckResult[] = [];

  const hasExp = hasSection(p, "experience") || hasSection(p, "projects");
  const hasEdu = hasSection(p, "education");
  const hasSummary = hasSection(p, "summary");
  const essential = hasExp && hasEdu;
  checks.push({
    id: "essential_sections",
    category: "sections",
    title: "Essential Sections",
    status: essential ? "pass" : "fail",
    engine: "rule",
    summary: essential ? "Your resume has the essential sections recruiters expect." : "One or more essential sections are missing.",
    detail: "Recruiters and ATS both expect clearly labelled Experience (or Projects), Education, and ideally a Summary.",
    evidence: essential ? undefined : [{ text: [!hasExp && "Experience/Projects", !hasEdu && "Education", !hasSummary && "Summary"].filter(Boolean).join(", "), note: "missing" }],
    fix: essential ? undefined : "Add the missing section(s) with a standard heading so both recruiters and ATS can map your background.",
    faqs: [
      { q: "Which sections are essential?", a: "Experience (or Projects for students), Education, and a short Summary. Skills is strongly recommended." },
      { q: "Do I need a Summary?", a: "For early-career profiles, yes — 2–3 lines that frame who you are and what you're targeting." },
    ],
    weight: 3,
  });

  const c = p.contact;
  const contactBits = [c.email && "email", c.phone && "phone", (c.linkedin || c.github) && "LinkedIn/GitHub"].filter(Boolean);
  const contactOk = !!c.email && !!c.phone && !!(c.linkedin || c.github);
  checks.push({
    id: "contact_info",
    category: "sections",
    title: "Contact Information",
    status: contactOk ? "pass" : c.email ? "warning" : "fail",
    engine: "rule",
    summary: contactOk ? "Your contact details are complete and parseable." : `Detected: ${contactBits.join(", ") || "none"}.`,
    detail: "Recruiters need a fast way to reach you. Email and phone are essential; a LinkedIn or GitHub link adds credibility.",
    fix: contactOk ? undefined : "Add any missing items to your header: professional email, phone number, and a LinkedIn or GitHub URL.",
    faqs: [
      { q: "Where should contact info go?", a: "In the header, as plain text — not inside an image or a text box the ATS can't read." },
      { q: "Should I include my address?", a: "A city/region is enough; a full street address isn't needed and takes space." },
    ],
    weight: 2,
  });

  // Section order — Summary/Experience should lead; Education shouldn't bury them.
  const order = p.sections.filter((sec) => sec.kind !== "other").map((sec) => sec.kind);
  const eduIdx = order.indexOf("education");
  const expIdx = order.indexOf("experience");
  const orderOk = eduIdx === -1 || expIdx === -1 || expIdx < eduIdx;
  checks.push({
    id: "section_order",
    category: "sections",
    title: "Sections Order",
    status: orderOk ? "pass" : "warning",
    engine: "rule",
    summary: orderOk ? "Your strongest sections lead the resume." : "Education appears before Experience.",
    detail: "Lead with Summary and Experience (or Projects). Put Education lower unless you're a very recent graduate with little experience.",
    fix: orderOk ? undefined : "Move Experience/Projects above Education so recruiters see your strongest material first.",
    faqs: [
      { q: "Where should Education go?", a: "Near the top only if you're a fresher with no internships/projects; otherwise below Experience." },
      { q: "What order is best?", a: "Summary → Skills → Experience/Projects → Education, for most early-career tech resumes." },
    ],
    weight: 2,
  });

  return checks;
}

function atsEssentialChecks(s: StructuredResume, file: FileMeta | undefined, text: string): CheckResult[] {
  const p = s.parsed;
  const checks: CheckResult[] = [];

  // File format & size (only when we have file meta).
  if (file?.sizeBytes || file?.mime || file?.filename) {
    const isPdf = (file.mime ?? "").includes("pdf") || (file.filename ?? "").toLowerCase().endsWith(".pdf");
    const kb = file.sizeBytes ? Math.round(file.sizeBytes / 1024) : undefined;
    const sizeOk = !file.sizeBytes || file.sizeBytes <= 2 * 1024 * 1024;
    const ok = isPdf && sizeOk;
    checks.push({
      id: "file_format_size",
      category: "ats_essentials",
      title: "File Format & Size",
      status: ok ? "pass" : "warning",
      engine: "rule",
      summary: ok ? `Your file is ${kb ? `${kb} KB` : "a reasonable size"} and PDF.` : `File is ${isPdf ? "PDF" : "not PDF"}${kb ? `, ${kb} KB` : ""}.`,
      detail: "PDF is preferred — the text stays selectable for ATS. Keep it under 2MB; larger files are rejected by some upload forms.",
      fix: ok ? undefined : "Export as a text-based PDF under 2MB. Avoid DOCX, PNG or JPG for the final upload.",
      faqs: [
        { q: "What's the max file size?", a: "Under 2MB is safe for nearly every job board and ATS." },
        { q: "Why PDF over DOCX?", a: "PDF renders consistently and keeps text selectable; DOCX can reflow or lose formatting across systems." },
      ],
      weight: 2,
    });

    // Filename convention.
    if (file.filename) {
      const base = file.filename.replace(/\.[^.]+$/, "");
      const goodName = /^[A-Za-z]+[ _-]?[A-Za-z]+([ _-]?(resume|cv))?$/i.test(base) && !/\b(final|v\d|copy|updated|new)\b/i.test(base);
      checks.push({
        id: "filename",
        category: "ats_essentials",
        title: "File Name",
        status: goodName ? "pass" : "warning",
        engine: "rule",
        summary: goodName ? "Your filename looks professional." : `Filename “${file.filename}” could be cleaner.`,
        detail: "Recruiters download dozens of resumes. A clean name like FirstLast_Resume.pdf is easy to find and looks polished.",
        fix: goodName ? undefined : "Rename to FirstLast_Resume.pdf — drop “final”, “v2”, “copy”, or random strings.",
        faqs: [
          { q: "Does the filename really matter?", a: "It's a small signal, but “resume_final_v3(2).pdf” reads as careless next to “Yash_Varpe_Resume.pdf”." },
        ],
        weight: 1,
      });
    }
  }

  // Professional email.
  if (p.contact.email) {
    const local = p.contact.email.split("@")[0].toLowerCase();
    const unprofessional = /(\d{3,}|cool|xoxo|gamer|killer|babe|sexy|69|420|_x_|xX)/.test(local);
    checks.push({
      id: "email_professional",
      category: "ats_essentials",
      title: "Email Address",
      status: unprofessional ? "warning" : "pass",
      engine: "rule",
      summary: unprofessional ? "Your email looks informal." : "Your email address seems professional.",
      detail: "Recruiters email you first. A firstname.lastname-style address reads more credibly than a nickname or long number string.",
      evidence: [{ text: p.contact.email }],
      fix: unprofessional ? "Create a firstname.lastname@gmail.com-style address for job applications." : undefined,
      faqs: [
        { q: "What makes an email unprofessional?", a: "Nicknames, long digit strings, or playful handles (gamerx99@…). Use your real name." },
      ],
      weight: 2,
    });
  }

  // Header links visible as real URLs.
  const hasRawUrl = /https?:\/\/|linkedin\.com\/in\/|github\.com\//i.test(text);
  checks.push({
    id: "header_links",
    category: "ats_essentials",
    title: "Header Links",
    status: hasRawUrl ? "pass" : p.contact.linkedin || p.contact.github ? "pass" : "warning",
    engine: "rule",
    summary: hasRawUrl ? "Your links appear as full, readable URLs." : "No visible profile links detected.",
    detail: "ATS often can't follow a link hidden behind text like “LinkedIn”. Write the full URL so both humans and parsers can use it.",
    fix: hasRawUrl ? undefined : "Add your LinkedIn and GitHub as full visible URLs (linkedin.com/in/you), not hyperlinks behind words.",
    faqs: [
      { q: "Why show the full URL?", a: "Some ATS strip hyperlinks; a visible URL survives and still works when printed." },
    ],
    weight: 1,
  });

  // Dates & links consistency — surface any future-dated role here too.
  const timeline = analyzeTimeline(s.experience, undefined);
  const dateIssue = timeline.find((t) => t.kind === "future_dated");
  checks.push({
    id: "date_link_consistency",
    category: "ats_essentials",
    title: "Dates & Links Consistency",
    status: dateIssue ? "fail" : "pass",
    engine: "rule",
    summary: dateIssue ? "A date looks inconsistent or future-dated." : "Your dates read consistently.",
    detail: "Chronological, correctly-ordered dates and working links keep the resume credible and machine-readable.",
    evidence: dateIssue ? [{ text: dateIssue.raw }] : undefined,
    fix: dateIssue ? "Correct the flagged date — double-check every start/end against your actual history before applying." : undefined,
    faqs: [
      { q: "How should I format dates?", a: "Use a consistent MM/YYYY or Mon YYYY across every role, most recent first." },
    ],
    weight: 2,
  });

  return checks;
}

function discriminationChecks(s: StructuredResume, text: string, now: Date): CheckResult[] {
  const checks: CheckResult[] = [];
  const t = text.toLowerCase();

  // Ageism / legacy signals.
  const legacyEmail = /@(hotmail|yahoo|aol|rediffmail|live)\./i.test(text);
  const dob = /\b(date of birth|d\.?o\.?b\.?|born on)\b/i.test(t);
  const oldGrad = s.graduationYear ? now.getFullYear() - s.graduationYear > 15 : false;
  const signals = [legacyEmail && "a legacy email domain", dob && "a date of birth", oldGrad && "a graduation year 15+ years old"].filter(Boolean);
  checks.push({
    id: "ageism",
    category: "discrimination",
    title: "Ageism & Date Bias",
    status: signals.length ? "warning" : "pass",
    engine: "rule",
    summary: signals.length ? `Detected ${signals.join(", ")}.` : "No outdated or age-revealing signals detected.",
    detail: "Some details invite unconscious bias without adding value: date of birth, very old graduation years, or a dated email provider.",
    fix: signals.length ? "Remove your date of birth, drop graduation years older than ~15 years, and use a modern email domain (Gmail/Outlook)." : undefined,
    faqs: [
      { q: "Should I remove very old dates?", a: "Often yes — condensing roles or dropping dates more than ~15–20 years old keeps focus on recent impact." },
      { q: "Is an older email domain a problem?", a: "It's a minor signal, but a current domain avoids dating you before a recruiter reads a word." },
    ],
    weight: 2,
  });

  // Employment gaps.
  const gaps = analyzeTimeline(s.experience, now).filter((g) => g.kind === "gap");
  checks.push({
    id: "employment_gaps",
    category: "discrimination",
    title: "Employment Gaps",
    status: gaps.length ? "warning" : "pass",
    engine: "rule",
    summary: gaps.length ? `${gaps.length} timeline gap(s) may raise questions.` : "No unexplained timeline gaps detected.",
    detail: "Recruiters scan for continuity. An unexplained gap invites doubt — a one-line bridge (studies, projects, freelance) removes it.",
    evidence: gaps.slice(0, 2).map((g) => ({ text: g.detail })),
    fix: gaps.length ? "Add a one-line explanation for each gap in your summary — academics, certification, freelance, or personal projects. It isn't a problem; it just answers a natural question." : undefined,
    faqs: [
      { q: "What counts as an employment gap?", a: "A stretch of several months between roles with nothing listed to explain it." },
      { q: "Are gaps always bad?", a: "No — an explained gap (learning, projects, family) is fine. The issue is silence, not the gap itself." },
    ],
    weight: 2,
  });

  return checks;
}

function seniorityChecks(s: StructuredResume, now: Date): CheckResult[] {
  const checks: CheckResult[] = [];
  const expProjText = `${s.experience.map((e) => e.bullets.join(" ")).join(" ")} ${s.projectsText}`.trim();

  // Peer benchmarking — detect the target track and compare against the core
  // skills peers in that track show, plus an experience-band estimate.
  const skillText = `${s.skills.join(", ")} ${expProjText} ${s.educationText} ${s.experience.map((e) => e.header).join(" ")}`;
  const bench = benchmarkResume({ skillText, experience: s.experience, graduationYear: s.graduationYear, now });
  const covPct = Math.round(bench.coverage * 100);
  checks.push({
    id: "peer_benchmark",
    category: "seniority",
    title: "Peer Benchmarking",
    status: bench.coverage >= 0.7 ? "pass" : bench.coverage >= 0.4 ? "warning" : "fail",
    engine: "rule",
    summary: `${bench.present.length}/${bench.coreSkills.length} core ${bench.trackLabel} skills (${covPct}%) · reads as ${bench.seniority}.`,
    detail: `Compared against the table-stakes skills recruiters expect for ${bench.trackLabel} roles. Missing core skills weaken both keyword matching and credibility versus peers targeting the same roles.`,
    evidence: bench.missing.length ? [{ text: bench.missing.join(", "), note: `expected for ${bench.trackLabel}, not found` }] : undefined,
    fix: bench.missing.length
      ? `Add honest evidence of the core skills you actually have from: ${bench.missing.join(", ")}. Don't list skills you can't back up — build a small project instead.`
      : undefined,
    faqs: [
      { q: "How is my target role detected?", a: "From the skills already on your resume — we match them against common role profiles and benchmark against the closest one." },
      { q: "What if my target role is different?", a: "Add the skills for your actual target role; the benchmark follows the skills you list, so it will re-detect." },
    ],
    weight: 3,
  });

  // Skill evidence — orphan (listed, undemonstrated) vs hidden (demonstrated, unlisted).
  const orphan = s.skills.filter((skill) => skill.length >= 2 && !textHasSkill(expProjText, skill));
  checks.push({
    id: "skill_evidence",
    category: "seniority",
    title: "Skill Evidence",
    status: orphan.length === 0 ? "pass" : orphan.length <= 3 ? "warning" : "fail",
    engine: "rule",
    summary: orphan.length
      ? `${orphan.length} listed skill(s) aren't demonstrated anywhere in your experience or projects.`
      : "Every listed skill shows up in your experience or projects.",
    detail: "Recruiters look for proof: skills should appear in your bullets and projects, not just a standalone list. Unproven skills read as inflated and get probed in interviews.",
    evidence: orphan.length ? [{ text: orphan.slice(0, 10).join(", "), note: "listed but not demonstrated" }] : undefined,
    fix: orphan.length ? "For each orphan skill, add one bullet or project line that shows you actually used it — or remove it if you can't back it up." : undefined,
    faqs: [
      { q: "What is skill evidence?", a: "Proof that a listed skill is real — it appears in a bullet, project, or achievement, not just the Skills section." },
      { q: "What should I fix first?", a: "The skills most central to your target role — make sure those are demonstrated, not just listed." },
    ],
    weight: 3,
  });

  // Leadership signals — at entry level "not expected" is a pass (Enhancv
  // shows "All good!"), not an excluded info row: otherwise one failed
  // sibling check reads as a brutal 0% category.
  const leadership =
    /\b(led|mentored|managed|owned|coordinated|spearheaded|directed|organized|founded|grew|onboarded|strategy|budget|stakeholder)\b/i.test(
      expProjText,
    );
  const seniorRole = /\b(senior|lead|manager|head|principal|director)\b/i.test(s.experience.map((e) => e.header).join(" "));
  checks.push({
    id: "leadership_signals",
    category: "seniority",
    title: "Leadership Signals",
    status: leadership ? "pass" : seniorRole ? "warning" : "pass",
    engine: "rule",
    summary: leadership
      ? "Your resume shows ownership and influence."
      : seniorRole
        ? "A senior title without clear leadership evidence."
        : "Leadership signals aren't expected at your career level — focus on skill growth and project ownership.",
    detail: "At mid-to-senior levels, recruiters look beyond doing the work for strategy, mentoring, and ownership. Early-career resumes are judged on skill growth and project ownership instead.",
    fix: seniorRole && !leadership ? "Add evidence of influence — mentoring, cross-team coordination, or ownership of an outcome — to match your title." : undefined,
    faqs: [
      { q: "What counts as a leadership signal?", a: "Proof you influenced outcomes beyond your own tasks — mentoring, coordinating, owning a decision or budget." },
      { q: "Can I show leadership without being a manager?", a: "Yes — leading a project, mentoring juniors, or driving a team initiative all count." },
    ],
    weight: 2,
  });

  return checks;
}

// ── Assembly + scoring ───────────────────────────────────────────────

function scoreCategory(checks: CheckResult[]): number {
  // info checks don't affect the score. pass = full weight, warning = half.
  const scored = checks.filter((c) => c.status !== "info");
  const possible = scored.reduce((n, c) => n + c.weight, 0);
  if (possible === 0) return 100;
  const earned = scored.reduce((n, c) => n + c.weight * (c.status === "pass" ? 1 : c.status === "warning" ? 0.5 : 0), 0);
  return Math.round((earned / possible) * 100);
}

/**
 * Build the deterministic (rule-only) report. This alone is a complete,
 * free report; the route merges LLM HR-red-flag checks on top when available.
 */
export function buildRuleReport(input: CheckerInput): ResumeReport {
  const now = input.now ?? new Date();
  const s = structureResume(input.resumeText);

  const byCategory: Record<CheckCategoryId, CheckResult[]> = {
    content: contentChecks(s, input.resumeText),
    sections: sectionChecks(s),
    ats_essentials: atsEssentialChecks(s, input.file, input.resumeText),
    hr_red_flags: [], // filled by LLM merge (HR red flags)
    linkedin_compat: [], // filled by LLM merge when a LinkedIn PDF is provided
    discrimination: discriminationChecks(s, input.resumeText, now),
    seniority: seniorityChecks(s, now),
  };

  return assembleReport(byCategory, false, now);
}

/**
 * Append extra checks (LLM HR-red-flags, LinkedIn diff, …) to their
 * categories and rescore. Each check carries its own `category`, so this is
 * category-agnostic — the route can merge several LLM passes in one call.
 */
export function withExtraChecks(report: ResumeReport, extra: CheckResult[]): ResumeReport {
  if (extra.length === 0) return report;
  const byCategory = Object.fromEntries(report.categories.map((c) => [c.id, [...c.checks]])) as Record<
    CheckCategoryId,
    CheckResult[]
  >;
  for (const chk of extra) (byCategory[chk.category] ??= []).push(chk);
  const usingLlm = report.usingLlm || extra.some((c) => c.engine === "llm");
  return assembleReport(byCategory, usingLlm, new Date(report.generatedAt));
}

function assembleReport(byCategory: Record<CheckCategoryId, CheckResult[]>, usingLlm: boolean, now: Date): ResumeReport {
  const categories: CategoryReport[] = CATEGORY_META.map((meta) => {
    const checks = byCategory[meta.id];
    return {
      id: meta.id,
      name: meta.name,
      score: checks.length ? scoreCategory(checks) : usingLlm ? 100 : 0,
      issues: checks.filter((c) => c.status === "fail" || c.status === "warning").length,
      checks,
    };
  });

  // Overall = weight-normalized average of categories that actually have checks.
  const active = CATEGORY_META.filter((m) => byCategory[m.id].length > 0);
  const totalWeight = active.reduce((n, m) => n + m.weight, 0) || 1;
  const overall = Math.round(
    active.reduce((sum, m) => {
      const cat = categories.find((c) => c.id === m.id)!;
      return sum + cat.score * (m.weight / totalWeight);
    }, 0),
  );

  return { overallScore: overall, categories, usingLlm, generatedAt: now.toISOString() };
}
