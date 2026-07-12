import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { createPlacementDrive } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await createPlacementDrive(auth.userId, await readApiJson(request, 32_768)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.drive_create_failed", error); } }
export const POST = withApiContract(POSTHandler);
