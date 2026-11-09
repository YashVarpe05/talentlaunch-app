import { canonicalSkillName } from "../resume-skill-taxonomy";

export type LearningResourceKind = "video" | "course" | "certification" | "path" | "docs";
export type LearningResourceLevel = "beginner" | "intermediate" | "advanced";

/** One row of `learning_resources`, in application shape. */
export type LearningResource = {
  provider: string;
  externalId: string;
  title: string;
  url: string;
  kind: LearningResourceKind;
  skills: string[];
  level: LearningResourceLevel | null;
  isFree: boolean;
  hasCertificate: boolean;
  durationMinutes: number | null;
  publishedAt: string | null;
  lastVerifiedAt: string | null;
  metadata: Record<string, string | number | boolean | null>;
};

/**
 * The form a skill is stored and matched in. Taxonomy skills resolve to their
 * canonical name; role-baseline skills the taxonomy does not know ("Cloud",
 * "AI") keep their own spelling so a gap and a resource still meet.
 */
export function learningSkillName(value: string): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  return canonicalSkillName(trimmed) ?? trimmed;
}

export function learningSkillKey(value: string): string {
  return learningSkillName(value).toLowerCase();
}

export function uniqueLearningSkills(values: Iterable<string>): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const name = learningSkillName(value);
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()];
}
