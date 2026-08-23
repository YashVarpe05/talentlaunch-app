import type { LinkedInImportSource } from "./linkedin-intelligence";

export const LINKEDIN_EVIDENCE_SNAPSHOT_VERSION = "1.0" as const;

export const LINKEDIN_EVIDENCE_SOURCES = [
  "base_resume",
  "github",
  "project_library",
  "portfolio",
  "applications",
] as const;

export type LinkedInEvidenceSource = (typeof LINKEDIN_EVIDENCE_SOURCES)[number];

export type LinkedInEvidenceSnapshot = {
  schemaVersion: typeof LINKEDIN_EVIDENCE_SNAPSHOT_VERSION;
  fingerprint: string;
  sources: Record<LinkedInEvidenceSource, string | null>;
};

export type LinkedInEvidenceFreshness = {
  status: "current" | "historical" | "source_changed" | "unknown";
  changedSources: LinkedInEvidenceSource[];
  actionable: boolean;
  reason: "current" | "newer_analysis_exists" | "source_evidence_changed" | "snapshot_missing" | "freshness_check_unavailable";
};

const DIGEST_PATTERN = /^[a-f0-9]{64}$/;

function readableSnapshot(value: unknown): LinkedInEvidenceSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (
    record.schemaVersion !== LINKEDIN_EVIDENCE_SNAPSHOT_VERSION
    || typeof record.fingerprint !== "string"
    || !DIGEST_PATTERN.test(record.fingerprint)
    || !record.sources
    || typeof record.sources !== "object"
    || Array.isArray(record.sources)
  ) return null;

  const rawSources = record.sources as Record<string, unknown>;
  if (LINKEDIN_EVIDENCE_SOURCES.some((source) => {
    const digest = rawSources[source];
    return digest !== null && (typeof digest !== "string" || !DIGEST_PATTERN.test(digest));
  })) return null;

  return value as LinkedInEvidenceSnapshot;
}

/**
 * Client-safe comparison for score history presentation. Server mutations use
 * the stricter hash-recomputing validator and database freshness fence.
 */
export function areLinkedInAnalysisScoresComparable(
  left: { source: LinkedInImportSource; evidenceSnapshot?: unknown },
  right: { source: LinkedInImportSource; evidenceSnapshot?: unknown },
): boolean {
  if (left.source === "base_resume_draft" || right.source === "base_resume_draft") return false;
  const leftSnapshot = readableSnapshot(left.evidenceSnapshot);
  const rightSnapshot = readableSnapshot(right.evidenceSnapshot);
  return Boolean(
    leftSnapshot
    && rightSnapshot
    && leftSnapshot.fingerprint === rightSnapshot.fingerprint,
  );
}
