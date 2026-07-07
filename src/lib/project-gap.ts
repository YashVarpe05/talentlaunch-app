// ─────────────────────────────────────────────────────────────────────
// Project-gap analysis (deterministic, pure).
//
// The #1 fresher signal recruiters check is projects. This compares the
// resume's Projects section against the JD's required skills: if the JD
// asks for skills no project demonstrates, we recommend ready-to-push
// portfolio templates (lib/projects.ts) that close exactly that gap —
// feeding the GitHub auto-setup feature (Full Package plan).
// ─────────────────────────────────────────────────────────────────────

import type { Category } from "./ai";
import { parseResume } from "./resume-parse";
import { PROJECT_TEMPLATES } from "./projects";
import { textHasSkill } from "./skill-match";

/** Client-safe template recommendation — no file contents. */
export type ProjectRecommendation = {
  id: string;
  category: Category;
  title: string;
  description: string;
  skills: string[];
  covers: string[]; // which gap skills this template demonstrates
  fileCount: number;
};

export type ProjectSuggestion = {
  has_projects_section: boolean;
  gap_skills: string[]; // JD skills the projects don't demonstrate
  templates: ProjectRecommendation[];
};

/**
 * Returns a suggestion when the resume's projects leave JD skills
 * undemonstrated — or null when projects already cover the JD (no card).
 */
export function analyzeProjectGap(opts: {
  resumeText: string;
  jdSkills: string[];
  category?: Category;
}): ProjectSuggestion | null {
  const { resumeText, jdSkills, category } = opts;
  if (jdSkills.length === 0) return null;

  const parsed = parseResume(resumeText);
  const projectSections = parsed.sections.filter((s) => s.kind === "projects");
  const hasProjects = projectSections.length > 0;
  const projectsText = projectSections
    .flatMap((s) => [s.heading, ...s.lines])
    .join(" ")
    .toLowerCase();

  // Same word-boundary matching as the skill scorer — consistent with how
  // matched/missing skills were computed.
  const gapSkills = hasProjects
    ? jdSkills.filter((s) => !textHasSkill(projectsText, s))
    : [...jdSkills];
  if (hasProjects && gapSkills.length === 0) return null;

  const gapSet = new Set(gapSkills.map((s) => s.toLowerCase()));
  const covers = (skills: string[]) => skills.filter((s) => gapSet.has(s.toLowerCase()));

  // Rank every template by how many gap skills it closes; prefer the
  // student's chosen track on ties.
  const ranked = [...PROJECT_TEMPLATES]
    .map((t) => ({ template: t, covered: covers(t.skills) }))
    .sort(
      (a, b) =>
        b.covered.length - a.covered.length ||
        Number(b.template.category === category) - Number(a.template.category === category),
    );

  // Recommend templates that close ≥1 gap skill. If none do but the resume
  // has no Projects section, any solid project beats none. If none do and a
  // gap exists, still return the gap (templates empty) — naming the gap is
  // honest value even when we can't one-click close it yet.
  const pool = ranked.filter((r) => r.covered.length > 0);
  const chosen = (pool.length > 0 ? pool : hasProjects ? [] : ranked).slice(0, 2);

  return {
    has_projects_section: hasProjects,
    gap_skills: gapSkills,
    templates: chosen.map(({ template, covered }) => ({
      id: template.id,
      category: template.category,
      title: template.title,
      description: template.description,
      skills: template.skills,
      covers: covered,
      fileCount: template.files.length + 1, // + generated README
    })),
  };
}
