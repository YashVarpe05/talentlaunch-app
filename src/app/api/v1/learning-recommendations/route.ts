import { apiData, apiProblem, withApiContract } from "@/lib/api-contract";
import { getSkillDemandForUser } from "@/lib/job-demand";
import { MAX_LEARNING_SKILLS, recommendLearningForSkills } from "@/lib/learning-recommendations";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

/** GET ?skill=React&skill=SQL — learning picks for up to 12 skills. */
async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to view learning recommendations.");
  const skills = new URL(request.url).searchParams.getAll("skill")
    .map((skill) => skill.replace(/[\u0000-\u001f\u007f]/g, " ").trim())
    .filter((skill) => skill.length >= 1 && skill.length <= 80);
  if (!skills.length || skills.length > MAX_LEARNING_SKILLS) {
    return apiProblem(request, 400, "INVALID_SKILLS", `Pass between 1 and ${MAX_LEARNING_SKILLS} skill parameters.`);
  }
  return apiData(request, { recommendations: await recommendLearningForSkills(skills, { demand: await getSkillDemandForUser(userId) }) });
}

export const GET = withApiContract(GETHandler);
