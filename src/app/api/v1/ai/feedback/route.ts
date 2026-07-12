import { apiData, apiLogError, apiProblem, readApiJson, withApiContract } from "@/lib/api-contract";
import { recordAiFeedback } from "@/lib/ai-intelligence";
import { getAuthUserId } from "@/lib/server-auth";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) return apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to record AI feedback.");
  const limited = await enforceFixedWindowLimit(userId, "ai_feedback", 100, 3_600);
  if (limited) return limited;
  try {
    const body = await readApiJson(request, 12_000);
    const recorded = await recordAiFeedback({
      userId,
      feature: body.feature,
      promptId: body.promptId,
      requestId: body.requestId,
      suggestionId: body.suggestionId,
      outcome: body.outcome,
      reasonCode: body.reasonCode,
      correctedValue: body.correctedValue,
      editDistance: body.editDistance,
      metadata: body.metadata,
    });
    if (!recorded) return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "AI feedback storage is temporarily unavailable.", true);
    return apiData(request, { recorded: true }, 201);
  } catch (error) {
    if (error instanceof Error && /invalid|not found|does not match/i.test(error.message)) {
      return apiProblem(request, 400, "VALIDATION_FAILED", error.message);
    }
    apiLogError(request, "ai.feedback_failed", error);
    return apiProblem(request, 503, "DEPENDENCY_UNAVAILABLE", "AI feedback could not be recorded.", true);
  }
}

export const POST = withApiContract(POSTHandler);
