import type { JobMatchIntelligence } from "./resume-job-intelligence";

export type BuilderJobTargetSource = "application" | "practice";

export type BuilderJobTarget = {
  id: string;
  source: BuilderJobTargetSource;
  applicationId: string | null;
  roleTitle: string;
  company: string;
  companyType: string;
  jobDescription: string;
  fit: JobMatchIntelligence;
  fitLabel: "Strong fit" | "Possible fit" | "Stretch target";
  whyFit: string;
  disclaimer: string;
  updatedAt: string | null;
};

export function builderJobFitLabel(score: number): BuilderJobTarget["fitLabel"] {
  return score >= 75 ? "Strong fit" : score >= 55 ? "Possible fit" : "Stretch target";
}

export function describeBuilderJobFit(fit: JobMatchIntelligence): string {
  const supported = fit.matchedSkills.length;
  const requiredGaps = fit.missingRequiredSkills.length;
  if (supported && !requiredGaps) return `${supported} role skills have visible Resume evidence and no required skill gap was detected.`;
  if (supported) return `${supported} role skills have visible Resume evidence; ${requiredGaps} required ${requiredGaps === 1 ? "skill needs" : "skills need"} truthful evidence.`;
  return "The current Resume has limited visible evidence for this role, so treat it as a longer-term target.";
}
