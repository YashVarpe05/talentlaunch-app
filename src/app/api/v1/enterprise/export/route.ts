import { apiProblem, isApiUuid, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { exportEnterpriseWorkspace } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function GETHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; const workspaceId = new URL(request.url).searchParams.get("workspace"); if (!workspaceId || !isApiUuid(workspaceId)) return apiProblem(request, 400, "VALIDATION_FAILED", "Workspace ID is invalid."); try { const data = await exportEnterpriseWorkspace(auth.userId, workspaceId); return new Response(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="talentlaunch-workspace-${workspaceId}.json"`, "Cache-Control": "private, no-store" } }); } catch (error) { return enterpriseApiFailure(request, "enterprise.export_failed", error); } }
export const GET = withApiContract(GETHandler);
