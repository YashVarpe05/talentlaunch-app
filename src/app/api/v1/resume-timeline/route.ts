import { listResumeTimeline } from "@/lib/resume-repository";
import { handleResumeApiError, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view your resume timeline.");
  try {
    const url = new URL(request.url);
    const page = await listResumeTimeline(userId, {
      limit: Number(url.searchParams.get("limit") || 20),
      cursor: url.searchParams.get("cursor"),
    });
    return resumeData(request, page.items, 200, { page: { nextCursor: page.nextCursor, hasMore: page.hasMore } });
  } catch (error) {
    return handleResumeApiError(request, error);
  }
}

