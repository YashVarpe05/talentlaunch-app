import "server-only";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabase/admin";
import { DEFAULT_DAILY_LIMITS, type Plan } from "./plans";
import { configuredDailyLimit } from "./pricing";
import { isMissingSchemaError } from "./supabase-errors";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

export type UsageFeature =
  | "resume_match"
  | "resume_optimize"
  | "resume_export"
  | "resume_check"
  | "resume_builder_analysis"
  | "resume_builder_export_verify"
  | "resume_variant_create"
  | "resume_variant_update"
  | "linkedin_analyze"
  | "linkedin_upload"
  | "linkedin_upload_cleanup"
  | "linkedin_connect"
  | "linkedin_content"
  | "application_kit"
  | "interview_prep"
  | "interview_answer"
  | "interview_finish"
  | "interview_voice_answer"
  | "interview_live"
  | "interview_live_start"
  | "github_readme"
  | "cover_letter"
  | "payment_order"
  | "github_connect"
  | "github_scan"
  | "portfolio_scan"
  | "recruiter_invite"
  | "recruiter_match"
  | "ai_feedback"
  | "resume_upload"
  | "job_understand"
  | "tailoring_review_start"
  | "tailoring_review_decision"
  | "job_feed"
  | "career_agent"
  | "job_save";

// Daily caps per plan. Free gets enough to genuinely evaluate the product;
// paid tiers get generous limits sized for real usage, not scripted abuse.
// LLM-backed features (optimize, linkedin, kits, prep) are the tightest —
// they cost real tokens and the Gemini free tier is ~10 req/min.
// match/export are cheap (deterministic / CPU-only). Features a plan can't
// reach (403 at the gate) simply have no entry.
export function startOfUtcDay(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Enforce + record one call to `feature` for `userId` on `plan`.
 * Returns a 429 response if the daily cap is hit, otherwise records the call
 * and returns null. Production uses an atomic database claim and fails closed
 * when the limiter is unavailable. Local development keeps a compatibility
 * fallback until the security migration has been applied.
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

  return consumeUsageEvent(userId, feature, limit, startOfUtcDay(), "day");
}

/**
 * Read-only daily-limit preflight for work that may incur storage or parsing
 * cost before it is safe to consume the user's actual feature allowance.
 * Callers must still use `enforceDailyLimit` immediately before the feature
 * runs because this check deliberately does not reserve capacity.
 */
export async function checkDailyLimit(
  userId: string,
  plan: Plan,
  feature: UsageFeature,
): Promise<NextResponse | null> {
  const limit = await configuredDailyLimit(plan, feature)
    ?? DEFAULT_DAILY_LIMITS[plan]?.[feature]
    ?? null;
  if (!limit) return null;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return process.env.NODE_ENV === "production" && !isLocalPlaywrightRuntime()
      ? NextResponse.json({ error: "Usage validation is temporarily unavailable." }, { status: 503 })
      : null;
  }

  const windowStart = startOfUtcDay();
  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", windowStart);

  if (error) {
    console.error("[usage] preflight failed:", error.message);
    return process.env.NODE_ENV === "production"
      ? NextResponse.json({ error: "Usage validation is temporarily unavailable." }, { status: 503 })
      : null;
  }
  return (count ?? 0) >= limit ? rateLimitResponse(limit, "day") : null;
}

export async function enforceFixedWindowLimit(
  userId: string,
  feature: UsageFeature,
  limit: number,
  windowSeconds: number,
): Promise<NextResponse | null> {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error("Invalid rate-limit configuration.");
  }
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000).toISOString();
  return consumeUsageEvent(userId, feature, limit, windowStart, `${windowSeconds} seconds`);
}

async function consumeUsageEvent(
  userId: string,
  feature: UsageFeature,
  limit: number,
  windowStart: string,
  windowLabel: string,
): Promise<NextResponse | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return process.env.NODE_ENV === "production" && !isLocalPlaywrightRuntime()
      ? NextResponse.json({ error: "Usage validation is temporarily unavailable." }, { status: 503 })
      : null;
  }

  const atomic = await supabase.rpc("consume_usage_event", {
    p_user_id: userId,
    p_feature: feature,
    p_limit: limit,
    p_window_start: windowStart,
  });
  if (!atomic.error) {
    return atomic.data === true ? null : rateLimitResponse(limit, windowLabel);
  }
  if (!isMissingSchemaError(atomic.error)) {
    console.error("[usage] atomic limiter failed:", atomic.error.message);
    return process.env.NODE_ENV === "production"
      ? NextResponse.json({ error: "Usage validation is temporarily unavailable." }, { status: 503 })
      : null;
  }

  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", windowStart);

  if (error) {
    console.error("[usage] count failed:", error.message);
    return process.env.NODE_ENV === "production"
      ? NextResponse.json({ error: "Usage validation is temporarily unavailable." }, { status: 503 })
      : null;
  }
  if ((count ?? 0) >= limit) {
    return rateLimitResponse(limit, windowLabel);
  }

  const { error: insertError } = await supabase.from("usage_events").insert({ user_id: userId, feature });
  if (insertError) console.error("[usage] record failed:", insertError.message);
  return null;
}

/**
 * Atomically reserve up to `units` usage events against `limit` within the
 * window. Each event counts as one unit (for example, one live-call minute).
 * Returns how many units were reserved; fewer than requested means the cap
 * was reached part-way. Production fails closed when the limiter is down.
 */
export async function reserveUsageUnits(
  userId: string,
  feature: UsageFeature,
  units: number,
  limit: number,
  windowStart: string,
): Promise<number> {
  if (!Number.isInteger(units) || units < 1 || !Number.isInteger(limit) || limit < 1) {
    throw new Error("Invalid usage reservation.");
  }
  let reserved = 0;
  while (reserved < units) {
    const limited = await consumeUsageEvent(userId, feature, limit, windowStart, "day");
    if (limited) break;
    reserved += 1;
  }
  return reserved;
}

export async function countUsageSince(userId: string, feature: UsageFeature, since: string): Promise<number | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return process.env.NODE_ENV === "production" && !isLocalPlaywrightRuntime() ? null : 0;
  const { count, error } = await supabase
    .from("usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", since);
  if (error) {
    console.error("[usage] count failed:", error.message);
    return null;
  }
  return count ?? 0;
}

/** Return unused reserved units by deleting the newest events in the window. */
export async function releaseUsageUnits(userId: string, feature: UsageFeature, units: number, since: string): Promise<void> {
  if (!Number.isInteger(units) || units < 1) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { data, error } = await supabase
    .from("usage_events")
    .select("id")
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(units);
  if (error || !data?.length) {
    if (error) console.error("[usage] release lookup failed:", error.message);
    return;
  }
  const { error: deleteError } = await supabase
    .from("usage_events")
    .delete()
    .eq("user_id", userId)
    .in("id", data.map((row) => String(row.id)));
  if (deleteError) console.error("[usage] release failed:", deleteError.message);
}

function rateLimitResponse(limit: number, windowLabel: string): NextResponse {
  const description = windowLabel === "day" ? `${limit}/day on your plan` : `${limit} per ${windowLabel}`;
  return NextResponse.json(
    { error: `Usage limit reached (${description}). Try again later.` },
    { status: 429, headers: { "Retry-After": windowLabel === "day" ? "3600" : windowLabel.split(" ")[0] } },
  );
}
