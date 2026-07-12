import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { acceptEnterpriseInvitation, inviteEnterpriseMember } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await inviteEnterpriseMember(auth.userId, await readApiJson(request, 8_192)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.invitation_create_failed", error); } }
async function PATCHHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { const body = await readApiJson(request, 2_048); return apiData(request, await acceptEnterpriseInvitation(auth.userId, body.invitationId)); } catch (error) { return enterpriseApiFailure(request, "enterprise.invitation_accept_failed", error); } }
export const POST = withApiContract(POSTHandler); export const PATCH = withApiContract(PATCHHandler);
