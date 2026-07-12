import { apiLogError, withApiContract } from "@/lib/api-contract";
import { ProfileSyncError, reviewProfileSyncSuggestion } from "@/lib/profile-sync-service";
import { isResumeUuid, readResumeJson, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

type Context = { params: Promise<{ suggestionId: string }> };

async function PATCHHandler(request: Request, context: Context) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review profile suggestions.");
  const { suggestionId } = await context.params;
  if (!isResumeUuid(suggestionId)) return resumeProblem(request, 400, "VALIDATION_FAILED", "Invalid profile suggestion ID.");
  try {
    const body = await readResumeJson(request, 2_048);
    const state = await reviewProfileSyncSuggestion({ userId, suggestionId, decision: body.decision, reason: body.reason });
    after(() => refreshCareerMemoryInBackground(userId));
    return resumeData(request, state);
  } catch (error) {
    if (error instanceof ProfileSyncError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
    apiLogError(request, "profile_sync.review_failed", error);
    return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "The profile suggestion could not be reviewed.", true);
  }
}

export const PATCH = withApiContract(PATCHHandler);
