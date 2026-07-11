import { parseApiPagination, withApiContract } from "@/lib/api-contract";
import { getResumeResource, listResumeVersions } from "@/lib/resume-repository";
import { handleResumeApiError, isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request, context: { params: Promise<{ resumeId: string }> }) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view resume history.");
  try {
    const { resumeId } = await context.params;
    if (!isResumeUuid(resumeId)) return resumeProblem(request, 400, "DOCUMENT_SCHEMA_INVALID", "The resume ID is invalid.");
    if (!(await getResumeResource(userId, resumeId))) return resumeProblem(request, 404, "RESUME_NOT_FOUND", "The resume was not found.");
    const { limit, cursor } = parseApiPagination(request, { limit: 20, maxLimit: 100 });
    const page = await listResumeVersions(userId, resumeId, {
      limit,
      cursor,
    });
    return resumeData(request, page.items, 200, { pagination: { limit, nextCursor: page.nextCursor, hasMore: page.hasMore } });
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const GET = withApiContract(GETHandler);
