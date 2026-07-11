import { parseApiPagination, withApiContract } from "@/lib/api-contract";
import { listResumeTimeline } from "@/lib/resume-repository";
import { handleResumeApiError, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view your resume timeline.");
  try {
    const { limit, cursor } = parseApiPagination(request, { limit: 20, maxLimit: 100 });
    const page = await listResumeTimeline(userId, {
      limit,
      cursor,
    });
    return resumeData(request, page.items, 200, { pagination: { limit, nextCursor: page.nextCursor, hasMore: page.hasMore } });
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

export const GET = withApiContract(GETHandler);
