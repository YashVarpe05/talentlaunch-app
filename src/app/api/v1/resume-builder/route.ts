import { withApiContract } from "@/lib/api-contract";
import { discardResumeBuilderDraft, getResumeBuilderState, ResumeBuilderError, saveResumeBuilderDraft } from "@/lib/resume-builder-repository";
import { runResumeIntelligence } from "@/lib/resume-intelligence";
import { parseResumeTextDocument } from "@/lib/resume-parser";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { MAX_TEXT_CHARS } from "@/lib/limits";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Resume Builder is temporarily unavailable.", true);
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
    return resumeData(request, await saveResumeBuilderDraft({
      userId,
      baseVersionId: typeof body.baseVersionId === "string" ? body.baseVersionId : "",
      title: typeof body.title === "string" ? body.title : "Resume Draft",
      markdown: typeof body.markdown === "string" ? body.markdown : "",
      settings: body.settings,
      hiddenSections: body.hiddenSections,
    }));
  } catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to analyze a Resume Draft.");
  const limited = await enforceFixedWindowLimit(userId, "resume_builder_analysis", 120, 600);
  if (limited) return limited;
  try {
    const body = await readResumeJson(request, MAX_TEXT_CHARS + 4_096);
    const markdown = typeof body.markdown === "string" ? body.markdown.replace(/\r\n/g, "\n").trim() : "";
    if (markdown.length < 50) return resumeProblem(request, 400, "DRAFT_INVALID", "Add more Resume content before running analysis.");
    if (markdown.length > MAX_TEXT_CHARS) return resumeProblem(request, 413, "UPLOAD_TOO_LARGE", "The Resume Draft is too large to analyze.");
    const parserResult = parseResumeTextDocument(markdown, { source: "builder" });
    if (parserResult.validation.status === "failed") {
      return resumeProblem(request, 422, "DOCUMENT_SCHEMA_INVALID", parserResult.validation.issues.find((issue) => issue.severity === "error")?.message ?? "The Resume Draft could not be normalized safely.");
    }
    const intelligence = runResumeIntelligence({
      parserResult,
      targetRole: normalizeTargetRole(typeof body.targetRole === "string" ? body.targetRole : null),
    });
    return resumeData(request, {
      overallScore: intelligence.overallScore,
      categoryScores: intelligence.categoryScores,
      sectionScores: intelligence.sectionScores,
      recommendations: intelligence.recommendations,
      confidence: intelligence.confidence.overall,
      analyzedAt: intelligence.methodology.generatedAt,
    });
  } catch (error) {
    return failure(request, error);
  }
}

async function DELETEHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to discard a Resume Draft.");
  try { await discardResumeBuilderDraft(userId); return resumeData(request, { discarded: true }); } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
export const PUT = withApiContract(PUTHandler);
export const DELETE = withApiContract(DELETEHandler);
