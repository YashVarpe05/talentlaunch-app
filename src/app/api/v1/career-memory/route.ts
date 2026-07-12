import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure, readJsonObject } from "@/lib/career-memory-api";
import { getCareerMemoryState, removeUserCareerMemory } from "@/lib/career-memory-service";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function read(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view Career Memory.");
  try { return resumeData(request, await getCareerMemoryState(userId)); }
  catch (error) { return careerMemoryFailure(request, error); }
}

async function refresh(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to refresh Career Memory.");
  try { return resumeData(request, await getCareerMemoryState(userId, true)); }
  catch (error) { return careerMemoryFailure(request, error); }
}

async function remove(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to delete Career Memory.");
  const body = await readJsonObject(request);
  if (body?.confirmation !== "DELETE CAREER MEMORY") return resumeProblem(request, 400, "CONFIRMATION_REQUIRED", "Type DELETE CAREER MEMORY to remove derived memory data.");
  try { return resumeData(request, { deletedSnapshots: await removeUserCareerMemory(userId) }); }
  catch (error) { return careerMemoryFailure(request, error); }
}

export const GET = withApiContract(read);
export const POST = withApiContract(refresh);
export const DELETE = withApiContract(remove);
