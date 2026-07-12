import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { createEnterpriseStructure, updateEnterpriseTeamMember } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await createEnterpriseStructure(auth.userId, await readApiJson(request, 16_384)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.structure_create_failed", error); } }
async function PATCHHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await updateEnterpriseTeamMember(auth.userId, await readApiJson(request, 8_192))); } catch (error) { return enterpriseApiFailure(request, "enterprise.team_member_update_failed", error); } }
export const POST = withApiContract(POSTHandler); export const PATCH = withApiContract(PATCHHandler);
