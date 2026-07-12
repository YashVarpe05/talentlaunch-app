import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure, readJsonObject } from "@/lib/career-memory-api";
import { updateCareerMemorySettings, type CareerMemorySettings } from "@/lib/career-memory-repository";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

const fields: Record<string, keyof Omit<CareerMemorySettings, "updatedAt">> = { memoryEnabled: "memoryEnabled", aiContextEnabled: "aiContextEnabled", includeApplications: "includeApplications", includeInterviews: "includeInterviews", includeLearning: "includeLearning" };

async function PATCHHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to update memory settings.");
  const body = await readJsonObject(request); const patch: Partial<Omit<CareerMemorySettings, "updatedAt">> = {};
  for (const [input, output] of Object.entries(fields)) if (typeof body?.[input] === "boolean") patch[output] = body[input] as boolean;
  if (!Object.keys(patch).length) return resumeProblem(request, 400, "INVALID_SETTINGS", "Provide at least one boolean memory setting.");
  try { return resumeData(request, await updateCareerMemorySettings(userId, patch)); }
  catch (error) { return careerMemoryFailure(request, error); }
}

export const PATCH = withApiContract(PATCHHandler);
