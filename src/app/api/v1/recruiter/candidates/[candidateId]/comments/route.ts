import { apiData, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { addRecruiterComment } from "@/lib/recruiter-workspace";

export const runtime = "nodejs"; type Context = { params: Promise<{ candidateId: string }> };
async function POSTHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const { candidateId } = await context.params; if (!isApiUuid(candidateId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Candidate ID is invalid."); try { const body = await readApiJson(request, 8_192); return apiData(request, await addRecruiterComment(auth.userId, candidateId, body.body), 201); } catch (error) { return recruiterApiFailure(request, "recruiter.comment_failed", error); } }
export const POST = withApiContract(POSTHandler);
