import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure, cleanText, readJsonObject } from "@/lib/career-memory-api";
import { reviewCareerRecommendation } from "@/lib/career-memory-repository";
import type { CareerRecommendationMemory } from "@/lib/career-memory";
import { resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to review recommendations.");
  const body = await readJsonObject(request);
  const sourceType = cleanText(body?.sourceType, 80); const sourceKey = cleanText(body?.sourceKey, 200);
  const status = String(body?.status) as CareerRecommendationMemory["status"];
  const effectiveness = body?.effectiveness == null ? null : Number(body.effectiveness);
  if (!sourceType || !/^[a-z0-9_:-]{2,80}$/.test(sourceType) || !sourceKey || !["pending", "accepted", "rejected", "ignored", "completed"].includes(status) || (effectiveness != null && (!Number.isInteger(effectiveness) || effectiveness < 0 || effectiveness > 100))) return resumeProblem(request, 400, "INVALID_RECOMMENDATION_DECISION", "Provide a valid recommendation decision.");
  try { await reviewCareerRecommendation({ userId, sourceType, sourceKey, status, effectiveness, reason: cleanText(body?.reason, 500) }); after(() => refreshCareerMemoryInBackground(userId)); return resumeData(request, { reviewed: true }); }
  catch (error) { return careerMemoryFailure(request, error); }
}

export const POST = withApiContract(POSTHandler);
