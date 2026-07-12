import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { createEnterpriseApiKey, revokeEnterpriseApiKey } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await createEnterpriseApiKey(auth.userId, await readApiJson(request, 8_192)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.api_key_create_failed", error); } }
async function DELETEHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { const body = await readApiJson(request, 2_048); return apiData(request, await revokeEnterpriseApiKey(auth.userId, body.keyId)); } catch (error) { return enterpriseApiFailure(request, "enterprise.api_key_revoke_failed", error); } }
export const POST = withApiContract(POSTHandler); export const DELETE = withApiContract(DELETEHandler);
