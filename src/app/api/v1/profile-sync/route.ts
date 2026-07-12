import { apiLogError, withApiContract } from "@/lib/api-contract";
import { getProfileSyncState, ProfileSyncError } from "@/lib/profile-sync-service";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

function failure(request: Request, error: unknown) {
  if (error instanceof ProfileSyncError) return resumeProblem(request, error.status, error.code, error.message, error.status >= 500);
  apiLogError(request, "profile_sync.request_failed", error);
  return resumeProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "Profile Sync is temporarily unavailable.", true);
}

async function handle(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view your unified career profile.");
  try {
    const state = await getProfileSyncState(userId);
    if (request.method === "POST") after(() => refreshCareerMemoryInBackground(userId));
    return resumeData(request, state);
  } catch (error) {
    return failure(request, error);
  }
}

export const GET = withApiContract(handle);
export const POST = withApiContract(handle);
