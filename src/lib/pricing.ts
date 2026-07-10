import "server-only";

import { getAdminPaymentAnalytics, type AdminPaymentRow } from "./admin-payments";
import { recordAdminAudit } from "./admin-config";
import { DEFAULT_DAILY_LIMITS, PLANS, type Feature } from "./plans";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type BillingPeriod = "monthly" | "quarterly" | "yearly" | "lifetime" | "trial";
export type PlanStatus = "active" | "draft" | "hidden" | "archived";

export type PlanFeature = {
  included: boolean;
  limit: number | null;
  period: string | null;
};

export type SubscriptionPlan = {
  id: string;
  name: string;
  description: string;
  badge: string | null;
  status: PlanStatus;
  displayOrder: number;
  currency: string;
  prices: Record<BillingPeriod, number | null>;
  trialDays: number;
  taxPercent: number;
  benefits: string[];
  features: Record<string, PlanFeature>;
  usageLimits: Record<string, number>;
  aiLimits: Record<string, number>;
  storageLimits: Record<string, number>;
  supportLevel: string;
  metadata: Record<string, unknown>;
  updatedAt: string | null;
  source: "database" | "fallback";
};

export type PlanMutationInput = Omit<SubscriptionPlan, "updatedAt" | "source"> & {
  reason: string;
};

export type PricingCoupon = {
  id: string;
  code: string;
  description: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  currency: string;
  eligiblePlanIds: string[];
  eligibleUserIds: string[];
  maxRedemptions: number | null;
  maxPerUser: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  redemptionCount: number;
  uniqueUsers: number;
};

export type CouponMutationInput = Omit<PricingCoupon, "redemptionCount" | "uniqueUsers"> & {
  reason: string;
};

export const PRICING_FEATURES = [
  { id: "resume_optimize", label: "Resume optimization", where: "Resume Checker and Builder" },
  { id: "resume_export", label: "Resume PDF and DOCX export", where: "Resume Checker and Builder" },
  { id: "linkedin", label: "LinkedIn optimization", where: "LinkedIn workspace" },
  { id: "application_kit", label: "Application kit", where: "Applications" },
  { id: "interview_prep", label: "Interview preparation", where: "Resume interview simulation" },
  { id: "github_readme", label: "GitHub README generation", where: "GitHub tools" },
  { id: "cover_letter", label: "Cover letter generation", where: "Applications" },
] as const;

export const USAGE_LIMIT_FEATURES = [
  "resume_match",
  "resume_optimize",
  "resume_export",
  "resume_check",
  "linkedin_analyze",
  "application_kit",
  "interview_prep",
  "github_readme",
  "cover_letter",
] as const;

type PlanRow = Record<string, unknown>;
type MutationResult = { ok: true; message?: string } | { ok: false; error: string };

export function formatPlanMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount / 100);
  } catch {
    return `${currency.toUpperCase()} ${(amount / 100).toFixed(2)}`;
  }
}

export function choosePlanPrice(
  plan: SubscriptionPlan,
  requested?: string | null,
): { period: BillingPeriod; amount: number; currency: string } | null {
  const requestedPeriod = isBillingPeriod(requested) ? requested : null;
  const order: BillingPeriod[] = requestedPeriod
    ? [requestedPeriod]
    : ["lifetime", "monthly", "quarterly", "yearly", "trial"];
  for (const period of order) {
    const amount = plan.prices[period];
    if (amount !== null && Number.isInteger(amount) && amount >= 0) {
      return { period, amount, currency: plan.currency };
    }
  }
  return null;
}

export function calculateCouponDiscount(
  amount: number,
  discountType: "percent" | "fixed",
  discountValue: number,
): number {
  if (!Number.isInteger(amount) || amount <= 0 || !Number.isInteger(discountValue) || discountValue <= 0) return 0;
  return discountType === "percent"
    ? Math.min(amount, Math.round(amount * (Math.min(discountValue, 100) / 100)))
    : Math.min(amount, discountValue);
}

export async function listSubscriptionPlans(options: { includeInactive?: boolean } = {}): Promise<SubscriptionPlan[]> {
  const result = await fetchPlanRows();
  const plans = result.rows.length > 0 ? result.rows.map(normalizePlanRow) : result.schemaReady ? [] : fallbackPlans();
  return plans
    .filter((plan) => options.includeInactive || plan.status === "active")
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

export async function getSubscriptionPlan(id: string): Promise<SubscriptionPlan | null> {
  const normalizedId = normalizePlanId(id);
  if (!normalizedId) return null;
  const plans = await listSubscriptionPlans({ includeInactive: true });
  return plans.find((plan) => plan.id === normalizedId) ?? null;
}

export async function getPurchasablePlan(id: string): Promise<SubscriptionPlan | null> {
  const plan = await getSubscriptionPlan(id);
  if (!plan || plan.id === "free" || plan.status !== "active" || !choosePlanPrice(plan)) return null;
  return plan;
}

export async function configuredPlanAllows(planId: string, feature: Feature): Promise<boolean> {
  const plan = await getSubscriptionPlan(planId);
  return plan?.features[feature]?.included ?? false;
}

export async function configuredDailyLimit(planId: string, feature: string): Promise<number | null> {
  const plan = await getSubscriptionPlan(planId);
  const limit = plan?.usageLimits[feature];
  return Number.isInteger(limit) && Number(limit) > 0 ? Number(limit) : null;
}

export async function hasUsedPlanTrial(userId: string, planId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { count, error } = await supabase
    .from("subscription_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("to_plan_id", planId)
    .eq("event_type", "trial_started");
  if (error && !isMissingSchemaError(error)) console.error("[pricing] trial lookup failed:", error.message);
  return (count ?? 0) > 0;
}

export async function saveSubscriptionPlan(adminUserId: string, input: PlanMutationInput): Promise<MutationResult> {
  const validation = validatePlanInput(input);
  if (validation) return { ok: false, error: validation };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const previous = await getDatabasePlan(input.id);
  const now = new Date().toISOString();
  const payload = {
    id: input.id,
    name: input.name.trim(),
    description: input.description.trim(),
    badge: input.badge?.trim() || null,
    status: input.status,
    display_order: input.displayOrder,
    currency: input.currency.toUpperCase(),
    monthly_price: input.prices.monthly,
    quarterly_price: input.prices.quarterly,
    yearly_price: input.prices.yearly,
    lifetime_price: input.prices.lifetime,
    trial_price: input.prices.trial,
    trial_days: input.trialDays,
    tax_percent: input.taxPercent,
    benefits: input.benefits,
    features: input.features,
    usage_limits: input.usageLimits,
    ai_limits: input.aiLimits,
    storage_limits: input.storageLimits,
    support_level: input.supportLevel,
    metadata: input.metadata,
    updated_by: adminUserId,
    updated_at: now,
    ...(previous ? {} : { created_by: adminUserId, created_at: now }),
  };
  const { error } = await supabase.from("subscription_plans").upsert(payload, { onConflict: "id" });
  if (error) {
    console.error("[pricing] save plan failed:", error.message);
    return { ok: false, error: "Could not save the plan. Run the latest pricing migration first." };
  }
  await recordAdminAudit(adminUserId, previous ? "pricing.plan.updated" : "pricing.plan.created", "subscription_plan", input.id, {
    previous,
    next: payload,
    reason: input.reason.trim(),
  });
  return { ok: true, message: previous ? "Plan updated." : "Plan created." };
}

export async function setSubscriptionPlanStatus(
  adminUserId: string,
  planId: string,
  status: PlanStatus,
  reason: string,
): Promise<MutationResult> {
  if (!isPlanStatus(status)) return { ok: false, error: "Invalid plan status." };
  const plan = await getDatabasePlan(planId);
  if (!plan) return { ok: false, error: "Plan not found in the database." };
  if (planId === "free" && status !== "active") return { ok: false, error: "The Free plan must remain active." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { error } = await supabase.from("subscription_plans").update({
    status,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  }).eq("id", planId);
  if (error) return { ok: false, error: "Could not change the plan status." };
  await recordAdminAudit(adminUserId, "pricing.plan.status_changed", "subscription_plan", planId, {
    previous: { status: plan.status },
    next: { status },
    reason: reason.trim(),
  });
  return { ok: true, message: `Plan marked ${status}.` };
}

export async function duplicateSubscriptionPlan(
  adminUserId: string,
  sourceId: string,
  newId: string,
  name: string,
  reason: string,
): Promise<MutationResult> {
  const source = await getSubscriptionPlan(sourceId);
  const id = normalizePlanId(newId);
  if (!source || !id) return { ok: false, error: "Choose a valid source and new plan ID." };
  if (await getDatabasePlan(id)) return { ok: false, error: "That plan ID already exists." };
  return saveSubscriptionPlan(adminUserId, {
    ...source,
    id,
    name: name.trim() || `${source.name} Copy`,
    badge: null,
    status: "draft",
    displayOrder: source.displayOrder + 1,
    reason,
  });
}

export async function deleteSubscriptionPlan(adminUserId: string, planId: string, reason: string): Promise<MutationResult> {
  if (planId === "free") return { ok: false, error: "The Free plan cannot be deleted." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const [users, payments] = await Promise.all([
    supabase.from("app_users").select("id", { count: "exact", head: true }).eq("current_plan", planId),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("plan_id", planId),
  ]);
  if ((users.count ?? 0) > 0 || (payments.count ?? 0) > 0) {
    return { ok: false, error: "This plan has users or payments. Archive it instead." };
  }
  const previous = await getDatabasePlan(planId);
  if (!previous) return { ok: false, error: "Plan not found in the database." };
  const { error } = await supabase.from("subscription_plans").delete().eq("id", planId);
  if (error) return { ok: false, error: "Could not delete the plan." };
  await recordAdminAudit(adminUserId, "pricing.plan.deleted", "subscription_plan", planId, { previous, reason: reason.trim() });
  return { ok: true, message: "Unused plan deleted." };
}

export async function listPricingCoupons(): Promise<PricingCoupon[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const [{ data, error }, { data: redemptions }] = await Promise.all([
    supabase.from("pricing_coupons").select("*").order("created_at", { ascending: false }),
    supabase.from("coupon_redemptions").select("coupon_id, user_id"),
  ]);
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[pricing] list coupons failed:", error.message);
    return [];
  }
  const redemptionRows = (redemptions ?? []) as Record<string, unknown>[];
  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const matching = redemptionRows.filter((entry) => String(entry.coupon_id) === String(row.id));
    return normalizeCoupon(row, matching.length, new Set(matching.map((entry) => String(entry.user_id))).size);
  });
}

export async function savePricingCoupon(adminUserId: string, input: CouponMutationInput): Promise<MutationResult> {
  const validation = validateCouponInput(input);
  if (validation) return { ok: false, error: validation };
  const knownPlans = new Set((await listSubscriptionPlans({ includeInactive: true })).map((plan) => plan.id));
  const unknownPlan = input.eligiblePlanIds.find((planId) => !knownPlans.has(planId));
  if (unknownPlan) return { ok: false, error: `Unknown eligible plan: ${unknownPlan}.` };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const previous = input.id
    ? (await supabase.from("pricing_coupons").select("*").eq("id", input.id).maybeSingle()).data
    : null;
  const payload = {
    ...(input.id ? { id: input.id } : {}),
    code: input.code.toUpperCase(),
    description: input.description.trim(),
    discount_type: input.discountType,
    discount_value: input.discountValue,
    currency: input.currency.toUpperCase(),
    eligible_plan_ids: input.eligiblePlanIds,
    eligible_user_ids: input.eligibleUserIds,
    max_redemptions: input.maxRedemptions,
    max_per_user: input.maxPerUser,
    starts_at: input.startsAt,
    expires_at: input.expiresAt,
    is_active: input.isActive,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
    ...(previous ? {} : { created_by: adminUserId }),
  };
  const { error } = await supabase.from("pricing_coupons").upsert(payload, { onConflict: input.id ? "id" : "code" });
  if (error) {
    console.error("[pricing] save coupon failed:", error.message);
    return { ok: false, error: "Could not save the coupon. Check that its code is unique." };
  }
  await recordAdminAudit(adminUserId, previous ? "pricing.coupon.updated" : "pricing.coupon.created", "pricing_coupon", input.id || input.code, {
    previous,
    next: payload,
    reason: input.reason.trim(),
  });
  return { ok: true, message: previous ? "Coupon updated." : "Coupon created." };
}

export async function setPricingCouponActive(
  adminUserId: string,
  couponId: string,
  isActive: boolean,
  reason: string,
): Promise<MutationResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: previous } = await supabase.from("pricing_coupons").select("id, code, is_active").eq("id", couponId).maybeSingle();
  if (!previous) return { ok: false, error: "Coupon not found." };
  const { error } = await supabase.from("pricing_coupons").update({
    is_active: isActive,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  }).eq("id", couponId);
  if (error) return { ok: false, error: "Could not update the coupon." };
  await recordAdminAudit(adminUserId, "pricing.coupon.status_changed", "pricing_coupon", couponId, {
    previous: { isActive: previous.is_active },
    next: { isActive },
    reason: reason.trim(),
  });
  return { ok: true, message: isActive ? "Coupon activated." : "Coupon disabled." };
}

export async function applyPricingCoupon(input: {
  code?: string | null;
  userId: string;
  planId: string;
  amount: number;
  currency: string;
}): Promise<{
  ok: boolean;
  error?: string;
  couponId?: string;
  code?: string;
  discountAmount: number;
  finalAmount: number;
}> {
  const code = input.code?.trim().toUpperCase();
  if (!code) return { ok: true, discountAmount: 0, finalAmount: input.amount };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Coupons are unavailable.", discountAmount: 0, finalAmount: input.amount };
  const { data } = await supabase.from("pricing_coupons").select("*").eq("code", code).eq("is_active", true).maybeSingle();
  if (!data) return { ok: false, error: "Coupon is invalid or inactive.", discountAmount: 0, finalAmount: input.amount };
  const coupon = normalizeCoupon(data as Record<string, unknown>, 0, 0);
  const now = Date.now();
  if (coupon.startsAt && Date.parse(coupon.startsAt) > now) return couponError("Coupon is not active yet.", input.amount);
  if (coupon.expiresAt && Date.parse(coupon.expiresAt) <= now) return couponError("Coupon has expired.", input.amount);
  if (coupon.currency !== input.currency.toUpperCase() && coupon.discountType === "fixed") {
    return couponError("Coupon currency does not match this plan.", input.amount);
  }
  if (coupon.eligiblePlanIds.length && !coupon.eligiblePlanIds.includes(input.planId)) {
    return couponError("Coupon does not apply to this plan.", input.amount);
  }
  if (coupon.eligibleUserIds.length && !coupon.eligibleUserIds.includes(input.userId)) {
    return couponError("Coupon is not assigned to this account.", input.amount);
  }
  const [{ count: total }, { count: forUser }] = await Promise.all([
    supabase.from("coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", coupon.id),
    supabase.from("coupon_redemptions").select("id", { count: "exact", head: true }).eq("coupon_id", coupon.id).eq("user_id", input.userId),
  ]);
  if (coupon.maxRedemptions && (total ?? 0) >= coupon.maxRedemptions) return couponError("Coupon redemption limit reached.", input.amount);
  if ((forUser ?? 0) >= coupon.maxPerUser) return couponError("Coupon was already used by this account.", input.amount);
  const discountAmount = calculateCouponDiscount(input.amount, coupon.discountType, coupon.discountValue);
  return {
    ok: true,
    couponId: coupon.id,
    code: coupon.code,
    discountAmount,
    finalAmount: Math.max(0, input.amount - discountAmount),
  };
}

export async function recordCouponRedemption(input: {
  couponId: string;
  userId: string;
  paymentId: string;
  planId: string;
  discountAmount: number;
  currency: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("coupon_redemptions").upsert({
    coupon_id: input.couponId,
    user_id: input.userId,
    payment_id: input.paymentId,
    plan_id: input.planId,
    discount_amount: input.discountAmount,
    currency: input.currency.toUpperCase(),
  }, { onConflict: "coupon_id,payment_id", ignoreDuplicates: true });
  if (error && !isMissingSchemaError(error)) console.error("[pricing] coupon redemption failed:", error.message);
}

export async function recordSubscriptionEvent(input: {
  userId: string;
  fromPlanId: string | null;
  toPlanId: string | null;
  eventType: "created" | "payment_completed" | "plan_activated" | "renewed" | "upgrade" | "downgrade" | "suspended" | "cancel" | "reactivate" | "trial_started" | "trial_converted" | "expired" | "admin_change";
  source: string;
  paymentId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("subscription_events").insert({
    user_id: input.userId,
    from_plan_id: input.fromPlanId,
    to_plan_id: input.toPlanId,
    event_type: input.eventType,
    source: input.source,
    payment_id: input.paymentId ?? null,
    metadata: input.metadata ?? {},
  });
  if (error && !isMissingSchemaError(error)) console.error("[pricing] subscription event failed:", error.message);
}

export async function getPricingDashboardData() {
  const supabase = getSupabaseAdmin();
  const [planResult, analytics, coupons] = await Promise.all([
    fetchPlanRows(),
    getAdminPaymentAnalytics(),
    listPricingCoupons(),
  ]);
  const plans = (planResult.rows.length ? planResult.rows.map(normalizePlanRow) : fallbackPlans())
    .sort((a, b) => a.displayOrder - b.displayOrder);
  if (!supabase) return emptyDashboard(plans, analytics, coupons, false);
  const [userResult, { data: events, error: eventError }] = await Promise.all([
    supabase.from("app_users").select("id, current_plan, subscription_status, plan_expires_at"),
    supabase.from("subscription_events").select("event_type, created_at").gte("created_at", daysAgo(30)),
  ]);
  let userRows = (userResult.data ?? []) as Record<string, unknown>[];
  if (userResult.error && isMissingSchemaError(userResult.error)) {
    const legacyUsers = await supabase.from("app_users").select("id, current_plan");
    userRows = (legacyUsers.data ?? []) as Record<string, unknown>[];
  } else if (userResult.error) {
    console.error("[pricing] list users failed:", userResult.error.message);
  }
  const eventRows = (events ?? []) as Record<string, unknown>[];
  const paidUsers = userRows.filter((row) => {
    const planId = String(row.current_plan ?? "free");
    const status = String(row.subscription_status ?? (planId === "free" ? "inactive" : "active"));
    return planId !== "free" && status === "active";
  });
  const trialUsers = userRows.filter((row) => String(row.subscription_status) === "trial");
  const recurringByUser = latestRecurringPayments(analytics.payments);
  const mrr = [...recurringByUser.values()].reduce((sum, payment) => sum + monthlyEquivalent(payment), 0);
  const revenueByCurrency = sumByCurrency(analytics.payments.filter((payment) => payment.successful));
  const mrrByCurrency = sumByCurrency([...recurringByUser.values()], monthlyEquivalent);
  const eventCount = (type: string) => eventRows.filter((row) => String(row.event_type) === type).length;
  const cancellations = eventCount("cancel");
  const revenueByPlan = new Map(analytics.revenueByPlan.map((entry) => [entry.planId, entry]));
  const subscribersByPlan = new Map(analytics.subscriptionCounts.map((entry) => [entry.planId, entry.count]));
  return {
    schemaReady: planResult.schemaReady && !userResult.error && !eventError,
    plans,
    coupons,
    metrics: {
      totalPlans: plans.length,
      activePlans: plans.filter((plan) => plan.status === "active").length,
      draftPlans: plans.filter((plan) => plan.status === "draft").length,
      hiddenPlans: plans.filter((plan) => plan.status === "hidden").length,
      archivedPlans: plans.filter((plan) => plan.status === "archived").length,
      totalUsers: userRows.length,
      freeUsers: userRows.length - paidUsers.length - trialUsers.length,
      paidUsers: paidUsers.length,
      trialUsers: trialUsers.length,
      totalRevenue: analytics.summary.totalRevenuePaise,
      revenueByCurrency,
      mrr,
      mrrByCurrency,
      arr: mrr * 12,
      arrByCurrency: Object.fromEntries(Object.entries(mrrByCurrency).map(([currency, amount]) => [currency, amount * 12])),
      arpu: analytics.summary.averageRevenuePerUserPaise,
      arpuByCurrency: Object.fromEntries(Object.entries(revenueByCurrency).map(([currency, amount]) => [currency, userRows.length ? Math.round(amount / userRows.length) : 0])),
      activeCoupons: coupons.filter((coupon) => coupon.isActive).length,
      couponUsers: coupons.reduce((sum, coupon) => sum + coupon.uniqueUsers, 0),
      upgrades30d: eventCount("upgrade"),
      downgrades30d: eventCount("downgrade"),
      cancellations30d: cancellations,
      churnRate: paidUsers.length + cancellations > 0 ? (cancellations / (paidUsers.length + cancellations)) * 100 : 0,
    },
    planPerformance: plans.map((plan) => ({
      planId: plan.id,
      name: plan.name,
      subscribers: subscribersByPlan.get(plan.id) ?? 0,
      revenue: revenueByPlan.get(plan.id)?.amount ?? 0,
      revenueByCurrency: sumByCurrency(analytics.payments.filter((payment) => payment.successful && payment.planId === plan.id)),
      payments: revenueByPlan.get(plan.id)?.count ?? 0,
      currency: plan.currency,
    })),
  };
}

function validatePlanInput(input: PlanMutationInput): string | null {
  if (!normalizePlanId(input.id) || input.id !== normalizePlanId(input.id)) return "Plan ID must use lowercase letters, numbers, and underscores.";
  if (!input.name.trim() || input.name.trim().length > 80) return "Plan name is required and must be 80 characters or fewer.";
  if (input.description.length > 500) return "Description must be 500 characters or fewer.";
  if (!isPlanStatus(input.status)) return "Plan status is invalid.";
  if (input.id === "free" && input.status !== "active") return "The Free plan must remain active.";
  if (!/^[A-Z]{3}$/.test(input.currency.toUpperCase())) return "Currency must be a three-letter code.";
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 10000) return "Display order must be a positive whole number.";
  if (!Number.isInteger(input.trialDays) || input.trialDays < 0 || input.trialDays > 365) return "Trial days must be between 0 and 365.";
  if (!Number.isFinite(input.taxPercent) || input.taxPercent < 0 || input.taxPercent > 100) return "Tax must be between 0 and 100 percent.";
  for (const [period, amount] of Object.entries(input.prices)) {
    if (amount !== null && (!Number.isInteger(amount) || amount < 0 || amount > 100_000_000)) return `${period} price must be a valid amount in minor units.`;
  }
  if (input.status === "active" && input.id !== "free" && !choosePlanPrice({ ...input, source: "database", updatedAt: null })) {
    return "An active paid plan needs at least one price.";
  }
  if (!input.reason.trim()) return "Add a short reason for the audit trail.";
  return null;
}

function validateCouponInput(input: CouponMutationInput): string | null {
  if (!/^[A-Z0-9_-]{2,40}$/.test(input.code.toUpperCase())) return "Coupon code must be 2-40 letters, numbers, underscores, or hyphens.";
  if (!Number.isInteger(input.discountValue) || input.discountValue <= 0) return "Discount must be a positive whole number.";
  if (input.discountType === "percent" && input.discountValue > 100) return "Percentage discount cannot exceed 100.";
  if (!/^[A-Z]{3}$/.test(input.currency.toUpperCase())) return "Currency must be a three-letter code.";
  if (input.maxRedemptions !== null && (!Number.isInteger(input.maxRedemptions) || input.maxRedemptions < 1)) return "Maximum redemptions must be empty or at least 1.";
  if (!Number.isInteger(input.maxPerUser) || input.maxPerUser < 1) return "Per-user limit must be at least 1.";
  if (input.startsAt && input.expiresAt && Date.parse(input.startsAt) >= Date.parse(input.expiresAt)) return "Coupon expiry must be after its start date.";
  if (input.startsAt && Number.isNaN(Date.parse(input.startsAt))) return "Coupon start date is invalid.";
  if (input.expiresAt && Number.isNaN(Date.parse(input.expiresAt))) return "Coupon expiry date is invalid.";
  if (input.eligiblePlanIds.some((planId) => !normalizePlanId(planId))) return "Eligible plan IDs are invalid.";
  if (input.eligibleUserIds.some((userId) => !/^[A-Za-z0-9_-]{3,128}$/.test(userId))) return "Eligible user IDs are invalid.";
  if (!input.reason.trim()) return "Add a short reason for the audit trail.";
  return null;
}

async function fetchPlanRows(): Promise<{ rows: PlanRow[]; schemaReady: boolean }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { rows: [], schemaReady: false };
  const { data, error } = await supabase.from("subscription_plans").select("*").order("display_order", { ascending: true });
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[pricing] list plans failed:", error.message);
    return { rows: [], schemaReady: false };
  }
  return { rows: (data ?? []) as PlanRow[], schemaReady: true };
}

async function getDatabasePlan(id: string): Promise<PlanRow | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("subscription_plans").select("*").eq("id", id).maybeSingle();
  if (error && !isMissingSchemaError(error)) console.error("[pricing] get plan failed:", error.message);
  return (data as PlanRow | null) ?? null;
}

function normalizePlanRow(row: PlanRow): SubscriptionPlan {
  return {
    id: String(row.id),
    name: String(row.name ?? row.id),
    description: String(row.description ?? ""),
    badge: row.badge ? String(row.badge) : null,
    status: isPlanStatus(row.status) ? row.status : "draft",
    displayOrder: integer(row.display_order),
    currency: String(row.currency ?? "INR").toUpperCase(),
    prices: {
      monthly: nullableInteger(row.monthly_price),
      quarterly: nullableInteger(row.quarterly_price),
      yearly: nullableInteger(row.yearly_price),
      lifetime: nullableInteger(row.lifetime_price),
      trial: nullableInteger(row.trial_price),
    },
    trialDays: integer(row.trial_days),
    taxPercent: Number(row.tax_percent ?? 0) || 0,
    benefits: stringArray(row.benefits),
    features: featureRecord(row.features),
    usageLimits: numberRecord(row.usage_limits),
    aiLimits: numberRecord(row.ai_limits),
    storageLimits: numberRecord(row.storage_limits),
    supportLevel: String(row.support_level ?? "standard"),
    metadata: objectRecord(row.metadata),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
    source: "database",
  };
}

function fallbackPlans(): SubscriptionPlan[] {
  const free: SubscriptionPlan = {
    id: "free",
    name: "Free",
    description: "Explore resume analysis and core career tools.",
    badge: null,
    status: "active",
    displayOrder: 0,
    currency: "INR",
    prices: { monthly: null, quarterly: null, yearly: null, lifetime: 0, trial: null },
    trialDays: 0,
    taxPercent: 0,
    benefits: ["Resume checks", "Basic exports", "GitHub README tools"],
    features: Object.fromEntries(PRICING_FEATURES.map((feature) => [feature.id, {
      included: feature.id === "github_readme",
      limit: null,
      period: null,
    }])),
    usageLimits: DEFAULT_DAILY_LIMITS.free,
    aiLimits: { daily_requests: 5, monthly_requests: 100, max_output_tokens: 2000 },
    storageLimits: { resume_upload_mb: 5, storage_mb: 25, project_upload_mb: 20 },
    supportLevel: "community",
    metadata: {},
    updatedAt: null,
    source: "fallback",
  };
  return [free, ...Object.values(PLANS).map((plan, index): SubscriptionPlan => ({
    id: plan.id,
    name: plan.label,
    description: plan.blurb,
    badge: plan.id === "full_package" ? "Best value" : null,
    status: "active",
    displayOrder: (index + 1) * 10,
    currency: "INR",
    prices: { monthly: null, quarterly: null, yearly: null, lifetime: plan.amount, trial: null },
    trialDays: 0,
    taxPercent: 0,
    benefits: plan.perks,
    features: Object.fromEntries(PRICING_FEATURES.map((feature) => [feature.id, {
      included: feature.id === "linkedin"
        ? plan.features.includes("linkedin")
        : true,
      limit: null,
      period: null,
    }])),
    usageLimits: DEFAULT_DAILY_LIMITS[plan.id] ?? {},
    aiLimits: {},
    storageLimits: {},
    supportLevel: "standard",
    metadata: {},
    updatedAt: null,
    source: "fallback",
  }))];
}

function normalizeCoupon(row: Record<string, unknown>, redemptionCount: number, uniqueUsers: number): PricingCoupon {
  return {
    id: String(row.id ?? ""),
    code: String(row.code ?? ""),
    description: String(row.description ?? ""),
    discountType: row.discount_type === "fixed" ? "fixed" : "percent",
    discountValue: integer(row.discount_value),
    currency: String(row.currency ?? "INR").toUpperCase(),
    eligiblePlanIds: stringArray(row.eligible_plan_ids),
    eligibleUserIds: stringArray(row.eligible_user_ids),
    maxRedemptions: nullableInteger(row.max_redemptions),
    maxPerUser: Math.max(1, integer(row.max_per_user)),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    isActive: row.is_active !== false,
    redemptionCount,
    uniqueUsers,
  };
}

function latestRecurringPayments(payments: AdminPaymentRow[]): Map<string, AdminPaymentRow> {
  const result = new Map<string, AdminPaymentRow>();
  for (const payment of payments) {
    if (!payment.successful || payment.itemType !== "plan") continue;
    const period = String(payment.metadata.billingPeriod ?? "lifetime");
    if (!isBillingPeriod(period) || period === "lifetime" || period === "trial") continue;
    const current = result.get(payment.userId);
    if (!current || Date.parse(payment.createdAt) > Date.parse(current.createdAt)) result.set(payment.userId, payment);
  }
  return result;
}

function monthlyEquivalent(payment: AdminPaymentRow): number {
  const period = String(payment.metadata.billingPeriod ?? "lifetime");
  if (period === "monthly") return payment.amount;
  if (period === "quarterly") return Math.round(payment.amount / 3);
  if (period === "yearly") return Math.round(payment.amount / 12);
  return 0;
}

function sumByCurrency(
  payments: AdminPaymentRow[],
  amountFor: (payment: AdminPaymentRow) => number = (payment) => payment.amount,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const payment of payments) {
    const currency = payment.currency.toUpperCase();
    result[currency] = (result[currency] ?? 0) + amountFor(payment);
  }
  return result;
}

function emptyDashboard(
  plans: SubscriptionPlan[],
  analytics: Awaited<ReturnType<typeof getAdminPaymentAnalytics>>,
  coupons: PricingCoupon[],
  schemaReady: boolean,
) {
  return {
    schemaReady,
    plans,
    coupons,
    metrics: {
      totalPlans: plans.length,
      activePlans: plans.filter((plan) => plan.status === "active").length,
      draftPlans: plans.filter((plan) => plan.status === "draft").length,
      hiddenPlans: plans.filter((plan) => plan.status === "hidden").length,
      archivedPlans: plans.filter((plan) => plan.status === "archived").length,
      totalUsers: 0,
      freeUsers: 0,
      paidUsers: 0,
      trialUsers: 0,
      totalRevenue: analytics.summary.totalRevenuePaise,
      revenueByCurrency: {},
      mrr: 0,
      mrrByCurrency: {},
      arr: 0,
      arrByCurrency: {},
      arpu: analytics.summary.averageRevenuePerUserPaise,
      arpuByCurrency: {},
      activeCoupons: coupons.filter((coupon) => coupon.isActive).length,
      couponUsers: 0,
      upgrades30d: 0,
      downgrades30d: 0,
      cancellations30d: 0,
      churnRate: 0,
    },
    planPerformance: plans.map((plan) => ({ planId: plan.id, name: plan.name, subscribers: 0, revenue: 0, revenueByCurrency: {}, payments: 0, currency: plan.currency })),
  };
}

function couponError(error: string, amount: number) {
  return { ok: false, error, discountAmount: 0, finalAmount: amount };
}

function normalizePlanId(value: unknown): string | null {
  const id = String(value ?? "").trim().toLowerCase();
  return /^[a-z][a-z0-9_]{1,49}$/.test(id) ? id : null;
}

function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === "monthly" || value === "quarterly" || value === "yearly" || value === "lifetime" || value === "trial";
}

function isPlanStatus(value: unknown): value is PlanStatus {
  return value === "active" || value === "draft" || value === "hidden" || value === "archived";
}

function integer(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : 0;
}

function nullableInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  return integer(value);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).map((entry) => entry.trim()).filter(Boolean) : [];
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function numberRecord(value: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, entry] of Object.entries(objectRecord(value))) {
    const number = Number(entry);
    if (Number.isFinite(number) && number >= 0) result[key] = Math.trunc(number);
  }
  return result;
}

function featureRecord(value: unknown): Record<string, PlanFeature> {
  const result: Record<string, PlanFeature> = {};
  for (const [key, entry] of Object.entries(objectRecord(value))) {
    if (typeof entry === "boolean") {
      result[key] = { included: entry, limit: null, period: null };
      continue;
    }
    const config = objectRecord(entry);
    result[key] = {
      included: config.included === true,
      limit: nullableInteger(config.limit),
      period: config.period ? String(config.period) : null,
    };
  }
  return result;
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
