import {
  normalizeLinkedInIntelligenceProjection,
  type LinkedInImportSource,
  type LinkedInIntelligence,
  type LinkedInIntelligenceProjection,
} from "./linkedin-intelligence";

export function isLinkedInProfileEvidenceSource(
  source: LinkedInImportSource | null | undefined,
): boolean {
  return Boolean(source && source !== "base_resume_draft");
}

export function isLinkedInPlanningDraftValue(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.source === "base_resume_draft") return true;
  const profile = record.profile;
  return Boolean(
    profile
    && typeof profile === "object"
    && !Array.isArray(profile)
    && (profile as Record<string, unknown>).source === "base_resume_draft",
  );
}

export function observedLinkedInIntelligence(
  intelligence: LinkedInIntelligence | null | undefined,
): LinkedInIntelligence | null {
  return intelligence && isLinkedInProfileEvidenceSource(intelligence.profile.source)
    ? intelligence
    : null;
}

export function normalizeObservedLinkedInIntelligenceProjection(
  value: unknown,
): LinkedInIntelligenceProjection | null {
  const projection = normalizeLinkedInIntelligenceProjection(value);
  return projection && isLinkedInProfileEvidenceSource(projection.source)
    ? projection
    : null;
}
