import { currentUser } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "./supabase/admin";
import type { Plan } from "./plans";

export type { Plan };

export type AppUser = {
  id: string;
  email: string | null;
  name: string | null;
  current_plan: Plan;
};

/**
 * Get the signed-in Clerk user and upsert a matching row into Supabase
 * `app_users` (Clerk is the source of truth for identity; Supabase stores
 * app data keyed by the Clerk user id). Degrades gracefully if Supabase
 * isn't configured yet.
 */
export async function ensureAppUser(): Promise<AppUser | null> {
  const user = await currentUser();
  if (!user) return null;

  const email = user.primaryEmailAddress?.emailAddress ?? null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || null;
  const fallback: AppUser = { id: user.id, email, name, current_plan: "free" };

  const supabase = getSupabaseAdmin();
  if (!supabase) return fallback; // backend not wired yet

  const { data, error } = await supabase
    .from("app_users")
    .upsert({ id: user.id, email, name }, { onConflict: "id" })
    .select("id, email, name, current_plan")
    .single();

  if (error || !data) return fallback;
  return data as AppUser;
}
