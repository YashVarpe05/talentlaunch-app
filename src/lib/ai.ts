// ─────────────────────────────────────────────────────────────────────
// AI service contract (the seam between full-stack and the Python agent).
//
// Until AI_SERVICE_URL is set, a local MOCK runs so the whole flow works
// end-to-end. When the Python service is live, set AI_SERVICE_URL (+ token)
// and these functions call it instead — the rest of the app never changes.
// ─────────────────────────────────────────────────────────────────────

export type Category = "dsa" | "web_dev" | "ai_ml";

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
};

export type MatchInput = {
  resumeText: string;
  jdText: string;
  category?: Category;
};

import { generateJSON, generateText, llmConfigured } from "./llm";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL;
const AI_SERVICE_TOKEN = process.env.AI_SERVICE_TOKEN;
// Resolution order: external AI service (override) → in-house LLM → mock.
export const USING_MOCK_AI = !AI_SERVICE_URL && !llmConfigured;

export async function matchResume(input: MatchInput): Promise<MatchResult> {
  if (AI_SERVICE_URL) {
    const res = await fetch(`${AI_SERVICE_URL}/match`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(AI_SERVICE_TOKEN ? { "X-Internal-Token": AI_SERVICE_TOKEN } : {}),
      },
      body: JSON.stringify({
        resume_text: input.resumeText,
        jd_text: input.jdText,
        category: input.category,
      }),
    });
    if (!res.ok) throw new Error(`AI service /match failed: ${res.status}`);
    return (await res.json()) as MatchResult;
  }
  return mockMatch(input);
}

// ── Mock implementation ─────────────────────────────────────────────
const SKILLS = [
  "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express",
  "FastAPI", "Flask", "Django", "AWS", "Docker", "Kubernetes", "CI/CD", "Linux",
  "Git", "SQL", "PostgreSQL", "MongoDB", "Redis", "GraphQL", "REST APIs",
  "Machine Learning", "Deep Learning", "NLP", "TensorFlow", "PyTorch",
  "scikit-learn", "pandas", "NumPy", "Data Structures", "Algorithms",
  "System Design", "Java", "C++", "Go", "HTML", "CSS", "Tailwind",
];

const STOP = new Set([
  "the","and","for","with","you","your","this","that","are","our","will","have",
  "from","they","their","has","was","but","not","all","can","who","what","when",
  "job","role","work","team","experience","years","skills","ability","strong",
]);

function findSkills(text: string): string[] {
  const t = text.toLowerCase();
  return SKILLS.filter((s) => t.includes(s.toLowerCase()));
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

function mockMatch(input: MatchInput): MatchResult {
  const { resumeText, jdText } = input;
  const required = findSkills(jdText);
  const candidate = findSkills(resumeText);
  const candSet = new Set(candidate);

  const matched = required.filter((s) => candSet.has(s));
  const missing = required.filter((s) => !candSet.has(s));
  const matchedRatio = required.length ? matched.length / required.length : 0.5;

  const kw = jaccard(tokens(resumeText), tokens(jdText));

  // experience: compare "N years" in JD vs the longest year-range hinted in resume
  const reqYears = Number(/(\d+)\+?\s*years?/i.exec(jdText)?.[1] ?? 0);
  const hasYears = /\b(20\d\d)\b/.test(resumeText);
  const expRatio = reqYears === 0 ? (hasYears ? 0.8 : 0.5) : hasYears ? 0.7 : 0.3;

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

  const atsIssues = checkAts(resumeText);

  return {
    jd_title: firstLine(jdText) || "Software Engineer",
    total_score: total,
    verdict: total >= 85 ? "Great Match" : total >= 70 ? "Good Match" : "Needs Improvement",
    breakdown,
    matched_skills: matched,
    missing_skills: missing,
    is_ats_friendly: atsIssues.length === 0,
    ats_issues: atsIssues,
  };
}

function checkAts(resumeText: string): string[] {
  const issues: string[] = [];
  const t = resumeText.toLowerCase();
  const headings = ["experience", "education", "skills", "summary", "projects"];
  if (headings.filter((h) => t.includes(h)).length < 3) {
    issues.push("Missing standard section headings (Experience, Skills, Education).");
  }
  if (!/[\w.-]+@[\w.-]+\.\w+/.test(resumeText)) {
    issues.push("No email address detected — recruiters and ATS look for one.");
  }
  if (resumeText.replace(/\s/g, "").length < 400) {
    issues.push("Resume text looks thin — it may be image-based (ATS can't read it).");
  }
  return issues;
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
  if (AI_SERVICE_URL) {
    const res = await fetch(`${AI_SERVICE_URL}/resume/optimize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(AI_SERVICE_TOKEN ? { "X-Internal-Token": AI_SERVICE_TOKEN } : {}),
      },
      body: JSON.stringify({
        resume_text: input.resumeText,
        jd_text: input.jdText,
        category: input.category,
      }),
    });
    if (!res.ok) throw new Error(`AI service /resume/optimize failed: ${res.status}`);
    return (await res.json()) as OptimizeResult;
  }
  if (llmConfigured) {
    try {
      return await llmOptimizeResume(input);
    } catch (e) {
      console.error("[ai] LLM optimize failed — falling back to mock:", e);
    }
  }
  return mockOptimize(input);
}

function mockOptimize(input: OptimizeInput): OptimizeResult {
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
  const metrics = ["cutting latency 30%", "boosting throughput 2x", "reducing errors 40%", "saving 10+ hours/week"];
  const verb = verbs[text.length % verbs.length];
  const metric = metrics[text.length % metrics.length];
  const body = text.replace(/^(i|we)\s+/i, "").replace(/\.$/, "");
  return `${verb} ${lowerFirst(body)} using ${skill}, ${metric}.`;
}

function guessName(text: string): string {
  const first = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0 && l.length < 40 && !/@|\d{3}/.test(l));
  return first ?? "Your Name";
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
  jdText: string;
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
};

export async function analyzeLinkedIn(input: LinkedInInput): Promise<LinkedInResult> {
  if (AI_SERVICE_URL) {
    const res = await fetch(`${AI_SERVICE_URL}/linkedin/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(AI_SERVICE_TOKEN ? { "X-Internal-Token": AI_SERVICE_TOKEN } : {}),
      },
      body: JSON.stringify({
        profile_text: input.profileText,
        jd_text: input.jdText,
        category: input.category,
      }),
    });
    if (!res.ok) throw new Error(`AI service /linkedin/analyze failed: ${res.status}`);
    return (await res.json()) as LinkedInResult;
  }
  if (llmConfigured) {
    try {
      return await llmAnalyzeLinkedIn(input);
    } catch (e) {
      console.error("[ai] LLM LinkedIn analysis failed — falling back to mock:", e);
    }
  }
  return mockLinkedIn(input);
}

function mockLinkedIn(input: LinkedInInput): LinkedInResult {
  const { profileText, jdText } = input;
  const required = findSkills(jdText);
  const profileSkills = findSkills(profileText);
  const profSet = new Set(profileSkills);
  const missing = required.filter((s) => !profSet.has(s));
  const title = firstLine(jdText) || "your target role";

  const skillRatio = required.length ? (required.length - missing.length) / required.length : 0.5;
  const kw = jaccard(tokens(profileText), tokens(jdText));
  const hasAbout = /\b(about|summary)\b/i.test(profileText);
  const titleWords = title.split(/\s+/).filter((w) => w.length > 3);
  const headlineHasRole = titleWords.some((w) => profileText.toLowerCase().includes(w.toLowerCase()));

  const score = round(
    Math.min(100, skillRatio * 50 + kw * 30 + (hasAbout ? 10 : 0) + (headlineHasRole ? 10 : 0)),
  );

  const profTok = tokens(profileText);
  const missingKw = [...tokens(jdText)].filter((t) => !profTok.has(t) && t.length > 3).slice(0, 8);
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
  if (AI_SERVICE_URL) {
    const res = await fetch(`${AI_SERVICE_URL}/readme/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(AI_SERVICE_TOKEN ? { "X-Internal-Token": AI_SERVICE_TOKEN } : {}),
      },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`AI service /readme/generate failed: ${res.status}`);
    const data = await res.json();
    return data.markdown as string;
  }
  if (llmConfigured) {
    try {
      return await llmGenerateReadme(input);
    } catch (e) {
      console.error("[ai] LLM README generation failed — falling back to mock:", e);
    }
  }
  return mockReadme(input);
}

function mockReadme({ name, title, description, skills, fileTree }: ReadmeInput): string {
  const badges = skills
    .slice(0, 5)
    .map((s) => `![${s}](https://img.shields.io/badge/-${encodeURIComponent(s)}-3d81e3?style=flat-square)`)
    .join(" ");
  const stackRows = skills.map((s) => `| ${s} | Core ${s} usage throughout the project |`).join("\n");
  const tree = fileTree.map((f) => `├── ${f}`).join("\n");
  const runner = fileTree.some((f) => f.endsWith(".py"))
    ? "pip install -r requirements.txt"
    : "npm install";
  const start = fileTree.some((f) => f === "app.py")
    ? fileTree.some((f) => f.includes("streamlit") || name.includes("dashboard"))
      ? "streamlit run app.py"
      : "uvicorn app:app --reload"
    : fileTree.some((f) => f.endsWith(".html"))
      ? "open index.html in your browser"
      : "npm start";

  return `# ${title}

${badges}

## Overview

${description}

## Features

- Clean, well-documented implementation designed for readability
- Tests included — run them to see the behavior end to end
- Zero-bloat dependency footprint; easy to set up locally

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

## Interview Q&A

**Q: Why did you structure the project this way?**
A: Separation of concerns — core logic is isolated from the interface layer, which makes it independently testable.

**Q: What was the hardest part?**
A: Getting the core algorithm right with edge cases; the tests document those cases.

**Q: How would you scale this?**
A: Swap the in-memory layer for a persistent store, add caching for hot paths, and containerize for horizontal scaling.

## License

MIT
`;
}

// ─────────────────────────────────────────────────────────────────────
// In-house LLM implementations (Phase 6). Active when ANTHROPIC_API_KEY
// is set; callers fall back to the mocks above on any failure.
// Note: matchResume stays deterministic on purpose — scoring must be
// instant, explainable and free (it re-runs on every editor keystroke).
// ─────────────────────────────────────────────────────────────────────

const HONESTY_RULES = `HARD RULES — NEVER VIOLATE:
- Never invent employers, job titles, dates, degrees, or certifications that are not in the source resume.
- Never fabricate metrics. If a bullet needs a number the source doesn't provide, write a bracketed placeholder like [X%] or [N users] for the candidate to fill in.
- You may reframe, reorder and strengthen wording of real experience, and add missing JD keywords ONLY where the candidate plausibly has that exposure (e.g. in Skills) — never as claimed work history.`;

async function llmOptimizeResume(input: OptimizeInput): Promise<OptimizeResult> {
  const gaps = mockMatch(input); // deterministic gap analysis feeds the prompt
  return generateJSON<OptimizeResult>({
    system: `You are an expert resume writer for Indian campus placements and early-career tech hiring. You rewrite resumes to be ATS-safe and tightly matched to a specific job description.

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

Rewrite the resume for this exact job. In "changes", list the concrete edits you made (one short sentence each).`,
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

async function llmAnalyzeLinkedIn(input: LinkedInInput): Promise<LinkedInResult> {
  return generateJSON<LinkedInResult>({
    system: `You are a LinkedIn optimization expert for students and early-career developers targeting tech roles in India. Recruiters find candidates via keyword search (headline and Skills weigh heaviest) and judge them in seconds via the headline and About section.

Score the profile 0-100 against the target job description. Produce a prioritized, concrete checklist — every suggestion must be copy-paste ready, not generic advice.

${HONESTY_RULES}`,
    prompt: `TARGET JOB DESCRIPTION:
${input.jdText}

CANDIDATE'S LINKEDIN PROFILE (extracted from their profile PDF):
${input.profileText}

Analyze and return: a 0-100 score, a short verdict, a prioritized checklist (Headline/About/Skills/Keywords/Experience sections, high/medium/low priority, each with the issue and a copy-ready suggestion), a suggested headline (max 220 chars, format: Role | key skills | hook), a suggested About section (first person, 3-5 sentences, keyword-rich, no clichés), and the missing keywords.`,
    schema: {
      type: "object",
      properties: {
        score: { type: "number" },
        verdict: { type: "string" },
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
      },
      required: ["score", "verdict", "checklist", "suggested_headline", "suggested_about", "missing_keywords"],
      additionalProperties: false,
    },
  });
}

async function llmGenerateReadme(input: ReadmeInput): Promise<string> {
  const markdown = await generateText({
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
