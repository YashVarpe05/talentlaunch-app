import { apiData, ApiError, isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { getAuthUserId } from "@/lib/server-auth";
import { listUserNotifications, markUserNotificationsRead } from "@/lib/user-notifications";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to view notifications.");
  return apiData(request, { notifications: await listUserNotifications(userId) });
}

async function PATCHHandler(request: Request) {
  const userId = await getAuthUserId();
  if (!userId) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to update notifications.");
  const body = await readApiJson(request, 1_024);
  const all = body.all === true;
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!all && !isApiUuid(id)) {
    throw new ApiError(400, "VALIDATION_FAILED", "Provide a valid notification id or mark all notifications as read.", false, {
      id: "A valid notification id is required.",
    });
  }
  await markUserNotificationsRead(userId, all ? undefined : id);
  return apiData(request, { updated: true });
}

export const GET = withApiContract(GETHandler);
export const PATCH = withApiContract(PATCHHandler);
