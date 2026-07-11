import { withApiContract } from "@/lib/api-contract";
import { createResumeVariant, listResumeVariants, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { isResumeUuid, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ResumeBuilderError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Resume Variants are temporarily unavailable.", true);
}

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view Resume Variants.");
  try { return resumeData(request, await listResumeVariants(userId)); } catch (error) { return failure(request, error); }
}

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to create a Resume Variant.");
  try {
    const body = await readResumeJson(request, 350_000);
    const applicationId = typeof body.applicationId === "string" && isResumeUuid(body.applicationId) ? body.applicationId : null;
    return resumeData(request, await createResumeVariant({
      userId, name: typeof body.name === "string" ? body.name : "", type: body.type,
      targetRole: typeof body.targetRole === "string" ? body.targetRole : null,
      company: typeof body.company === "string" ? body.company : null,
      applicationId, markdown: typeof body.markdown === "string" ? body.markdown : "",
      settings: body.settings, tailoringReport: body.tailoringReport,
    }), 201);
  } catch (error) { return failure(request, error); }
}

export const GET = withApiContract(GETHandler);
export const POST = withApiContract(POSTHandler);
