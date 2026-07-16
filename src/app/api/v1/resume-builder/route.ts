import { withApiContract } from "@/lib/api-contract";
import { discardResumeBuilderDraft, getResumeBuilderState, ResumeBuilderError, saveResumeBuilderDraft } from "@/lib/resume-builder-repository";
import { parseResumeTextDocument } from "@/lib/resume-parser";
import { verifyResumeExport, verifyResumeExports } from "@/lib/resume-export-verification";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { handleResumeApiError, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { normalizeCanonicalResumeDocument } from "@/lib/resume-foundation";
import { normalizeBuilderSettings } from "@/lib/resume-templates";
import { analyzeResumeBuilderDocument } from "@/lib/resume-builder-analysis";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return handleResumeApiError(request, error);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to open Resume Builder.");
  try { return resumeData(request, await getResumeBuilderState(userId)); } catch (error) { return failure(request, error); }
}

async function PUTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to save a Resume Draft.");
  try {
    const body = await readResumeJson(request, 300_000);
    if (!Number.isInteger(body.expectedRevision) || Number(body.expectedRevision) < 0) {
      return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "expectedRevision must be a non-negative integer.", false, { expectedRevision: "A current draft revision is required." });
    }
    return resumeData(request, await saveResumeBuilderDraft({
      userId,
      baseVersionId: typeof body.baseVersionId === "string" ? body.baseVersionId : "",
      title: typeof body.title === "string" ? body.title : "Resume Draft",
      markdown: typeof body.markdown === "string" ? body.markdown : "",
      document: body.document,
      identitySnapshot: body.identitySnapshot,
      source: body.source === "document" ? "document" : "markdown",
      expectedRevision: Number(body.expectedRevision),
      activeVariantId: body.activeVariantId,
      targetRole: body.targetRole,
      settings: body.settings,
      hiddenSections: body.hiddenSections,
    }));
  } catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to analyze a Resume Draft.");
  try {
    const body = await readResumeJson(request, 300_000);
    if (body.mode === "verify_export" || body.mode === "verify_exports") {
      const limited = await enforceFixedWindowLimit(userId, "resume_builder_export_verify", 10, 600);
      if (limited) return limited;
      let document;
      try {
        document = normalizeCanonicalResumeDocument(body.document);
      } catch {
        return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The Resume Draft must match the canonical Resume JSON before export verification.");
      }
      const settings = normalizeBuilderSettings(body.settings);
      const verificationInput = {
        document,
        settings,
        targetRole: normalizeTargetRole(typeof body.targetRole === "string" ? body.targetRole : null),
      };
      const verification = body.mode === "verify_exports"
        ? await verifyResumeExports(verificationInput)
        : await verifyResumeExport(verificationInput);
      return resumeData(request, verification);
    }
    const limited = await enforceFixedWindowLimit(userId, "resume_builder_analysis", 120, 600);
    if (limited) return limited;
    const markdown = typeof body.markdown === "string" ? body.markdown.replace(/\r\n/g, "\n").trim() : "";
    const jobDescription = typeof body.jobDescription === "string" ? body.jobDescription.replace(/\r\n/g, "\n").trim() : "";
    if (markdown.length < 50) return resumeProblem(request, 400, "DRAFT_INVALID", "Add more Resume content before running analysis.");
    if (markdown.length > MAX_TEXT_CHARS) return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The Resume Draft is too large to analyze.");
    if (jobDescription.length > MAX_TEXT_CHARS) return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The selected job description is too large to analyze.");
    const parserResult = parseResumeTextDocument(markdown, { source: "builder" });
    if (parserResult.validation.status === "failed") {
      return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", parserResult.validation.issues.find((issue) => issue.severity === "error")?.message ?? "The Resume Draft could not be normalized safely.");
    }
    const normalizedTargetRole = normalizeTargetRole(typeof body.targetRole === "string" ? body.targetRole : null);
    const { intelligence, jobMatch, tailoringRecommendations } = analyzeResumeBuilderDocument({
      parserResult,
      targetRole: normalizedTargetRole,
      jobDescription: jobDescription || null,
    });
    return resumeData(request, {
      overallScore: intelligence.overallScore,
      categoryScores: intelligence.categoryScores,
      sectionScores: intelligence.sectionScores,
      recommendations: intelligence.recommendations,
      confidence: intelligence.confidence.overall,
      analyzedAt: intelligence.methodology.generatedAt,
      jobMatch,
      tailoringRecommendations,
    });
  } catch (error) {
    return failure(request, error);
  }
}

async function DELETEHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to discard a Resume Draft.");
  const expectedRevisionParam = new URL(request.url).searchParams.get("expectedRevision");
  const expectedRevision = expectedRevisionParam === null ? Number.NaN : Number(expectedRevisionParam);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "expectedRevision must be a non-negative integer.", false, { expectedRevision: "A current draft revision is required." });
  }
  try { await discardResumeBuilderDraft(userId, expectedRevision); return resumeData(request, { discarded: true }); } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
export const PUT = withApiContract(PUTHandler);
export const DELETE = withApiContract(DELETEHandler);
