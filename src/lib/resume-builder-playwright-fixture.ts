import "server-only";

import type { ResumeBuilderState } from "./resume-builder-contract";
import {
  buildCanonicalResumeDocument,
  hashCanonicalResume,
  resumeDocumentToMarkdown,
} from "./resume-foundation";
import { DEFAULT_BUILDER_SETTINGS } from "./resume-templates";

const BASE_RESUME_ID = "11111111-1111-4111-8111-111111111111";
const BASE_VERSION_ID = "22222222-2222-4222-8222-222222222222";
const DOCUMENT_ID = "33333333-3333-4333-8333-333333333333";
const FIXTURE_TIME = "2026-07-24T00:00:00.000Z";

const FIXTURE_RESUME = `Avery Morgan
Frontend Engineer
avery.morgan@example.com | +1 202-555-0147 | linkedin.com/in/avery-morgan-example | github.com/avery-morgan-example

Summary
Frontend engineer building reliable recruiting products with React, TypeScript, and Next.js.

Experience
Frontend Engineer | Northstar Labs | Jan 2025 - Present
- Built accessible resume editing workflows used by candidates.
- Reduced report review time by 30% through focused recommendation panels.

Projects
Resume Builder
- Built a structured Resume editor with autosave and certified export checks.

Career Profile Sync
- Connected verified career evidence across Resume and application workflows.

Education
B.S. in Computer Science | Example State University | 2022 - 2026

Skills
React, TypeScript, Next.js, Playwright, Node.js`;

export function createStructuredBuilderPlaywrightState(): ResumeBuilderState {
  const parsed = buildCanonicalResumeDocument(FIXTURE_RESUME, {
    documentId: DOCUMENT_ID,
    originalName: "structured-builder.docx",
    importedAt: FIXTURE_TIME,
    source: "builder",
  }).document;
  const baseDocument = {
    ...parsed,
    presentation: { ...DEFAULT_BUILDER_SETTINGS },
  };
  const baseMarkdown = resumeDocumentToMarkdown(baseDocument);
  const baseContentHash = hashCanonicalResume(baseDocument).contentHash;

  return {
    baseResumeId: BASE_RESUME_ID,
    baseVersionId: BASE_VERSION_ID,
    baseVersionNumber: 1,
    baseMarkdown,
    baseDocument,
    baseContentHash,
    draft: null,
    staleDraft: false,
    variants: [],
    versions: [
      {
        id: BASE_VERSION_ID,
        versionNumber: 1,
        creationReason: "initial_upload",
        createdAt: FIXTURE_TIME,
        readyAt: FIXTURE_TIME,
        contentHash: baseContentHash,
      },
    ],
    profileSuggestions: [],
    evidenceContext: null,
    jobTargets: [],
    revision: 0,
    targetRole: "Frontend Engineer",
  };
}
