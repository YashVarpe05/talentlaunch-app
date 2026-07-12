import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { inviteRecruiterMember } from "@/lib/recruiter-workspace";

export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await inviteRecruiterMember(auth.userId, await readApiJson(request, 8_192))); } catch (error) { return recruiterApiFailure(request, "recruiter.member_invite_failed", error); } }
export const POST = withApiContract(POSTHandler);
