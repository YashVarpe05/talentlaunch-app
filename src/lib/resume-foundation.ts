import type { SectionKind } from "./resume-parse";
import {
  parseResumeTextDocument,
  RESUME_NORMALIZER_VERSION,
  RESUME_PARSER_NAME,
  RESUME_PARSER_VERSION,
} from "./resume-parser";
import type { ResumeParserConfidence, ResumeParserRoute, ResumeParserValidation } from "./resume-parser-types";

export {
  hashCanonicalResume,
  sha256Hex,
  stableResumeJson,
  type ResumeDocumentHashes,
} from "./resume-hash";

export const RESUME_DOCUMENT_SCHEMA_VERSION = "1.0";
export { RESUME_NORMALIZER_VERSION, RESUME_PARSER_NAME, RESUME_PARSER_VERSION };

export type ResumeCreationReason =
  | "initial_upload"
  | "resume_update"
  | "builder_publish"
  | "tailoring"
  | "restore"
  | "migration";

export type CanonicalResumeItem = {
  id: string;
  kind: "line" | "bullet";
  text: string;
  position: number;
};

export type CanonicalResumeSection = {
  id: string;
  type: SectionKind;
  heading: string;
  position: number;
  items: CanonicalResumeItem[];
};

export type CanonicalSourceReference = {
  id: string;
  fileHash: string;
  pageNumber: number;
  lineId: string;
  locator: string;
  extractionMethod: string;
  confidence: number;
};

export type CanonicalLink = {
  id: string;
  type: "linkedin" | "github" | "portfolio" | "website" | "x" | "devto" | "hashnode" | "medium" | "youtube" | "kaggle" | "leetcode" | "codeforces" | "hackerrank" | "codechef" | "custom";
  url: string;
  label: string;
  verificationStatus: "extracted" | "user_confirmed";
  sourceRefs: string[];
};

export type CanonicalPartialDate = {
  value: string;
  precision: "year" | "month" | "day";
};

export type CanonicalDateRange = {
  start: CanonicalPartialDate | null;
  end: CanonicalPartialDate | null;
  isCurrent: boolean;
  display: string | null;
};

export type CanonicalBullet = {
  id: string;
  text: string;
  evidenceRefs: string[];
  sourceRefs: string[];
};

export type CanonicalExperience = {
  id: string;
  organization: string | null;
  role: string | null;
  employmentType?: string;
  location: string | null;
  dateRange: CanonicalDateRange | null;
  summary: string | null;
  bullets: CanonicalBullet[];
  skills: string[];
  links: CanonicalLink[];
  sourceRefs: string[];
};

export type CanonicalEducation = {
  id: string;
  institution: string | null;
  credential: string | null;
  fieldOfStudy: string | null;
  location: string | null;
  dateRange: CanonicalDateRange | null;
  grade: string | null;
  honors: string[];
  coursework: string[];
  bullets: CanonicalBullet[];
  sourceRefs: string[];
};

export type CanonicalSkill = {
  id: string;
  canonicalName: string;
  displayName: string;
  category: string;
  evidenceRefs: string[];
  sourceRefs: string[];
  verificationStatus: "extracted" | "user_confirmed";
};

export type CanonicalProject = {
  id: string;
  name: string;
  role: string | null;
  organization: string | null;
  dateRange: CanonicalDateRange | null;
  description: string | null;
  bullets: CanonicalBullet[];
  technologies: string[];
  links: CanonicalLink[];
  sourceRefs: string[];
};

export type CanonicalNamedEntry = {
  id: string;
  name: string;
  issuer: string | null;
  date: CanonicalPartialDate | null;
  description: string | null;
  links: CanonicalLink[];
  sourceRefs: string[];
};

export type CanonicalCustomSection = {
  id: string;
  title: string;
  position: number;
  items: CanonicalResumeItem[];
  sourceRefs: string[];
};

export type CanonicalResumeDocument = {
  schemaVersion: typeof RESUME_DOCUMENT_SCHEMA_VERSION;
  documentId: string;
  metadata: {
    source: "upload" | "builder" | "migration";
    originalName: string | null;
    importedAt: string;
    language: "en";
    parser: { name: string; version: string };
    normalizerVersion: string;
    qualityStatus?: "ready" | "needs_review" | "partial" | "failed";
  };
  basics: {
    name: string | null;
    email: string | null;
    phone: string | null;
    linkedin: string | null;
    github: string | null;
    headline?: string | null;
    location?: { city?: string; region?: string; countryCode?: string; display: string } | null;
    links?: CanonicalLink[];
  };
  summary?: { id: string; text: string; evidenceRefs: string[]; sourceRefs: string[] } | null;
  experience?: CanonicalExperience[];
  education?: CanonicalEducation[];
  skills?: CanonicalSkill[];
  projects?: CanonicalProject[];
  certifications?: CanonicalNamedEntry[];
  awards?: CanonicalNamedEntry[];
  publications?: CanonicalNamedEntry[];
  languages?: CanonicalNamedEntry[];
  volunteering?: CanonicalExperience[];
  customSections?: CanonicalCustomSection[];
  sections: CanonicalResumeSection[];
  presentation?: Record<string, unknown>;
  provenance?: Record<string, {
    sourceRefs: CanonicalSourceReference[];
    confidence: number;
    confirmationStatus: "extracted" | "user_confirmed";
  }>;
  aiMetadata?: Record<string, unknown>;
  extensions: {
    "talentlaunch:parser"?: {
      parseResultId: string;
      parserSchemaVersion: string;
      confidence: ResumeParserConfidence;
      validation: ResumeParserValidation;
      routeSummary: ResumeParserRoute[];
    };
  };
};

export function buildCanonicalResumeDocument(
  text: string,
  input: {
    documentId?: string;
    originalName?: string | null;
    importedAt?: string;
    source?: "upload" | "builder" | "migration";
  } = {},
): { document: CanonicalResumeDocument; documentText: string } {
  const parsed = parseResumeTextDocument(text, input);
  if (!parsed.documentText) throw new Error("Resume text is empty.");
  return {
    document: parsed.document,
    documentText: parsed.documentText,
  };
}

export function validateCanonicalResumeDocument(value: unknown): value is CanonicalResumeDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<CanonicalResumeDocument>;
  if (document.schemaVersion !== RESUME_DOCUMENT_SCHEMA_VERSION || typeof document.documentId !== "string") return false;
  if (!document.metadata || typeof document.metadata !== "object" || !document.basics || typeof document.basics !== "object" || !Array.isArray(document.sections) || !document.extensions || typeof document.extensions !== "object") return false;
  if (typeof document.metadata.importedAt !== "string" || document.metadata.language !== "en") return false;
  if (!document.metadata.parser || typeof document.metadata.parser.name !== "string" || typeof document.metadata.parser.version !== "string") return false;
  if (typeof document.basics.name !== "string" && document.basics.name !== null) return false;
  if (typeof document.basics.email !== "string" && document.basics.email !== null) return false;
  if (typeof document.basics.phone !== "string" && document.basics.phone !== null) return false;
  return document.sections.every(
    (section) =>
      section &&
      typeof section.id === "string" &&
      typeof section.heading === "string" &&
      Number.isInteger(section.position) &&
      Array.isArray(section.items) &&
      section.items.every((item) => item && typeof item.id === "string" && typeof item.text === "string"),
  );
}

export function normalizeCanonicalResumeDocument(value: unknown): CanonicalResumeDocument {
  if (!validateCanonicalResumeDocument(value)) throw new Error("Resume JSON does not match the canonical schema.");
  const extensions = value.extensions as Record<string, unknown>;
  if (!("talentlaunch:structured" in extensions) && !("talentlaunch:legacyParsedData" in extensions)) return value;
  const canonicalExtensions = { ...extensions };
  delete canonicalExtensions["talentlaunch:structured"];
  delete canonicalExtensions["talentlaunch:legacyParsedData"];
  return { ...value, extensions: canonicalExtensions as CanonicalResumeDocument["extensions"] };
}

function resumeContactValues(document: CanonicalResumeDocument): string[] {
  const links = document.basics.links?.map((link) => link.url) ?? [];
  const profiles = links.length ? links : [document.basics.linkedin, document.basics.github];
  return [document.basics.email, document.basics.phone, ...profiles]
    .filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index)
}

export function resumeDocumentToText(document: CanonicalResumeDocument): string {
  const contact = resumeContactValues(document).join(" | ");
  const lines = [
    document.basics.name,
    document.basics.headline,
    contact,
    ...[...document.sections]
      .sort((left, right) => left.position - right.position)
      .flatMap((section) => [section.heading, ...[...section.items].sort((left, right) => left.position - right.position).map((item) => `${item.kind === "bullet" ? "- " : ""}${item.text}`)]),
  ];
  return lines.filter((line): line is string => Boolean(line?.trim())).join("\n").trim();
}

export function resumeDocumentToMarkdown(document: CanonicalResumeDocument): string {
  const contact = resumeContactValues(document).join(" | ");
  const header = [document.basics.name ? `# ${document.basics.name}` : "# Resume", document.basics.headline, contact].filter(Boolean);
  const sections = [...document.sections]
    .sort((left, right) => left.position - right.position)
    .map((section) => [
      `## ${section.heading}`,
      ...[...section.items]
        .sort((left, right) => left.position - right.position)
        .map((item) => `${item.kind === "bullet" ? "- " : ""}${item.text}`),
    ].join("\n"));
  return `${[...header, ...sections].join("\n\n").trim()}\n`;
}

export function sanitizeResumeFilename(name?: string | null): string | null {
  if (!name) return null;
  return name.replace(/[\x00-\x1f\x7f]/g, " ").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || null;
}

export function safeResumeFilename(name?: string | null, extension?: string): string {
  const cleaned = sanitizeResumeFilename(name)?.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(-100);
  const fallback = `resume.${extension || "pdf"}`;
  return cleaned || fallback;
}
