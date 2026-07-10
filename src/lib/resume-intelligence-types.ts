import type { ResumeParserConfidence } from "./resume-parser-types";

export type IntelligenceApplicability =
  | "scored"
  | "not_applicable"
  | "insufficient_evidence"
  | "not_connected"
  | "partial"
  | "withheld";

export type IntelligenceFactorStatus = "strength" | "pass" | "watch" | "issue" | "critical" | "informational";

export type IntelligenceEvidence = {
  canonicalPath: string;
  itemId: string | null;
  sourceLineIds: string[];
  quote: string | null;
};

export type IntelligenceFactor = {
  factorId: string;
  definitionVersion: string;
  categoryId: string;
  ownerEngineId: string;
  title: string;
  definition: string;
  applicability: IntelligenceApplicability;
  rawObservation: Record<string, unknown>;
  earnedPoints: number | null;
  maxPoints: number;
  score: number | null;
  status: IntelligenceFactorStatus;
  confidence: number;
  interval: { min: number; max: number } | null;
  evidenceRefs: IntelligenceEvidence[];
  missingEvidence: string[];
  reasonCodes: string[];
  action: string | null;
  limitations: string[];
};

export type IntelligenceFinding = {
  findingId: string;
  type: "strength" | "issue" | "risk" | "ambiguity" | "observation";
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  observation: string;
  whyItMatters: string;
  evidenceRefs: IntelligenceEvidence[];
  confidence: number;
  sourceEngineId: string;
  sourceFactorId: string;
  resolutionStatus: "open" | "resolved" | "not_applicable";
};

export type IntelligenceEngineResult = {
  engineId: string;
  engineVersion: string;
  methodologyVersion: string;
  executionId: string;
  applicability: IntelligenceApplicability;
  status: "completed" | "partial" | "failed";
  factors: IntelligenceFactor[];
  findings: IntelligenceFinding[];
  confidence: number;
  coverage: number;
  limitations: string[];
  safeErrorCode: string | null;
  durationMs: number;
};

export type IntelligenceCategoryScore = {
  categoryId: string;
  name: string;
  weight: number;
  applicability: IntelligenceApplicability;
  score: number | null;
  earnedPoints: number | null;
  possiblePoints: number;
  confidence: number;
  coverage: number;
  interval: { min: number; max: number } | null;
  factorIds: string[];
};

export type ResumeSectionIntelligenceScore = {
  sectionId: string;
  sectionType: string;
  heading: string;
  score: number;
  confidence: number;
  itemCount: number;
  issueCount: number;
  evidenceRefs: IntelligenceEvidence[];
};

export type IntelligenceRecommendation = {
  recommendationId: string;
  version: string;
  priority: number;
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  action: string;
  categoryId: string;
  factorIds: string[];
  evidenceTarget: IntelligenceEvidence | null;
  expectedMechanicalDelta: { min: number; max: number };
  expectedUserValue: string;
  confidence: number;
  effort: "under_5_min" | "5_to_20_min" | "20_to_60_min" | "multi_session";
  difficulty: "simple_edit" | "evidence_gathering" | "restructuring" | "new_work";
  truthConstraints: string[];
  resolutionTest: string;
};

export type ResumeIntelligenceReport = {
  schemaVersion: "1.0.0";
  analysisId: string;
  analysisType: "resume_quality";
  resume: {
    documentId: string;
    documentHash: string;
    contentHash: string;
    canonicalSchemaVersion: string;
    parserResultId: string;
  };
  context: {
    assessmentProfileId: "early_career_technical_v1";
    targetRole: string | null;
    jobDescriptionHash: string | null;
  };
  overallScore: {
    value: number | null;
    status: "final" | "provisional" | "withheld";
    confidence: number;
    coverage: number;
    interval: { min: number; max: number } | null;
    withholdingReasons: string[];
  };
  categoryScores: IntelligenceCategoryScore[];
  sectionScores: ResumeSectionIntelligenceScore[];
  keywordScore: IntelligenceCategoryScore | null;
  engines: IntelligenceEngineResult[];
  factors: IntelligenceFactor[];
  findings: IntelligenceFinding[];
  recommendations: IntelligenceRecommendation[];
  confidence: {
    overall: number;
    parser: ResumeParserConfidence;
    engines: Record<string, number>;
    categories: Record<string, number>;
  };
  methodology: {
    id: "resume_quality_early_career_technical";
    version: "1.0.0";
    categoryWeights: Record<string, number>;
    fixedWeights: true;
    generatedAt: string;
    limitations: string[];
  };
};
