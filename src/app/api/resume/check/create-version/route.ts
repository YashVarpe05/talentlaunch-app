import { withApiContract } from "@/lib/api-contract";
import { handleResumeApiError, readResumeJson, resumeData, resumeProblem, resumeRequestId } from "@/lib/resume-api";
import { updateBaseResumeAnalysisProjection } from "@/lib/base-resume";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { saveResumeIntelligenceAnalysis } from "@/lib/resume-intelligence-repository";
import { runResumeIntelligence } from "@/lib/resume-intelligence";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { saveResumeFoundation } from "@/lib/resume-service";
import { getAuthUserId } from "@/lib/server-auth";
import { validateCanonicalResumeDocument } from "@/lib/resume-foundation";
import { getResumeBuilderDraftForPublish, ResumeBuilderError } from "@/lib/resume-builder-repository";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to create a Resume Version.");

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(request, MAX_TEXT_CHARS * 2);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
  const builderDraftId = typeof body.builderDraftId === "string" ? body.builderDraftId : null;
  const builderRevision = Number.isInteger(body.builderRevision) ? Number(body.builderRevision) : null;
  if ((builderDraftId && builderRevision == null) || (!builderDraftId && builderRevision != null)) {
    return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The saved Resume Draft reference is incomplete.");
  }
  let savedDraft = null;
  if (builderDraftId && builderRevision != null) {
    try {
      savedDraft = await getResumeBuilderDraftForPublish(userId, builderDraftId, builderRevision);
    } catch (error) {
      if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
      return handleResumeApiError(request, error);
    }
  }
  const builderMarkdown = savedDraft?.markdown ?? (typeof body?.builderMarkdown === "string" ? body.builderMarkdown.trim() : "");
  if (builderMarkdown.length < 50) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The Resume Draft is too short to version.");
  if (builderMarkdown.length > MAX_TEXT_CHARS) return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The Resume Draft is too large.");

  const targetRole = normalizeTargetRole(savedDraft?.targetRole ?? (typeof body?.targetRole === "string" ? body.targetRole : null));
  const jobDescription = typeof body?.jobDescription === "string" && body.jobDescription.trim()
    ? body.jobDescription.trim().slice(0, MAX_TEXT_CHARS)
    : null;
  const reportId = typeof body?.reportId === "string" && /^[0-9a-f-]{36}$/i.test(body.reportId) ? body.reportId : null;
  const builderDocument = savedDraft?.document ?? (validateCanonicalResumeDocument(body.builderDocument) ? body.builderDocument : null);
  try {
    const ownedReportId = reportId && await getCheckerReport(userId, reportId) ? reportId : null;
    const saved = await saveResumeFoundation({
      userId,
      resumeText: builderMarkdown,
      originalName: "TalentLaunch Resume Draft",
      legacyReport: { source: "ai_improvement_draft", checkerReportId: ownedReportId },
      overallScore: null,
      targetRole,
      creationReason: "builder_publish",
      requestId: resumeRequestId(request),
      identitySourceDocument: builderDocument,
    });
    let intelligence = null;
    if (saved.parserResult) {
      intelligence = runResumeIntelligence({
        parserResult: saved.parserResult,
        targetRole,
        jobDescription,
      });
      await Promise.all([
        saveResumeIntelligenceAnalysis({
          userId,
          resumeId: saved.resumeId,
          resumeVersionId: saved.versionId,
          report: intelligence,
        }),
        updateBaseResumeAnalysisProjection({
          userId,
          versionId: saved.versionId,
          overallScore: intelligence.overallScore.value,
        }),
      ]);
    }
    return resumeData(request, {
      resumeId: saved.resumeId,
      versionId: saved.versionId,
      versionNumber: saved.versionNumber,
      createdAt: saved.uploadedAt,
      score: intelligence?.overallScore.value ?? null,
      confidence: intelligence?.overallScore.confidence ?? null,
    }, 201);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const POST = withApiContract(POSTHandler);
