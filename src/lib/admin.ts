import "server-only";
import { cache } from "react";
import { currentUser } from "@clerk/nextjs/server";
import { apiProblem } from "./api-contract";
import { getSupabaseAdmin } from "./supabase/admin";
import { ensureAppUser } from "./users";
import { isMissingSchemaError } from "./supabase-errors";
import { getAuthUserId } from "./server-auth";

export type AdminUser = {
  id: string;
  email: string | null;
  name: string | null;
};

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

function envAllowsAdmin(user: AdminUser): boolean {
  const adminIds = envList("TALENTLAUNCH_ADMIN_USER_IDS");
  const adminEmails = envList("TALENTLAUNCH_ADMIN_EMAILS");
  return (
    adminIds.includes(user.id.toLowerCase()) ||
    Boolean(user.email && adminEmails.includes(user.email.toLowerCase()))
  );
}

export function hasBootstrapAdminAccess(user: AdminUser): boolean {
  return envAllowsAdmin(user);
}

export const getCurrentAdmin = cache(async (): Promise<AdminUser | null> => {
  const clerkUser = await currentUser();
  if (!clerkUser) return null;

  const user: AdminUser = {
    id: clerkUser.id,
    email: clerkUser.primaryEmailAddress?.emailAddress ?? null,
    name: [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || null,
  };

  if (envAllowsAdmin(user)) {
    await ensureAppUser();
    return user;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return process.env.NODE_ENV !== "production" ? user : null;
  }

  const { data, error } = await supabase
    .from("app_users")
    .select("is_admin, account_status")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      const { data: legacy } = await supabase
        .from("app_users")
        .select("is_admin")
        .eq("id", user.id)
        .maybeSingle();
      return legacy?.is_admin === true ? user : null;
    }
    console.error("[admin] admin lookup failed:", error.message);
    return null;
  }

  return data?.is_admin === true && data.account_status !== "banned" && data.account_status !== "suspended" && data.account_status !== "deactivated"
    ? user
    : null;
});

export async function isCurrentUserAdmin(): Promise<boolean> {
  return Boolean(await getCurrentAdmin());
}

export async function requireAdminApi(
  request: Request,
): Promise<{ admin: AdminUser; response?: never } | { admin?: never; response: Response }> {
  if (!(await getAuthUserId())) {
    return { response: apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to use the admin API.") };
  }
  const admin = await getCurrentAdmin();
  if (!admin) {
    return { response: apiProblem(request, 403, "ADMIN_ACCESS_REQUIRED", "Admin access is required.") };
  }
  return { admin };
}
