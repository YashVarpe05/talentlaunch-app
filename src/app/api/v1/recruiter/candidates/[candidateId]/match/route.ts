import { apiData, apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { runRecruiterCandidateMatch } from "@/lib/recruiter-workspace";
import { enforceFixedWindowLimit } from "@/lib/usage";

export const runtime = "nodejs"; export const maxDuration = 60; type Context = { params: Promise<{ candidateId: string }> };
async function POSTHandler(request: Request, context: Context) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const limited = await enforceFixedWindowLimit(auth.userId, "recruiter_match", 30, 3600); if (limited) return limited; const { candidateId } = await context.params; if (!isApiUuid(candidateId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Candidate ID is invalid."); try { return apiData(request, await runRecruiterCandidateMatch(auth.userId, candidateId)); } catch (error) { return recruiterApiFailure(request, "recruiter.match_failed", error); } }
export const POST = withApiContract(POSTHandler);
