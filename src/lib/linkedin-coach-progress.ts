export const LINKEDIN_COACH_STEP_DECISIONS = [
  "add_to_checklist",
  "keep_current",
  "confirmed",
] as const;

export type LinkedInCoachStepDecision = (typeof LINKEDIN_COACH_STEP_DECISIONS)[number];

export type LinkedInCoachStepProgress = Record<
  string,
  { decision: LinkedInCoachStepDecision; updatedAt: string }
>;

export function isLinkedInCoachStepDecision(value: unknown): value is LinkedInCoachStepDecision {
  return typeof value === "string"
    && LINKEDIN_COACH_STEP_DECISIONS.some((decision) => decision === value);
}

export function isLinkedInCoachStepDecisionAllowed(
  status: "pass" | "warning" | "info" | "unknown",
  decision: LinkedInCoachStepDecision,
): boolean {
  return decision !== "confirmed" || status === "pass";
}
