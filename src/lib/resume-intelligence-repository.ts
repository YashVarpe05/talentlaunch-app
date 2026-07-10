import "server-only";

import { createHash } from "node:crypto";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

function contextHash(report: ResumeIntelligenceReport): string {
  return createHash("sha256").update(JSON.stringify({
    profile: report.context.assessmentProfileId,
    targetRole: report.context.targetRole,
    jobDescriptionHash: report.context.jobDescriptionHash,
  })).digest("hex");
}

export async function saveResumeIntelligenceAnalysis(input: {
  userId: string;
  resumeId: string;
  resumeVersionId: string;
  report: ResumeIntelligenceReport;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const report = input.report;
  const resolvedContextHash = contextHash(report);
  const { error } = await supabase.from("resume_intelligence_analyses").insert({
    analysis_id: report.analysisId,
    user_id: input.userId,
    resume_id: input.resumeId,
    resume_version_id: input.resumeVersionId,
    parser_result_id: report.resume.parserResultId,
    analysis_type: report.analysisType,
    assessment_profile_id: report.context.assessmentProfileId,
    methodology_id: report.methodology.id,
    methodology_version: report.methodology.version,
    document_hash: report.resume.documentHash,
    content_hash: report.resume.contentHash,
    context_hash: resolvedContextHash,
    target_role: report.context.targetRole,
    job_description_hash: report.context.jobDescriptionHash,
    status: report.overallScore.status,
    overall_score: report.overallScore.value,
    overall_confidence: report.overallScore.confidence,
    evidence_coverage: report.overallScore.coverage,
    score_interval: report.overallScore.interval,
    category_scores: report.categoryScores,
    section_scores: report.sectionScores,
    keyword_score: report.keywordScore,
    engine_results: report.engines,
    factor_results: report.factors,
    findings: report.findings,
    recommendations: report.recommendations,
    report_json: report,
  });
  if (!error) return true;
  if (error.code === "23505") {
    const existing = await supabase
      .from("resume_intelligence_analyses")
      .select("analysis_id")
      .eq("resume_version_id", input.resumeVersionId)
      .eq("methodology_id", report.methodology.id)
      .eq("methodology_version", report.methodology.version)
      .eq("context_hash", resolvedContextHash)
      .maybeSingle();
    return !existing.error && existing.data?.analysis_id === report.analysisId;
  }
  if (isMissingSchemaError(error)) return false;
  console.error("[resume-intelligence] analysis persistence failed", { code: error.code ?? "unknown" });
  return false;
}
