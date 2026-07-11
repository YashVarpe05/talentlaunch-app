import { withApiContract } from "@/lib/api-contract";
import { discardResumeBuilderDraft, getResumeBuilderState, ResumeBuilderError, saveResumeBuilderDraft } from "@/lib/resume-builder-repository";
import { readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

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

async function DELETEHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to discard a Resume Draft.");
  try { await discardResumeBuilderDraft(userId); return resumeData(request, { discarded: true }); } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const PUT = withApiContract(PUTHandler);
export const DELETE = withApiContract(DELETEHandler);
