import "server-only";

import { matchResumeDeterministic } from "./ai";
import { resumeDocumentToText } from "./resume-foundation";
import { runResumeIntelligence } from "./resume-intelligence";
import { buildJobMatchIntelligence } from "./resume-job-intelligence";
import type { ResumeParseEnvelope } from "./resume-parser-types";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { buildResumeTailoringRecommendations } from "./resume-tailoring-plan";

export function analyzeResumeBuilderDocument(input: {
  parserResult: ResumeParseEnvelope<CanonicalResumeDocument>;
  targetRole: string | null;
  jobDescription: string | null;
}) {
  const intelligence = runResumeIntelligence({
    parserResult: input.parserResult,
    targetRole: input.targetRole,
    jobDescription: input.jobDescription,
  });
  const jobMatch = input.jobDescription
    ? buildJobMatchIntelligence({
        document: input.parserResult.document,
        jobDescription: input.jobDescription,
        targetRole: input.targetRole,
        match: matchResumeDeterministic({
          resumeText: resumeDocumentToText(input.parserResult.document),
          jdText: input.jobDescription,
        }),
      })
    : null;

  return {
    intelligence,
    jobMatch,
    tailoringRecommendations: buildResumeTailoringRecommendations(input.parserResult.document, jobMatch),
  };
}
