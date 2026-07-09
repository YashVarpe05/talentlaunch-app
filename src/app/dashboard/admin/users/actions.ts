"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { setUserAdminFlag } from "@/lib/admin-users";

const USERS_PATH = "/dashboard/admin/users";

export async function setAdminFlagAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${USERS_PATH}?error=Admin+access+required`);
  const userId = String(formData.get("userId") ?? "");
  const isAdmin = String(formData.get("isAdmin") ?? "") === "true";
  const result = await setUserAdminFlag(admin, userId, isAdmin);
  revalidatePath(USERS_PATH);
  redirect(`${USERS_PATH}?${result.ok ? "updated=User+access+updated" : `error=${encodeURIComponent(result.error)}`}`);
}
