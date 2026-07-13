export type ResumeOnboardingAnswers = {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
  targetRole: string;
  summary: string;
  skills: string;
  experience: string;
  projects: string;
  education: string;
};

export type ResumeBuilderSourceId = "profile" | "linkedin" | "github" | "projects" | "applications";
export type ResumeBuilderSourceSignal = {
  id: ResumeBuilderSourceId;
  label: string;
  status: "ready" | "connected" | "missing";
  detail: string;
  evidenceCount: number;
  updatedAt: string | null;
  href: string;
};
export type ResumeBuilderSourceRecommendation = {
  id: string;
  title: string;
  detail: string;
  href: string | null;
};
export type ResumeBuilderSourceContext = {
  generatedAt: string;
  detectedAnswers: ResumeOnboardingAnswers;
  sources: ResumeBuilderSourceSignal[];
  recommendations: ResumeBuilderSourceRecommendation[];
  coverage: number;
};

export const EMPTY_RESUME_ONBOARDING: ResumeOnboardingAnswers = {
  fullName: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  github: "",
  portfolio: "",
  targetRole: "",
  summary: "",
  skills: "",
  experience: "",
  projects: "",
  education: "",
};

export function buildOnboardingResumeMarkdown(input: ResumeOnboardingAnswers): string {
  const lines = [`# ${clean(input.fullName) || "Resume"}`];
  const targetRole = clean(input.targetRole);
  if (targetRole) lines.push(targetRole);
  const contact = [input.email, input.phone, input.location, input.linkedin, input.github, input.portfolio]
    .map(clean)
    .filter(Boolean);
  if (contact.length) lines.push(contact.join(" | "));
  section(lines, "Professional Summary", input.summary);
  section(lines, "Skills", input.skills);
  section(lines, "Experience", input.experience);
  section(lines, "Projects", input.projects);
  section(lines, "Education", input.education);
  return lines.join("\n\n").trim();
}

export function missingOnboardingSections(input: ResumeOnboardingAnswers): string[] {
  const missing: string[] = [];
  if (!clean(input.summary)) missing.push("Professional Summary");
  if (!clean(input.skills)) missing.push("Skills");
  if (!clean(input.experience)) missing.push("Experience");
  if (!clean(input.projects)) missing.push("Projects");
  if (!clean(input.education)) missing.push("Education");
  return missing;
}

export function mergeDetectedResumeAnswers(
  current: ResumeOnboardingAnswers,
  detected: ResumeOnboardingAnswers,
): ResumeOnboardingAnswers {
  return Object.fromEntries(
    Object.keys(EMPTY_RESUME_ONBOARDING).map((key) => {
      const field = key as keyof ResumeOnboardingAnswers;
      return [field, current[field].trim() || detected[field].trim()];
    }),
  ) as ResumeOnboardingAnswers;
}

export function detectedResumeFieldCount(input: ResumeOnboardingAnswers): number {
  return Object.values(input).filter((value) => value.trim().length > 0).length;
}

export function onboardingAnswerIsValid(key: keyof ResumeOnboardingAnswers, value: string): boolean {
  const next = clean(value);
  if (key === "fullName") return next.length >= 2;
  if (key === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next);
  if (key === "targetRole") return next.length >= 2;
  if (["linkedin", "github", "portfolio"].includes(key) && next) {
    try {
      const url = new URL(/^https?:\/\//i.test(next) ? next : `https://${next}`);
      if (!/^https?:$/.test(url.protocol)) return false;
      if (key === "linkedin") return /(^|\.)linkedin\.com$/i.test(url.hostname);
      if (key === "github") return /(^|\.)github\.com$/i.test(url.hostname);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function section(lines: string[], heading: string, value: string): void {
  const content = cleanMultiline(value);
  if (content) lines.push(`## ${heading}\n\n${content}`);
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function cleanMultiline(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}
