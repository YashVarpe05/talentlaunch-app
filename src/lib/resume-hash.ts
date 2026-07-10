import { createHash } from "node:crypto";
import type { CanonicalResumeDocument } from "./resume-foundation";

export type ResumeDocumentHashes = {
  documentHash: string;
  contentHash: string;
};

const VOLATILE_CONTENT_KEYS = new Set([
  "id",
  "documentId",
  "sourceRefs",
  "evidenceRefs",
  "confidence",
  "confirmationStatus",
]);

function stableValue(value: unknown, omitVolatile = false): unknown {
  if (Array.isArray(value)) return value.map((item) => stableValue(item, omitVolatile));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !omitVolatile || !VOLATILE_CONTENT_KEYS.has(key))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nested]) => [key, stableValue(nested, omitVolatile)]),
  );
}

export function stableResumeJson(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashCanonicalResume(document: CanonicalResumeDocument): ResumeDocumentHashes {
  const contentProjection = {
    schemaVersion: document.schemaVersion,
    basics: document.basics,
    summary: document.summary,
    experience: document.experience,
    education: document.education,
    skills: document.skills,
    projects: document.projects,
    certifications: document.certifications,
    awards: document.awards,
    publications: document.publications,
    languages: document.languages,
    volunteering: document.volunteering,
    customSections: document.customSections,
    sections: document.sections,
  };
  return {
    documentHash: sha256Hex(stableResumeJson(document)),
    contentHash: sha256Hex(JSON.stringify(stableValue(contentProjection, true))),
  };
}
