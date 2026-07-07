// ─────────────────────────────────────────────────────────────────────
// Peer Benchmarking (pure, no AI) — Enhancv-style.
//
// Detects the role the resume is targeting (from its own skills), compares
// against the core skills peers in that track are expected to show, and
// estimates a seniority/experience band from the dated roles. Deterministic
// so it's instant and free — no LLM needed for a benchmark.
// ─────────────────────────────────────────────────────────────────────

import type { Category } from "./ai";
import { textHasSkill } from "./skill-match";
import { ymOrdinal, nowOrdinal, type ExperienceEntry } from "./resume-structured";

// Core skills a recruiter expects to see for each track. Kept deliberately
// small — these are the "table stakes", not an exhaustive list.
export const REFERENCE_SKILLS: Record<Category, string[]> = {
  web_dev: ["HTML", "CSS", "JavaScript", "React", "Node.js", "REST APIs", "SQL", "Git", "TypeScript", "Responsive Design"],
  dsa: ["Data Structures", "Algorithms", "C++", "Java", "Python", "System Design", "Git", "OOP", "Problem Solving", "SQL"],
  ai_ml: ["Python", "Machine Learning", "Deep Learning", "pandas", "NumPy", "scikit-learn", "NLP", "Data Analysis", "Git", "SQL"],
};

const TRACK_LABEL: Record<Category, string> = {
  web_dev: "Web Development",
  dsa: "Software Engineering (DSA)",
  ai_ml: "AI / ML",
};

export type SeniorityBand = "Student / Entry level" | "Junior" | "Mid-level" | "Senior";

export type PeerBenchmark = {
  track: Category;
  trackLabel: string;
  coreSkills: string[];
  present: string[];
  missing: string[];
  coverage: number; // 0–1
  seniority: SeniorityBand;
  monthsExperience: number;
};

/** Pick the track whose reference skills the resume covers best. */
export function detectTrack(text: string): Category {
  let best: Category = "web_dev";
  let bestScore = -1;
  for (const track of Object.keys(REFERENCE_SKILLS) as Category[]) {
    const score = REFERENCE_SKILLS[track].filter((s) => textHasSkill(text, s)).length;
    if (score > bestScore) {
      bestScore = score;
      best = track;
    }
  }
  return best;
}

/** Total months across dated roles (fixed-term summed; "Present" → now). */
export function totalExperienceMonths(experience: ExperienceEntry[], now = new Date()): number {
  const nowOrd = nowOrdinal(now);
  let months = 0;
  for (const e of experience) {
    if (!e.range) continue;
    const start = ymOrdinal(e.range.start);
    const end = e.range.isPresent ? nowOrd : e.range.end ? ymOrdinal(e.range.end) : start;
    // Ignore future-dated garbage (start after now) — it's an error, not tenure.
    if (start > nowOrd) continue;
    months += Math.max(0, end - start);
  }
  return months;
}

function estimateSeniority(
  experience: ExperienceEntry[],
  months: number,
  graduationYear: number | null,
  now: Date,
): SeniorityBand {
  // Not yet graduated → student, regardless of club-role tenure. This also
  // stops a volunteer "Club Lead" title from reading as a senior engineer.
  if (graduationYear && graduationYear > now.getFullYear()) return "Student / Entry level";

  // Senior TITLES only — "Club Lead"/"Team Lead" are excluded (a bare "lead"
  // is too broad); and a title only counts when backed by real tenure.
  const hasSeniorTitle =
    /\b(senior|principal|staff|director|vp|head of|engineering lead|tech lead|architect)\b/i.test(
      experience.map((e) => e.header).join(" "),
    ) || /\bmanager\b/i.test(experience.map((e) => e.header).join(" "));

  if (months >= 60 || (hasSeniorTitle && months >= 24)) return "Senior";
  if (months >= 24) return "Mid-level";
  if (months >= 6) return "Junior";
  return "Student / Entry level";
}

export function benchmarkResume(opts: {
  skillText: string; // resume text to scan for skills (skills + bullets + projects)
  experience: ExperienceEntry[];
  graduationYear?: number | null;
  now?: Date;
}): PeerBenchmark {
  const now = opts.now ?? new Date();
  const track = detectTrack(opts.skillText);
  const coreSkills = REFERENCE_SKILLS[track];
  const present = coreSkills.filter((s) => textHasSkill(opts.skillText, s));
  const missing = coreSkills.filter((s) => !present.includes(s));
  const monthsExperience = totalExperienceMonths(opts.experience, now);

  return {
    track,
    trackLabel: TRACK_LABEL[track],
    coreSkills,
    present,
    missing,
    coverage: coreSkills.length ? present.length / coreSkills.length : 0,
    seniority: estimateSeniority(opts.experience, monthsExperience, opts.graduationYear ?? null, now),
    monthsExperience,
  };
}
