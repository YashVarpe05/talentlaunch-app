import { apiData, apiProblem, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { updateRecruiterJobStatus } from "@/lib/recruiter-workspace";

export const runtime = "nodejs"; type Context = { params: Promise<{ jobId: string }> };
async function PATCHHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const { jobId } = await context.params; if (!isApiUuid(jobId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Job ID is invalid."); try { const body = await readApiJson(request, 4_096); return apiData(request, await updateRecruiterJobStatus(auth.userId, jobId, body.status)); } catch (error) { return recruiterApiFailure(request, "recruiter.job_update_failed", error); } }
export const PATCH = withApiContract(PATCHHandler);
