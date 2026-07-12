import { apiData, readApiJson, withApiContract } from "@/lib/api-contract";
import { enterpriseApiFailure, enterpriseApiUser } from "@/lib/enterprise-api";
import { publishEnterpriseAnnouncement } from "@/lib/enterprise-workspace";
export const runtime = "nodejs";
async function POSTHandler(request: Request) { const auth = await enterpriseApiUser(request); if (auth.response) return auth.response; try { return apiData(request, await publishEnterpriseAnnouncement(auth.userId, await readApiJson(request, 16_384)), 201); } catch (error) { return enterpriseApiFailure(request, "enterprise.announcement_failed", error); } }
export const POST = withApiContract(POSTHandler);
