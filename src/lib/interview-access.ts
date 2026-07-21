import "server-only";

import { requireAdminApi } from "./admin";
import { requireFeature } from "./users";

export async function requireInterviewApiAccess(request: Request) {
  const admin = await requireAdminApi(request);
  if (!admin.response) {
    return { userId: admin.admin.id };
  }

  const candidate = await requireFeature("interview_prep", request);
  if (candidate.response) return { response: candidate.response };
  return { userId: candidate.user.id };
}
