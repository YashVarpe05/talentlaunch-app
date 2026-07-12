import { apiData, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { updateDriveParticipant } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
type Context = { params: Promise<{ driveId: string }> };
async function PATCHHandler(request: Request, context: Context) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; const { driveId } = await context.params; if (!isApiUuid(driveId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Drive ID is invalid."); try { return apiData(request, await updateDriveParticipant(auth.userId, driveId, await readApiJson(request, 8_192))); } catch (error) { return enterpriseApiFailure(request, "enterprise.participant_update_failed", error); } }
export const PATCH = withApiContract(PATCHHandler);
