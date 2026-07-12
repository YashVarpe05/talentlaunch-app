import { apiData, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { getRecruiterCandidateResumeDownload } from "@/lib/recruiter-workspace";

export const runtime = "nodejs"; type Context = { params: Promise<{ candidateId: string }> };
async function POSTHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const { candidateId } = await context.params; if (!isApiUuid(candidateId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Candidate ID is invalid."); try { return apiData(request, await getRecruiterCandidateResumeDownload(auth.userId, candidateId)); } catch (error) { return recruiterApiFailure(request, "recruiter.resume_download_failed", error); } }
export const POST = withApiContract(POSTHandler);
