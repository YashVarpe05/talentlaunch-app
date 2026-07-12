import { apiData, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { recruiterApiFailure, recruiterApiUser } from "@/lib/recruiter-api";
import { createRecruiterWorkspace, getRecruiterWorkspaceState } from "@/lib/recruiter-workspace";

export const runtime = "nodejs";
async function GETHandler(request: Request) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; const value = new URL(request.url).searchParams.get("workspace"); const workspaceId = value && isApiUuid(value) ? value : null; try { return apiData(request, await getRecruiterWorkspaceState(auth.userId, workspaceId)); } catch (error) { return recruiterApiFailure(request, "recruiter.workspace_load_failed", error); } }
async function POSTHandler(request: Request) { const auth = await recruiterApiUser(request); if (auth.response) return auth.response; try { const body = await readApiJson(request, 8_192); return apiData(request, await createRecruiterWorkspace(auth.userId, { organizationName: body.organizationName, workspaceName: body.workspaceName }), 201); } catch (error) { return recruiterApiFailure(request, "recruiter.workspace_create_failed", error); } }
export const GET = withApiContract(GETHandler); export const POST = withApiContract(POSTHandler);
