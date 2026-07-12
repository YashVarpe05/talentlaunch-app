import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { createRecruiterJob } from "@/lib/recruiter-workspace";

export const runtime = "nodejs"; export const maxDuration = 60;
async function POSTHandler(request: Request) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await createRecruiterJob(auth.userId, await readApiJson(request, 65_536)), 201); } catch (error) { return recruiterApiFailure(request, "recruiter.job_create_failed", error); } }
export const POST = withApiContract(POSTHandler);
