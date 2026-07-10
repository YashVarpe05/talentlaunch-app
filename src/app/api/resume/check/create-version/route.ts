import { handleResumeApiError, resumeData, resumeProblem, resumeRequestId } from "@/lib/resume-api";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { saveResumeIntelligenceAnalysis } from "@/lib/resume-intelligence-repository";
import { runResumeIntelligence } from "@/lib/resume-intelligence";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { saveResumeFoundation } from "@/lib/resume-service";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to create a Resume Version.");

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_TEXT_CHARS * 2) {
    return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The Resume Draft is too large.");
  }
  const body = await request.json().catch(() => ({}));
  const builderMarkdown = typeof body?.builderMarkdown === "string" ? body.builderMarkdown.trim() : "";
  if (builderMarkdown.length < 50) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The Resume Draft is too short to version.");
  if (builderMarkdown.length > MAX_TEXT_CHARS) return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The Resume Draft is too large.");

  const targetRole = normalizeTargetRole(typeof body?.targetRole === "string" ? body.targetRole : null);
  const jobDescription = typeof body?.jobDescription === "string" && body.jobDescription.trim()
    ? body.jobDescription.trim().slice(0, MAX_TEXT_CHARS)
    : null;
  const reportId = typeof body?.reportId === "string" && /^[0-9a-f-]{36}$/i.test(body.reportId) ? body.reportId : null;
  const previousScore = Number(body?.overallScore);
  const overallScore = Number.isFinite(previousScore) ? Math.max(0, Math.min(100, Math.round(previousScore))) : null;

  try {
    const ownedReportId = reportId && await getCheckerReport(userId, reportId) ? reportId : null;
    const saved = await saveResumeFoundation({
      userId,
      resumeText: builderMarkdown,
      originalName: "TalentLaunch Resume Draft",
      legacyReport: { source: "ai_improvement_draft", checkerReportId: ownedReportId },
      overallScore,
      targetRole,
      creationReason: "builder_publish",
      requestId: resumeRequestId(request),
    });
    let intelligence = null;
    if (saved.parserResult) {
      intelligence = runResumeIntelligence({
        parserResult: saved.parserResult,
        targetRole,
        jobDescription,
      });
      await saveResumeIntelligenceAnalysis({
        userId,
        resumeId: saved.resumeId,
        resumeVersionId: saved.versionId,
        report: intelligence,
      });
    }
    return resumeData(request, {
      resumeId: saved.resumeId,
      versionId: saved.versionId,
      versionNumber: saved.versionNumber,
      createdAt: saved.uploadedAt,
      score: intelligence?.overallScore.value ?? overallScore,
      confidence: intelligence?.overallScore.confidence ?? null,
    }, 201);
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}
