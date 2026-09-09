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
import {
  auditLinkedIn,
  findHeadlineFiller,
  headlineRoleSegment,
  parseLinkedIn,
  type LinkedInBreakdownRow,
  type LinkedInCheck,
} from "./linkedin-parse";
import { countSkill, textHasSkill } from "./skill-match";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import { structureResume, analyzeTimeline } from "./resume-structured";
import { structureCanonicalResume } from "./resume-structured";
import type { CanonicalResumeDocument } from "./resume-foundation";
import type { LinkedInComparisonIssue, LinkedInImportSource } from "./linkedin-intelligence";
import type { CareerEvidenceClaim } from "./career-evidence";
import type { CheckResult } from "./resume-checker";
import { guessName } from "./profile-personalization";
import { allowPrivateAiEndpoints, assertSafeOutboundUrl } from "./network-security";
import {
  sanitizeResumeImprovementSuggestion,
  type ResumeImprovementRequest,
  type ResumeImprovementSuggestion,
} from "./resume-improvement";
import { parseStructuredAiResponse } from "./ai-json";
import { compactAiContext, promptBlock } from "./ai-prompt";
import { registeredPrompt } from "./ai-prompt-registry";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

const MATCH_RESULT_SCHEMA = {
  type: "object",
  properties: {
    jd_title: { type: "string" },
    total_score: { type: "number", minimum: 0, maximum: 100 },
    verdict: { type: "string", enum: ["Great Match", "Good Match", "Needs Improvement"] },
    breakdown: {
      type: "object",
      properties: {
        skill_match: { type: "number" },
        semantic_similarity: { type: "number" },
        keyword_coverage: { type: "number" },
        experience_match: { type: "number" },
      },
      required: ["skill_match", "semantic_similarity", "keyword_coverage", "experience_match"],
      additionalProperties: false,
    },
    matched_skills: { type: "array", items: { type: "string" } },
    missing_skills: { type: "array", items: { type: "string" } },
    is_ats_friendly: { type: "boolean" },
    ats_issues: { type: "array", items: { type: "string" } },
    ats_checks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          passed: { type: "boolean" },
          detail: { type: "string" },
        },
        required: ["id", "label", "passed"],
        additionalProperties: false,
      },
    },
    keyword_rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          keyword: { type: "string" },
          jd_count: { type: "number" },
          resume_count: { type: "number" },
        },
        required: ["keyword", "jd_count", "resume_count"],
        additionalProperties: false,
      },
    },
  },
  required: ["jd_title", "total_score", "verdict", "breakdown", "matched_skills", "missing_skills", "is_ats_friendly", "ats_issues"],
  additionalProperties: false,
} as const;

const OPTIMIZE_RESULT_SCHEMA = {
  type: "object",
  properties: {
    markdown: { type: "string", description: "The full rewritten resume as Markdown." },
    changes: { type: "array", items: { type: "string" } },
  },
  required: ["markdown", "changes"],
  additionalProperties: false,
} as const;

const LINKEDIN_RESULT_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "number", minimum: 0, maximum: 100, description: "Return the supplied deterministic score unchanged." },
    verdict: { type: "string", maxLength: 60, description: "Short label of 2-5 words consistent with the fixed score." },
    checklist: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        properties: {
          section: { type: "string", enum: ["Headline", "About", "Skills", "Keywords", "Experience"] },
          priority: { type: "string", enum: ["high", "medium", "low"] },
          issue: { type: "string", maxLength: 300 },
          suggestion: { type: "string", maxLength: 1_200 },
        },
        required: ["section", "priority", "issue", "suggestion"],
        additionalProperties: false,
      },
    },
    suggested_headline: { type: "string", maxLength: 220 },
    suggested_about: { type: "string", maxLength: 1_500 },
    headline_options: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 48 },
          text: { type: "string", maxLength: 220 },
        },
        required: ["label", "text"],
        additionalProperties: false,
      },
    },
    about_options: {
      type: "array",
      maxItems: 2,
      items: {
        type: "object",
        properties: {
          label: { type: "string", maxLength: 48 },
          text: { type: "string", maxLength: 1_500 },
        },
        required: ["label", "text"],
        additionalProperties: false,
      },
    },
    missing_keywords: { type: "array", maxItems: 12, items: { type: "string", maxLength: 80 } },
    post_ideas: { type: "array", maxItems: 3, items: { type: "string", maxLength: 320 } },
    experience_rewrites: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          source: { type: "string", maxLength: 600 },
          rewrite: { type: "string", maxLength: 800 },
          reason: { type: "string", maxLength: 240 },
        },
        required: ["source", "rewrite", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["score", "verdict", "checklist", "suggested_headline", "suggested_about", "missing_keywords", "post_ideas", "experience_rewrites"],
  additionalProperties: false,
} as const;

const README_RESULT_SCHEMA = {
  type: "object",
  properties: { markdown: { type: "string" } },
  required: ["markdown"],
  additionalProperties: false,
} as const;

const APPLICATION_KIT_SCHEMA = {
  type: "object",
  properties: {
    cover_letter: { type: "string", description: "Cover letter as Markdown." },
    form_answers: {
      type: "array",
      items: {
        type: "object",
        properties: { question: { type: "string" }, answer: { type: "string" } },
        required: ["question", "answer"],
        additionalProperties: false,
      },
    },
    resume_markdown: { type: "string", description: "Full JD-tailored resume as Markdown." },
    highlights: { type: "array", items: { type: "string" } },
  },
  required: ["cover_letter", "form_answers", "resume_markdown", "highlights"],
  additionalProperties: false,
} as const;

const INTERVIEW_PREP_SCHEMA = {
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
} as const;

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
  schema: Record<string, unknown>,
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
  const response = await res.text();
  if (response.length > 2_000_000) throw new Error(`AI service ${label} response is too large`);
  return parseStructuredAiResponse<T>(response, schema);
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
  return process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
}

export async function matchResume(input: MatchInput): Promise<MatchResult> {
  if (isLocalPlaywrightRuntime()) {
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
    MATCH_RESULT_SCHEMA,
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
  // Delegates to the taxonomy so this path sees alias resolution too — a JD
  // asking for "Postgres" must match a resume saying "PostgreSQL". Filtering
  // RESUME_SKILL_NAMES directly here would silently skip every alias.
  return findKnownResumeSkills(text);
}

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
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
    OPTIMIZE_RESULT_SCHEMA,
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
//     → { profile_text, profile_source, analysis_mode, resume_text?, github_evidence? }
//     ← LinkedInResult
// ─────────────────────────────────────────────────────────────────────

export type LinkedInInput = {
  profileText: string;
  profileSource?: LinkedInImportSource;
  resumeText?: string;
  resumeRole?: string;
  githubEvidence?: string;
  targetPosition?: string;
  targetCompetencies?: string[];
  deterministicScore?: number;
  deterministicBreakdown?: LinkedInBreakdownRow[];
  deterministicContext?: string;
  independentlySupportedSkills?: string[];
  independentlyVerifiedSkills?: string[];
  copyPolicy?: LinkedInCopyPolicy;
};

export type LinkedInCopyBlocker = {
  id: string;
  kind: "conflict" | "needs_evidence";
  section: LinkedInChecklistItem["section"];
  values: string[];
  issue: string;
  nextAction: string;
};

export type LinkedInCopyPolicy = {
  blockers: LinkedInCopyBlocker[];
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
  headline_options?: LinkedInCopyOption[];
  about_options?: LinkedInCopyOption[];
  missing_keywords: string[];
  // Production report fields (deterministic — see lib/linkedin-parse.ts).
  breakdown?: LinkedInBreakdownRow[];
  checks?: LinkedInCheck[];
  // Taplio-style content strategy: post ideas grounded in real projects.
  post_ideas?: string[];
  experience_rewrites?: Array<{
    source: string;
    rewrite: string;
    reason: string;
  }>;
  generation?: {
    mode: "ai" | "deterministic";
    warning?: string;
  };
};

export type LinkedInCopyOption = {
  id?: string;
  label: string;
  text: string;
};

export function buildLinkedInCopyPolicy(input: {
  comparisons: LinkedInComparisonIssue[];
  claims: CareerEvidenceClaim[];
}): LinkedInCopyPolicy {
  const conflictKinds = new Set<LinkedInComparisonIssue["kind"]>([
    "date_mismatch",
    "title_mismatch",
    "company_mismatch",
    "broken_link",
  ]);
  const conflictBlockers: LinkedInCopyBlocker[] = input.comparisons
    .filter((comparison) => conflictKinds.has(comparison.kind) && comparison.linkedinValue)
    .map((comparison) => ({
      id: `comparison:${comparison.id}`,
      kind: "conflict" as const,
      section: "Experience" as const,
      values: unique([comparison.resumeValue, comparison.linkedinValue ?? ""])
        .map((value) => value.replace(/\s+/g, " ").trim().slice(0, 300))
        .filter(Boolean),
      issue: `Resolve the ${comparison.kind.replaceAll("_", " ")} before using either value in generated LinkedIn copy.`,
      nextAction: comparison.suggestedAction,
    }));
  const proofBlockers: LinkedInCopyBlocker[] = input.claims
    .filter((claim) => claim.kind === "project" && claim.status === "needs_evidence")
    .map((claim) => ({
      id: `claim:${claim.id}`,
      kind: "needs_evidence" as const,
      section: "About" as const,
      values: [claim.claim.replace(/\s+/g, " ").trim().slice(0, 200)].filter(Boolean),
      issue: `${claim.claim} is a Resume-authored project claim without an inspectable artifact.`,
      nextAction: claim.nextAction ?? "Connect an inspectable repository, demo, or analyzed portfolio artifact, then re-run the analysis.",
    }));
  const seen = new Set<string>();
  return {
    blockers: [...conflictBlockers, ...proofBlockers].filter((blocker) => {
      const key = `${blocker.kind}:${blocker.values.map((value) => value.toLowerCase()).join("|")}`;
      if (!blocker.values.length || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 20),
  };
}

function isLinkedInPlanningDraft(input: LinkedInInput): boolean {
  return input.profileSource === "base_resume_draft";
}

function linkedInSupportedSkillAllowlist(input: LinkedInInput): string[] {
  const supplied = input.independentlySupportedSkills;
  if (supplied) {
    return unique(supplied
      .map((skill) => skill.replace(/\s+/g, " ").trim())
      .filter((skill) => skill.length > 0 && skill.length <= 80));
  }
  // Compatibility for direct/internal callers that predate the canonical
  // evidence allowlist. Resume text is intentionally excluded because it is
  // an authored claim, not independent proof.
  return unique(findSkills(input.githubEvidence ?? ""));
}

function linkedInVerifiedSkillAllowlist(input: LinkedInInput): string[] {
  const supported = linkedInSupportedSkillAllowlist(input);
  return unique((input.independentlyVerifiedSkills ?? [])
    .map((skill) => skill.replace(/\s+/g, " ").trim())
    .filter((skill) => skill.length > 0 && skill.length <= 80)
    .filter((skill) => supported.some((candidate) =>
      textHasSkill(candidate, skill) || textHasSkill(skill, candidate))));
}

export type LinkedInGeneratedProjectEvidenceContext = {
  skill: string;
  skillEvidenceStatus: "supported" | "verified";
  artifacts: string[];
};

/**
 * Projects reach the AI context only through canonical Career Evidence claims.
 * The canonical builder has already rejected simulated records and invalid or
 * non-HTTP artifact URLs before a project_library source can become `found`.
 */
export function buildLinkedInGeneratedProjectEvidenceContext(
  claims: ReadonlyArray<Pick<CareerEvidenceClaim, "kind" | "claim" | "status" | "sources">>,
): LinkedInGeneratedProjectEvidenceContext[] {
  return claims.flatMap((claim) => {
    if (claim.kind !== "skill" || (claim.status !== "supported" && claim.status !== "verified")) {
      return [];
    }
    const artifacts = unique(claim.sources
      .filter((source) => source.source === "project_library" && source.status === "found")
      .flatMap((source) => source.evidence)
      .map((evidence) => evidence.replace(/\s+/g, " ").trim())
      .filter(Boolean));
    return artifacts.length
      ? [{ skill: claim.claim, skillEvidenceStatus: claim.status, artifacts }]
      : [];
  }).slice(0, 40);
}

export async function analyzeLinkedIn(input: LinkedInInput): Promise<LinkedInResult> {
  const evidenceSkills = linkedInSupportedSkillAllowlist(input);

  // Structural scoring is deterministic in every mode. AI only enriches the
  // wording, so provider changes cannot alter the audit itself.
  const audit = auditLinkedIn(input.profileText, evidenceSkills);
  if (isLocalPlaywrightRuntime()) {
    return finalizeLinkedInResult(buildDevelopmentLinkedInResult(input), input, audit, "deterministic");
  }
  let generationWarning: string | undefined;
  try {
    const serviceResult = await requestAiService<LinkedInResult>(
      "/linkedin/analyze",
      {
        profile_text: compactAiContext(sanitizeLinkedInPromptEvidence(input.profileText), 30_000),
        resume_text: compactAiContext(sanitizeLinkedInPromptEvidence(input.resumeText ?? ""), 12_000),
        resume_role: input.resumeRole?.replace(/\s+/g, " ").trim().slice(0, 160) || undefined,
        github_evidence: compactAiContext(sanitizeLinkedInPromptEvidence(input.githubEvidence ?? ""), 4_000),
        deterministic_context: input.deterministicContext ? compactAiContext(sanitizeLinkedInPromptEvidence(input.deterministicContext), 16_000) : undefined,
        independently_supported_skills: evidenceSkills,
        independently_verified_skills: linkedInVerifiedSkillAllowlist(input),
        copy_policy: input.copyPolicy,
        target_position: input.targetPosition || undefined,
        target_competencies: input.targetCompetencies?.slice(0, 12),
        target_context_is_evidence: false,
        deterministic_score: input.deterministicScore ?? audit.score,
        profile_source: input.profileSource ?? "manual",
        analysis_mode: isLinkedInPlanningDraft(input) ? "planning_draft" : "evidence_based",
      },
      "/linkedin/analyze",
      LINKEDIN_RESULT_SCHEMA,
    );
    if (serviceResult) return finalizeLinkedInResult(serviceResult, input, audit, "ai");
  } catch (error) {
    console.error("[ai] LinkedIn AI service failed; returning deterministic analysis", error);
    generationWarning = "AI rewriting is temporarily unavailable; deterministic analysis is complete.";
  }
  // Deterministic audit runs first in every mode: the score, breakdown and
  // structural checks never depend on the LLM (consistent, instant, free) —
  // the LLM contributes the rewrites, checklist and content ideas on top.
  if (await isLlmConfigured()) {
    try {
      const llm = await llmAnalyzeLinkedIn(input, audit);
      return finalizeLinkedInResult(llm, input, audit, "ai");
    } catch (error) {
      console.error("[ai] LLM LinkedIn analysis failed; returning deterministic analysis", error);
      generationWarning = "AI rewriting is temporarily unavailable; deterministic analysis is complete.";
    }
  }
  return finalizeLinkedInResult(
    buildDevelopmentLinkedInResult(input),
    input,
    audit,
    "deterministic",
    generationWarning,
  );
}

const LINKEDIN_EXCLUDED_INFERENCE =
  /\b(?:appearance|attractiveness|attractive|age|aged|young|youthful|older|elderly|gender|male|female|man|woman|nonbinary|transgender|cisgender|race|racial|ethnicity|ethnic|latino|latina|hispanic|nationality|indian|pakistani|bangladeshi|american|canadian|british|english|european|asian|african|australian|chinese|japanese|korean|german|french|spanish|italian|mexican|brazilian|russian|ukrainian|religion|religious|hindu|muslim|christian|jewish|buddhist|sikh|atheist|disability|disabled|autism|autistic|adhd|neurodivergent|blind|deaf|wheelchair|health|pregnan(?:t|cy)|family status|marital status|married|divorced|widowed|mother|father|parental|sexual orientation|gay|lesbian|bisexual|queer|straight|emotion|emotional|personality|introvert|extrovert|culture fit)\b/i;

const LINKEDIN_NON_CLAIM_WORDS = new Set([
  "about", "action", "add", "already", "and", "apply", "based", "before", "between", "build", "building",
  "clear", "clarify", "clarity", "core", "current", "currently", "decisions", "detail",
  "details", "document", "documenting", "documents", "evidence", "experience", "experiences",
  "fact", "facts",
  "focus", "focused", "focusing", "for", "from", "grow", "headline", "how", "include",
  "includes", "including", "into", "learned", "learning", "lesson", "make", "missing",
  "keeps", "more", "naturally", "next", "only", "outcome", "outcomes", "practical", "preserve",
  "preserves", "problem", "profile", "project",
  "projects", "professional", "section", "sections", "shown", "skill", "skills", "strongest",
  "readability", "result", "results", "rewrite", "scope", "strengthen", "strengthening", "support",
  "supported", "supporting", "surface", "the",
  "these", "through", "toward", "using", "verified", "visible", "weave", "what", "while",
  "with", "wording", "work", "working", "would", "your", "contribution", "truthful",
]);

function containsExcludedLinkedInInference(value: string): boolean {
  return LINKEDIN_EXCLUDED_INFERENCE.test(value);
}

function canonicalClaimToken(value: string): string {
  const lower = value.toLowerCase().replace(/^[.-]+|[.-]+$/g, "");
  if (lower.length > 5 && lower.endsWith("ing")) return lower.slice(0, -3);
  if (lower.length > 4 && lower.endsWith("ed")) return lower.slice(0, -2);
  if (lower.length > 4 && lower.endsWith("es")) return lower.slice(0, -2);
  if (lower.length > 3 && lower.endsWith("s")) return lower.slice(0, -1);
  return lower;
}

function unsupportedLinkedInClaimTokens(value: string, evidenceText: string): string[] {
  const evidenceTokens = new Set(
    (evidenceText.match(/[A-Za-z][A-Za-z0-9+#.-]*/g) ?? []).map(canonicalClaimToken),
  );
  return unique(
    (value.match(/[A-Za-z][A-Za-z0-9+#.-]*/g) ?? [])
      .map((token) => token.toLowerCase())
      .filter((token) => token.length >= 3)
      .filter((token) => (
        !LINKEDIN_NON_CLAIM_WORDS.has(token)
        && !LINKEDIN_NON_CLAIM_WORDS.has(canonicalClaimToken(token))
      ))
      .filter((token) => !evidenceTokens.has(canonicalClaimToken(token))),
  );
}

function buildDevelopmentLinkedInResult(input: LinkedInInput): LinkedInResult {
  const { profileText } = input;
  const planningDraft = isLinkedInPlanningDraft(input);
  const parsed = parseLinkedIn(profileText);
  const externalEvidenceSkills = linkedInSupportedSkillAllowlist(input);
  const missing = planningDraft
    ? []
    : externalEvidenceSkills.filter((skill) => !textHasSkill(profileText, skill));
  const importedTitleCandidate = headlineRoleSegment(parsed.headline ?? "");
  const resumeTitleCandidate = input.resumeRole?.replace(/\s+/g, " ").trim().slice(0, 160) ?? "";
  const importedTitle = containsExcludedLinkedInInference(importedTitleCandidate) ? "" : importedTitleCandidate;
  const resumeTitle = containsExcludedLinkedInInference(resumeTitleCandidate) ? "" : resumeTitleCandidate;
  const title = importedTitle || resumeTitle;

  const hasAbout = /\b(about|summary)\b/i.test(profileText);
  // Reuses the audit's filler detector rather than keeping a second, narrower
  // copy of the rule here — this one never noticed availability wording at all.
  const headlineIsSpecific = Boolean(
    parsed.headline && parsed.headline.length >= 12 && findHeadlineFiller(parsed.headline).length === 0,
  );
  const score = auditLinkedIn(profileText, externalEvidenceSkills).score;

  const missingKw = missing.slice(0, 8);
  const topSkills = externalEvidenceSkills.slice(0, 5);
  const suggested_headline = [title, topSkills.slice(0, 3).join(" · ")].filter(Boolean).join(" | ");
  const coreSkills = topSkills.slice(0, 4);
  const listedSkills = coreSkills.join(", ");
  const suggested_about = listedSkills ? `I work with ${listedSkills}.` : "";

  const checklist: LinkedInChecklistItem[] = [];
  if (!headlineIsSpecific) {
    checklist.push({
      section: "Headline",
      priority: "high",
      issue: planningDraft
        ? "The proposed headline should communicate only the professional identity and skills supported by the Base Resume."
        : "Your headline does not clearly communicate your professional identity and strongest evidence-backed skills.",
      suggestion: suggested_headline,
    });
  }
  if (missing.length) {
    checklist.push({
      section: "Skills",
      priority: "high",
      issue: `${missing.length} skill${missing.length > 1 ? "s are" : " is"} supported by connected inspectable work evidence but missing from LinkedIn.`,
      suggestion: `Add to your Skills section: ${missing.join(", ")}.`,
    });
  }
  checklist.push({
    section: "About",
    priority: "medium",
    issue: planningDraft
      ? "Review the proposed About section against your current LinkedIn profile before publishing it."
      : hasAbout
        ? "Your About section could surface more evidence-backed skills and outcomes."
        : "No clear About section — it's prime keyword real estate recruiters read first.",
    suggestion: suggested_about || "Connect inspectable work evidence before drafting new About copy.",
  });
  if (missingKw.length) {
    checklist.push({
      section: "Keywords",
      priority: "low",
      issue: "Weave these supported professional keywords naturally through your headline, About, and experience.",
      suggestion: missingKw.join(", "),
    });
  }

  return {
    score,
    verdict: planningDraft
      ? "Proposed LinkedIn plan"
      : score >= 75 ? "Strong profile" : score >= 50 ? "Solid foundation" : "Needs focused improvements",
    checklist,
    suggested_headline,
    suggested_about,
    headline_options: suggested_headline
      ? [{ id: "headline-recommended", label: "Recommended", text: suggested_headline }]
      : [],
    about_options: suggested_about
      ? [{ id: "about-recommended", label: "Recommended", text: suggested_about }]
      : [],
    missing_keywords: missingKw,
    post_ideas: [
      `Plan a post that explains where ${topSkills[0] ?? "a skill you can support with evidence"} appears in your work, then verify the example before publishing.`,
      `Choose one inspectable project before connecting it to ${topSkills.slice(0, 3).join(", ") || "skills you can support with evidence"}; explain the problem and decisions only after the evidence matches.`,
      "Plan a post about the next skill you are learning, and add a truthful example before publishing.",
    ],
    experience_rewrites: [],
  };
}

// ─────────────────────────────────────────────────────────────────────
// README generation (Phase 5) — personalizes a project template's README.
// Phase 6: becomes an in-house LLM call (same signature); until then the
// mock interpolates a professional README from the project metadata.
// ─────────────────────────────────────────────────────────────────────

export function finalizeLinkedInResult(
  candidate: LinkedInResult,
  input: LinkedInInput,
  audit: ReturnType<typeof auditLinkedIn>,
  mode: "ai" | "deterministic",
  warning?: string,
): LinkedInResult {
  const planningDraft = isLinkedInPlanningDraft(input);
  const fallback = buildDevelopmentLinkedInResult(input);
  const evidenceText = [input.profileText, input.resumeRole, input.resumeText, input.githubEvidence, input.deterministicContext]
    .filter(Boolean)
    .join("\n");
  const independentlySupported = linkedInSupportedSkillAllowlist(input);
  const independentlyVerified = linkedInVerifiedSkillAllowlist(input);
  const copyBlockers = input.copyPolicy?.blockers ?? [];
  const supportedOnly = independentlySupported.filter((skill) => !independentlyVerified.some(
    (verified) => textHasSkill(verified, skill) || textHasSkill(skill, verified),
  ));
  const allowedSkills = independentlySupported;
  const supportedMissing = planningDraft
    ? []
    : independentlySupported.filter((skill) => !textHasSkill(input.profileText, skill)).slice(0, 12);
  const containsExcludedInference = containsExcludedLinkedInInference;

  const clean = (value: string, maxLength: number) => value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
  const normalizedForPolicy = (value: string) => value
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .trim();
  const containsBlockedClaim = (value: string) => {
    const normalizedValue = normalizedForPolicy(value);
    return copyBlockers.some((blocker) => blocker.values.some((blockedValue) => {
      const normalizedBlocked = normalizedForPolicy(blockedValue);
      return normalizedBlocked.length >= 3 && normalizedValue.includes(normalizedBlocked);
    }));
  };
  const profileSourceLines = input.profileText
    .split(/\r?\n/)
    .map((line) => clean(line, 600))
    .filter(Boolean);
  const groundedAgainst = (value: string, groundingEvidence: string, checkTargetContext = true) => {
    const normalizedValue = value.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
    const normalizedEvidence = groundingEvidence.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
    const unsupportedTargetClaim = checkTargetContext && [input.targetPosition, ...(input.targetCompetencies ?? [])]
      .map((item) => item?.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim() ?? "")
      .filter((item) => item.length >= 3)
      .some((item) => normalizedValue.includes(item) && !normalizedEvidence.includes(item));
    const unsupportedSkill = findSkills(value).some((skill) => !independentlySupported.some((allowed) => textHasSkill(allowed, skill) || textHasSkill(skill, allowed)));
    const overstatedVerification = /\bverified\b/i.test(value) && supportedOnly.some((skill) =>
      textHasSkill(value, skill));
    const unsupportedNumber = value.match(/\b\d+(?:[.,]\d+)?%?\b/g)?.some((number) => !groundingEvidence.includes(number)) ?? false;
    const authorityClaims = value.match(/\b(?:founded|founder|led|leader|managed|manager|director|head|architect|expert|owned)\b/gi) ?? [];
    const unsupportedAuthority = authorityClaims.some((claim) => !new RegExp(`\\b${claim}\\b`, "i").test(groundingEvidence));
    const unsupportedClaimToken = unsupportedLinkedInClaimTokens(value, groundingEvidence).length > 0;
    return !containsExcludedInference(value)
      && !unsupportedTargetClaim
      && !unsupportedSkill
      && !overstatedVerification
      && !unsupportedNumber
      && !unsupportedAuthority
      && !unsupportedClaimToken;
  };
  const grounded = (value: string) => groundedAgainst(value, evidenceText);
  const groundedCopy = (value: string) => grounded(value) && !containsBlockedClaim(value);
  const isFirstPersonAboutCopy = (value: string) => /\b(?:I|I'm|I've|I’m|I’ve|my|me)\b/i.test(value);
  const isAboutCoachingInstruction = (value: string) =>
    /^(?:add|connect|review|verify|rewrite|draft|publish)\b|\b(?:before publishing|after verifying)\b/i.test(value);

  const candidateHeadline = clean(candidate.suggested_headline, 220).trim();
  const candidateAbout = clean(candidate.suggested_about, 1_500);
  const importedTitleCandidate = headlineRoleSegment(parseLinkedIn(input.profileText).headline ?? "");
  const resumeTitleCandidate = input.resumeRole?.replace(/\s+/g, " ").trim().slice(0, 160) ?? "";
  const importedTitle = containsExcludedInference(importedTitleCandidate) || containsBlockedClaim(importedTitleCandidate)
    ? ""
    : importedTitleCandidate;
  const resumeTitle = containsExcludedInference(resumeTitleCandidate) || containsBlockedClaim(resumeTitleCandidate)
    ? ""
    : resumeTitleCandidate;
  const safeFallbackHeadline = [importedTitle || resumeTitle, allowedSkills.slice(0, 3).join(" · ")]
    .filter(Boolean)
    .join(" | ") || "Professional profile";
  const fallbackSkillList = allowedSkills.slice(0, 4).join(", ");
  const safeFallbackAbout = fallbackSkillList ? `I work with ${fallbackSkillList}.` : "";
  // Never recommend a headline the report itself would penalise. The trailing
  // "| Open to Work" strip this replaces only caught the phrase at the end, so
  // a model headline of "Aspiring Backend Developer" went through untouched.
  // The deterministic fallback is plainer but always clean.
  const suggestedHeadline = candidateHeadline
    && groundedCopy(candidateHeadline)
    && findHeadlineFiller(candidateHeadline).length === 0
    ? candidateHeadline
    : safeFallbackHeadline;
  const suggestedAbout = candidateAbout
    && isFirstPersonAboutCopy(candidateAbout)
    && !isAboutCoachingInstruction(candidateAbout)
    && groundedCopy(candidateAbout)
    ? candidateAbout
    : safeFallbackAbout;
  const groundedCopyOptions = (
    kind: "headline" | "about",
    primary: string,
    candidates: LinkedInCopyOption[] | undefined,
  ): LinkedInCopyOption[] => {
    const maxLength = kind === "headline" ? 220 : 1_500;
    const maxItems = kind === "headline" ? 3 : 2;
    const seen = new Set<string>();
    const values = [
      { label: "Recommended", text: primary, trustedPrimary: true },
      ...(candidates ?? []).map((item) => ({ ...item, trustedPrimary: false })),
    ];
    return values.flatMap((item) => {
      const text = clean(item.text, maxLength);
      const key = text.toLowerCase();
      if (
        !text
        || seen.has(key)
        || (kind === "about" && (!isFirstPersonAboutCopy(text) || isAboutCoachingInstruction(text)))
        || (!item.trustedPrimary && !groundedCopy(text))
      ) return [];
      seen.add(key);
      const label = clean(item.label, 48) || `Option ${seen.size}`;
      return [{ id: `${kind}-option-${seen.size}`, label, text }];
    }).slice(0, maxItems);
  };
  const headlineOptions = groundedCopyOptions("headline", suggestedHeadline, candidate.headline_options);
  const aboutOptions = groundedCopyOptions("about", suggestedAbout, candidate.about_options);

  const seenChecklist = new Set<string>();
  const checklist = candidate.checklist.flatMap((item) => {
    const issue = clean(item.issue, 300);
    const suggestion = clean(item.suggestion, 1_200);
    const key = `${item.section}:${issue.toLowerCase()}`;
    if (!issue || !suggestion || !grounded(issue) || !grounded(suggestion) || seenChecklist.has(key)) return [];
    seenChecklist.add(key);
    return [{ ...item, issue, suggestion }];
  }).slice(0, 6);
  const reconciliationChecklist: LinkedInChecklistItem[] = copyBlockers.map((blocker) => ({
    section: blocker.section,
    priority: blocker.kind === "conflict" ? "high" : "medium",
    issue: clean(
      `${blocker.issue} Values under review: ${blocker.values.map((value) => `“${value}”`).join(" vs ")}.`,
      300,
    ),
    suggestion: clean(blocker.nextAction, 1_200),
  }));

  const postIdeas = unique([...(candidate.post_ideas ?? []), ...(fallback.post_ideas ?? [])]
    .map((idea) => clean(idea, 320))
    .filter((idea) => idea && groundedCopy(idea)))
    .slice(0, 3);
  const evidenceTopic = allowedSkills[0] ?? "a skill you can support with evidence";
  const safeFallbackPostIdeas = [
    `Plan a post that explains where ${evidenceTopic} appears in your work, then verify the example before publishing.`,
    `Choose one inspectable project before connecting it to ${evidenceTopic}; explain the problem and decisions only after the evidence matches.`,
    "Plan a post about the next skill you are learning, and add a truthful example before publishing.",
  ];
  const experienceRewrites = (candidate.experience_rewrites ?? []).flatMap((item) => {
    const source = clean(item.source, 600);
    const rewrite = clean(item.rewrite, 800);
    const reason = clean(item.reason, 240);
    if (
      !source
      || !rewrite
      || !reason
      || containsExcludedInference(source)
      || containsExcludedInference(reason)
      || containsBlockedClaim(source)
      || containsBlockedClaim(rewrite)
      // Connected evidence and target inputs can inform a rewrite, but they can
      // never masquerade as the LinkedIn line being edited.
      || !profileSourceLines.includes(source)
      || !groundedAgainst(rewrite, source, false)
      || !groundedAgainst(reason, source, false)
    ) return [];
    return [{ source, rewrite, reason }];
  }).slice(0, 3);
  const deterministicScore = Math.max(0, Math.min(100, Math.round(input.deterministicScore ?? audit.score)));
  const safeAuditChecks = audit.checks.map((check) => containsExcludedInference(check.evidence)
    ? { ...check, evidence: "Protected or personal wording was omitted from coaching evidence." }
    : check);
  const verdict = planningDraft
    ? "Proposed LinkedIn plan"
    : deterministicScore >= 80
      ? "Strong professional profile"
      : deterministicScore >= 60
        ? "Solid profile foundation"
        : "Needs focused improvements";
  const safeFallbackChecklist: LinkedInChecklistItem[] = [
    {
      section: "Headline",
      priority: "high",
      issue: planningDraft
        ? "Review the proposed headline against your current LinkedIn profile before publishing it."
        : "Make the headline reflect only professional skills supported by connected inspectable work evidence.",
      suggestion: safeFallbackHeadline,
    },
    {
      section: "About",
      priority: "medium",
      issue: planningDraft
        ? "Review the proposed About section against your current LinkedIn profile before publishing it."
        : "Use the About section to connect existing skills with visible project and experience evidence.",
      suggestion: safeFallbackAbout || "Connect inspectable work evidence before drafting new About copy.",
    },
  ];
  if (supportedMissing.length) {
    safeFallbackChecklist.push({
      section: "Skills",
      priority: "medium",
      issue: "Some independently supported skills are not visible in the LinkedIn evidence.",
      suggestion: `Add only supported skills: ${supportedMissing.join(", ")}.`,
    });
  }
  const baseChecklist = checklist.length ? checklist : safeFallbackChecklist;
  const finalChecklist = [...reconciliationChecklist, ...baseChecklist].filter((item) => {
    const key = `${item.section}:${item.issue.toLowerCase()}`;
    if (seenChecklist.has(`final:${key}`)) return false;
    seenChecklist.add(`final:${key}`);
    return true;
  }).slice(0, 6);

  return {
    score: deterministicScore,
    verdict,
    checklist: planningDraft
      ? [...reconciliationChecklist, ...safeFallbackChecklist].slice(0, 6)
      : finalChecklist,
    suggested_headline: suggestedHeadline,
    suggested_about: suggestedAbout,
    headline_options: headlineOptions,
    about_options: aboutOptions,
    missing_keywords: supportedMissing,
    breakdown: input.deterministicBreakdown ?? audit.breakdown,
    checks: safeAuditChecks,
    post_ideas: postIdeas.length === 3 ? postIdeas : safeFallbackPostIdeas,
    experience_rewrites: experienceRewrites,
    generation: { mode, ...(warning ? { warning } : {}) },
  };
}

function sanitizeLinkedInPromptEvidence(value: string): string {
  return value.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export type ReadmeInput = {
  name: string;
  title: string;
  description: string;
  skills: string[];
  fileTree: string[];
};

export async function generateReadme(input: ReadmeInput): Promise<string> {
  const serviceResult = await requestAiService<{ markdown: string }>(
    "/readme/generate",
    input,
    "/readme/generate",
    README_RESULT_SCHEMA,
  );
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

async function llmOptimizeResume(input: OptimizeInput): Promise<OptimizeResult> {
  const gaps = scoreResumeMatch(input); // deterministic gap analysis feeds the prompt
  return generateJSON<OptimizeResult>({
    feature: "resume_optimize",
    agent: "resume",
    ...registeredPrompt("resume.optimize"),
    prompt: [
      promptBlock("job_description", input.jdText, 14_000),
      promptBlock("resume", input.resumeText, 18_000),
      promptBlock("gap_analysis", `Matched: ${gaps.matched_skills.join(", ") || "none"}\nMissing: ${gaps.missing_skills.join(", ") || "none"}\nATS issues: ${gaps.ats_issues.join("; ") || "none"}`, 3_000),
      "Rewrite for the job. Integrate only supported role vocabulary. Keep each change note to one sentence.",
    ].join("\n\n"),
    schema: OPTIMIZE_RESULT_SCHEMA,
    maxTokens: 3_200,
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
    ...registeredPrompt("linkedin.analyze"),
    prompt: [
      promptBlock("linkedin_profile_draft", sanitizeLinkedInPromptEvidence(input.profileText), 12_000),
      isLinkedInPlanningDraft(input)
        ? promptBlock(
            "source_boundary",
            "This is proposed LinkedIn copy projected from the member's canonical Base Resume. It was not fetched or imported from LinkedIn and does not describe the current profile. Phrase findings as a plan to review. Never claim a section is currently present, missing, updated, verified on LinkedIn, or scored from live LinkedIn evidence.",
            1_200,
          )
        : "",
      input.deterministicContext
        ? promptBlock("deterministic_analysis_context", sanitizeLinkedInPromptEvidence(input.deterministicContext), 16_000)
        : input.resumeText
          ? promptBlock("authoritative_base_resume", sanitizeLinkedInPromptEvidence(input.resumeText), 8_000)
          : "",
      input.resumeRole
        ? promptBlock("explicit_resume_role", sanitizeLinkedInPromptEvidence(input.resumeRole), 500)
        : "",
      input.copyPolicy?.blockers.length
        ? promptBlock(
            "copy_blockers",
            `${sanitizeLinkedInPromptEvidence(JSON.stringify(input.copyPolicy))}\nThese values are diagnostic context only. Do not use a blocked value in generated headline, About, post, or experience copy. Return the blocker as a checklist task instead.`,
            6_000,
          )
        : "",
      !input.deterministicContext && input.githubEvidence ? promptBlock("github_public_evidence", sanitizeLinkedInPromptEvidence(input.githubEvidence), 3_000) : "",
      promptBlock(
        "independently_supported_skill_allowlist",
        [
          `Supported by one or more inspectable artifacts: ${linkedInSupportedSkillAllowlist(input).join(", ") || "none"}.`,
          `Verified by at least two distinct inspectable artifacts: ${linkedInVerifiedSkillAllowlist(input).join(", ") || "none"}.`,
          "A supported-only skill must never be described as verified. A missing supported skill is a proposed addition, not a current-profile skill.",
        ].join("\n"),
        2_000,
      ),
      input.targetPosition || input.targetCompetencies?.length
        ? promptBlock(
            "relevance_only_target_context",
            `Target position: ${sanitizeLinkedInPromptEvidence(input.targetPosition ?? "not supplied")}\nTarget competencies: ${(input.targetCompetencies ?? []).map(sanitizeLinkedInPromptEvidence).join(", ") || "not supplied"}\nThis block controls relevance only. It is not evidence that the member has a title, skill, responsibility, or achievement.`,
            2_000,
          )
        : "",
      promptBlock(
        "deterministic_audit",
        `Fixed score: ${input.deterministicScore ?? audit.score}/100\n${failedChecks.length ? failedChecks.join("\n") : "All structural checks passed."}`,
        3_500,
      ),
      isLinkedInPlanningDraft(input)
        ? "Improve only the proposed Resume-derived LinkedIn draft. Treat every output as copy to verify before publishing, never as an observation of the current LinkedIn profile. Return the fixed planning score unchanged."
        : "Improve only the supplied LinkedIn draft. Follow the source authority and output rules from the system instruction. Return the fixed score unchanged.",
    ].filter(Boolean).join("\n\n"),
    schema: LINKEDIN_RESULT_SCHEMA,
    maxTokens: 2_200,
  });
  return result;
}

async function llmGenerateReadme(input: ReadmeInput): Promise<string> {
  const markdown = await generateText({
    feature: "github_readme",
    agent: "github",
    ...registeredPrompt("github.project_readme"),
    prompt: promptBlock("project", `Name: ${input.name}\nTitle: ${input.title}\nDescription: ${input.description}\nTech stack: ${input.skills.join(", ") || "not provided"}\nFiles:\n${input.fileTree.map((file) => `- ${file}`).join("\n") || "none"}`, 14_000),
    maxTokens: 2_000,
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
    APPLICATION_KIT_SCHEMA,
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
    INTERVIEW_PREP_SCHEMA,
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
    ...registeredPrompt("interview.prepare"),
    prompt: [
      promptBlock("target", `Role: ${role}${company ? `\nCompany: ${company}` : ""}`, 500),
      promptBlock("job_description", input.jdText, 14_000),
      promptBlock("resume", input.resumeText, 18_000),
      promptBlock("gap_analysis", `Matched: ${gaps.matched_skills.join(", ") || "none"}\nMissing: ${gaps.missing_skills.join(", ") || "none"}`, 2_000),
    ].join("\n\n"),
    schema: INTERVIEW_PREP_SCHEMA,
    maxTokens: 2_600,
  });
}

async function llmGenerateApplicationKit(input: ApplicationKitInput): Promise<ApplicationKit> {
  const gaps = scoreResumeMatch(input); // deterministic gap analysis feeds the prompt
  const company = input.company?.trim() || "";
  const role = input.roleTitle?.trim() || firstLine(input.jdText) || "the advertised role";
  return generateJSON<ApplicationKit>({
    feature: "application_kit",
    agent: "job_description",
    ...registeredPrompt("application.kit"),
    prompt: [
      promptBlock("target", `Role: ${role}${company ? `\nCompany: ${company}` : ""}`, 500),
      promptBlock("job_description", input.jdText, 14_000),
      promptBlock("resume", input.resumeText, 18_000),
      promptBlock("gap_analysis", `Matched: ${gaps.matched_skills.join(", ") || "none"}\nMissing: ${gaps.missing_skills.join(", ") || "none"}`, 2_000),
    ].join("\n\n"),
    schema: APPLICATION_KIT_SCHEMA,
    maxTokens: 4_200,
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
  document?: CanonicalResumeDocument;
  now?: Date;
  targetRole?: string | null;
}): Promise<CheckResult[]> {
  if (isLocalPlaywrightRuntime()) return [];
  if (!(await isLlmConfigured())) return []; // free rule report stands alone

  const now = input.now ?? new Date();
  const s = input.document ? structureCanonicalResume(input.document) : structureResume(input.resumeText);
  const timeline = analyzeTimeline(s.experience, now);
  const facts = timeline.length ? timeline.map((t) => `- ${t.detail} (${t.raw})`).join("\n") : "- none detected";
  const today = now.toISOString().slice(0, 10);
  const targetRole = input.targetRole?.trim() || "the candidate's target role";

  let out: RedFlagsRaw;
  try {
    out = await generateJSON<RedFlagsRaw>({
      feature: "resume_check",
      agent: "resume",
      ...registeredPrompt("resume.red_flags"),
      prompt: [
        promptBlock("assessment_context", `Target role: ${targetRole}\nToday: ${today}`, 500),
        promptBlock("timeline_facts", facts, 4_000),
        promptBlock("resume", input.resumeText, 18_000),
        `Return a credibility verdict under 12 words, up to 4 trust signals, up to 5 credibility risks, and up to 5 interview risks for ${targetRole}.`,
      ].join("\n\n"),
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
      maxTokens: 1_800,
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
    findingCount: cred.risks.length,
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
    findingCount: out.interview_risks.length,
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
      ...registeredPrompt("resume.line_rewrite"),
      prompt: [
        promptBlock("rewrite_request", `Kind: ${input.kind}\nText: ${clean}`, 2_500),
        input.jdText ? promptBlock("job_description", input.jdText, 4_000) : "",
      ].filter(Boolean).join("\n\n"),
      schema: {
        type: "object",
        properties: { improved: { type: "string" } },
        required: ["improved"],
        additionalProperties: false,
      },
      maxTokens: 220,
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
  if (isLocalPlaywrightRuntime()) return buildDevelopmentResumeImprovement(input);
  if (!(await isLlmConfigured())) {
    if (!developmentFallbackAllowed()) throw new AiBusyError();
    return buildDevelopmentResumeImprovement(input);
  }
  try {
    const groundedEvidence = input.evidence.map((claim) => [
      `Claim: ${claim.claim} | Status: ${claim.status} | Confidence: ${claim.confidence}%`,
      ...claim.sources.filter((source) => source.source !== "applications" && source.status === "found").map((source) => `${source.source}: ${source.summary}${source.evidence.length ? ` | ${source.evidence.join(" | ")}` : ""}`),
    ].join("\n")).join("\n\n");
    const confirmedFacts = input.confirmedFacts.map((fact) => `${fact.label}: ${fact.value}`).join("\n");
    const raw = await generateJSON<ResumeImprovementRaw>({
      feature: "resume_optimize",
      agent: "resume",
      ...registeredPrompt("resume.improvement"),
      prompt: [
        promptBlock("request", `Technique: ${input.technique}\nKind: ${input.kind}\nSummary style: ${input.summaryStyle}\nProblem: ${input.recommendation.problem}\nWhy: ${input.recommendation.whyItMatters}\nAction: ${input.recommendation.action}`, 3_000),
        promptBlock("current_content", input.target.currentContent || "No current content was detected.", 6_000),
        promptBlock("resume_context", input.resumeContext, 16_000),
        input.targetRole ? promptBlock("target_role", input.targetRole, 500) : "",
        input.jobDescription ? promptBlock("job_description", input.jobDescription, 12_000) : "",
        groundedEvidence ? promptBlock("verified_candidate_evidence", groundedEvidence, 6_000) : "",
        confirmedFacts ? promptBlock("user_confirmed_facts", confirmedFacts, 3_000) : "",
        input.missingDetails ? promptBlock("confirmed_details", input.missingDetails, 2_000) : "",
      ].filter(Boolean).join("\n\n"),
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
      maxTokens: input.kind === "summary" ? 1_200 : 700,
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
  const confirmed = input.confirmedFacts.map((fact) => fact.value).join("; ") || input.missingDetails;
  if (confirmed && /\[[^\]]+\]/.test(suggestedContent)) {
    suggestedContent = `${current.replace(/[.;\s]+$/, "")}, with ${confirmed.replace(/[.;\s]+$/, "")}.`;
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
      ...registeredPrompt("project.classify"),
      prompt: [
        promptBlock("file_list", fileList, 5_000),
        promptBlock("file_samples", sample.join("\n\n"), 10_000),
      ].join("\n\n"),
      maxTokens: 600,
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
    ...registeredPrompt("github.profile_readme"),
    prompt: promptBlock("github_profile", `Username: ${input.username}\nLanguages: ${input.languages.join(", ") || "unknown"}\nRepositories:\n${repoLines || "none"}${input.gaps?.length ? `\nProfile gaps to address subtly: ${input.gaps.join("; ")}` : ""}`, 12_000),
    maxTokens: 1_400,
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
      ...registeredPrompt("cover_letter.generate"),
      prompt: [
        promptBlock("target", `Role: ${role}${company ? `\nCompany: ${company}` : ""}`, 500),
        promptBlock("job_description", input.jdText, 14_000),
        promptBlock("resume", input.resumeText, 18_000),
      ].join("\n\n"),
      maxTokens: 900,
    });
  } catch (e) {
    if (e instanceof AiBusyError) throw e;
    console.error("[ai] generateCoverLetter failed:", e);
    throw new AiBusyError();
  }
}
