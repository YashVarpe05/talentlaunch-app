"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { setUserAdminFlag } from "@/lib/admin-users";
import { isAdminUserManagementReady } from "@/lib/admin-user-management";

const USERS_PATH = "/dashboard/admin/users";

export async function setAdminFlagAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${USERS_PATH}?error=Admin+access+required`);
  if (!(await isAdminUserManagementReady())) {
    redirect(`${USERS_PATH}?error=${encodeURIComponent("Apply 20260709200629_admin_user_management.sql before changing access.")}`);
  }
  const userId = String(formData.get("userId") ?? "");
  const isAdmin = String(formData.get("isAdmin") ?? "") === "true";
  const result = await setUserAdminFlag(admin, userId, isAdmin);
  revalidatePath(USERS_PATH);
  redirect(`${USERS_PATH}?${result.ok ? "updated=User+access+updated" : `error=${encodeURIComponent(result.error)}`}`);
}
