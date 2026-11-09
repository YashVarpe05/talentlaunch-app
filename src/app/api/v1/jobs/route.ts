import { apiData, apiProblem, decodeApiOffsetCursor, encodeApiOffsetCursor, parseApiPagination, withApiContract } from "@/lib/api-contract";
import { jobFeedFailure } from "@/lib/job-feed-api";
import { listJobPostings } from "@/lib/job-recommendations";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

const POSTED_WITHIN = new Set([1, 3, 7, 14, 30]);

async function list(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to browse jobs.");
  const limited = await enforceFixedWindowLimit(userId, "job_feed", 120, 3600);
  if (limited) return limited;

  const { limit, cursor } = parseApiPagination(request, { limit: 20, maxLimit: 50 });
  const offset = decodeApiOffsetCursor(cursor);
  const params = new URL(request.url).searchParams;
  const postedWithin = Number(params.get("postedWithin"));
  try {
    const page = await listJobPostings({
      search: params.get("q"),
      location: params.get("location"),
      remoteOnly: params.get("remote") === "1",
      earlyCareerOnly: params.get("earlyCareer") === "1",
      postedWithinDays: POSTED_WITHIN.has(postedWithin) ? postedWithin : null,
      limit,
      offset,
    });
    return apiData(request, { jobs: page.items }, 200, {
      pagination: { limit, nextCursor: page.hasMore ? encodeApiOffsetCursor(offset + limit) : null, hasMore: page.hasMore },
    });
  } catch (error) {
    return jobFeedFailure(request, error);
  }
}

export const GET = withApiContract(list);
