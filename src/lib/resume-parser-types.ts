export type ResumeFileKind = "pdf" | "docx";

export type ResumeExtractionMethod = "pdf_native" | "pdf_ocr" | "docx_ooxml" | "plain_text";

export type ResumeBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ResumeDirLine = {
  id: string;
  pageNumber: number;
  order: number;
  text: string;
  normalizedText: string;
  method: ResumeExtractionMethod;
  confidence: number;
  boundingBox: ResumeBoundingBox | null;
  fontSize: number | null;
  fontFamily: string | null;
  styleName: string | null;
  isListItem: boolean;
  listLevel: number;
  region: "header" | "body" | "table" | "footer";
  linkTargets: string[];
};

export type ResumeDirPage = {
  pageNumber: number;
  width: number | null;
  height: number | null;
  rotation: number;
  layout: "single_column" | "two_column" | "structured_import" | "unknown";
  method: ResumeExtractionMethod;
  nativeCharacterCount: number;
  ocrCharacterCount: number;
  extractionConfidence: number;
  warnings: string[];
  lines: ResumeDirLine[];
};

export type ResumeDocumentIntelligence = {
  schemaVersion: "1.0.0";
  fileHash: string;
  fileKind: ResumeFileKind | "text";
  pageCount: number;
  language: "en" | "unknown";
  links: string[];
  warnings: string[];
  pages: ResumeDirPage[];
};

export type ResumeSectionType =
  | "summary"
  | "experience"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "awards"
  | "publications"
  | "languages"
  | "volunteering"
  | "achievements"
  | "custom"
  | "other";

export type ResumeDetectedSection = {
  id: string;
  type: ResumeSectionType;
  heading: string;
  confidence: number;
  lineIds: string[];
};

export type ResumeEntityType =
  | "person"
  | "email"
  | "phone"
  | "url"
  | "organization"
  | "role"
  | "institution"
  | "degree"
  | "location"
  | "skill"
  | "date"
  | "metric";

export type ResumeEntity = {
  id: string;
  type: ResumeEntityType;
  text: string;
  normalizedValue: string;
  confidence: number;
  sourceLineIds: string[];
};

export type ResumeTimelineItem = {
  id: string;
  type: "experience" | "education" | "project" | "certification";
  label: string;
  start: string | null;
  end: string | null;
  isCurrent: boolean;
  confidence: number;
  sourceLineIds: string[];
};

export type ResumeParserIssue = {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
  sourceLineIds?: string[];
  canonicalPath?: string;
};

export type ResumeParserConfidence = {
  overall: number;
  extraction: number;
  layout: number;
  sections: number;
  entities: number;
  skills: number;
  timeline: number;
  criticalFields: {
    name: number;
    contact: number;
  };
};

export type ResumeParserValidation = {
  status: "ready" | "needs_review" | "partial" | "failed";
  schemaValid: boolean;
  issues: ResumeParserIssue[];
};

export type ResumeParserManifest = {
  parser: { name: string; version: string };
  normalizerVersion: string;
  adapters: Array<{ name: string; version: string }>;
  taxonomyVersion: string;
  policyVersion: string;
};

export type ResumeParserRoute = {
  pageNumber: number;
  selectedMethod: ResumeExtractionMethod;
  ocrAttempted: boolean;
  reason: string;
};

export type ResumeParseEnvelope<TDocument> = {
  parseResultId: string;
  parserSchemaVersion: "1.0.0";
  canonicalSchemaVersion: "1.0";
  status: ResumeParserValidation["status"];
  fileHash: string;
  documentHash: string | null;
  contentHash: string | null;
  documentText: string;
  pipelineManifest: ResumeParserManifest;
  routeSummary: ResumeParserRoute[];
  document: TDocument;
  fieldProvenance: Record<string, {
    sourceLineIds: string[];
    confidence: number;
    confirmationStatus: "extracted" | "user_confirmed";
  }>;
  entities: ResumeEntity[];
  timeline: ResumeTimelineItem[];
  sections: ResumeDetectedSection[];
  validation: ResumeParserValidation;
  confidence: ResumeParserConfidence;
  ambiguities: ResumeParserIssue[];
  dir: ResumeDocumentIntelligence;
  createdAt: string;
  completedAt: string;
};

export type ExtractedResumeDocument = {
  text: string;
  dir: ResumeDocumentIntelligence;
  routeSummary: ResumeParserRoute[];
};
