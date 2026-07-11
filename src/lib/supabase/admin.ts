import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isLocalPlaywrightRuntime } from "../runtime-mode";

let cached: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the SERVICE ROLE key.
 * Never import this in client components — it bypasses RLS.
 * Returns null until SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set,
 * so the app shell still works before the backend is configured.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (isLocalPlaywrightRuntime()) return null;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (!cached) {
    cached = createClient(url, key, { auth: { persistSession: false } });
  }
  return cached;
}
