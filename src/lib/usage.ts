import "server-only";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabase/admin";
import { DEFAULT_DAILY_LIMITS, type Plan } from "./plans";
import { configuredDailyLimit } from "./pricing";

export type UsageFeature =
  | "resume_match"
  | "resume_optimize"
  | "resume_export"
  | "resume_check"
  | "linkedin_analyze"
  | "application_kit"
  | "interview_prep"
  | "github_readme"
  | "cover_letter";

// Daily caps per plan. Free gets enough to genuinely evaluate the product;
// paid tiers get generous limits sized for real usage, not scripted abuse.
// LLM-backed features (optimize, linkedin, kits, prep) are the tightest —
// they cost real tokens and the Gemini free tier is ~10 req/min.
// match/export are cheap (deterministic / CPU-only). Features a plan can't
// reach (403 at the gate) simply have no entry.
function startOfUtcDay(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Enforce + record one call to `feature` for `userId` on `plan`.
 * Returns a 429 response if the daily cap is hit, otherwise records the call
 * and returns null. Fails open (no Supabase configured, or a transient DB
 * error) so limiting never blocks the mock-mode dev flow or a real user on
 * a blip — the counter is a soft cap, not the last line of defense.
 *
 * Note: count-then-insert isn't atomic, so a burst of concurrent requests
 * could squeak one or two calls past the limit. Acceptable for a first cut;
 * revisit with a Postgres function (SELECT ... FOR UPDATE) if abuse shows up.
 */
export async function enforceDailyLimit(
  userId: string,
  plan: Plan,
  feature: UsageFeature,
): Promise<NextResponse | null> {
  const limit = await configuredDailyLimit(plan, feature)
    ?? DEFAULT_DAILY_LIMITS[plan]?.[feature]
    ?? null;
  if (!limit) return null;

  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", startOfUtcDay());

  if (error) {
    console.error("[usage] count failed:", error.message);
    return null;
  }
  if ((count ?? 0) >= limit) {
    return NextResponse.json(
      {
        error: `Daily limit reached (${limit}/day on your plan). Try again after midnight UTC, or upgrade for a higher limit.`,
      },
      { status: 429 },
    );
  }

  const { error: insertError } = await supabase.from("usage_events").insert({ user_id: userId, feature });
  if (insertError) console.error("[usage] record failed:", insertError.message);
  return null;
}
