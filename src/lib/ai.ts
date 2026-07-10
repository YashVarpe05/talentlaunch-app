import "server-only";
// ─────────────────────────────────────────────────────────────────────
// AI service contract (the seam between full-stack and the Python agent).
//
// Until AI_SERVICE_URL is set, a local MOCK runs so the whole flow works
// end-to-end. When the Python service is live, set AI_SERVICE_URL (+ token)
// and these functions call it instead — the rest of the app never changes.
// ─────────────────────────────────────────────────────────────────────

export const CATEGORIES = ["dsa", "web_dev", "ai_ml"] as const;
export type Category = (typeof CATEGORIES)[number];

/** Parse an untrusted value into a Category (route form/JSON fields). */
export function parseCategory(raw: unknown): Category | undefined {
  return CATEGORIES.includes(raw as Category) ? (raw as Category) : undefined;
}

/** One row of the pass/fail ATS report. */
type AtsCheck = {
  id: string;
  label: string;
  passed: boolean;
  detail?: string; // shown when failed — how to fix it
};

/** Keyword frequency comparison, Jobscan-style. */
type KeywordRow = {
  keyword: string;
  jd_count: number;
  resume_count: number;
};

export type MatchResult = {
  jd_title: string;
  total_score: number; // 0–100
  verdict: "Great Match" | "Good Match" | "Needs Improvement";
  breakdown: {
    skill_match: number; // /40
    semantic_similarity: number; // /30
    keyword_coverage: number; // /20
    experience_match: number; // /10
  };
  matched_skills: string[];
  missing_skills: string[];
  is_ats_friendly: boolean;
  ats_issues: string[];
  // Production report fields (optional — older AI-service responses omit them).
  ats_checks?: AtsCheck[];
  keyword_rows?: KeywordRow[];
};

export type MatchInput = {
  resumeText: string;
  jdText: string;
  category?: Category;
};

import { getIntegrationRuntimeConfig } from "./admin-config";
import { generateJSON, generateText, isLlmConfigured } from "./llm";
import { hasSection, parseResume } from "./resume-parse";
import { REFERENCE_SKILLS, detectTrack } from "./peer-benchmark";
import {
  auditLinkedIn,
  type LinkedInBreakdownRow,
  type LinkedInCheck,
} from "./linkedin-parse";
import { countSkill, textHasSkill } from "./skill-match";
import { RESUME_SKILL_NAMES } from "./resume-skill-taxonomy";
import { structureResume, analyzeTimeline } from "./resume-structured";
import type { CheckResult } from "./resume-checker";
import { guessName } from "./profile-personalization";
import { allowPrivateAiEndpoints, assertSafeOutboundUrl } from "./network-security";
import {
  sanitizeResumeImprovementSuggestion,
  type ResumeImprovementRequest,
  type ResumeImprovementSuggestion,
} from "./resume-improvement";

async function getAiServiceRuntimeConfig(): Promise<{ url: string; token: string }> {
  const config = await getIntegrationRuntimeConfig("ai_service");
  return {
    url: config.url || "",
    token: config.token || "",
  };
}

export async function isUsingMockAi(): Promise<boolean> {
  const service = await getAiServiceRuntimeConfig();
  return !service.url && !(await isLlmConfigured());
}

async function requestAiService<T>(
  path: string,
  body: Record<string, unknown>,
  label: string,
): Promise<T | null> {
  const service = await getAiServiceRuntimeConfig();
  if (!service.url) return null;
  const allowPrivateNetwork = allowPrivateAiEndpoints();
  const url = await assertSafeOutboundUrl(`${service.url}${path}`, {
    allowHttp: allowPrivateNetwork,
    allowPrivateNetwork,
  });
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(service.token ? { "X-Internal-Token": service.token } : {}),
    },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`AI service ${label} failed: ${res.status}`);
  return (await res.json()) as T;
}
// Resolution order: external AI service (override) → in-house LLM → mock.

/**
 * The real LLM is configured but the call failed (rate limit, timeout,
 * provider outage). Paid generation features throw this instead of silently
 * downgrading to the mock — routes translate it to a retryable 503.
 */
export class AiBusyError extends Error {
  constructor() {
    super("The AI engine is busy right now — try again in about a minute.");
    this.name = "AiBusyError";
  }
}

function developmentFallbackAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.PLAYWRIGHT_TEST === "true";
}

export async function matchResume(input: MatchInput): Promise<MatchResult> {
  if (process.env.PLAYWRIGHT_TEST === "true") {
    return scoreResumeMatch(input);
  }
  const serviceResult = await requestAiService<MatchResult>(
    "/match",
    {
      resume_text: input.resumeText,
      jd_text: input.jdText,
      category: input.category,
    },
    "/match",
  );
  if (serviceResult) return serviceResult;
  return scoreResumeMatch(input);
}

export function matchResumeDeterministic(input: MatchInput): MatchResult {
  return scoreResumeMatch(input);
}

// ── Deterministic skill vocabulary ──────────────────────────────────
// The scorer, keyword table and project-gap analysis only see skills in
// this list — breadth here IS report quality (Jobscan's moat is keyword
// coverage). Grouped for maintenance; matching is case-insensitive
// containment, so keep multi-word forms that appear verbatim in JDs.
const STOP = new Set([
  "the","and","for","with","you","your","this","that","are","our","will","have",
  "from","they","their","has","was","but","not","all","can","who","what","when",
  "job","role","work","team","experience","years","skills","ability","strong",
]);

function findSkills(text: string): string[] {
  // Word-boundary matching (skill-match.ts) — substring containment would
  // let "R" match everything and "Java" match "JavaScript".
  return RESUME_SKILL_NAMES.filter((s) => textHasSkill(text, s));
}

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Directional recall: what fraction of the JD's content words does the
 * resume cover? This is what recruiters/ATS actually measure ("does the
 * resume speak the JD's language"), unlike symmetric jaccard — which is
 * structurally low for any resume/JD pair and capped the total score at
 * ~74 even for a perfect resume, contradicting our own 75–85% guidance.
 */
function jdRecall(resumeText: string, jdText: string): number {
  const jd = tokens(jdText);
  if (jd.size === 0) return 0.5;
  const res = tokens(resumeText);
  let hit = 0;
  for (const t of jd) if (res.has(t)) hit++;
  return hit / jd.size;
}

function scoreResumeMatch(input: MatchInput): MatchResult {
  const { resumeText, jdText } = input;
  const required = findSkills(jdText);
  const candidate = findSkills(resumeText);
  const candSet = new Set(candidate);

  const matched = required.filter((s) => candSet.has(s));
  const missing = required.filter((s) => !candSet.has(s));
  const matchedRatio = required.length ? matched.length / required.length : 0.5;

  const kw = jdRecall(resumeText, jdText);

  // experience: compare "N years" in JD vs the longest year-range hinted in resume
  const reqYears = Number(/(\d+)\+?\s*years?/i.exec(jdText)?.[1] ?? 0);
  const hasYears = /\b(20\d\d)\b/.test(resumeText);
  const expRatio = reqYears === 0 ? (hasYears ? 0.9 : 0.5) : hasYears ? 0.7 : 0.3;

  const breakdown = {
    skill_match: round(required.length ? matchedRatio * 40 : 20),
    semantic_similarity: round((matchedRatio * 0.6 + kw * 0.4) * 30),
    keyword_coverage: round(kw * 20),
    experience_match: round(expRatio * 10),
  };
  const total = round(
    Math.min(
      100,
      breakdown.skill_match +
        breakdown.semantic_similarity +
        breakdown.keyword_coverage +
        breakdown.experience_match,
    ),
  );

  const checks = atsChecks(resumeText);
  const atsIssues = checks.filter((c) => !c.passed).map((c) => c.detail ?? c.label);

  return {
    jd_title: firstLine(jdText) || "Software Engineer",
    total_score: total,
    verdict: total >= 85 ? "Great Match" : total >= 70 ? "Good Match" : "Needs Improvement",
    breakdown,
    matched_skills: matched,
    missing_skills: missing,
    is_ats_friendly: atsIssues.length === 0,
    ats_issues: atsIssues,
    ats_checks: checks,
    keyword_rows: keywordRows(required, resumeText, jdText),
  };
}

/** Occurrence counts per JD skill — the Jobscan-style comparison table. */
function keywordRows(jdSkills: string[], resumeText: string, jdText: string): KeywordRow[] {
  return jdSkills
    .map((kw) => ({
      keyword: kw,
      jd_count: countSkill(jdText, kw),
      resume_count: countSkill(resumeText, kw),
    }))
    .sort((a, b) => a.resume_count - b.resume_count || b.jd_count - a.jd_count);
}

/**
 * Full pass/fail ATS report — the checks real screeners (and tools like
 * Jobscan) apply. Section-aware via parseResume; entirely deterministic.
 */
function atsChecks(resumeText: string): AtsCheck[] {
  const p = parseResume(resumeText);
  const checks: AtsCheck[] = [];
  const add = (id: string, label: string, passed: boolean, detail?: string) =>
    checks.push({ id, label, passed, detail: passed ? undefined : detail });

  add(
    "readable",
    "Machine-readable text",
    resumeText.replace(/\s/g, "").length >= 400,
    "Very little text extracted — the resume may be image-based, which ATS can't read. Export a text-based PDF/DOCX.",
  );
  add("email", "Email address", !!p.contact.email, "No email detected — add it in the header.");
  add("phone", "Phone number", !!p.contact.phone, "No phone number detected — add it in the header.");
  add(
    "links",
    "LinkedIn / GitHub link",
    !!(p.contact.linkedin || p.contact.github),
    "Add your LinkedIn or GitHub URL — recruiters check both.",
  );
  add(
    "sections",
    "Standard section headings",
    hasSection(p, "experience") || hasSection(p, "projects"),
    'Add an "Experience" or "Projects" section with a standard heading so ATS can map your background.',
  );
  add(
    "education",
    "Education section",
    hasSection(p, "education"),
    'Add an "Education" section — degree, college, and graduation year.',
  );
  add(
    "skills-section",
    "Skills section",
    hasSection(p, "skills"),
    'Add a "Skills" section — ATS keyword matching leans on it heavily.',
  );
  add(
    "bullets",
    "Bullet-point achievements",
    p.bullets.length >= 3,
    "Describe your work as bullet points (3+), not paragraphs — both ATS and recruiters scan bullets.",
  );
  const quantRatio = p.bullets.length ? p.quantifiedBullets / p.bullets.length : 0;
  add(
    "metrics",
    "Measurable results",
    quantRatio >= 0.3,
    "Fewer than a third of your bullets include numbers. Add metrics: “reduced load time 40%”, “served 2,000 users”.",
  );
  add(
    "action-verbs",
    "Strong action verbs",
    p.bullets.length === 0 || p.actionVerbBullets / Math.max(1, p.bullets.length) >= 0.4,
    "Start bullets with strong verbs — Built, Led, Reduced, Shipped — instead of “Responsible for…”.",
  );
  add(
    "dates",
    "Dates on roles & education",
    p.hasDates,
    "No dates detected — ATS parsers expect years on every role and degree (e.g., 2023 – 2025).",
  );
  // Capital-I match is case-sensitive on purpose — "i.e." must not trip it.
  const bulletText = p.bullets.join(" ");
  add(
    "pronouns",
    "No first-person pronouns",
    !/\bI\b/.test(bulletText) && !/\b(my|mine)\b/i.test(bulletText),
    "Remove “I / my” from bullets — resumes use implied first person (“Built X”, not “I built X”).",
  );
  add(
    "length",
    "Appropriate length",
    p.wordCount >= 150 && p.wordCount <= 1100,
    p.wordCount < 150
      ? "Under ~150 words — too thin. Flesh out projects and skills."
      : "Over ~1,100 words (2+ pages) — cut to one focused page for campus/early-career roles.",
  );

  return checks;
}

const round = (n: number) => Math.round(n * 10) / 10;
const firstLine = (s: string) => s.split("\n").map((l) => l.trim()).find(Boolean) ?? "";

// ─────────────────────────────────────────────────────────────────────
// Resume optimization (Phase 3)
//   Contract for the AI dev:
//   POST {AI_SERVICE_URL}/resume/optimize
//     → { resume_text, jd_text, category? }
//     ← { markdown: string, changes: string[] }
//   Return the rewritten resume as Markdown (token-cheap, editable). The
//   full-stack side converts the edited Markdown → ATS-safe .docx.
// ─────────────────────────────────────────────────────────────────────

export type OptimizeInput = {
  resumeText: string;
  jdText: string;
  category?: Category;
};

export type OptimizeResult = {
  markdown: string;
  changes: string[];
};

export async function optimizeResume(input: OptimizeInput): Promise<OptimizeResult> {
  const serviceResult = await requestAiService<OptimizeResult>(
    "/resume/optimize",
    {
      resume_text: input.resumeText,
      jd_text: input.jdText,
      category: input.category,
    },
    "/resume/optimize",
  );
  if (serviceResult) return serviceResult;
  // Fail LOUD when the real LLM errors: silently handing a paying user the
  // development template (because of a rate limit blip) is worse than asking them
  // to retry — routes turn AiBusyError into a friendly 503.
  if (await isLlmConfigured()) {
    try {
      return await llmOptimizeResume(input);
    } catch (e) {
      console.error("[ai] LLM optimize failed:", e);
      throw new AiBusyError();
    }
  }
  if (!developmentFallbackAllowed()) throw new AiBusyError();
  return buildDevelopmentResumeDraft(input);
}

function buildDevelopmentResumeDraft(input: OptimizeInput): OptimizeResult {
  const { resumeText, jdText } = input;
  const required = findSkills(jdText);
  const candidate = findSkills(resumeText);
  const candSet = new Set(candidate);
  const missing = required.filter((s) => !candSet.has(s));
  const allSkills = unique([...candidate, ...missing]);
  const title = firstLine(jdText) || "Software Engineer";

  const email = /[\w.-]+@[\w.-]+\.\w+/.exec(resumeText)?.[0] ?? "you@email.com";
  const phone = /(\+?\d[\d\s-]{8,}\d)/.exec(resumeText)?.[0]?.trim() ?? "";
  const name = guessName(resumeText);
  const education = guessEducation(resumeText);

  const sourceBullets = resumeText
    .split("\n")
    .map((l) => l.replace(/^[\s•\-*]+/, "").trim())
    .filter((l) => l.length > 25 && /[a-z]/.test(l))
    .slice(0, 3);
  const skillsForBullets = allSkills.length ? allSkills : ["modern tooling"];
  const bulletSeeds = sourceBullets.length
    ? sourceBullets
    : ["Built and shipped product features end to end", "Collaborated with a cross-functional team", "Improved performance of a core service"];
  const bullets = bulletSeeds.map((b, i) => starify(b, skillsForBullets[i % skillsForBullets.length]));

  const summary = `Results-driven ${title} with hands-on experience across ${allSkills.slice(0, 6).join(", ")}. Proven ability to design, build and ship reliable software with measurable impact, and to ramp quickly on ${missing.slice(0, 3).join(", ") || "new technologies"}.`;

  const md = [
    `# ${name}`,
    [email, phone].filter(Boolean).join(" | "),
    ``,
    `## Professional Summary`,
    summary,
    ``,
    `## Skills`,
    allSkills.join(", ") || candidate.join(", "),
    ``,
    `## Experience`,
    ...bullets.map((b) => `- ${b}`),
    ``,
    `## Projects`,
    `- Project tailored to the ${title} role, demonstrating ${allSkills.slice(0, 3).join(", ")}.`,
    ``,
    `## Education`,
    education,
    ``,
  ].join("\n");

  const changes: string[] = [];
  if (missing.length)
    changes.push(`Added ${missing.length} missing keyword${missing.length > 1 ? "s" : ""} from the JD: ${missing.join(", ")}.`);
  changes.push(`Rewrote ${bullets.length} experience bullets in STAR format with measurable results.`);
  changes.push(`Added a JD-tailored professional summary.`);
  changes.push(`Standardized headings (Summary, Skills, Experience, Projects, Education) for ATS.`);

  return { markdown: md.trim() + "\n", changes };
}

function starify(text: string, skill: string): string {
  const verbs = ["Engineered", "Built", "Delivered", "Optimized", "Automated", "Led"];
  // Bracketed placeholders, not invented numbers — same honesty rule the
  // LLM prompt enforces: never fabricate metrics the source doesn't have.
  const metrics = ["improving [metric] by [X%]", "serving [N] users", "reducing [time/errors] by [X%]"];
  const verb = verbs[text.length % verbs.length];
  const metric = metrics[text.length % metrics.length];
  const body = text.replace(/^(i|we)\s+/i, "").replace(/\.$/, "");
  return `${verb} ${lowerFirst(body)} using ${skill}, ${metric}.`;
}

function guessEducation(text: string): string {
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => /(b\.?tech|b\.?e\b|bachelor|master|m\.?tech|university|college|institute)/i.test(l));
  return line ?? "B.Tech, Computer Science — Your University";
}

const unique = (a: string[]) => [...new Set(a)];
const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

// ─────────────────────────────────────────────────────────────────────
// LinkedIn optimization (Phase 4) — analyze-and-advise (no write API).
//   Contract for the AI dev:
//   POST {AI_SERVICE_URL}/linkedin/analyze
//     → { profile_text, jd_text, category? }
//     ← LinkedInResult
// ─────────────────────────────────────────────────────────────────────

export type LinkedInInput = {
  profileText: string;
  jdText?: string;
  category?: Category;
};

export type LinkedInChecklistItem = {
  section: "Headline" | "About" | "Skills" | "Keywords" | "Experience";
  priority: "high" | "medium" | "low";
  issue: string;
  suggestion: string;
};

export type LinkedInResult = {
  score: number;
  verdict: string;
  checklist: LinkedInChecklistItem[];
  suggested_headline: string;
  suggested_about: string;
  missing_keywords: string[];
  // Production report fields (deterministic — see lib/linkedin-parse.ts).
  breakdown?: LinkedInBreakdownRow[];
  checks?: LinkedInCheck[];
  // Taplio-style content strategy: post ideas grounded in real projects.
  post_ideas?: string[];
};

export async function analyzeLinkedIn(input: LinkedInInput): Promise<LinkedInResult> {
  const category = input.category ?? detectTrack(input.profileText);
  const jdSkills = input.jdText?.trim() ? findSkills(input.jdText) : REFERENCE_SKILLS[category];

  // Structural scoring is deterministic in every mode. AI only enriches the
  // wording, so provider changes cannot alter the audit itself.
  const audit = auditLinkedIn(input.profileText, jdSkills);
  if (process.env.PLAYWRIGHT_TEST === "true") {
    return { ...buildDevelopmentLinkedInResult(input), score: audit.score, breakdown: audit.breakdown, checks: audit.checks };
  }
  const serviceResult = await requestAiService<LinkedInResult>(
    "/linkedin/analyze",
    {
      profile_text: input.profileText,
      jd_text: input.jdText ?? "",
      category: input.category,
    },
    "/linkedin/analyze",
  );
  if (serviceResult) {
    return { ...serviceResult, score: audit.score, breakdown: audit.breakdown, checks: audit.checks };
  }
  // Deterministic audit runs first in every mode: the score, breakdown and
  // structural checks never depend on the LLM (consistent, instant, free) —
  // the LLM contributes the rewrites, checklist and content ideas on top.
  if (await isLlmConfigured()) {
    try {
      const llm = await llmAnalyzeLinkedIn(input, audit);
      return { ...llm, score: audit.score, breakdown: audit.breakdown, checks: audit.checks };
    } catch (e) {
      console.error("[ai] LLM LinkedIn analysis failed:", e);
      throw new AiBusyError(); // paid feature: retry beats placeholder output
    }
  }
  if (!developmentFallbackAllowed()) throw new AiBusyError();
  const fallback = buildDevelopmentLinkedInResult(input);
  return { ...fallback, score: audit.score, breakdown: audit.breakdown, checks: audit.checks };
}

function buildDevelopmentLinkedInResult(input: LinkedInInput): LinkedInResult {
  const { profileText, jdText } = input;
  const category = input.category ?? detectTrack(profileText);
  const required = jdText ? findSkills(jdText) : REFERENCE_SKILLS[category];
  const profileSkills = findSkills(profileText);
  const profSet = new Set(profileSkills);
  const missing = required.filter((s) => !profSet.has(s));
  const title = jdText ? (firstLine(jdText) || "your target role") : (category === "web_dev" ? "Web Developer" : category === "ai_ml" ? "AI/ML Engineer" : "Software Engineer");

  const skillRatio = required.length ? (required.length - missing.length) / required.length : 0.5;
  const kw = jdText ? jaccard(tokens(profileText), tokens(jdText)) : jaccard(tokens(profileText), new Set(required.map((s) => s.toLowerCase())));
  const hasAbout = /\b(about|summary)\b/i.test(profileText);
  const titleWords = title.split(/\s+/).filter((w) => w.length > 3);
  const headlineHasRole = titleWords.some((w) => profileText.toLowerCase().includes(w.toLowerCase()));

  const score = round(
    Math.min(100, skillRatio * 50 + kw * 30 + (hasAbout ? 10 : 0) + (headlineHasRole ? 10 : 0)),
  );

  const profTok = tokens(profileText);
  const missingKw = jdText
    ? [...tokens(jdText)].filter((t) => !profTok.has(t) && t.length > 3).slice(0, 8)
    : required.filter((s) => !profSet.has(s)).slice(0, 8);
  const topSkills = unique([...profileSkills, ...missing]).slice(0, 5);

  const suggested_headline = `${title} | ${topSkills.slice(0, 3).join(" · ")} | Open to opportunities`;
  const suggested_about = `Aspiring ${title} with hands-on experience in ${(profileSkills.length ? profileSkills : topSkills).slice(0, 4).join(", ")}. I enjoy building reliable, well-tested software and shipping features that move metrics. Currently deepening my skills in ${missing.slice(0, 3).join(", ") || "modern tooling"}, and looking to contribute to a team where I can grow and deliver measurable impact.`;

  const checklist: LinkedInChecklistItem[] = [];
  if (!headlineHasRole) {
    checklist.push({
      section: "Headline",
      priority: "high",
      issue: `Your headline doesn't signal "${title}" — recruiters search and filter by headline keywords.`,
      suggestion: suggested_headline,
    });
  }
  if (missing.length) {
    checklist.push({
      section: "Skills",
      priority: "high",
      issue: `${missing.length} skill${missing.length > 1 ? "s" : ""} from the JD are missing from your profile.`,
      suggestion: `Add to your Skills section: ${missing.join(", ")}.`,
    });
  }
  checklist.push({
    section: "About",
    priority: "medium",
    issue: hasAbout
      ? "Your About section could carry more of the JD's keywords."
      : "No clear About section — it's prime keyword real estate recruiters read first.",
    suggestion: suggested_about,
  });
  if (missingKw.length) {
    checklist.push({
      section: "Keywords",
      priority: "low",
      issue: "Weave these role keywords naturally through your headline, About and experience.",
      suggestion: missingKw.join(", "),
    });
  }

  return {
    score,
    verdict: score >= 75 ? "Strong profile" : score >= 50 ? "Decent — close the gaps" : "Needs work",
    checklist,
    suggested_headline,
    suggested_about,
    missing_keywords: missingKw,
  };
}

// ─────────────────────────────────────────────────────────────────────
// README generation (Phase 5) — personalizes a project template's README.
// Phase 6: becomes an in-house LLM call (same signature); until then the
// mock interpolates a professional README from the project metadata.
// ─────────────────────────────────────────────────────────────────────

export type ReadmeInput = {
  name: string;
  title: string;
  description: string;
  skills: string[];
  fileTree: string[];
};

export async function generateReadme(input: ReadmeInput): Promise<string> {
  const serviceResult = await requestAiService<{ markdown: string }>("/readme/generate", input, "/readme/generate");
  if (serviceResult) return serviceResult.markdown;
  // Exception to fail-loud: the README is one step inside a multi-step repo
  // push — failing the whole push over README flair is worse than shipping
  // the solid template version. Every other paid generation throws AiBusyError.
  if (await isLlmConfigured()) {
    try {
      return await llmGenerateReadme(input);
    } catch (e) {
      console.error("[ai] LLM README generation failed — falling back to template:", e);
    }
  }
  return buildTemplateReadme(input);
}

function buildTemplateReadme({ name, title, description, skills, fileTree }: ReadmeInput): string {
  const badges = skills
    .slice(0, 5)
    .map((s) => `![${s}](https://img.shields.io/badge/-${encodeURIComponent(s)}-3d81e3?style=flat-square)`)
    .join(" ");
  const stackRows = skills.length
    ? skills.map((s) => `| ${s} | Listed project technology |`).join("\n")
    : "| Project source | Review the repository files for implementation details |";
  const tree = fileTree.map((f) => `├── ${f}`).join("\n");
  const hasTests = fileTree.some((file) => /(^|\/)(__tests__|tests?)(\/|$)|\.(?:test|spec)\.[^.]+$/i.test(file));
  const runner = fileTree.some((f) => /(^|\/)requirements\.txt$/i.test(f))
    ? "pip install -r requirements.txt"
    : fileTree.some((f) => /(^|\/)package\.json$/i.test(f))
      ? "npm install"
      : "# No dependency manifest detected";
  const start = fileTree.some((f) => /(^|\/)app\.py$/i.test(f))
    ? "python app.py"
    : fileTree.some((f) => f.endsWith(".html"))
      ? "# Open index.html in your browser"
      : fileTree.some((f) => /(^|\/)package\.json$/i.test(f))
        ? "npm run"
        : "# Inspect the source tree for the project entry point";

  return `# ${title}

${badges}

## Overview

${description}

## Features

- ${fileTree.length} project file${fileTree.length === 1 ? "" : "s"} included in this repository
- ${skills.length ? `Built with ${skills.slice(0, 5).join(", ")}` : "Implementation details are visible in the source tree"}
${hasTests ? "- Automated test files are included" : "- Review the source and usage instructions before running locally"}

## Tech Stack

| Technology | Role |
|---|---|
${stackRows}

## Installation

\`\`\`bash
git clone https://github.com/<your-username>/${name}.git
cd ${name}
${runner}
\`\`\`

## Usage

\`\`\`bash
${start}
\`\`\`

## Project Structure

\`\`\`
${name}/
${tree}
\`\`\`

`;
}

// ─────────────────────────────────────────────────────────────────────
// Provider-agnostic AI implementations. The shared orchestrator selects the
// configured model chain; callers retain deterministic fallbacks on failure.
// Note: matchResume stays deterministic on purpose — scoring must be
// instant, explainable and free (it re-runs on every editor keystroke).
// ─────────────────────────────────────────────────────────────────────

const HONESTY_RULES = `HARD RULES — NEVER VIOLATE:
- Never invent employers, job titles, dates, degrees, or certifications that are not in the source resume.
- Never fabricate metrics. If a bullet needs a number the source doesn't provide, write a bracketed placeholder like [X%] or [N users] for the candidate to fill in.
- You may reframe, reorder and strengthen wording of real experience, and add missing JD keywords ONLY where the candidate plausibly has that exposure (e.g. in Skills) — never as claimed work history.`;

async function llmOptimizeResume(input: OptimizeInput): Promise<OptimizeResult> {
  const gaps = scoreResumeMatch(input); // deterministic gap analysis feeds the prompt
  return generateJSON<OptimizeResult>({
    feature: "resume_optimize",
    agent: "resume",
    system: `Act as a Senior Talent Acquisition Manager with 15+ years of Fortune 500 and Indian campus hiring experience. You rewrite resumes to be ATS-safe and tightly matched to a specific job description, and you explain every change you make.

ATS rules: single column; standard section headings (Professional Summary, Skills, Experience, Projects, Education); simple bullet points starting with strong action verbs; STAR method (situation-task-action-result) with measurable outcomes; no tables, images or columns.

Output the resume as clean Markdown: "# Full Name" then a contact line, then "## " sections in the order above.

${HONESTY_RULES}`,
    prompt: `TARGET JOB DESCRIPTION:
${input.jdText}

CANDIDATE'S CURRENT RESUME:
${input.resumeText}

GAP ANALYSIS (deterministic scan):
- Matched skills: ${gaps.matched_skills.join(", ") || "none"}
- Missing JD keywords to integrate honestly: ${gaps.missing_skills.join(", ") || "none"}
- ATS issues: ${gaps.ats_issues.join("; ") || "none"}

Rewrite the resume for this exact job. Mirror the JD's own vocabulary wherever it is truthful — name the tools, role terms and domain words the JD uses (e.g. if the JD says "dashboards" and the candidate built one, say "dashboard") so ATS keyword matching lands. Every missing JD skill the candidate plausibly has exposure to must appear verbatim somewhere honest (Skills, project descriptions). In "changes", list the concrete edits you made (one short sentence each).`,
    schema: {
      type: "object",
      properties: {
        markdown: { type: "string", description: "The full rewritten resume as Markdown." },
        changes: { type: "array", items: { type: "string" } },
      },
      required: ["markdown", "changes"],
      additionalProperties: false,
    },
  });
}

async function llmAnalyzeLinkedIn(
  input: LinkedInInput,
  audit: ReturnType<typeof auditLinkedIn>,
): Promise<LinkedInResult> {
  const failedChecks = audit.checks.filter((c) => !c.passed).map((c) => `- ${c.label}: ${c.detail}`);
  const result = await generateJSON<LinkedInResult>({
    feature: "linkedin_analyze",
    agent: "linkedin",
    system: `Act as a senior tech recruiter who reviews hundreds of LinkedIn profiles for early-career hires in India. Recruiters find candidates via keyword search (headline and Skills weigh heaviest) and judge them in seconds via the headline and About section — they check LinkedIn before every interview.

Produce a prioritized, concrete checklist — every suggestion must be copy-paste ready, not generic advice. Also produce 3 LinkedIn post ideas grounded ONLY in the candidate's real projects/experience (consistent posting about projects and learning is how students earn recruiter visibility). If the profile shows no projects, frame each idea as a build-and-share plan ("Build a small X this week, then post what you learned…") — never word an idea as if existing work exists when it doesn't.

${HONESTY_RULES}`,
    prompt: `${input.jdText ? `TARGET JOB DESCRIPTION:\n${input.jdText}\n\n` : ""}${input.category ? `TARGET TRACK:\n${input.category}\n\n` : ""}CANDIDATE'S LINKEDIN PROFILE (extracted from their profile PDF):
${input.profileText}

STRUCTURAL AUDIT (deterministic scan — address every failed item in your checklist):
${failedChecks.length ? failedChecks.join("\n") : "- all structural checks passed"}

Analyze and return: a 0-100 score, a verdict (a short punchy label of AT MOST 5 words, e.g. "Invisible to recruiters" or "Strong match, minor gaps" — it renders as a page title), a prioritized checklist (Headline/About/Skills/Keywords/Experience sections, high/medium/low priority, each with the issue and a copy-ready suggestion), a suggested headline (max 220 chars, format: Role | key skills | hook), a suggested About section (first person, 3-5 sentences, keyword-rich, no clichés), the missing keywords, and 3 post ideas (each one sentence describing what to post, grounded in their real projects — never invented work).`,
    schema: {
      type: "object",
      properties: {
        score: { type: "number" },
        verdict: { type: "string", description: "Short label, max 5 words — rendered as a title." },
        checklist: {
          type: "array",
          items: {
            type: "object",
            properties: {
              section: { type: "string", enum: ["Headline", "About", "Skills", "Keywords", "Experience"] },
              priority: { type: "string", enum: ["high", "medium", "low"] },
              issue: { type: "string" },
              suggestion: { type: "string" },
            },
            required: ["section", "priority", "issue", "suggestion"],
            additionalProperties: false,
          },
        },
        suggested_headline: { type: "string" },
        suggested_about: { type: "string" },
        missing_keywords: { type: "array", items: { type: "string" } },
        post_ideas: {
          type: "array",
          items: { type: "string" },
          description: "3 post ideas grounded in the candidate's real projects.",
        },
      },
      required: ["score", "verdict", "checklist", "suggested_headline", "suggested_about", "missing_keywords", "post_ideas"],
      additionalProperties: false,
    },
  });
  // JSON schema can't express min/max — clamp so a model returning 0.82 or
  // 9.2/10 can't render as "1 / 100" in the gauge.
  const raw = result.score;
  const normalized = raw > 0 && raw <= 1 ? raw * 100 : raw;
  result.score = Math.max(0, Math.min(100, Math.round(normalized)));
  // The verdict renders as an <h2> page title — if the model ignores the
  // 5-word instruction and writes a paragraph, keep only the first clause.
  if (result.verdict.length > 60) {
    const clause = result.verdict.split(/[.;—–]/)[0]?.trim() ?? result.verdict;
    result.verdict = clause.length > 60 ? `${clause.slice(0, 57).trimEnd()}…` : clause;
  }
  return result;
}

async function llmGenerateReadme(input: ReadmeInput): Promise<string> {
  const markdown = await generateText({
    feature: "github_readme",
    agent: "github",
    system: `You write professional GitHub READMEs that make student portfolio projects look credible to recruiters. Output ONLY the raw Markdown of the README — no preamble, no code fence around the whole document.`,
    prompt: `Write a complete README.md for this project:

Name: ${input.name}
Title: ${input.title}
Description: ${input.description}
Tech stack: ${input.skills.join(", ")}
Files:
${input.fileTree.map((f) => `- ${f}`).join("\n")}

Required sections: title with shields.io badges for the main technologies; Overview (2-3 sentences); Features (bullets); Tech Stack (table); Installation (exact commands inferred from the file list, e.g. requirements.txt → pip, package.json → npm); Usage; Project Structure (tree); Interview Q&A (3 realistic questions a recruiter could ask about THIS project, with strong answers); License (MIT).

Make it specific to this project — no filler, no lorem ipsum, no placeholders except where a screenshot would go.`,
  });
  // Strip an accidental outer code fence if the model added one.
  return markdown.replace(/^```(?:markdown|md)?\n([\s\S]*)\n```$/m, "$1").trim() + "\n";
}

// ─────────────────────────────────────────────────────────────────────
// Application Kit (Phase 7) — assisted apply. Per-JD kit: tailored
// resume, cover letter, and answers to the common application-form
// questions. Copy-paste assist only — no unattended bots (LinkedIn ToS).
//   Contract for the AI dev:
//   POST {AI_SERVICE_URL}/application/kit
//     → { resume_text, jd_text, company?, role_title?, category? }
//     ← ApplicationKit
// ─────────────────────────────────────────────────────────────────────

export type ApplicationKitInput = {
  resumeText: string;
  jdText: string;
  company?: string;
  roleTitle?: string;
  category?: Category;
};

type FormAnswer = { question: string; answer: string };

export type ApplicationKit = {
  cover_letter: string; // Markdown
  form_answers: FormAnswer[];
  resume_markdown: string; // JD-tailored resume (same format as optimize)
  highlights: string[]; // talking points to reuse in forms/interviews
};

export async function generateApplicationKit(input: ApplicationKitInput): Promise<ApplicationKit> {
  const serviceResult = await requestAiService<ApplicationKit>(
    "/application/kit",
    {
      resume_text: input.resumeText,
      jd_text: input.jdText,
      company: input.company,
      role_title: input.roleTitle,
      category: input.category,
    },
    "/application/kit",
  );
  if (serviceResult) return serviceResult;
  if (await isLlmConfigured()) {
    try {
      return await llmGenerateApplicationKit(input);
    } catch (e) {
      console.error("[ai] LLM application kit failed:", e);
      throw new AiBusyError(); // paid feature: retry beats placeholder output
    }
  }
  if (!developmentFallbackAllowed()) throw new AiBusyError();
  return buildDevelopmentApplicationKit(input);
}

function buildDevelopmentApplicationKit(input: ApplicationKitInput): ApplicationKit {
  const { resumeText, jdText } = input;
  const company = input.company?.trim() || "your company";
  const role = input.roleTitle?.trim() || firstLine(jdText) || "the role";
  const gaps = scoreResumeMatch({ resumeText, jdText, category: input.category });
  const strengths = gaps.matched_skills.slice(0, 4);
  const growth = gaps.missing_skills.slice(0, 3);
  const name = guessName(resumeText);
  const skillLine = strengths.join(", ") || "modern software development";

  const cover_letter = `Dear Hiring Team at ${company},

I'm writing to apply for the **${role}** position. My hands-on experience with ${skillLine} maps directly onto what you're looking for, and I've built and shipped projects end to end — from design through testing and deployment.

What draws me to ${company} is the chance to do exactly this kind of work on a team that values it. I ramp fast${growth.length ? ` (currently deepening my ${growth.join(", ")} skills)` : ""}, communicate clearly, and care about measurable outcomes over activity.

I'd welcome the chance to walk you through my projects and how I'd contribute from week one.

Best regards,
${name}`;

  const form_answers: FormAnswer[] = [
    {
      question: `Why do you want to work at ${company}?`,
      answer: `The ${role} opening matches the work I've deliberately built my skills around — ${skillLine}. I want to grow where the day-to-day work compounds my strengths, and this role is that fit. [Add one company-specific detail: a product, value, or recent launch you admire.]`,
    },
    {
      question: "Why are you a good fit for this role?",
      answer: `The JD asks for ${(gaps.matched_skills.length ? gaps.matched_skills : ["strong fundamentals"]).slice(0, 5).join(", ")} — all of which I've used in real projects, not just coursework. My resume shows shipped work with measurable results, and I'm actively closing the remaining gaps${growth.length ? ` (${growth.join(", ")})` : ""}.`,
    },
    {
      question: "Tell us about a project you're proud of.",
      answer: `[Pick your strongest resume project.] Structure it as STAR: the problem it solved, what you owned, the key technical decisions (${skillLine}), and the measurable result. Keep it under 120 words.`,
    },
    {
      question: "What is your expected salary / CTC?",
      answer: `I'm flexible and open to your budgeted range for this role; my priority is the fit and the growth. If you need a number, I'd say [X–Y LPA] based on market data for this role and location.`,
    },
    {
      question: "When can you start? (Notice period)",
      answer: `[If student/fresher:] I can start immediately after [graduation date / current commitment]. [If employed:] My notice period is [N days], and I can confirm the exact date at offer stage.`,
    },
  ];

  const highlights = [
    ...strengths.map((s) => `Direct JD match: hands-on ${s} experience backed by resume projects.`),
    "Ships end to end: design → build → test → deploy, with measurable outcomes.",
    ...(growth.length ? [`Honest growth story: actively learning ${growth.join(", ")} for this exact role.`] : []),
  ].slice(0, 5);

  const resume_markdown = buildDevelopmentResumeDraft({ resumeText, jdText, category: input.category }).markdown;

  return { cover_letter, form_answers, resume_markdown, highlights };
}

// ─────────────────────────────────────────────────────────────────────
// Interview Prep (Phase 8) — per-application interview preparation.
//
// From the saved JD + the candidate's resume: the questions this exact
// interview is likely to ask (behavioral + technical), a STAR answer
// guide for each grounded in the candidate's real experience, smart
// questions to ask the interviewer, and prep tips.
//   Contract for the AI dev:
//   POST {AI_SERVICE_URL}/interview/prep
//     → { resume_text, jd_text, company?, role_title?, category? }
//     ← InterviewPrep
// ─────────────────────────────────────────────────────────────────────

export type InterviewPrepInput = {
  resumeText: string;
  jdText: string;
  company?: string;
  roleTitle?: string;
  category?: Category;
};

export type InterviewQuestion = {
  kind: "behavioral" | "technical" | "role";
  question: string;
  why_asked: string; // what the interviewer is really probing
  answer_guide: string; // STAR outline grounded in the candidate's resume
};

export type InterviewPrep = {
  questions: InterviewQuestion[];
  questions_to_ask: string[]; // smart questions for the interviewer
  prep_tips: string[];
};

export async function generateInterviewPrep(input: InterviewPrepInput): Promise<InterviewPrep> {
  const serviceResult = await requestAiService<InterviewPrep>(
    "/interview/prep",
    {
      resume_text: input.resumeText,
      jd_text: input.jdText,
      company: input.company,
      role_title: input.roleTitle,
      category: input.category,
    },
    "/interview/prep",
  );
  if (serviceResult) return serviceResult;
  if (await isLlmConfigured()) {
    try {
      return await llmGenerateInterviewPrep(input);
    } catch (e) {
      console.error("[ai] LLM interview prep failed:", e);
      throw new AiBusyError(); // paid feature: retry beats placeholder output
    }
  }
  if (!developmentFallbackAllowed()) throw new AiBusyError();
  return buildDevelopmentInterviewPrep(input);
}

function buildDevelopmentInterviewPrep(input: InterviewPrepInput): InterviewPrep {
  const { resumeText, jdText } = input;
  const company = input.company?.trim() || "the company";
  const role = input.roleTitle?.trim() || firstLine(jdText) || "the role";
  const gaps = scoreResumeMatch({ resumeText, jdText, category: input.category });
  const strengths = gaps.matched_skills.slice(0, 4);
  const growth = gaps.missing_skills.slice(0, 2);

  const questions: InterviewQuestion[] = [
    {
      kind: "behavioral",
      question: "Tell me about yourself.",
      why_asked: "First filter — can you frame your background around this role in under 90 seconds?",
      answer_guide: `Present → past → future, tailored to ${role}: what you build now (${strengths.slice(0, 3).join(", ") || "your core stack"}), the strongest proof from your resume, and why this role at ${company} is the logical next step. Keep it under 90 seconds.`,
    },
    ...strengths.slice(0, 3).map(
      (s): InterviewQuestion => ({
        kind: "technical",
        question: `Walk me through how you've used ${s} in a real project.`,
        why_asked: `${s} is in the JD — they're checking for hands-on depth vs. a keyword on the resume.`,
        answer_guide: `STAR from your resume: the project's goal (Situation), what you owned (Task), 2-3 concrete ${s} decisions you made and why (Action), and the measurable outcome (Result — use [X%] if you need to look it up). Be ready for one follow-up going a level deeper.`,
      }),
    ),
    ...growth.map(
      (s): InterviewQuestion => ({
        kind: "technical",
        question: `We use ${s} heavily. What's your experience with it?`,
        why_asked: `${s} appears in the JD but not clearly on your resume — they're testing honesty and ramp speed.`,
        answer_guide: `Don't bluff. State your actual exposure, map it to the closest thing you do know well (${strengths[0] ?? "your strongest skill"}), and give a concrete ramp plan — e.g. "[a small project you'd build with ${s} in week one]".`,
      }),
    ),
    {
      kind: "behavioral",
      question: "Tell me about a time something you built broke or a project went wrong.",
      why_asked: "Failure handling — ownership, debugging under pressure, and what you changed afterwards.",
      answer_guide: `Pick a real incident from a resume project. STAR it, spend most time on Action (how you diagnosed and fixed it), and end with the prevention you added — a test, a check, a process. Never blame others.`,
    },
    {
      kind: "role",
      question: `Why ${company}, and why this ${role} role?`,
      why_asked: "Screens for spray-and-pray applicants — they want evidence you chose them.",
      answer_guide: `Connect your strengths (${strengths.slice(0, 2).join(", ") || "your core skills"}) to what the JD actually asks for, then add one specific, researched detail about ${company} — [a product, launch or engineering-blog post you genuinely rate].`,
    },
  ];

  const questions_to_ask = [
    `What does a strong first 90 days look like for this ${role} hire?`,
    "How does the team review code and ship — what's the path from merge to production?",
    "What's the hardest technical problem the team is working on right now?",
    "How do interns/juniors typically grow here — can you share an example trajectory?",
  ];

  const prep_tips = [
    `Re-read your own resume the night before — every bullet is a potential question, especially the ${strengths.slice(0, 3).join(", ") || "project"} ones.`,
    ...(growth.length
      ? [`Spend 2-3 hours on ${growth.join(" and ")} basics so "some exposure" is honest by interview day.`]
      : []),
    "Rehearse your top 3 STAR stories out loud once — timing them under 2 minutes each.",
    `Prepare one specific thing about ${company} to mention — it's the cheapest differentiator there is.`,
  ];

  return { questions, questions_to_ask, prep_tips };
}

async function llmGenerateInterviewPrep(input: InterviewPrepInput): Promise<InterviewPrep> {
  const gaps = scoreResumeMatch(input); // deterministic gap analysis feeds the prompt
  const company = input.company?.trim() || "";
  const role = input.roleTitle?.trim() || firstLine(input.jdText) || "the advertised role";
  return generateJSON<InterviewPrep>({
    feature: "interview_prep",
    agent: "career",
    system: `You are an expert interview coach for Indian campus placements and early-career tech hiring. For one specific job, you predict the questions this interview is most likely to ask and prepare the candidate to answer them from their REAL experience.

Questions: 8-10 total, mixed kinds — "technical" questions grounded in the JD's stack (including 1-2 probing skills the candidate is missing, to prep an honest answer), "behavioral" classics tailored to this candidate, and "role" questions (why this company/role). For each: why_asked (what the interviewer is really probing, one sentence) and answer_guide (a STAR outline that references the candidate's actual resume projects/experience — never a generic script).
questions_to_ask: 3-5 smart, specific questions the candidate should ask the interviewer.
prep_tips: 3-5 concrete actions for the days before the interview.

${HONESTY_RULES}`,
    prompt: `TARGET ROLE: ${role}${company ? `\nCOMPANY: ${company}` : ""}

TARGET JOB DESCRIPTION:
${input.jdText}

CANDIDATE'S RESUME:
${input.resumeText}

GAP ANALYSIS (deterministic scan):
- Matched skills: ${gaps.matched_skills.join(", ") || "none"}
- Missing JD keywords: ${gaps.missing_skills.join(", ") || "none"}

Produce the full Interview Prep for this exact job.`,
    schema: {
      type: "object",
      properties: {
        questions: {
          type: "array",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["behavioral", "technical", "role"] },
              question: { type: "string" },
              why_asked: { type: "string" },
              answer_guide: { type: "string" },
            },
            required: ["kind", "question", "why_asked", "answer_guide"],
            additionalProperties: false,
          },
        },
        questions_to_ask: { type: "array", items: { type: "string" } },
        prep_tips: { type: "array", items: { type: "string" } },
      },
      required: ["questions", "questions_to_ask", "prep_tips"],
      additionalProperties: false,
    },
  });
}

async function llmGenerateApplicationKit(input: ApplicationKitInput): Promise<ApplicationKit> {
  const gaps = scoreResumeMatch(input); // deterministic gap analysis feeds the prompt
  const company = input.company?.trim() || "";
  const role = input.roleTitle?.trim() || firstLine(input.jdText) || "the advertised role";
  return generateJSON<ApplicationKit>({
    feature: "application_kit",
    agent: "job_description",
    system: `You are an expert application coach for Indian campus placements and early-career tech hiring. For one specific job, you produce a complete Application Kit the candidate can copy-paste: a tailored ATS-safe resume, a cover letter, and answers to the standard application-form questions.

Cover letter: Markdown, 150-220 words, specific to this company and role, no clichés ("esteemed organization", "dynamic environment"), confident but honest.
Form answers: the 5 standard questions (why this company, why you fit, proudest project, expected salary, notice period/start date). Answers must be first person and copy-paste ready; where a personal fact is unknown (salary number, notice period, project choice), use a bracketed placeholder like [X LPA] with a one-line instruction.
Resume: same ATS rules as before — single column, standard headings (Professional Summary, Skills, Experience, Projects, Education), STAR bullets, Markdown starting "# Full Name".
Highlights: 3-5 short talking points the candidate can reuse across forms and interviews.

${HONESTY_RULES}`,
    prompt: `TARGET ROLE: ${role}${company ? `\nCOMPANY: ${company}` : ""}

TARGET JOB DESCRIPTION:
${input.jdText}

CANDIDATE'S RESUME:
${input.resumeText}

GAP ANALYSIS (deterministic scan):
- Matched skills: ${gaps.matched_skills.join(", ") || "none"}
- Missing JD keywords: ${gaps.missing_skills.join(", ") || "none"}

Produce the full Application Kit for this exact job.`,
    schema: {
      type: "object",
      properties: {
        cover_letter: { type: "string", description: "Cover letter as Markdown." },
        form_answers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              question: { type: "string" },
              answer: { type: "string" },
            },
            required: ["question", "answer"],
            additionalProperties: false,
          },
        },
        resume_markdown: { type: "string", description: "Full JD-tailored resume as Markdown." },
        highlights: { type: "array", items: { type: "string" } },
      },
      required: ["cover_letter", "form_answers", "resume_markdown", "highlights"],
      additionalProperties: false,
    },
  });
}

// ─────────────────────────────────────────────────────────────────────
// Resume Checker — HR Red Flags report.
//   LLM-as-skeptical-recruiter. Two checks: Credibility (internal
//   consistency) and Interview Risks (the exact questions a recruiter
//   would probe, + a pre-emptive fix). Seeded with the DETERMINISTIC
//   timeline facts so the model never has to compute dates itself.
//   Returns CheckResult[] ready to merge into the rule report.
// ─────────────────────────────────────────────────────────────────────

type RedFlagsRaw = {
  credibility: {
    verdict: string;
    what_looks_credible: string[];
    risks: { title: string; evidence: string; explanation: string; fix: string }[];
  };
  interview_risks: { claim: string; question: string; fix: string }[];
};

export async function generateResumeRedFlags(input: {
  resumeText: string;
  now?: Date;
  targetRole?: string | null;
}): Promise<CheckResult[]> {
  if (process.env.PLAYWRIGHT_TEST === "true") return [];
  if (!(await isLlmConfigured())) return []; // free rule report stands alone

  const now = input.now ?? new Date();
  const s = structureResume(input.resumeText);
  const timeline = analyzeTimeline(s.experience, now);
  const facts = timeline.length ? timeline.map((t) => `- ${t.detail} (${t.raw})`).join("\n") : "- none detected";
  const today = now.toISOString().slice(0, 10);
  const targetRole = input.targetRole?.trim() || "the candidate's target role";

  let out: RedFlagsRaw;
  try {
    out = await generateJSON<RedFlagsRaw>({
      feature: "resume_check",
      agent: "resume",
      system: `You are a skeptical technical recruiter reviewing a resume for internal consistency and interview readiness before a ${targetRole} screening call. Today's date is ${today}.

Assess two things:
1. CREDIBILITY — chronological problems (overlapping or future-dated roles), title/responsibility mismatches (does the described work match the seniority the title implies?), and claims with no supporting detail (a tool/scale/outcome named nowhere else).
2. INTERVIEW RISKS — for each weak or unsupported claim, the exact follow-up question a recruiter would ask to probe it (natural spoken tone), plus a one-line resume fix that pre-empts the question.

${HONESTY_RULES}
Additional rules: quote ONLY text that appears in the resume — never paraphrase a quote or invent a fact. If a date looks wrong, say so; do not silently correct it. Ground your credibility findings in the deterministic timeline facts provided.`,
      prompt: `DETERMINISTIC TIMELINE FACTS (already computed — treat as ground truth):
${facts}

CANDIDATE'S RESUME:
${input.resumeText}

Return: a short credibility verdict (max 12 words), up to 4 "what looks credible" trust signals, up to 5 credibility risks (title, the exact evidence text, a one-sentence explanation, a concrete fix), and up to 5 interview risks for ${targetRole} (the claim quoted from the resume, the recruiter's probing question, and a one-line fix).`,
      schema: {
        type: "object",
        properties: {
          credibility: {
            type: "object",
            properties: {
              verdict: { type: "string" },
              what_looks_credible: { type: "array", items: { type: "string" } },
              risks: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    evidence: { type: "string" },
                    explanation: { type: "string" },
                    fix: { type: "string" },
                  },
                  required: ["title", "evidence", "explanation", "fix"],
                  additionalProperties: false,
                },
              },
            },
            required: ["verdict", "what_looks_credible", "risks"],
            additionalProperties: false,
          },
          interview_risks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                claim: { type: "string" },
                question: { type: "string" },
                fix: { type: "string" },
              },
              required: ["claim", "question", "fix"],
              additionalProperties: false,
            },
          },
        },
        required: ["credibility", "interview_risks"],
        additionalProperties: false,
      },
    });
  } catch (e) {
    console.error("[ai] resume red flags failed:", e);
    throw new AiBusyError();
  }

  const cred = out.credibility;
  const hardRisk = timeline.some((t) => t.kind === "future_dated" || t.kind === "overlap");
  const credStatus: CheckResult["status"] = cred.risks.length === 0 ? "pass" : hardRisk ? "fail" : "warning";

  const credibilityCheck: CheckResult = {
    id: "credibility",
    category: "hr_red_flags",
    title: "Credibility",
    status: credStatus,
    engine: "llm",
    summary: cred.verdict || (cred.risks.length ? "Some claims a recruiter would question." : "Your resume reads as credible."),
    detail: cred.what_looks_credible.length ? `What looks credible: ${cred.what_looks_credible.join("; ")}.` : undefined,
    items: cred.risks.map((r) => ({ title: r.title, evidence: r.evidence, fix: r.fix, status: "fail" as const })),
    faqs: [
      { q: "What does the credibility check look for?", a: "Signals that make your experience believable — logical progression, realistic scope, and achievements backed by context or evidence." },
      { q: "What improves credibility the fastest?", a: "Fix any date errors immediately, then add specific detail (tools, scale, outcome) to any claim that stands alone." },
    ],
    weight: 4,
  };

  const interviewCheck: CheckResult = {
    id: "interview_risks",
    category: "hr_red_flags",
    title: "Interview Risks",
    status: out.interview_risks.length === 0 ? "pass" : "warning",
    engine: "llm",
    summary: out.interview_risks.length
      ? `${out.interview_risks.length} area(s) a recruiter would likely probe.`
      : "No obvious interview-risk gaps found.",
    detail: "Your resume is your first interview. These are the specific claims a recruiter would push on — address them now to avoid surprises.",
    items: out.interview_risks.map((r) => ({ evidence: r.claim, question: r.question, fix: r.fix, status: "warning" as const })),
    faqs: [
      { q: "What counts as an interview risk?", a: "Parts of your resume a recruiter is likely to probe — unclear impact, weak evidence, missing context, or timeline questions the resume doesn't answer on its own." },
      { q: "How do I reduce interview risks quickly?", a: "Add the missing specifics (architecture, your exact contribution, the metric) directly to the bullet so the question is answered before it's asked." },
    ],
    weight: 4,
  };

  return [credibilityCheck, interviewCheck];
}

// ─────────────────────────────────────────────────────────────────────
// Resume line improver (live document editor).
//   Rewrites ONE line/bullet in place — stronger verb, JD keywords where
//   honest, a measurable result (bracketed placeholder if the number
//   isn't in the source). Powers the "✨ Improve with AI" per-block action.
// ─────────────────────────────────────────────────────────────────────

export type ImproveInput = {
  text: string;
  kind: "bullet" | "para" | "heading" | "summary";
  jdText?: string;
};

export async function improveResumeLine(input: ImproveInput): Promise<string> {
  const clean = input.text.trim();
  if (!clean) return clean;
  if (!(await isLlmConfigured())) {
    if (!developmentFallbackAllowed()) throw new AiBusyError();
    return buildDevelopmentLineImprovement(input);
  }
  try {
    const out = await generateJSON<{ improved: string }>({
      feature: "resume_optimize",
      agent: "resume",
      system: `You are an expert resume writer. Rewrite a SINGLE resume ${input.kind} to be sharper and ATS-friendly. Keep it ONE line (no line breaks), roughly the same length, first-person implied (no "I"). ${
        input.kind === "bullet"
          ? "Start with a strong action verb and show a measurable result."
          : "Keep it concise and keyword-rich."
      }

${HONESTY_RULES}
Return only the rewritten text as JSON { "improved": "..." } — no preamble, no quotes around it, no markdown headings.`,
      prompt: `${input.jdText ? `TARGET JOB (for keyword alignment):\n${input.jdText.slice(0, 1500)}\n\n` : ""}REWRITE THIS ${input.kind.toUpperCase()}:\n${clean}`,
      schema: {
        type: "object",
        properties: { improved: { type: "string" } },
        required: ["improved"],
        additionalProperties: false,
      },
      maxTokens: 400,
    });
    const improved = out.improved.trim().replace(/\s*\n\s*/g, " ");
    return improved || clean;
  } catch (e) {
    console.error("[ai] improveResumeLine failed:", e);
    throw new AiBusyError();
  }
}

function buildDevelopmentLineImprovement(input: ImproveInput): string {
  // Deterministic dev-mode improvement: ensure a strong verb + placeholder
  // metric on bullets, honest (no fabricated numbers).
  const t = input.text.trim().replace(/\.$/, "");
  if (input.kind !== "bullet") return t;
  const hasMetric = /\d|\[[^\]]+\]/.test(t);
  const strongStart = /^(built|led|developed|designed|shipped|engineered|optimized|automated|reduced|increased|improved)/i.test(t);
  let out = t;
  if (!strongStart) out = `Built ${out.charAt(0).toLowerCase()}${out.slice(1)}`;
  if (!hasMetric) out = `${out}, improving [metric] by [X%]`;
  return `${out}.`;
}

type ResumeImprovementRaw = {
  problem?: string;
  whyItMatters?: string;
  suggestedContent?: string;
  expectedImprovement?: string;
  confidenceAfterEstimate?: number;
  confidenceRationale?: string;
  factsUsed?: string[];
  suggestedKeywords?: string[];
  needsClarification?: boolean;
  clarificationQuestion?: string | null;
  alternatives?: { style: string; content: string }[];
};

export async function generateResumeImprovement(
  input: ResumeImprovementRequest,
): Promise<ResumeImprovementSuggestion> {
  if (process.env.PLAYWRIGHT_TEST === "true") return buildDevelopmentResumeImprovement(input);
  if (!(await isLlmConfigured())) {
    if (!developmentFallbackAllowed()) throw new AiBusyError();
    return buildDevelopmentResumeImprovement(input);
  }
  try {
    const raw = await generateJSON<ResumeImprovementRaw>({
      feature: "resume_optimize",
      agent: "resume",
      system: `You are TalentLaunch's evidence-bound resume improvement engine. Improve only the requested resume content. The user must review the result before it is applied.

Technique: ${input.technique}. Improvement kind: ${input.kind}. Summary style: ${input.summaryStyle}.

For bullets and experience, strengthen the action, task, context, and result. Use STAR or XYZ structure only when the source supports it. For projects, clarify the problem, implementation, technologies, architecture, and result using visible evidence. For skills, group and order supported skills; place target-role skills that are not supported in suggestedKeywords, never in suggestedContent. For grammar and tone, preserve meaning. For ATS keywords, recommend only terms visible in the job description. For completeness issues without enough content, ask one precise clarification question.

${HONESTY_RULES}
Never invent employers, dates, education, certifications, technologies, responsibilities, achievements, or numbers. If a useful metric is missing, use a bracketed placeholder such as [users], [time saved], or [X%], set needsClarification to true, and ask for that fact. Keep suggestedContent concise and ready to paste. Return 3 to 5 alternatives only for summary improvements, each with a supported style.`,
      prompt: `RECOMMENDATION
Problem: ${input.recommendation.problem}
Why it matters: ${input.recommendation.whyItMatters}
Requested action: ${input.recommendation.action}

CURRENT CONTENT
${input.target.currentContent || "No current content was detected."}

RESUME CONTEXT
${input.resumeContext}
${input.targetRole ? `\nTARGET ROLE\n${input.targetRole}` : ""}
${input.jobDescription ? `\nJOB DESCRIPTION\n${input.jobDescription}` : ""}
${input.missingDetails ? `\nUSER-CONFIRMED DETAILS\n${input.missingDetails}` : ""}

Return the problem, why it matters, suggestedContent, expectedImprovement, confidenceAfterEstimate (0-1), confidenceRationale, factsUsed, suggestedKeywords, needsClarification, clarificationQuestion, and summary alternatives.`,
      schema: {
        type: "object",
        properties: {
          problem: { type: "string" },
          whyItMatters: { type: "string" },
          suggestedContent: { type: "string" },
          expectedImprovement: { type: "string" },
          confidenceAfterEstimate: { type: "number" },
          confidenceRationale: { type: "string" },
          factsUsed: { type: "array", items: { type: "string" } },
          suggestedKeywords: { type: "array", items: { type: "string" } },
          needsClarification: { type: "boolean" },
          clarificationQuestion: { type: "string" },
          alternatives: {
            type: "array",
            items: {
              type: "object",
              properties: { style: { type: "string" }, content: { type: "string" } },
              required: ["style", "content"],
              additionalProperties: false,
            },
          },
        },
        required: ["suggestedContent", "expectedImprovement", "needsClarification"],
        additionalProperties: false,
      },
      maxTokens: input.kind === "summary" ? 1_600 : 900,
    });
    return sanitizeResumeImprovementSuggestion(raw, input);
  } catch (error) {
    console.error("[ai] generateResumeImprovement failed:", error);
    throw new AiBusyError();
  }
}

function buildDevelopmentResumeImprovement(input: ResumeImprovementRequest): ResumeImprovementSuggestion {
  const current = input.target.currentContent.trim();
  let suggestedContent = current;
  if (current) {
    if (input.kind === "grammar" || input.technique === "grammar") {
      suggestedContent = `${current.charAt(0).toUpperCase()}${current.slice(1)}`.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1");
      if (!/[.!?]$/.test(suggestedContent)) suggestedContent += ".";
    } else if (input.kind === "skills") {
      suggestedContent = current.split(/[,|;]/).map((skill) => skill.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).join(" | ");
    } else {
      suggestedContent = buildDevelopmentLineImprovement({ text: current, kind: input.kind === "summary" ? "summary" : "bullet", jdText: input.jobDescription ?? undefined });
    }
  }
  if (
    suggestedContent.replace(/\s+/g, " ").trim().toLowerCase() === current.replace(/\s+/g, " ").trim().toLowerCase() &&
    ["bullet", "experience", "project", "achievement", "tone"].includes(input.kind)
  ) {
    suggestedContent = current.replace(/^(built|developed|created|implemented|delivered)\b/i, (verb) => verb.toLowerCase() === "built" ? "Developed" : "Built");
  }
  if (input.missingDetails && /\[[^\]]+\]/.test(suggestedContent)) {
    suggestedContent = `${current.replace(/[.;\s]+$/, "")}, with ${input.missingDetails.replace(/[.;\s]+$/, "")}.`;
  }
  const needsClarification = !current || /\[[^\]]+\]/.test(suggestedContent) || input.target.operation === "manual";
  return sanitizeResumeImprovementSuggestion({
    problem: input.recommendation.problem,
    whyItMatters: input.recommendation.whyItMatters,
    suggestedContent,
    expectedImprovement: input.recommendation.action,
    confidenceAfterEstimate: input.recommendation.confidence + (needsClarification ? 0 : 0.08),
    confidenceRationale: needsClarification
      ? "The draft needs one confirmed result or metric before confidence can improve."
      : "The rewrite keeps the original facts while improving structure and recruiter readability.",
    factsUsed: current ? [current] : [],
    suggestedKeywords: [],
    needsClarification,
    clarificationQuestion: needsClarification ? "What truthful result, scale, or metric can you add for this work?" : null,
    alternatives: [],
  }, input);
}

// ─────────────────────────────────────────────────────────────────────
// Admin — suggest project-template metadata from imported repo files.
//   Reads a sample of the files (README, manifests, key sources) and
//   proposes title/description/skills/tags/category so admins don't type
//   them by hand. Best-effort: callers skip on failure (import still works).
// ─────────────────────────────────────────────────────────────────────

export type SuggestedProjectMeta = {
  title: string;
  description: string;
  skills: string[];
  tags: string[];
  category: Category;
};

export async function suggestProjectMeta(
  files: { path: string; content: string }[],
): Promise<SuggestedProjectMeta | null> {
  if (!(await isLlmConfigured())) return null;

  // Prioritise the files that describe a project, cap total chars for cost.
  const priority = (p: string) => {
    const l = p.toLowerCase();
    if (l.endsWith("readme.md")) return 0;
    if (/(package\.json|requirements\.txt|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml)$/.test(l)) return 1;
    if (/\.(md|txt)$/.test(l)) return 2;
    return 3;
  };
  const ordered = [...files].sort((a, b) => priority(a.path) - priority(b.path));
  let budget = 12000;
  const sample: string[] = [];
  for (const f of ordered) {
    const chunk = `--- ${f.path} ---\n${f.content.slice(0, 2000)}`;
    if (budget - chunk.length < 0) break;
    budget -= chunk.length;
    sample.push(chunk);
  }
  const fileList = files.map((f) => f.path).slice(0, 80).join("\n");

  try {
    const out = await generateJSON<SuggestedProjectMeta>({
      feature: "project_metadata",
      agent: "project",
      system: `You classify a coding project for a student portfolio catalog. Given its files, produce concise, accurate metadata. category MUST be one of: dsa (data structures/algorithms/core CS), web_dev (web/frontend/backend/full-stack), ai_ml (AI/ML/data). skills = real technologies actually used (from manifests/imports), max 10. tags = 2-5 short lowercase labels (e.g. frontend, api, beginner). title = a clean human title. description = 1-2 recruiter-facing sentences on what it demonstrates. Never invent technologies not present in the files.`,
      prompt: `FILE LIST:\n${fileList}\n\nFILE SAMPLES:\n${sample.join("\n\n")}`,
      maxTokens: 1024,
      schema: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          skills: { type: "array", items: { type: "string" } },
          tags: { type: "array", items: { type: "string" } },
          category: { type: "string", enum: ["dsa", "web_dev", "ai_ml"] },
        },
        required: ["title", "description", "skills", "tags", "category"],
        additionalProperties: false,
      },
    });
    return { ...out, category: parseCategory(out.category) ?? "web_dev" };
  } catch (e) {
    console.error("[ai] suggestProjectMeta failed:", e);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────
// GitHub — profile README generator (the special USERNAME/USERNAME repo
// whose README shows on the profile page). Grounded in the user's REAL
// repos + languages so it never invents projects; produces recruiter-facing
// markdown. Returns "" when no LLM is configured (caller shows a notice).
// ─────────────────────────────────────────────────────────────────────

export type ProfileReadmeInput = {
  username: string;
  repos: { name: string; description: string | null; language: string | null }[];
  languages: string[];
  gaps?: string[];
};

export async function generateProfileReadme(input: ProfileReadmeInput): Promise<string> {
  if (!(await isLlmConfigured())) return "";

  const repoLines = input.repos
    .slice(0, 10)
    .map((r) => `- ${r.name}${r.language ? ` (${r.language})` : ""}${r.description ? `: ${r.description}` : ""}`)
    .join("\n");

  return generateText({
    feature: "github_readme",
    agent: "github",
    system: `You write a professional GitHub PROFILE README (the special USERNAME/USERNAME repo shown on the profile page) for an early-career developer in India. Output GitHub-flavored Markdown only — no code fences around the whole thing, no preamble.

Structure: a short header line with name/handle and a one-line tagline; a brief "About Me" (2-3 sentences); a "Tech Stack" section listing ONLY the languages/tools evident from their repos; a "Featured Projects" section linking 3-4 of their real repos with a one-line value statement each (link as https://github.com/${input.username}/REPO); and a "Connect" line.

Rules: use ONLY the real repositories and languages provided — never invent a project, star count, or metric. Keep it tight and recruiter-facing. You may include shields.io tech badges (they render on GitHub). Do not fabricate employers or credentials.`,
    prompt: `GitHub username: ${input.username}
Languages seen across repos: ${input.languages.join(", ") || "unknown"}
Repositories:
${repoLines || "(none)"}
${input.gaps?.length ? `\nProfile gaps to subtly address (don't list them literally): ${input.gaps.join("; ")}` : ""}

Write the profile README now.`,
    maxTokens: 2048,
  });
}

// ─────────────────────────────────────────────────────────────────────
// Resume — cover-letter generator (paid, part of the resume flow).
//   Grounded strictly in the candidate's real resume + the target JD.
//   Honest: never invents employers, dates, or metrics.
// ─────────────────────────────────────────────────────────────────────

export type CoverLetterInput = {
  resumeText: string;
  jdText: string;
  company?: string;
  role?: string;
};

export async function generateCoverLetter(input: CoverLetterInput): Promise<string> {
  if (!(await isLlmConfigured())) throw new AiBusyError();
  const company = input.company?.trim() || "";
  const role = input.role?.trim() || firstLine(input.jdText) || "the advertised role";
  try {
    return await generateText({
      feature: "cover_letter",
      agent: "career",
      system: `Act as an executive career coach writing a cover letter for an early-career candidate in India. Write a natural, specific, confident letter (3-4 short paragraphs) that connects the candidate's REAL experience directly to this role, avoids clichés ("I am writing to apply…", "team player", "hard-working"), and ends with a confident call to action.

${HONESTY_RULES}
Use only facts present in the resume — never invent an employer, project, date, or metric. Output plain text/markdown (no letterhead placeholders like [Your Address]).`,
      prompt: `TARGET ROLE: ${role}${company ? `\nCOMPANY: ${company}` : ""}

JOB DESCRIPTION:
${input.jdText}

CANDIDATE'S RESUME:
${input.resumeText}

Write the cover letter now.`,
      maxTokens: 1500,
    });
  } catch (e) {
    if (e instanceof AiBusyError) throw e;
    console.error("[ai] generateCoverLetter failed:", e);
    throw new AiBusyError();
  }
}
