"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import {
  isAdminUserManagementReady,
  removeAdminUserResume,
  rescanAdminUserGithub,
  rescanAdminUserLinkedIn,
  runAdminAccountAction,
  updateAdminUserAccess,
  updateAdminUserBasic,
  updateAdminUserLinks,
  updateAdminUserProfessional,
  updateAdminUserSubscription,
  uploadAdminUserResume,
  type MutationResult,
} from "@/lib/admin-user-management";

function userPath(userId: string): string {
  return `/dashboard/admin/users/${encodeURIComponent(userId)}`;
}

function fields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    [...formData.entries()]
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([key, value]) => [key, value]),
  );
}

async function run(
  formData: FormData,
  mutation: (admin: NonNullable<Awaited<ReturnType<typeof getCurrentAdmin>>>, userId: string) => Promise<MutationResult>,
): Promise<never> {
  const userId = String(formData.get("userId") ?? "");
  const path = userPath(userId);
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${path}?error=Admin+access+required`);
  if (!(await isAdminUserManagementReady())) {
    redirect(`${path}?error=${encodeURIComponent("Apply 20260709200629_admin_user_management.sql before editing users.")}`);
  }
  const result = await mutation(admin, userId);
  revalidatePath("/dashboard/admin/users");
  revalidatePath(path);
  const key = result.ok ? "updated" : "error";
  const message = result.ok ? result.message ?? "User updated" : result.error;
  redirect(`${path}?${key}=${encodeURIComponent(message)}`);
}

export async function updateBasicAction(formData: FormData) {
  return run(formData, (admin, userId) => updateAdminUserBasic(admin, userId, fields(formData)));
}

export async function updateProfessionalAction(formData: FormData) {
  return run(formData, (admin, userId) => updateAdminUserProfessional(admin, userId, fields(formData)));
}

export async function updateLinksAction(formData: FormData) {
  return run(formData, (admin, userId) => updateAdminUserLinks(admin, userId, fields(formData)));
}

export async function updateAccessAction(formData: FormData) {
  return run(formData, (admin, userId) => updateAdminUserAccess(admin, userId, fields(formData)));
}

export async function updateSubscriptionAction(formData: FormData) {
  return run(formData, (admin, userId) => updateAdminUserSubscription(admin, userId, fields(formData)));
}

export async function accountAction(formData: FormData) {
  return run(formData, (admin, userId) =>
    runAdminAccountAction(admin, userId, String(formData.get("accountAction") ?? "")),
  );
}

export async function uploadResumeAction(formData: FormData) {
  return run(formData, (admin, userId) => {
    const file = formData.get("resume");
    return uploadAdminUserResume(
      admin,
      userId,
      file instanceof File ? file : new File([], ""),
      String(formData.get("targetRole") ?? ""),
    );
  });
}

export async function removeResumeAction(formData: FormData) {
  return run(formData, (admin, userId) =>
    removeAdminUserResume(admin, userId, String(formData.get("resumeId") ?? "")),
  );
}

export async function rescanGithubAction(formData: FormData) {
  return run(formData, rescanAdminUserGithub);
}

export async function rescanLinkedInAction(formData: FormData) {
  return run(formData, rescanAdminUserLinkedIn);
}
