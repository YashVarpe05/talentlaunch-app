import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { requestCandidateConsent } from "@/lib/recruiter-workspace";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const limited = await enforceFixedWindowLimit(auth.userId, "recruiter_invite", 30, 3600); if (limited) return limited; try { return apiData(request, await requestCandidateConsent(auth.userId, await readApiJson(request, 12_288)), 202); } catch (error) { return recruiterApiFailure(request, "recruiter.consent_request_failed", error); } }
export const POST = withApiContract(POSTHandler);
