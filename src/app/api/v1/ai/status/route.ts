import { apiData, ApiError, withApiContract } from "@/lib/api-contract";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  if (!(await getAuthUserId())) {
    throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to view AI availability.");
  }
  const { isUsingMockAi } = await import("@/lib/ai");
  return apiData(request, { aiMode: (await isUsingMockAi()) ? "development" : "live" });
}

export const GET = withApiContract(GETHandler);
