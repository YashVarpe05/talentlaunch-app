import "server-only";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabase/admin";
import type { Plan } from "./plans";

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
const DAILY_LIMITS: Record<Plan, Partial<Record<UsageFeature, number>>> = {
  // resume_check is a free lead-magnet: the rule report is unlimited, this cap
  // only governs the LLM HR-red-flags portion (skipped gracefully when hit).
  free: { resume_match: 5, resume_export: 5, resume_check: 5, github_readme: 3, cover_letter: 3 },
  resume_ats: {
    resume_match: 20,
    resume_optimize: 15,
    resume_export: 30,
    resume_check: 20,
    application_kit: 10,
    interview_prep: 10,
    github_readme: 10,
    cover_letter: 15,
  },
  resume_linkedin: {
    resume_match: 20,
    resume_optimize: 15,
    resume_export: 30,
    resume_check: 20,
    linkedin_analyze: 10,
    application_kit: 10,
    interview_prep: 10,
    github_readme: 10,
    cover_letter: 15,
  },
  full_package: {
    resume_match: 30,
    resume_optimize: 20,
    resume_export: 40,
    resume_check: 30,
    linkedin_analyze: 15,
    application_kit: 15,
    interview_prep: 15,
    github_readme: 15,
    cover_letter: 20,
  },
};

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
  const limit = DAILY_LIMITS[plan]?.[feature];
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
