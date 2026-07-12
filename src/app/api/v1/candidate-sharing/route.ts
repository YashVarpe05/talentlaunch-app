import { apiData, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { requireAdminApi } from "@/lib/admin";
import { recruiterApiFailure } from "@/lib/recruiter-api";
import { listCandidateSharing, reviewCandidateSharing, revokeCandidateSharing } from "@/lib/recruiter-workspace";

export const runtime = "nodejs";
async function GETHandler(request: Request) { const auth = await requireAdminApi(request); if (auth.response) return auth.response; try { return apiData(request, await listCandidateSharing(auth.admin.id)); } catch (error) { return recruiterApiFailure(request, "candidate_sharing.list_failed", error); } }
async function PATCHHandler(request: Request) { const auth = await requireAdminApi(request); if (auth.response) return auth.response; try { const body = await readApiJson(request, 8_192); if (body.action === "revoke") { const grantId = typeof body.grantId === "string" ? body.grantId : ""; if (!isApiUuid(grantId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Sharing grant ID is invalid."); return apiData(request, await revokeCandidateSharing(auth.admin.id, grantId)); } return apiData(request, await reviewCandidateSharing(auth.admin.id, body)); } catch (error) { return recruiterApiFailure(request, "candidate_sharing.update_failed", error); } }
export const GET = withApiContract(GETHandler); export const PATCH = withApiContract(PATCHHandler);
