export const LINKEDIN_COACH_STEP_DECISIONS = [
  "add_to_checklist",
  "keep_current",
  "confirmed",
] as const;

export type LinkedInCoachStepDecision = (typeof LINKEDIN_COACH_STEP_DECISIONS)[number];

export type LinkedInCoachStepSelection = {
  optionId?: string;
  skillIds?: string[];
  rewriteIds?: string[];
  clarificationIds?: string[];
  experienceActionIds?: string[];
  experienceClarificationIds?: string[];
};

export type LinkedInCoachStepProgress = Record<
  string,
  {
    decision: LinkedInCoachStepDecision;
    updatedAt: string;
    selection?: LinkedInCoachStepSelection;
  }
>;

export function initialLinkedInCoachStepIndex(
  stepIds: string[],
  progress: LinkedInCoachStepProgress,
): number {
  if (!stepIds.length) return 0;
  const unresolvedIndex = stepIds.findIndex((stepId) => !progress[stepId]);
  return unresolvedIndex >= 0 ? unresolvedIndex : stepIds.length - 1;
}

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

export function normalizeLinkedInCoachStepSelection(
  value: unknown,
): LinkedInCoachStepSelection | null {
  if (value == null) return {};
  if (typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((key) => ![
    "optionId",
    "skillIds",
    "rewriteIds",
    "clarificationIds",
    "experienceActionIds",
    "experienceClarificationIds",
  ].includes(key))) return null;

  const optionId = typeof record.optionId === "string" ? record.optionId.trim() : "";
  if (record.optionId != null && (!optionId || optionId.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(optionId))) {
    return null;
  }

  let skillIds: string[] | undefined;
  if (record.skillIds != null) {
    if (!Array.isArray(record.skillIds) || record.skillIds.length > 12) return null;
    const normalized = record.skillIds.map((item) => typeof item === "string" ? item.trim() : "");
    if (normalized.some((item) => !item || item.length > 80 || /[\u0000-\u001F\u007F]/.test(item))) return null;
    skillIds = [...new Set(normalized)];
  }

  const normalizeBoundedIds = (
    key: "rewriteIds" | "clarificationIds" | "experienceActionIds" | "experienceClarificationIds",
    maxItems: number,
  ): string[] | null | undefined => {
    if (record[key] == null) return undefined;
    if (!Array.isArray(record[key]) || record[key].length > maxItems) return null;
    const normalized = record[key].map((item) => typeof item === "string" ? item.trim() : "");
    if (normalized.some((item) => !item || item.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(item))) {
      return null;
    }
    return [...new Set(normalized)];
  };
  const rewriteIds = normalizeBoundedIds("rewriteIds", 3);
  if (rewriteIds === null) return null;
  const clarificationIds = normalizeBoundedIds("clarificationIds", 3);
  if (clarificationIds === null) return null;
  if (rewriteIds?.some((item) => clarificationIds?.includes(item))) return null;
  const experienceActionIds = normalizeBoundedIds("experienceActionIds", 12);
  if (experienceActionIds === null) return null;
  const experienceClarificationIds = normalizeBoundedIds("experienceClarificationIds", 12);
  if (experienceClarificationIds === null) return null;
  if ((experienceActionIds?.length ?? 0) + (experienceClarificationIds?.length ?? 0) > 12) return null;
  if (experienceActionIds?.some((item) => experienceClarificationIds?.includes(item))) return null;

  return {
    ...(optionId ? { optionId } : {}),
    ...(skillIds ? { skillIds } : {}),
    ...(rewriteIds ? { rewriteIds } : {}),
    ...(clarificationIds ? { clarificationIds } : {}),
    ...(experienceActionIds ? { experienceActionIds } : {}),
    ...(experienceClarificationIds ? { experienceClarificationIds } : {}),
  };
}
