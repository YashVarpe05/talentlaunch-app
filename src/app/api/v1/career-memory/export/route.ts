import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure } from "@/lib/career-memory-api";
import { exportUserCareerMemory } from "@/lib/career-memory-service";
import { resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to export Career Memory.");
  try {
    const data = await exportUserCareerMemory(userId);
    return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="talentlaunch-career-memory-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "private, no-store" } });
  } catch (error) { return careerMemoryFailure(request, error); }
}

export const GET = withApiContract(GETHandler);
