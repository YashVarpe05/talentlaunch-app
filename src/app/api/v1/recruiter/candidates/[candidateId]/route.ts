import { apiData, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { getRecruiterCandidateDetail, moveRecruiterCandidate } from "@/lib/recruiter-workspace";

export const runtime = "nodejs"; type Context = { params: Promise<{ candidateId: string }> };
async function GETHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const { candidateId } = await context.params; if (!isApiUuid(candidateId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Candidate ID is invalid."); try { return apiData(request, await getRecruiterCandidateDetail(auth.userId, candidateId)); } catch (error) { return recruiterApiFailure(request, "recruiter.candidate_load_failed", error); } }
async function PATCHHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const { candidateId } = await context.params; if (!isApiUuid(candidateId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Candidate ID is invalid."); try { const body = await readApiJson(request, 8_192); return apiData(request, await moveRecruiterCandidate(auth.userId, candidateId, body.stage, body.reason)); } catch (error) { return recruiterApiFailure(request, "recruiter.candidate_move_failed", error); } }
export const GET = withApiContract(GETHandler); export const PATCH = withApiContract(PATCHHandler);
