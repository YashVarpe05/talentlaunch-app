import { cache } from "react";
import { after } from "next/server";
import { apiProblem } from "./api-contract";
import { getSupabaseAdmin } from "./supabase/admin";
import { planAllows, type Feature, type Plan } from "./plans";
import { getMockUserPlan } from "./mock-db";
import { getAuthUserId, getCurrentServerUser } from "./server-auth";
import { isMissingSchemaError } from "./supabase-errors";
import { configuredPlanAllows } from "./pricing";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { hasAccountDeletionTombstone } from "./account-deletion";

export type { Plan };

export type AppUser = {
  id: string;
  email: string | null;
  name: string | null;
  current_plan: Plan;
  is_admin?: boolean;
  account_status: "active" | "deactivated" | "suspended" | "banned";
  subscription_status: "inactive" | "active" | "trial" | "cancelled" | "expired";
  plan_expires_at: string | null;
  feature_overrides: Partial<Record<Feature, boolean>>;
};

type AppUserRow = Omit<AppUser, "current_plan"> & { current_plan: Plan };

function effectivePlan(row: AppUserRow): Plan {
  if (row.current_plan === "free") return "free";
  if (row.subscription_status === "inactive" || row.subscription_status === "expired") return "free";
  if (row.plan_expires_at && Date.parse(row.plan_expires_at) <= Date.now()) return "free";
  return row.current_plan;
}

function normalizeUser(row: AppUserRow): AppUser {
  return { ...row, current_plan: effectivePlan(row) };
}

/** The app row for a user id, for background work that runs without a request (agents, crons). */
export async function getAppUserById(userId: string): Promise<AppUser | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("app_users")
    .select("id, email, name, current_plan, is_admin, account_status, subscription_status, plan_expires_at, feature_overrides")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return normalizeUser(data as AppUserRow);
}

export function appUserAllowsFeature(user: AppUser | null, feature: Feature): boolean {
  if (!user || user.account_status !== "active") return false;
  const override = user.feature_overrides?.[feature];
  return typeof override === "boolean" ? override : planAllows(user.current_plan, feature);
}

export async function appUserAllowsConfiguredFeature(user: AppUser | null, feature: Feature): Promise<boolean> {
  if (!user || user.account_status !== "active") return false;
  const override = user.feature_overrides?.[feature];
  return typeof override === "boolean" ? override : configuredPlanAllows(user.current_plan, feature);
}

/**
 * Get the signed-in Clerk user and their app row (plan) from Supabase.
 * Read-first (no write on every render); inserts only on first sight.
 * On a runtime DB error we retry with a plain SELECT before giving up, so a
 * transient upsert failure doesn't downgrade a paying user to "free".
 * Deduped per-request via React cache().
 */
export const ensureAppUser = cache(async (): Promise<AppUser | null> => {
  const user = await getCurrentServerUser();
  if (!user) return null;

  const email = user.primaryEmailAddress?.emailAddress ?? null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || null;
  const fallback: AppUser = {
    id: user.id,
    email,
    name,
    current_plan: isLocalPlaywrightRuntime() ? getMockUserPlan(user.id) : "free",
    account_status: "active",
    subscription_status: "inactive",
    plan_expires_at: null,
    feature_overrides: {},
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) return fallback; // backend not wired yet (dev mode)

  // Read-first — the common case after first sign-in.
  const { data: existing, error: readError } = await supabase
    .from("app_users")
    .select("id, email, name, current_plan, is_admin, account_status, subscription_status, plan_expires_at, feature_overrides, last_login_at, last_active_at")
    .eq("id", user.id)
    .maybeSingle();
  if (existing) {
    if (existing.account_status !== "active") return null;
    const primaryEmail = user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId) ?? user.emailAddresses[0];
    const snapshot = {
      email,
      name,
      username: user.username ?? null,
      profile_picture_url: user.imageUrl || null,
      email_verified: primaryEmail ? primaryEmail.verification?.status === "verified" : null,
      last_login_at: user.lastSignInAt ? new Date(user.lastSignInAt).toISOString() : null,
      last_active_at: user.lastActiveAt ? new Date(user.lastActiveAt).toISOString() : null,
    };
    const lastSnapshot = existing.last_active_at ? Date.parse(String(existing.last_active_at)) : 0;
    const nextSnapshot = snapshot.last_active_at ? Date.parse(snapshot.last_active_at) : 0;
    if (nextSnapshot > lastSnapshot || existing.email !== email || existing.name !== name) {
      after(async () => {
        const { error: snapshotError } = await supabase
          .from("app_users")
          .update({ ...snapshot, updated_at: new Date().toISOString() })
          .eq("id", user.id);
        if (snapshotError) console.error("[users] identity snapshot update failed:", snapshotError.message);
      });
    }
    return normalizeUser(existing as AppUserRow);
  }

  if (!readError) {
    try {
      if (await hasAccountDeletionTombstone(user.id)) return null;
    } catch (error) {
      console.error("[users] account deletion state lookup failed:", error);
      if (process.env.NODE_ENV === "production") return null;
    }
    // Genuinely new user — create the row.
    const { data: created, error: insertError } = await supabase
      .from("app_users")
      .upsert({
        id: user.id,
        email,
        name,
        username: user.username ?? null,
        profile_picture_url: user.imageUrl || null,
        email_verified: user.primaryEmailAddress?.verification?.status === "verified",
        last_login_at: user.lastSignInAt ? new Date(user.lastSignInAt).toISOString() : null,
        last_active_at: user.lastActiveAt ? new Date(user.lastActiveAt).toISOString() : null,
      }, { onConflict: "id" })
      .select("id, email, name, current_plan, is_admin, account_status, subscription_status, plan_expires_at, feature_overrides")
      .single();
    if (created) return normalizeUser(created as AppUserRow);
    if (insertError) {
      if (
        insertError.code === "23514"
        && /ACCOUNT_DELETION_IN_PROGRESS/i.test(insertError.message)
      ) {
        return null;
      }
      console.error("[users] insert failed:", insertError.message);
    }
  } else {
    if (isMissingSchemaError(readError)) {
      const { data: legacy } = await supabase
        .from("app_users")
        .select("id, email, name, current_plan, is_admin")
        .eq("id", user.id)
        .maybeSingle();
      if (legacy) {
        return {
          ...fallback,
          ...legacy,
          current_plan: legacy.current_plan as Plan,
        };
      }
    } else {
      console.error("[users] read failed:", readError.message);
    }
    // One retry — a transient read error must not demote a paying user.
    const { data: retry } = await supabase
      .from("app_users")
      .select("id, email, name, current_plan, is_admin, account_status, subscription_status, plan_expires_at, feature_overrides")
      .eq("id", user.id)
      .maybeSingle();
    if (retry) return normalizeUser(retry as AppUserRow);
  }
  return fallback;
});

/**
 * Shared API-route guard: authenticated + entitled to `feature`.
 * Returns { user } on success, or { response } to return immediately.
 * One implementation so a gate can't be silently omitted or drift.
 */
export async function requireFeature(
  feature: Feature,
  request: Request,
): Promise<{ user: AppUser; response?: never } | { user?: never; response: Response }> {
  const userId = await getAuthUserId();
  if (!userId) {
    return { response: apiProblem(request, 401, "AUTHENTICATION_REQUIRED", "Sign in to use this feature.") };
  }
  const user = await ensureAppUser();
  if (!user || user.account_status !== "active") {
    return {
      response: apiProblem(request, 403, "ACCOUNT_INACTIVE", "This account is not active."),
    };
  }
  if (!(await appUserAllowsConfiguredFeature(user, feature))) {
    return {
      response: apiProblem(request, 403, "FEATURE_NOT_AVAILABLE", "This feature needs a paid plan. See Billing."),
    };
  }
  return { user };
}
