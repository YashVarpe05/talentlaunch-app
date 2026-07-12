import { withApiContract } from "@/lib/api-contract";
import { careerMemoryFailure, cleanStrings, cleanText, readJsonObject } from "@/lib/career-memory-api";
import { saveCareerGoal } from "@/lib/career-memory-repository";
import { isResumeUuid, resumeData, resumeProblem } from "@/lib/resume-api";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return resumeProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to manage career goals.");
  const body = await readJsonObject(request);
  if (!body) return resumeProblem(request, 400, "INVALID_GOAL", "Provide a valid career goal.");
  const targetRole = cleanText(body.targetRole, 120);
  const targetCompany = cleanText(body.targetCompany, 120);
  const targetIndustry = cleanText(body.targetIndustry, 120);
  if (!targetRole && !targetCompany && !targetIndustry) return resumeProblem(request, 400, "INVALID_GOAL", "Add a target role, company, or industry.");
  const progress = Number(body.progress ?? 0);
  const status = ["active", "completed", "archived"].includes(String(body.status)) ? String(body.status) as "active" | "completed" | "archived" : "active";
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) return resumeProblem(request, 400, "INVALID_GOAL", "Goal progress must be between 0 and 100.");
  const salary = body.expectedSalary && typeof body.expectedSalary === "object" && !Array.isArray(body.expectedSalary) ? body.expectedSalary as Record<string, unknown> : null;
  const amount = salary ? Number(salary.amount) : 0;
  const currency = salary ? String(salary.currency ?? "").toUpperCase() : "";
  const period = salary?.period === "month" ? "month" as const : "year" as const;
  if (salary && (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000 || !/^[A-Z]{3}$/.test(currency) || !["month", "year"].includes(String(salary.period)))) return resumeProblem(request, 400, "INVALID_GOAL", "Salary must include a positive amount, three-letter currency, and month or year period.");
  const goalId = cleanText(body.id, 36);
  if (goalId && !isResumeUuid(goalId)) return resumeProblem(request, 400, "INVALID_GOAL", "Goal ID is invalid.");
  try {
    return resumeData(request, await saveCareerGoal(userId, goalId, {
      targetRole, targetCompany, targetIndustry,
      expectedSalary: salary ? { amount, currency, period } : null,
      preferredTechnologies: cleanStrings(body.preferredTechnologies, 30),
      learningGoals: cleanStrings(body.learningGoals, 30, 160),
      progress, status,
    }));
  } catch (error) { return careerMemoryFailure(request, error); }
}

export const POST = withApiContract(POSTHandler);
