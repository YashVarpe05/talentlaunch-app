export type ResumeArtifactFormat = "pdf" | "docx";

export type ApplicationResumeArtifactSnapshot = {
  schemaVersion: "1.0";
  applicationId: string;
  variantId: string;
  baseVersionId: string;
  baseVersionNumber: number;
  variantUpdatedAt: string;
  format: ResumeArtifactFormat;
  filename: string;
  sha256: string;
  byteSize: number;
  templateId: string;
  resumeQualityScore: number | null;
  jobFitScore: number | null;
  verified90Plus: boolean;
  certifiedAt: string | null;
  exportedAt: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

function date(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function score(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : undefined;
}

export function normalizeApplicationResumeArtifact(value: unknown): ApplicationResumeArtifactSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const variantUpdatedAt = date(input.variantUpdatedAt);
  const certifiedAt = input.certifiedAt === null ? null : date(input.certifiedAt);
  const exportedAt = date(input.exportedAt);
  const resumeQualityScore = score(input.resumeQualityScore);
  const jobFitScore = score(input.jobFitScore);
  const format = input.format === "pdf" || input.format === "docx" ? input.format : null;
  const filename = typeof input.filename === "string" ? input.filename.trim() : "";
  const templateId = typeof input.templateId === "string" ? input.templateId.trim() : "";

  if (
    input.schemaVersion !== "1.0"
    || typeof input.applicationId !== "string" || !UUID.test(input.applicationId)
    || typeof input.variantId !== "string" || !UUID.test(input.variantId)
    || typeof input.baseVersionId !== "string" || !UUID.test(input.baseVersionId)
    || typeof input.baseVersionNumber !== "number" || !Number.isInteger(input.baseVersionNumber) || input.baseVersionNumber < 1
    || !variantUpdatedAt || !exportedAt || (input.certifiedAt !== null && !certifiedAt)
    || !format || filename.length < 5 || filename.length > 160 || /[\u0000-\u001f\u007f]/.test(filename)
    || !filename.toLowerCase().endsWith(`.${format}`)
    || typeof input.sha256 !== "string" || !SHA256.test(input.sha256)
    || typeof input.byteSize !== "number" || !Number.isInteger(input.byteSize) || input.byteSize < 1 || input.byteSize > 25 * 1024 * 1024
    || templateId.length < 1 || templateId.length > 80
    || resumeQualityScore === undefined || jobFitScore === undefined
    || typeof input.verified90Plus !== "boolean"
  ) return null;

  return {
    schemaVersion: "1.0",
    applicationId: input.applicationId,
    variantId: input.variantId,
    baseVersionId: input.baseVersionId,
    baseVersionNumber: input.baseVersionNumber,
    variantUpdatedAt,
    format,
    filename,
    sha256: input.sha256,
    byteSize: input.byteSize,
    templateId,
    resumeQualityScore,
    jobFitScore,
    verified90Plus: input.verified90Plus,
    certifiedAt,
    exportedAt,
  };
}

export function resumeArtifactEventKey(kind: "exported" | "submitted", snapshot: ApplicationResumeArtifactSnapshot, exportEventId?: string): string {
  return kind === "exported"
    ? `resume_exported:${snapshot.applicationId}:${snapshot.variantId}:${snapshot.format}:${snapshot.sha256}`
    : `resume_submitted:${exportEventId ?? snapshot.sha256}`;
}

export function resumeArtifactEventSummary(snapshot: ApplicationResumeArtifactSnapshot): string {
  return `${snapshot.format.toUpperCase()} | ${snapshot.filename} | SHA-256 ${snapshot.sha256.slice(0, 12)}`;
}
