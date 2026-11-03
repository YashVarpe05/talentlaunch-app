// ─────────────────────────────────────────────────────────────────────
// Resume Checker — intelligence report rule engine.
//
// Produces a 0–100 score split into weighted categories, each expanding
// into individual checks. Every check has the same anatomy: status +
// plain-language summary + evidence (real resume text, never paraphrased)
// + a concrete fix + a small always-present FAQ. Deterministic and free;
// the LLM-based HR Red Flags (credibility, interview risks) are computed
// separately in ai.ts and merged in by the route.
// ─────────────────────────────────────────────────────────────────────

import { hasSection } from "./resume-parse";
import { structureCanonicalResume, structureResume, analyzeTimeline, type ResumeAnalysisProjection } from "./resume-structured";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { textHasSkill } from "./skill-match";
import { benchmarkResume } from "./peer-benchmark";
import type { JobMatchIntelligence } from "./resume-job-intelligence";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import type { ResumeReportSnapshot } from "./resume-report-view-model";
import { normalizeLinkedInUrl } from "./resume-links";

type CheckStatus = "pass" | "warning" | "fail" | "info";

type CheckCategoryId =
  | "content"
  | "sections"
  | "ats_essentials"
  | "hr_red_flags"
  | "linkedin_compat"
  | "github_compat"
  | "discrimination"
  | "seniority"
  | "job_match";

export type ScoreConfidence = "high" | "medium" | "low";

export type EstimatedImpact = {
  minPoints: number;
  maxPoints: number;
  label: string;
};

type Evidence = { text: string; note?: string };

// A sub-card inside a check (used by HR Red Flags / Interview Risks, which
// show several findings each with its own evidence + fix).
type CheckItem = {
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
  findingCount?: number; // full issue cardinality, even when evidence/items are sampled
  detail?: string; // why it matters
  evidence?: Evidence[];
  items?: CheckItem[];
  fix?: string;
  faqs: { q: string; a: string }[];
  weight: number; // contribution to its category score
  confidence?: ScoreConfidence;
  suggestedRewrite?: string;
  aiGenerated?: boolean;
};

export type CategoryReport = {
  id: CheckCategoryId;
  name: string;
  /**
   * 0–100 from deterministic rule checks only, or `null` when the category has
   * no rule evidence to score.
   *
   * `null` rather than a number because a category we never evaluated has no
   * score — it is not a 0 (failing) and it is certainly not a 100 (perfect),
   * and either would be a figure we invented. Unscored categories are also
   * excluded from the overall average.
   */
  score: number | null;
  issues: number; // count of fail+warning
  checks: CheckResult[];
  confidence: ScoreConfidence;
  rationale: string;
};

export type ReportAction = {
  id: string;
  title: string;
  category: string;
  status: CheckStatus;
  detail: string;
  fix?: string;
  priority: "high" | "medium" | "low";
  why: string;
  evidence?: string;
  expectedImpact: EstimatedImpact;
  suggestedRewrite?: string;
};

type ResumeScanSnapshot = {
  wordCount: number;
  bulletCount: number;
  quantifiedBulletCount: number;
  actionVerbBulletCount: number;
  sectionsDetected: string[];
  missingSections: string[];
  contactDetected: string[];
};

export type ResumeReportSummary = {
  verdict: "launch_ready" | "strong" | "needs_work" | "high_risk";
  headline: string;
  narrative: string;
  totalChecks: number;
  passedChecks: number;
  warningChecks: number;
  failedChecks: number;
  priorityActions: ReportAction[];
  quickWins: ReportAction[];
  strengths: ReportAction[];
  editorHints: ReportAction[];
  estimatedImpactPoints: number;
};

export type ResumeReport = {
  /**
   * General Resume Quality Score: `core` categories only, from deterministic
   * rule checks. Reproducible for an unchanged resume regardless of whether
   * GitHub/LinkedIn/job-match/AI were available on a given run.
   */
  overallScore: number;
  /**
   * The other score families from ATS_SCORING_ENGINE 1.1, reported beside the
   * quality score instead of inside it. `null` means the family had no
   * deterministic evidence on this run, which is a real state — not a zero.
   */
  scoreFamilies: {
    jobMatch: number | null;
    brand: number | null;
  };
  jdMatchScore?: number | null;
  categories: CategoryReport[];
  summary: ResumeReportSummary;
  scan: ResumeScanSnapshot;
  usingLlm: boolean;
  generatedAt: string;
  targetRole?: string | null;
  jobMatch?: JobMatchIntelligence | null;
  intelligence?: ResumeIntelligenceReport;
  resumeSnapshot?: ResumeReportSnapshot;
  methodology: {
    version: string;
    confidence: ScoreConfidence;
    advisory: true;
    explanation: string;
    fairnessNote: string;
    limitations: string[];
  };
};

type FileMeta = { filename?: string; sizeBytes?: number; mime?: string };

export type CheckerInput = {
  resumeText: string;
  document?: CanonicalResumeDocument;
  file?: FileMeta;
  now?: Date;
  targetRole?: string | null;
};

// Weights need not sum to 1 — the overall score normalizes by the weight of
// the categories that actually have checks (linkedin_compat is auto-generated
// from the visible resume URL; HR red flags only run when the LLM ran).
/**
 * Score families, per ATS_SCORING_ENGINE 1.1.
 *
 * `core` categories are evidence read out of the resume document itself, and
 * they alone produce the general Resume Quality Score. Their weights sum to
 * exactly 1.00, which is the original design: the external families below were
 * added later and pushed the total to 1.44.
 *
 * `job_match` and `brand` are reported as their own numbers and MUST NOT enter
 * the quality score. 1.1: "The Job Match, brand, benchmark, GitHub, LinkedIn,
 * and optional AI outputs never silently enter the general Resume Quality
 * Score. This prevents a score from changing because a user connected an
 * optional source or because an AI provider happened to be available."
 *
 * They are derived from live GitHub/LinkedIn/JD lookups, so folding them in
 * made the score move while the resume sat unchanged — observed drifting
 * 56 -> 49 -> 51 on one untouched file.
 */
type ScoreFamily = "core" | "job_match" | "brand";

const CATEGORY_META: { id: CheckCategoryId; name: string; weight: number; family: ScoreFamily }[] = [
  { id: "content", name: "Content", weight: 0.28, family: "core" },
  { id: "sections", name: "Sections", weight: 0.14, family: "core" },
  { id: "ats_essentials", name: "ATS Essentials", weight: 0.18, family: "core" },
  { id: "hr_red_flags", name: "HR Red Flags", weight: 0.22, family: "core" },
  { id: "linkedin_compat", name: "LinkedIn Match", weight: 0.12, family: "brand" },
  { id: "github_compat", name: "GitHub Proof", weight: 0.10, family: "brand" },
  { id: "discrimination", name: "Discrimination", weight: 0.08, family: "core" },
  { id: "seniority", name: "Seniority", weight: 0.10, family: "core" },
  { id: "job_match", name: "Job Match", weight: 0.22, family: "job_match" },
];

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

const COMMON_TYPOS: Record<string, string> = {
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

const BUZZWORDS = [
  "hardworking",
  "go-getter",
  "team player",
  "detail oriented",
  "detail-oriented",
  "self starter",
  "self-starter",
  "results driven",
  "results-driven",
  "responsible for",
  "passionate",
  "fast learner",
];

const EDITOR_HINT_IDS = new Set([
  "essential_sections",
  "contact_info",
  "section_order",
  "file_format_size",
  "template_design",
  "header_links",
  "bullet_length",
  "quantify_impact",
  "action_verbs",
  "writing_hygiene",
  "buzzwords",
  "skill_evidence",
]);

const QUICK_WIN_IDS = new Set([
  "filename",
  "file_format_size",
  "email_professional",
  "header_links",
  "contact_info",
  "section_order",
  "bullet_length",
  "repetition",
  "writing_hygiene",
  "personal_pronouns",
  "buzzwords",
]);

function sentenceCount(text: string): number {
  return text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20).length;
}

function linkedinProfileChecks(s: ResumeAnalysisProjection, text: string): CheckResult[] {
  const p = s.parsed;
  const profileUrl = normalizeLinkedInUrl(p.contact.linkedin);
  const slug = profileUrl?.split("/").pop() ?? "";
  const slugLooksHuman = Boolean(slug) && slug.length >= 4 && slug.length <= 60 && !/^\d+$/.test(slug);
  const hasVisibleUrl = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-z0-9-_%]+/i.test(text);
  const latestRole = s.experience[0]?.header;
  const skillCount = new Set(
    (p.sections.find((section) => section.kind === "skills")?.lines.join(" ") ?? "")
      .split(/[,|•;]+|\s{2,}/)
      .map((skill) => skill.trim())
      .filter((skill) => skill.length >= 2),
  ).size;

  const checks: CheckResult[] = [
    {
      id: "linkedin_profile_url",
      category: "linkedin_compat",
      title: "LinkedIn Profile Link",
      status: profileUrl ? "pass" : "fail",
      engine: "rule",
      summary: profileUrl ? `Detected ${profileUrl}.` : "No LinkedIn profile URL was detected in the resume header.",
      detail:
        "Recruiters usually open LinkedIn after the resume. The checker now reads the visible profile link automatically, so you do not need to upload a LinkedIn PDF.",
      evidence: profileUrl ? [{ text: profileUrl, note: "auto-detected from resume" }] : undefined,
      fix: profileUrl ? undefined : "Add a visible LinkedIn URL in the header, for example linkedin.com/in/your-name.",
      faqs: [
        { q: "Do I need to upload a LinkedIn PDF?", a: "No. Add the visible LinkedIn profile URL in your resume header and the checker will score it automatically." },
        { q: "Can this read private LinkedIn data?", a: "No. It checks the public URL and resume-to-profile readiness signals without asking for account access." },
      ],
      weight: 3,
    },
  ];

  if (!profileUrl) return checks;

  checks.push(
    {
      id: "linkedin_url_quality",
      category: "linkedin_compat",
      title: "LinkedIn URL Quality",
      status: hasVisibleUrl && slugLooksHuman ? "pass" : "warning",
      engine: "rule",
      summary:
        hasVisibleUrl && slugLooksHuman
          ? "Your LinkedIn URL is visible and recruiter-friendly."
          : "Your LinkedIn URL may be hard to trust or copy.",
      detail: "A short /in/ profile slug reads cleaner than a tracking URL, redirect, or random numeric handle.",
      evidence: [{ text: profileUrl, note: slugLooksHuman ? "clean slug" : "review profile slug" }],
      fix:
        hasVisibleUrl && slugLooksHuman
          ? undefined
          : "Use a clean public LinkedIn URL in the header: linkedin.com/in/firstname-lastname.",
      faqs: [
        { q: "Should I include https://?", a: "Either is fine, but the full linkedin.com/in/... path must be visible." },
        { q: "Should I customize my LinkedIn URL?", a: "Yes. A name-based slug looks more professional and is easier to remember." },
      ],
      weight: 2,
    },
    {
      id: "linkedin_resume_alignment",
      category: "linkedin_compat",
      title: "Resume ↔ LinkedIn Alignment",
      status: latestRole ? "pass" : "warning",
      engine: "rule",
      summary: latestRole
        ? "Your resume has a clear latest role/project for LinkedIn to mirror."
        : "Your resume needs a clearer current role or flagship project before recruiters cross-check it.",
      detail:
        "When recruiters compare both profiles, the headline, latest role/project, dates, and top skills should tell the same story.",
      evidence: latestRole ? [{ text: latestRole, note: "latest resume role/project" }] : [{ text: profileUrl }],
      items: [
        { title: "Profile URL", evidence: profileUrl, status: "pass" },
        {
          title: "Latest role or project",
          evidence: latestRole ?? "No current role or flagship project detected",
          status: latestRole ? "pass" : "warning",
        },
      ],
      fix: latestRole
        ? "Keep the same role title, dates, and top 5 skills on LinkedIn."
        : "Add a current role, internship, or flagship project so LinkedIn and resume can align.",
      faqs: [
        { q: "What should match exactly?", a: "Name, current title, latest employer/project, dates, education, and top technical skills." },
        { q: "Can LinkedIn be broader than the resume?", a: "Yes, but the latest role and core positioning should not contradict the resume." },
      ],
      weight: 2,
    },
    {
      id: "linkedin_keyword_readiness",
      category: "linkedin_compat",
      title: "LinkedIn Keyword Readiness",
      status: skillCount >= 8 ? "pass" : skillCount >= 4 ? "warning" : "fail",
      engine: "rule",
      summary:
        skillCount >= 8
          ? "Your resume has enough top skills to mirror on LinkedIn."
          : `${skillCount} clear skill${skillCount === 1 ? "" : "s"} detected for LinkedIn keyword matching.`,
      detail:
        "LinkedIn search is keyword-led. The same hard skills in your resume Skills section should appear in your LinkedIn headline, About, Skills, and project descriptions.",
      evidence: [{ text: p.sections.find((section) => section.kind === "skills")?.lines.slice(0, 2).join(" ") || "Skills section", note: `${skillCount} detected` }],
      fix:
        skillCount >= 8
          ? undefined
          : "Add 8-12 precise hard skills that match your target roles, then mirror the strongest ones on LinkedIn.",
      faqs: [
        { q: "Which skills matter most on LinkedIn?", a: "Role-specific hard skills: frameworks, languages, cloud tools, databases, and domain keywords." },
        { q: "Should soft skills go in Skills?", a: "Use them sparingly. Recruiter search relies more on hard skills and role titles." },
      ],
      weight: 2,
    },
  );

  return checks;
}

function statusRank(status: CheckStatus): number {
  return status === "fail" ? 3 : status === "warning" ? 2 : status === "info" ? 1 : 0;
}

function firstFix(check: CheckResult): string | undefined {
  return check.fix ?? check.items?.find((item) => item.fix)?.fix;
}

// ── Rule checks ──────────────────────────────────────────────────────
// Each returns a CheckResult. Pure functions of the structured resume.

function contentChecks(s: ResumeAnalysisProjection, text: string): CheckResult[] {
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
    findingCount: quantRatio >= 0.5 ? 0 : weak.length,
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
  const overusedEntries = [...counts.entries()].filter(([, n]) => n >= 3);
  const overused = overusedEntries.map(([w, n]) => `“${w}” (${n}×)`);
  checks.push({
    id: "repetition",
    category: "content",
    title: "Repetition",
    status: overused.length ? "warning" : "pass",
    engine: "rule",
    summary: overused.length ? `Some opening verbs repeat: ${overused.join(", ")}.` : "No frequently repeated opening verbs found.",
    findingCount: overusedEntries.length,
    detail: "Repeating the same words signals a limited vocabulary and reads flat. Vary your action verbs to sharpen each achievement.",
    evidence: overusedEntries.map(([word, count]) => ({
      text: word,
      note: `opens ${count} bullets`,
    })),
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
    findingCount: badLen.length,
    detail: "Aim for roughly 10–35 words per bullet — long enough to show context and result, short enough to scan.",
    evidence: badLen.slice(0, 3).map((b) => ({ text: b, note: `${wordCount(b)} words` })),
    fix: badLen.length ? "Trim overlong bullets to one achievement each; expand one-liners with the action and the result." : undefined,
    faqs: [
      { q: "How long should a bullet be?", a: "About 10–35 words — one clear accomplishment with its impact." },
      { q: "Should every bullet be the same length?", a: "No, but avoid extremes — very short bullets look thin, very long ones don't get read." },
    ],
    weight: 2,
  });

  const actionRatio = p.bullets.length ? p.actionVerbBullets / p.bullets.length : 1;
  const weakOpeners = p.bullets.filter((b) => {
    const first = b.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "");
    return first ? p.actionVerbBullets === 0 || !/(built|developed|designed|implemented|created|led|launched|improved|reduced|increased|optimized|automated|migrated|architected|shipped|delivered|engineered|integrated|deployed|managed|mentored|collaborated|analyzed|researched|tested|debugged|refactored|scaled|streamlined|achieved|published|trained|contributed)/.test(first) : true;
  });
  checks.push({
    id: "action_verbs",
    category: "content",
    title: "Action Verbs",
    status: actionRatio >= 0.7 ? "pass" : actionRatio >= 0.45 ? "warning" : "fail",
    engine: "rule",
    summary:
      actionRatio >= 0.7
        ? "Most bullets open with strong action verbs."
        : `${weakOpeners.length} bullet(s) could start with a stronger action verb.`,
    findingCount: actionRatio >= 0.7 ? 0 : weakOpeners.length,
    detail:
      "Recruiters scan the first word of each bullet. Strong verbs make ownership clear before they read the details.",
    evidence: weakOpeners.slice(0, 4).map((b) => ({ text: b })),
    fix:
      actionRatio >= 0.7
        ? undefined
        : "Rewrite weak openings with direct verbs such as Built, Shipped, Led, Automated, Improved, Integrated, or Reduced.",
    faqs: [
      { q: "What counts as a strong action verb?", a: "A verb that makes your ownership obvious: Built, Shipped, Led, Automated, Improved, Integrated, or Reduced." },
      { q: "Should every bullet start with a verb?", a: "Almost always. It keeps the resume fast to scan and makes the result feel earned." },
    ],
    weight: 3,
  });

  const typoFindings = Object.entries(COMMON_TYPOS)
    .filter(([bad]) => new RegExp(`\\b${bad}\\b`, "i").test(text))
    .map(([bad, suggestion]) => ({ bad, suggestion }));
  const noisyLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /\s{3,}|[!?.,]{2,}|\b[a-z]+[A-Z][a-z]+\b/.test(line));
  checks.push({
    id: "writing_hygiene",
    category: "content",
    title: "Spelling & Grammar",
    status: typoFindings.length === 0 && noisyLines.length === 0 ? "pass" : typoFindings.length + noisyLines.length <= 2 ? "warning" : "fail",
    engine: "rule",
    summary:
      typoFindings.length || noisyLines.length
        ? `${typoFindings.length + noisyLines.length} writing hygiene signal(s) need review.`
        : "No obvious spelling or grammar hygiene issues found.",
    findingCount: typoFindings.length + noisyLines.length,
    detail:
      "Typos, inconsistent spacing, and rough punctuation create doubt fast. This checker uses conservative signals so you review likely issues without noisy false positives.",
    evidence: [
      ...typoFindings.slice(0, 4).map(({ bad, suggestion }) => ({ text: bad, note: `did you mean ${suggestion}?` })),
      ...noisyLines.slice(0, 2).map((line) => ({ text: line, note: "formatting or punctuation looks noisy" })),
    ],
    fix:
      typoFindings.length || noisyLines.length
        ? "Correct the flagged words and normalize spacing/punctuation before exporting. Then run the checker again."
        : undefined,
    faqs: [
      { q: "Is this a full spellchecker?", a: "No. It catches high-confidence resume hygiene issues; still run a dedicated spelling pass before applying." },
      { q: "Can brand names be flagged?", a: "This rule is intentionally conservative. If a real brand is highlighted, keep it and add clearer context around it." },
    ],
    weight: 2,
  });

  const pronounMatches = text.match(/\b(I|me|my|mine|we|our)\b/gi) ?? [];
  checks.push({
    id: "personal_pronouns",
    category: "content",
    title: "Personal Pronouns",
    status: pronounMatches.length === 0 ? "pass" : pronounMatches.length <= 2 ? "warning" : "fail",
    engine: "rule",
    summary: pronounMatches.length ? `${pronounMatches.length} personal pronoun(s) found.` : "No first-person pronouns found.",
    findingCount: pronounMatches.length,
    detail:
      "Resume bullets should be concise fragments, not first-person paragraphs. Removing pronouns usually makes bullets sharper.",
    evidence: pronounMatches.slice(0, 5).map((word) => ({ text: word })),
    fix: pronounMatches.length ? "Remove I, me, my, we, and our from bullets. Start with the action instead." : undefined,
    faqs: [
      { q: "Is it wrong to use I on a resume?", a: "It is uncommon in modern resumes. Use direct achievement fragments instead." },
      { q: "What should I write instead?", a: "Change 'I built a dashboard' to 'Built a dashboard that...'." },
    ],
    weight: 1,
  });

  const buzzwordHits = BUZZWORDS.filter((word) => new RegExp(`\\b${word.replace(/[ -]/g, "[ -]")}\\b`, "i").test(text));
  checks.push({
    id: "buzzwords",
    category: "content",
    title: "Cliches & Buzzwords",
    status: buzzwordHits.length === 0 ? "pass" : buzzwordHits.length <= 2 ? "warning" : "fail",
    engine: "rule",
    summary: buzzwordHits.length ? `Generic phrases found: ${buzzwordHits.slice(0, 4).join(", ")}.` : "No obvious resume cliches found.",
    findingCount: buzzwordHits.length,
    detail:
      "Generic personality claims take space without proving capability. Recruiters trust evidence, not adjectives.",
    evidence: buzzwordHits.slice(0, 5).map((word) => ({ text: word })),
    fix: buzzwordHits.length ? "Replace each generic phrase with proof: project scale, result, user impact, team size, or technology used." : undefined,
    faqs: [
      { q: "Are buzzwords always bad?", a: "Only when they are unsupported. If you claim ownership or passion, prove it through a concrete achievement." },
      { q: "What is better than 'team player'?", a: "Show the collaboration: 'Coordinated with 4 designers and 2 backend engineers to ship...'" },
    ],
    weight: 2,
  });

  const sentences = sentenceCount(text);
  const averageSentenceWords = sentences ? Math.round(wordCount(text) / sentences) : wordCount(text);
  const longBullets = p.bullets.filter((b) => wordCount(b) > 32);
  const readable = averageSentenceWords <= 28 && longBullets.length <= 2;
  checks.push({
    id: "readability",
    category: "content",
    title: "Readability",
    status: readable ? "pass" : longBullets.length <= 4 ? "warning" : "fail",
    engine: "rule",
    summary: readable ? "Your resume is easy to scan." : `${longBullets.length} dense bullet(s) or long sentences slow the scan.`,
    findingCount: readable ? 0 : Math.max(1, longBullets.length),
    detail:
      "Recruiters skim first. Short, specific bullets keep the strongest evidence visible in a six-second scan.",
    evidence: longBullets.slice(0, 3).map((b) => ({ text: b, note: `${wordCount(b)} words` })),
    fix: readable ? undefined : "Split dense bullets into one achievement each and keep most bullets under 30-35 words.",
    faqs: [
      { q: "How readable should a resume be?", a: "Readable enough for a recruiter to understand the role, action, and result without rereading." },
      { q: "Should I remove technical detail?", a: "No. Keep the technical detail, but make the sentence structure lighter." },
    ],
    weight: 2,
  });

  return checks;
}

function sectionChecks(s: ResumeAnalysisProjection): CheckResult[] {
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
    items: [
      { title: "Experience or Projects", status: hasExp ? "pass" : "fail" },
      { title: "Education", status: hasEdu ? "pass" : "fail" },
      { title: "Summary", status: hasSummary ? "pass" : "warning" },
    ],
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
    items: [
      { title: c.phone ? `Phone number - ${c.phone}` : "Phone number", status: c.phone ? "pass" : "fail" },
      { title: c.email ? `Email address - ${c.email}` : "Email address", status: c.email ? "pass" : "fail" },
      { title: c.linkedin || c.github ? `Profile link - ${c.linkedin || c.github}` : "LinkedIn or GitHub", status: c.linkedin || c.github ? "pass" : "warning" },
    ],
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
    items: order.map((kind, index) => ({
      title: kind.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
      evidence: `Position ${index + 1}`,
      status: kind === "education" && !orderOk ? "warning" : "pass",
    })),
    fix: orderOk ? undefined : "Move Experience/Projects above Education so recruiters see your strongest material first.",
    faqs: [
      { q: "Where should Education go?", a: "Near the top only if you're a fresher with no internships/projects; otherwise below Experience." },
      { q: "What order is best?", a: "Summary → Skills → Experience/Projects → Education, for most early-career tech resumes." },
    ],
    weight: 2,
  });

  const words = p.wordCount;
  const lengthOk = words >= 350 && words <= 850;
  checks.push({
    id: "resume_length",
    category: "sections",
    title: "Resume Length",
    status: lengthOk ? "pass" : words < 250 || words > 1000 ? "fail" : "warning",
    engine: "rule",
    summary: lengthOk ? `${words} words is a healthy resume length.` : `${words} words may be ${words < 350 ? "too light" : "too dense"}.`,
    detail:
      "Early-career and mid-level resumes usually work best as a focused one-page document. Too little content lacks proof; too much content hides the signal.",
    fix:
      lengthOk
        ? undefined
        : words < 350
          ? "Add more project and experience proof: scope, stack, metrics, and outcomes."
          : "Trim older or weaker bullets and keep only the highest-signal achievements.",
    faqs: [
      { q: "How long should my resume be?", a: "For most students and early-career candidates, one focused page is best. Senior profiles can use two pages when every section earns the space." },
      { q: "Is word count the same as page count?", a: "No, but it is a useful proxy when we only have extracted text." },
    ],
    weight: 2,
  });

  const thinExperience = s.experience.filter((entry) => entry.bullets.length > 0 && entry.bullets.length < 2);
  const hasProjects = hasSection(p, "projects");
  const sectionDepthOk = thinExperience.length === 0 && (hasExp || hasProjects);
  checks.push({
    id: "section_depth",
    category: "sections",
    title: "Section Depth",
    status: sectionDepthOk ? "pass" : thinExperience.length <= 1 ? "warning" : "fail",
    engine: "rule",
    summary: sectionDepthOk ? "Your core sections have enough supporting detail." : `${thinExperience.length || 1} section(s) look thin.`,
    findingCount: sectionDepthOk ? 0 : Math.max(1, thinExperience.length),
    detail:
      "A section heading is not enough. Each role or major project needs enough bullets to prove what you owned, how you built it, and what changed.",
    evidence: thinExperience.slice(0, 3).map((entry) => ({ text: entry.header, note: `${entry.bullets.length} bullet(s)` })),
    fix:
      sectionDepthOk
        ? undefined
        : "Add 2-4 specific bullets under thin roles/projects: action, technology, scale, and result.",
    faqs: [
      { q: "How many bullets should each role have?", a: "Usually 2-5. Use fewer for older or less relevant roles and more for the strongest recent work." },
      { q: "What belongs in a project section?", a: "Problem, stack, your contribution, measurable result, and a live link or GitHub link when possible." },
    ],
    weight: 2,
  });

  return checks;
}

function atsEssentialChecks(s: ResumeAnalysisProjection, file: FileMeta | undefined, text: string): CheckResult[] {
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

  const totalLines = text.split(/\r?\n/).filter((l) => l.trim()).length || 1;
  const parsedLines = p.sections
    .filter((sec) => sec.kind !== "other")
    .reduce((n, sec) => n + sec.lines.length + 1, 0);
  const parseRate = Math.min(100, Math.round((parsedLines / totalLines) * 100));
  const layoutNoise = text
    .split(/\r?\n/)
    .filter((line) => (line.match(/\t/g)?.length ?? 0) >= 2 || (line.match(/\|/g)?.length ?? 0) >= 3);
  const designOk = parseRate >= 75 && layoutNoise.length === 0;
  checks.push({
    id: "template_design",
    category: "ats_essentials",
    title: "Design & Template",
    status: designOk ? "pass" : parseRate >= 60 ? "warning" : "fail",
    engine: "rule",
    summary: designOk ? "Your layout reads like a simple ATS-friendly document." : "The layout may be too hard for ATS or recruiters to scan.",
    findingCount: designOk ? 0 : Math.max(1, layoutNoise.length),
    detail:
      "Beautiful resumes still need a clean text layer. Single-column structure, clear section rules, and readable spacing are safer than heavy tables, images, or dense columns.",
    evidence: layoutNoise.slice(0, 3).map((line) => ({ text: line, note: "table/column-like extraction" })),
    fix: designOk ? undefined : "Use a clean one-column template, visible headings, selectable text, and avoid tables, image-only content, and decorative columns.",
    faqs: [
      { q: "Can I use a designed resume template?", a: "Yes, but keep the content selectable and the structure simple. Design should help scanning, not hide information." },
      { q: "What template is safest?", a: "A one-column PDF with standard headings, simple dividers, and plain text contact links." },
    ],
    weight: 2,
  });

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
    items: [
      {
        title: "Chronology",
        evidence: dateIssue?.raw ?? "No future-dated role detected",
        status: dateIssue ? "fail" : "pass",
      },
      {
        title: "Visible links",
        evidence: hasRawUrl ? "Full profile URL detected" : "No full profile URL detected",
        status: hasRawUrl ? "pass" : "warning",
      },
    ],
    fix: dateIssue ? "Correct the flagged date — double-check every start/end against your actual history before applying." : undefined,
    faqs: [
      { q: "How should I format dates?", a: "Use a consistent MM/YYYY or Mon YYYY across every role, most recent first." },
    ],
    weight: 2,
  });

  return checks;
}

function discriminationChecks(s: ResumeAnalysisProjection, text: string, now: Date): CheckResult[] {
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
    findingCount: signals.length,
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
    findingCount: gaps.length,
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

export function normalizeTargetRole(targetRole?: string | null): string | null {
  const cleaned = (targetRole ?? "").replace(/\s+/g, " ").trim();
  return cleaned.length >= 2 ? cleaned.slice(0, 80) : null;
}

function targetRoleKeywords(targetRole: string): string[] {
  const role = targetRole.toLowerCase();
  const groups: [RegExp, string[]][] = [
    [/(front[\s-]?end|react|next|ui|web)/, ["React", "Next.js", "TypeScript", "JavaScript", "Tailwind CSS", "HTML", "CSS"]],
    [/(back[\s-]?end|api|server|node|express)/, ["Node.js", "Express.js", "REST APIs", "PostgreSQL", "MongoDB", "Authentication", "Docker"]],
    [/(full[\s-]?stack|mern|mean)/, ["React", "Next.js", "Node.js", "Express.js", "MongoDB", "PostgreSQL", "REST APIs", "TypeScript"]],
    [/(ai|ml|machine learning|genai|llm|data scientist)/, ["Python", "Machine Learning", "LLM", "RAG", "LangChain", "Vector DB", "FastAPI", "Pandas"]],
    [/(data analyst|business analyst|analytics|bi)/, ["SQL", "Python", "Excel", "Power BI", "Tableau", "Data Visualization", "Statistics"]],
    [/(devops|cloud|platform|sre)/, ["Docker", "Kubernetes", "CI/CD", "AWS", "Linux", "Monitoring", "Terraform"]],
    [/(mobile|android|ios|react native|flutter)/, ["React Native", "Flutter", "Android", "iOS", "Mobile UI", "APIs"]],
  ];
  const matched = groups.find(([pattern]) => pattern.test(role))?.[1];
  if (matched) return matched;
  return targetRole
    .split(/[\s,/|+&-]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3)
    .slice(0, 8);
}

function seniorityChecks(s: ResumeAnalysisProjection, now: Date, targetRole?: string | null): CheckResult[] {
  const checks: CheckResult[] = [];
  const expProjText = `${s.experience.map((e) => e.bullets.join(" ")).join(" ")} ${s.projectsText}`.trim();
  const cleanTargetRole = normalizeTargetRole(targetRole);

  const experienceCount = s.experience.length;
  const ownershipSignals = (expProjText.match(/\b(owned|led|shipped|launched|architected|designed|built|automated|optimized|coordinated|mentored)\b/gi) ?? []).length;
  const timelineIssues = analyzeTimeline(s.experience, now).filter((finding) => finding.kind === "future_dated" || finding.kind === "overlap");
  const progressionOk = timelineIssues.length === 0 && (experienceCount <= 1 || ownershipSignals >= 2);
  checks.push({
    id: "career_progression",
    category: "seniority",
    title: "Career Progression",
    status: progressionOk ? "pass" : timelineIssues.length ? "warning" : "warning",
    engine: "rule",
    summary: progressionOk
      ? "Your timeline shows a believable growth path for your experience level."
      : timelineIssues.length
        ? "Timeline issues make your progression harder to trust."
        : "Add more ownership signals to show growth over time.",
    findingCount: progressionOk ? 0 : Math.max(1, timelineIssues.length),
    detail:
      "Recruiters look for increasing scope: stronger projects, clearer ownership, and dates that tell a clean story.",
    evidence: timelineIssues.slice(0, 2).map((finding) => ({ text: finding.raw, note: finding.detail })),
    fix:
      progressionOk
        ? undefined
        : timelineIssues.length
          ? "Correct the timeline first, then make the role progression easy to follow."
          : "Add bullets that show what you owned, shipped, improved, or led as your work became more complex.",
    faqs: [
      { q: "What does career progression mean on a resume?", a: "The resume should show stronger scope over time: bigger projects, clearer ownership, more impact, or broader technical responsibility." },
      { q: "Can students show progression?", a: "Yes. Show progression through projects, internships, open-source work, club ownership, and increasing technical depth." },
    ],
    weight: 2,
  });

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
    items: bench.coreSkills.map((skill) => ({
      title: skill,
      status: bench.present.includes(skill) ? "pass" as const : "fail" as const,
    })),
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
  const orphanSet = new Set(orphan.map((skill) => skill.toLowerCase()));
  checks.push({
    id: "skill_evidence",
    category: "seniority",
    title: "Skill Evidence",
    status: orphan.length === 0 ? "pass" : orphan.length <= 3 ? "warning" : "fail",
    engine: "rule",
    summary: orphan.length
      ? `${orphan.length} listed skill(s) aren't demonstrated anywhere in your experience or projects.`
      : "Every listed skill shows up in your experience or projects.",
    findingCount: orphan.length,
    detail: "Recruiters look for proof: skills should appear in your bullets and projects, not just a standalone list. Unproven skills read as inflated and get probed in interviews.",
    evidence: orphan.length ? [{ text: orphan.slice(0, 10).join(", "), note: "listed but not demonstrated" }] : undefined,
    items: s.skills.slice(0, 16).map((skill) => ({
      title: skill,
      evidence: orphanSet.has(skill.toLowerCase()) ? "Listed, but not used in a bullet or project" : "Demonstrated in experience or projects",
      status: orphanSet.has(skill.toLowerCase()) ? "fail" : "pass",
    })),
    fix: orphan.length ? "For each orphan skill, add one bullet or project line that shows you actually used it — or remove it if you can't back it up." : undefined,
    faqs: [
      { q: "What is skill evidence?", a: "Proof that a listed skill is real — it appears in a bullet, project, or achievement, not just the Skills section." },
      { q: "What should I fix first?", a: "The skills most central to your target role — make sure those are demonstrated, not just listed." },
    ],
    weight: 3,
  });

  // Leadership signals — at entry level "not expected" is a pass, not an
  // excluded info row: otherwise one failed
  // sibling check reads as a brutal 0% category.
  if (cleanTargetRole) {
    const roleKeywords = targetRoleKeywords(cleanTargetRole);
    const resumeSignals = `${s.skills.join(", ")} ${expProjText} ${s.educationText}`;
    const present = roleKeywords.filter((skill) => textHasSkill(resumeSignals, skill));
    const missing = roleKeywords.filter((skill) => !present.includes(skill));
    const coverage = roleKeywords.length ? present.length / roleKeywords.length : 1;
    checks.push({
      id: "target_role_alignment",
      category: "seniority",
      title: "Target Role Alignment",
      status: coverage >= 0.65 ? "pass" : coverage >= 0.35 ? "warning" : "fail",
      engine: "rule",
      summary: `${present.length}/${roleKeywords.length} key ${cleanTargetRole} signals appear in the resume.`,
      findingCount: coverage >= 0.65 ? 0 : missing.length,
      detail:
        "A target role turns this from a generic resume scan into a role-fit scan. The resume should prove the skills and ownership that this role will screen for.",
      evidence: missing.length
        ? [{ text: missing.slice(0, 8).join(", "), note: "expected role signals not clearly found" }]
        : [{ text: present.slice(0, 8).join(", "), note: "detected role signals" }],
      fix: missing.length
        ? `Add honest project or experience evidence for the strongest ${cleanTargetRole} signals you actually have: ${missing.slice(0, 5).join(", ")}.`
        : undefined,
      faqs: [
        { q: "Should every target-role keyword appear?", a: "No. Prioritize the skills you can prove with real project or experience evidence." },
        { q: "What if I am switching roles?", a: "Use projects to bridge the gap: show the target stack, decisions you made, and measurable output." },
      ],
      weight: 3,
    });
  }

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
  const s = input.document ? structureCanonicalResume(input.document) : structureResume(input.resumeText);
  const scan = buildScanSnapshot(s);
  const targetRole = normalizeTargetRole(input.targetRole);

  const byCategory: Record<CheckCategoryId, CheckResult[]> = {
    content: contentChecks(s, input.resumeText),
    sections: sectionChecks(s),
    ats_essentials: atsEssentialChecks(s, input.file, input.resumeText),
    hr_red_flags: [], // filled by LLM merge (HR red flags)
    linkedin_compat: linkedinProfileChecks(s, input.resumeText),
    github_compat: [],
    discrimination: discriminationChecks(s, input.resumeText, now),
    seniority: seniorityChecks(s, now, targetRole),
    job_match: [],
  };

  return assembleReport(byCategory, false, now, scan, targetRole);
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
  return assembleReport(byCategory, usingLlm, new Date(report.generatedAt), report.scan, report.targetRole ?? null);
}

function buildScanSnapshot(s: ResumeAnalysisProjection): ResumeScanSnapshot {
  const p = s.parsed;
  const sectionKinds = new Set(p.sections.filter((section) => section.kind !== "other").map((section) => section.kind));
  const hasExp = sectionKinds.has("experience") || sectionKinds.has("projects");
  const missingSections = [
    !hasExp && "Experience or Projects",
    !sectionKinds.has("education") && "Education",
    !sectionKinds.has("skills") && "Skills",
    !sectionKinds.has("summary") && "Summary",
  ].filter(Boolean) as string[];

  const label = (kind: string) =>
    ({
      summary: "Summary",
      experience: "Experience",
      education: "Education",
      skills: "Skills",
      projects: "Projects",
      certifications: "Certifications",
      achievements: "Achievements",
    })[kind] ?? kind;

  return {
    wordCount: p.wordCount,
    bulletCount: p.bullets.length,
    quantifiedBulletCount: p.quantifiedBullets,
    actionVerbBulletCount: p.actionVerbBullets,
    sectionsDetected: [...sectionKinds].map(label),
    missingSections,
    contactDetected: [
      p.contact.email && "Email",
      p.contact.phone && "Phone",
      p.contact.linkedin && "LinkedIn",
      p.contact.github && "GitHub",
    ].filter(Boolean) as string[],
  };
}

function categoryConfidence(checks: CheckResult[]): ScoreConfidence {
  if (checks.length === 0) return "low";
  const values = checks.map((check) => check.confidence ?? (check.engine === "rule" ? "high" : "medium"));
  if (values.includes("low")) return "low";
  if (values.includes("medium")) return "medium";
  return "high";
}

function estimatedImpactForCheck(check: CheckResult, categories: CategoryReport[]): EstimatedImpact {
  if (check.status === "pass" || check.status === "info") return { minPoints: 0, maxPoints: 0, label: "No score change" };
  const category = categories.find((item) => item.id === check.category);
  const categoryWeight = CATEGORY_META.find((item) => item.id === check.category)?.weight ?? 0;
  const activeWeight = CATEGORY_META
    .filter((item) => categories.some((categoryItem) => categoryItem.id === item.id && categoryItem.checks.length > 0))
    .reduce((sum, item) => sum + item.weight, 0) || 1;
  const possible = category?.checks.filter((item) => item.status !== "info").reduce((sum, item) => sum + item.weight, 0) || 1;
  const remaining = check.status === "fail" ? 1 : 0.5;
  const exact = 100 * (categoryWeight / activeWeight) * (check.weight / possible) * remaining;
  const maxPoints = Math.max(1, Math.ceil(exact));
  const minPoints = Math.max(1, Math.floor(exact * 0.6));
  return { minPoints, maxPoints, label: `Estimated +${minPoints}-${maxPoints} points` };
}

function actionFromCheck(check: CheckResult, categories: CategoryReport[]): ReportAction {
  const category = categories.find((cat) => cat.id === check.category)?.name ?? check.category;
  const expectedImpact = estimatedImpactForCheck(check, categories);
  const evidence = check.evidence?.[0]?.text ?? check.items?.find((item) => item.evidence)?.evidence;
  return {
    id: check.id,
    title: check.title,
    category,
    status: check.status,
    detail: check.summary,
    fix: firstFix(check),
    priority: expectedImpact.maxPoints >= 5 || check.status === "fail" ? "high" : expectedImpact.maxPoints >= 2 ? "medium" : "low",
    why: check.detail ?? check.summary,
    evidence,
    expectedImpact,
    suggestedRewrite: check.suggestedRewrite ?? check.items?.find((item) => item.fix)?.fix,
  };
}

function buildSummary(
  categories: CategoryReport[],
  scan: ResumeScanSnapshot,
  overallScore: number,
  targetRole?: string | null,
): ResumeReportSummary {
  const checks = categories.flatMap((category) => category.checks);
  const failed = checks.filter((check) => check.status === "fail");
  const warnings = checks.filter((check) => check.status === "warning");
  const passed = checks.filter((check) => check.status === "pass");
  const issues = [...failed, ...warnings].sort((a, b) => statusRank(b.status) - statusRank(a.status) || b.weight - a.weight);

  const verdict: ResumeReportSummary["verdict"] =
    overallScore >= 85 && failed.length === 0
      ? "launch_ready"
      : overallScore >= 72
        ? "strong"
        : overallScore >= 55
          ? "needs_work"
          : "high_risk";

  const roleSuffix = targetRole ? ` for ${targetRole}` : "";
  const headline =
    verdict === "launch_ready"
      ? `Launch-ready resume${roleSuffix}`
      : verdict === "strong"
        ? `Strong resume${roleSuffix} with focused fixes`
        : verdict === "needs_work"
          ? `Needs cleanup before serious ${targetRole ? `${targetRole} ` : ""}applications`
          : `High-risk resume before ${targetRole ? `${targetRole} ` : ""}applications`;

  const narrative =
    issues.length === 0
      ? `All ${checks.length} checks passed. Keep the resume aligned with ${targetRole ?? "the role"} before you apply.`
      : `${failed.length} critical check${failed.length === 1 ? "" : "s"} and ${warnings.length} warning check${warnings.length === 1 ? "" : "s"} found across ${categories.filter((category) => category.checks.length > 0).length} active categories${targetRole ? ` for ${targetRole}` : ""}. Fix the highest-impact items first, then rerun the scan.`;

  const priorityActions = issues.slice(0, 6).map((check) => actionFromCheck(check, categories));
  const quickWins = issues.filter((check) => QUICK_WIN_IDS.has(check.id)).slice(0, 5).map((check) => actionFromCheck(check, categories));
  const strengths = passed
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map((check) => actionFromCheck(check, categories));
  const editorHints = issues
    .filter((check) => EDITOR_HINT_IDS.has(check.id))
    .slice(0, 6)
    .map((check) => actionFromCheck(check, categories));
  const estimatedImpactPoints = Math.min(
    100 - overallScore,
    issues.reduce((sum, check) => sum + estimatedImpactForCheck(check, categories).maxPoints, 0),
  );

  if (editorHints.length < 3) {
    editorHints.push(
      {
        id: "editor_section_order",
        title: "Use the editor to keep sections clean",
        category: "Editor",
        status: "info",
        detail: scan.missingSections.length
          ? `Add missing sections: ${scan.missingSections.join(", ")}.`
          : "Keep Summary, Skills, Experience or Projects, and Education easy to scan.",
        fix: scan.missingSections.length
          ? `Create standard headings for ${scan.missingSections.join(", ")}.`
          : "Use short headings, simple dividers, and consistent spacing.",
        priority: "low",
        why: "Standard headings help both parsers and recruiters locate evidence quickly.",
        expectedImpact: { minPoints: 0, maxPoints: 0, label: "Formatting guidance" },
      },
      {
        id: "editor_bullet_metrics",
        title: "Turn bullets into proof",
        category: "Editor",
        status: "info",
        detail: `${scan.quantifiedBulletCount}/${scan.bulletCount || 1} bullets currently include measurable proof.`,
        fix: "For each important bullet, add scale, metric, user count, time saved, or business result.",
        priority: "medium",
        why: "Measured outcomes make the scope and credibility of a claim easier to evaluate.",
        expectedImpact: { minPoints: 0, maxPoints: 0, label: "Content guidance" },
      },
    );
  }

  return {
    verdict,
    headline,
    narrative,
    totalChecks: checks.length,
    passedChecks: passed.length,
    warningChecks: warnings.length,
    failedChecks: failed.length,
    priorityActions,
    quickWins,
    strengths,
    editorHints,
    estimatedImpactPoints,
  };
}

function assembleReport(
  byCategory: Record<CheckCategoryId, CheckResult[]>,
  usingLlm: boolean,
  now: Date,
  scan: ResumeScanSnapshot,
  targetRole?: string | null,
): ResumeReport {
  const categories: CategoryReport[] = CATEGORY_META.map((meta) => {
    const checks = byCategory[meta.id];
    // Only deterministic rule checks produce the number. ATS_SCORING_ENGINE 1.2:
    // "LLMs do not directly assign a core numeric score... The same Resume Version
    // ... produce the same score." LLM findings stay fully visible in `checks` as
    // advisory recruiter review, but must not move the score between two runs over
    // an unchanged resume.
    const ruleChecks = checks.filter((check) => check.engine === "rule");
    const llmCount = checks.length - ruleChecks.length;
    return {
      id: meta.id,
      name: meta.name,
      score: ruleChecks.length ? scoreCategory(ruleChecks) : null,
      issues: checks.filter((c) => c.status === "fail" || c.status === "warning").length,
      checks,
      confidence: categoryConfidence(checks),
      rationale: ruleChecks.length
        ? `${ruleChecks.length} deterministic check${ruleChecks.length === 1 ? "" : "s"} scored${llmCount ? `; ${llmCount} AI-assisted finding${llmCount === 1 ? "" : "s"} shown but not scored` : ""}.`
        : llmCount
          ? `${llmCount} AI-assisted finding${llmCount === 1 ? "" : "s"} shown for review; not scored because no deterministic evidence was available.`
          : "No evidence was available for this category.",
    };
  });

  // Weight-normalized average over one score family. A category with no rule
  // checks is left out entirely rather than counted as 0 or 100 — both would be
  // numbers we made up, and either would silently re-weight the rest.
  const scoreFamily = (family: ScoreFamily): number | null => {
    const active = CATEGORY_META.filter(
      (m) => m.family === family && byCategory[m.id].some((check) => check.engine === "rule"),
    );
    if (active.length === 0) return null;
    const totalWeight = active.reduce((n, m) => n + m.weight, 0) || 1;
    return Math.round(
      active.reduce((sum, m) => {
        const cat = categories.find((c) => c.id === m.id)!;
        return sum + (cat.score ?? 0) * (m.weight / totalWeight);
      }, 0),
    );
  };

  // The general quality score is core-only (ATS_SCORING_ENGINE 1.1). Job match
  // and brand travel beside it, never inside it.
  const overall = scoreFamily("core") ?? 0;

  return {
    overallScore: overall,
    scoreFamilies: { jobMatch: scoreFamily("job_match"), brand: scoreFamily("brand") },
    categories,
    summary: buildSummary(categories, scan, overall, targetRole),
    scan,
    usingLlm,
    generatedAt: now.toISOString(),
    targetRole: targetRole ?? null,
    jobMatch: null,
    methodology: {
      version: "2026.07",
      confidence: categoryConfidence(categories.flatMap((category) => category.checks)),
      advisory: true,
      explanation:
        "The overall score is a normalized weighted average of the resume-quality categories that had deterministic rule evidence. It is reproducible: the same resume produces the same score. Job match, LinkedIn and GitHub are reported as separate scores so connecting or refreshing an optional source cannot move resume quality. AI checks add recruiter-style review and are shown in full, but are never scored and never decide candidate eligibility.",
      fairnessNote: "Only role-related resume evidence is scored. Names and demographic traits are not used to infer employability or rank candidates.",
      limitations: [
        "No checker can reproduce every employer ATS or recruiter decision.",
        "Public GitHub and LinkedIn URL signals may be incomplete.",
        "Estimated impact assumes the underlying issue is fully and truthfully resolved.",
      ],
    },
  };
}
