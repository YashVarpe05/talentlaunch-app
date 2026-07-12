import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure, cleanText, readJsonObject } from "@/lib/career-memory-api";
import { saveCareerLearning } from "@/lib/career-memory-repository";
import { isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to manage learning progress.");
  const body = await readJsonObject(request);
  const skill = cleanText(body?.skill, 80); const activity = cleanText(body?.activity, 200);
  const status = ["planned", "in_progress", "completed"].includes(String(body?.status)) ? String(body?.status) as "planned" | "in_progress" | "completed" : "planned";
  const progress = Number(body?.progress ?? 0);
  const evidenceUrl = cleanText(body?.evidenceUrl, 500);
  if (!skill || !activity || !Number.isInteger(progress) || progress < 0 || progress > 100) return resumeProblem(request, 400, "INVALID_LEARNING_RECORD", "Skill, activity, and progress from 0 to 100 are required.");
  if (evidenceUrl) { try { const url = new URL(evidenceUrl); if (url.protocol !== "https:") throw new Error(); } catch { return resumeProblem(request, 400, "INVALID_LEARNING_RECORD", "Evidence URL must be a valid HTTPS URL."); } }
  const learningId = cleanText(body?.id, 36);
  if (learningId && !isResumeUuid(learningId)) return resumeProblem(request, 400, "INVALID_LEARNING_RECORD", "Learning record ID is invalid.");
  try { return resumeData(request, await saveCareerLearning(userId, learningId, { skill, activity, status, progress, evidenceUrl, occurredAt: new Date().toISOString() })); }
  catch (error) { return careerMemoryFailure(request, error); }
}

export const POST = withApiContract(POSTHandler);
