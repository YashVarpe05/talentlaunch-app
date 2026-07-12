import { apiData, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { createEnterpriseWorkspace, getEnterpriseWorkspaceState, saveEnterpriseSettings } from "@/lib/enterprise-workspace";

export const runtime = "nodejs";
async function GETHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; const value = new URL(request.url).searchParams.get("workspace"); try { return apiData(request, await getEnterpriseWorkspaceState(auth.userId, value && isApiUuid(value) ? value : null)); } catch (error) { return enterpriseApiFailure(request, "enterprise.workspace_load_failed", error); } }
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await createEnterpriseWorkspace(auth.userId, await readApiJson(request, 8_192)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.workspace_create_failed", error); } }
async function PATCHHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await saveEnterpriseSettings(auth.userId, await readApiJson(request, 65_536))); } catch (error) { return enterpriseApiFailure(request, "enterprise.settings_update_failed", error); } }
export const GET = withApiContract(GETHandler); export const POST = withApiContract(POSTHandler); export const PATCH = withApiContract(PATCHHandler);
