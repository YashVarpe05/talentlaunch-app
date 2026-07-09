import { cache } from "react";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabase/admin";
import { planAllows, type Feature, type Plan } from "./plans";
import { getMockUserPlan } from "./mock-db";
import { getAuthUserId, getCurrentServerUser } from "./server-auth";

export type { Plan };

export type AppUser = {
  id: string;
  email: string | null;
  name: string | null;
  current_plan: Plan;
  is_admin?: boolean;
};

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
    current_plan: process.env.PLAYWRIGHT_TEST === "true" ? getMockUserPlan(user.id) : "free",
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) return fallback; // backend not wired yet (dev mode)

  // Read-first — the common case after first sign-in.
  const { data: existing, error: readError } = await supabase
    .from("app_users")
    .select("id, email, name, current_plan")
    .eq("id", user.id)
    .maybeSingle();
  if (existing) return existing as AppUser;

  if (!readError) {
    // Genuinely new user — create the row.
    const { data: created, error: insertError } = await supabase
      .from("app_users")
      .upsert({ id: user.id, email, name }, { onConflict: "id" })
      .select("id, email, name, current_plan")
      .single();
    if (created) return created as AppUser;
    if (insertError) console.error("[users] insert failed:", insertError.message);
  } else {
    console.error("[users] read failed:", readError.message);
    // One retry — a transient read error must not demote a paying user.
    const { data: retry } = await supabase
      .from("app_users")
      .select("id, email, name, current_plan")
      .eq("id", user.id)
      .maybeSingle();
    if (retry) return retry as AppUser;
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
): Promise<{ user: AppUser; response?: never } | { user?: never; response: NextResponse }> {
  const userId = await getAuthUserId();
  if (!userId) {
    return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const user = await ensureAppUser();
  if (!user || !planAllows(user.current_plan, feature)) {
    return {
      response: NextResponse.json(
        { error: "This feature needs a paid plan — see Billing." },
        { status: 403 },
      ),
    };
  }
  return { user };
}
