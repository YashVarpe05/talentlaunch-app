import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { recordAdminAudit } from "./admin-config";
import type { PaidPlanId, Plan } from "./plans";
import { getSubscriptionPlan, recordCouponRedemption, recordSubscriptionEvent, type BillingPeriod } from "./pricing";
import { isMissingSchemaError } from "./supabase-errors";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

export type PaymentItemType = "plan" | "project_unlock";
export type PaymentStatus = "created" | "paid" | "failed" | "refunded";

export type PaymentRecord = {
  id: string;
  userId: string;
  planId: string | null;
  itemType: PaymentItemType;
  itemId: string | null;
  templateRef: string | null;
  adminTemplateId: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  metadata: Record<string, unknown>;
};

/** Set the user's plan unconditionally (admin/internal use). */
async function setUserPlan(
  userId: string,
  plan: Plan,
  expiresAt: string | null,
  subscriptionStatus: "active" | "trial" = "active",
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("app_users")
    .upsert({
      id: userId,
      current_plan: plan,
      subscription_status: plan === "free" ? "inactive" : subscriptionStatus,
      plan_started_at: plan === "free" ? null : new Date().toISOString(),
      plan_expires_at: expiresAt,
      plan_renewal_at: expiresAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: "id" });
  if (error) console.error("[billing] setUserPlan failed:", error.message);
  return !error;
}

/** Apply a purchased plan, never downgrading: buying a cheaper plan while
 *  holding a higher one is a no-op (returns applied:false, kept plan). */
import { setMockUserPlan } from "./mock-db";

export async function upgradeUserPlan(
  userId: string,
  plan: PaidPlanId,
  options: {
    billingPeriod?: BillingPeriod;
    paymentId?: string | null;
    source?: string;
  } = {},
): Promise<{ ok: boolean; applied: boolean }> {
  if (isLocalPlaywrightRuntime()) {
    setMockUserPlan(userId, plan);
    return { ok: true, applied: true };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, applied: false };
  if (options.paymentId) {
    const { count } = await supabase
      .from("subscription_events")
      .select("id", { count: "exact", head: true })
      .eq("payment_id", options.paymentId);
    if ((count ?? 0) > 0) return { ok: true, applied: false };
  }
  const { data } = await supabase
    .from("app_users")
    .select("current_plan, subscription_status, plan_expires_at")
    .eq("id", userId)
    .maybeSingle();
  const current = (data?.current_plan ?? "free") as Plan;
  const [nextPlan, currentPlan] = await Promise.all([
    getSubscriptionPlan(plan),
    getSubscriptionPlan(current),
  ]);
  if (!nextPlan || nextPlan.status !== "active") return { ok: false, applied: false };
  const samePlanRenewal = current === plan && options.billingPeriod && options.billingPeriod !== "lifetime";
  if (!samePlanRenewal && current !== "free" && nextPlan.displayOrder <= (currentPlan?.displayOrder ?? 0)) {
    return { ok: true, applied: false }; // already on this tier or higher
  }
  const expiresAt = subscriptionExpiry(
    options.billingPeriod,
    data?.plan_expires_at ? String(data.plan_expires_at) : null,
    nextPlan.trialDays,
  );
  const ok = await setUserPlan(userId, plan, expiresAt, options.billingPeriod === "trial" ? "trial" : "active");
  if (ok) {
    await recordSubscriptionEvent({
      userId,
      fromPlanId: current,
      toPlanId: plan,
      eventType: options.billingPeriod === "trial"
        ? "trial_started"
        : current === plan
        ? "renewed"
        : current === "free"
          ? "plan_activated"
          : nextPlan.displayOrder > (currentPlan?.displayOrder ?? 0)
          ? "upgrade"
          : "downgrade",
      source: options.source ?? "payment",
      paymentId: options.paymentId,
      metadata: { billingPeriod: options.billingPeriod ?? "lifetime" },
    });
  }
  return { ok, applied: ok };
}

export async function recordPayment(row: {
  userId: string;
  planId?: PaidPlanId | null;
  itemType?: PaymentItemType;
  itemId?: string | null;
  templateRef?: string | null;
  adminTemplateId?: string | null;
  orderId?: string;
  paymentId?: string;
  amount: number;
  currency?: string;
  provider?: string;
  status: PaymentStatus;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  if (isLocalPlaywrightRuntime()) return true;
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const basePayload = {
    user_id: row.userId,
    plan_id: row.planId ?? null,
    item_type: row.itemType ?? "plan",
    item_id: row.itemId ?? row.planId ?? null,
    template_ref: row.templateRef ?? null,
    admin_template_id: row.adminTemplateId ?? null,
    provider: row.provider ?? "razorpay",
    razorpay_order_id: row.orderId ?? null,
    razorpay_payment_id: row.paymentId ?? null,
    amount: row.amount,
    currency: row.currency ?? "INR",
    status: row.status,
    metadata: row.metadata ?? {},
  };
  const payload = {
    ...basePayload,
    invoice_number: paymentInvoiceNumber(row.orderId),
    payment_method: metadataString(row.metadata, "paymentMethod") ?? metadataString(row.metadata, "payment_method") ?? row.provider ?? "razorpay",
    billing_cycle: metadataString(row.metadata, "billingPeriod") ?? "one_time",
    auto_renew: row.metadata?.autoRenew === true,
    tax_amount: metadataNumber(row.metadata, "taxAmount"),
    discount_amount: metadataNumber(row.metadata, "discountAmount"),
    coupon_code: metadataString(row.metadata, "couponCode"),
    final_amount: row.amount,
    receipt_url: metadataString(row.metadata, "receiptUrl"),
    gateway_response: metadataRecord(row.metadata, "gatewayResponse"),
    updated_at: new Date().toISOString(),
  };
  if (row.orderId) {
    const existing = await getPaymentByOrderId(row.orderId);
    if (existing?.status === "refunded") {
      console.error(`[billing] refusing to overwrite refunded order ${row.orderId}`);
      return false;
    }
  }
  let { error } = row.orderId
    ? await supabase.from("payments").upsert(payload, { onConflict: "razorpay_order_id" })
    : await supabase.from("payments").insert(payload);
  if (error && isMissingSchemaError(error)) {
    const fallback = row.orderId
      ? await supabase.from("payments").upsert(basePayload, { onConflict: "razorpay_order_id" })
      : await supabase.from("payments").insert(basePayload);
    error = fallback.error;
  }
  if (error) console.error("[billing] recordPayment failed:", error.message);
  return !error;
}

export async function getPaymentByOrderId(orderId: string): Promise<PaymentRecord | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("payments")
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency, status, metadata")
    .eq("razorpay_order_id", orderId)
    .maybeSingle();
  if (error) {
    console.error("[billing] order row lookup failed:", error.message);
    return null;
  }
  return data ? normalizePaymentRecord(data) : null;
}

/** Mark a payment row paid by order id; returns the item it was for. */
export async function markPaymentPaid(
  orderId: string,
  paymentId: string,
): Promise<{
  id: string;
  userId: string;
  planId: string | null;
  itemType: PaymentItemType;
  itemId: string | null;
  templateRef: string | null;
  adminTemplateId: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  metadata: Record<string, unknown>;
} | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const existing = await getPaymentByOrderId(orderId);
  if (existing?.status === "refunded") {
    console.error(`[billing] refusing to mark refunded order ${orderId} as paid`);
    return null;
  }
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", razorpay_payment_id: paymentId })
    .eq("razorpay_order_id", orderId)
    .neq("status", "refunded")
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency, status, metadata")
    .maybeSingle();
  if (error) console.error("[billing] markPaymentPaid failed:", error.message);
  if (!data) return null;
  return normalizePaymentRecord(data);
}

export async function activatePaidPlan(payment: PaymentRecord): Promise<boolean> {
  if (payment.itemType !== "plan" || !payment.planId) return false;
  const plan = await getSubscriptionPlan(payment.planId);
  if (!plan || plan.id === "free") return false;
  const billingPeriod = isBillingPeriod(payment.metadata.billingPeriod)
    ? payment.metadata.billingPeriod
    : "lifetime";
  const result = await upgradeUserPlan(payment.userId, payment.planId, {
    billingPeriod,
    paymentId: payment.id,
    source: "payment",
  });
  const couponId = typeof payment.metadata.couponId === "string" ? payment.metadata.couponId : null;
  if (result.ok && couponId) {
    await recordCouponRedemption({
      couponId,
      userId: payment.userId,
      paymentId: payment.id,
      planId: payment.planId,
      discountAmount: Number(payment.metadata.discountAmount ?? 0) || 0,
      currency: payment.currency,
    });
  }
  return result.ok;
}

export async function markPaymentRefunded(input: {
  paymentRowId: string;
  refundId?: string | null;
  adminUserId: string;
  reason?: string | null;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { data: existing, error: readError } = await supabase
    .from("payments")
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency")
    .eq("id", input.paymentRowId)
    .maybeSingle();
  if (readError || !existing) {
    if (readError) console.error("[billing] refund row lookup failed:", readError.message);
    return false;
  }
  const payment = normalizePaymentRecord(existing);
  const { error } = await supabase
    .from("payments")
    .update({
      status: "refunded",
      refund_id: input.refundId ?? null,
      refunded_at: new Date().toISOString(),
    })
    .eq("id", input.paymentRowId);
  if (error) {
    console.error("[billing] refund update failed:", error.message);
    return false;
  }
  if (payment.itemType === "project_unlock" && payment.userId && payment.templateRef) {
    const { error: unlockByPaymentError } = await supabase
      .from("project_unlocks")
      .delete()
      .eq("payment_id", input.paymentRowId);
    if (unlockByPaymentError) {
      console.error("[billing] unlock revoke by payment failed:", unlockByPaymentError.message);
    }
    const { error: unlockByRefError } = await supabase
      .from("project_unlocks")
      .delete()
      .eq("user_id", payment.userId)
      .eq("template_ref", payment.templateRef);
    if (unlockByRefError) {
      console.error("[billing] unlock revoke by ref failed:", unlockByRefError.message);
    }
    await recordAdminAudit(input.adminUserId, "project_unlock.revoked", "project_unlock", payment.templateRef, {
      paymentId: input.paymentRowId,
      userId: payment.userId,
      amount: payment.amount,
      currency: payment.currency,
      affectedUserId: payment.userId,
      reason: input.reason ?? null,
    });
  }
  await recordAdminAudit(input.adminUserId, "payment.refunded", "payment", input.paymentRowId, {
    refundId: input.refundId ?? null,
    itemType: payment.itemType,
    affectedUserId: payment.userId,
    reason: input.reason ?? null,
    previous: { status: "paid" },
    next: { status: "refunded", refundId: input.refundId ?? null },
    severity: "warning",
  });
  return true;
}

export async function listAdminPayments(limit = 100): Promise<
  {
    id: string;
    userId: string;
    userEmail: string | null;
    planId: string | null;
    itemType: string;
    itemId: string | null;
    templateRef: string | null;
    adminTemplateId: string | null;
    amount: number;
    currency: string;
    status: string;
    provider: string;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    refundId: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }[]
> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("payments")
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency, status, provider, razorpay_order_id, razorpay_payment_id, refund_id, metadata, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) {
    if (error) console.error("[billing] list payments failed:", error.message);
    return [];
  }
  const userIds = [...new Set(data.map((row) => String(row.user_id)))];
  const { data: users } = userIds.length
    ? await supabase.from("app_users").select("id, email").in("id", userIds)
    : { data: [] };
  const userMap = new Map((users ?? []).map((row) => [String(row.id), row.email ? String(row.email) : null]));
  return data.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    userEmail: userMap.get(String(row.user_id)) ?? null,
    planId: row.plan_id ? String(row.plan_id) : null,
    itemType: String(row.item_type ?? "plan"),
    itemId: row.item_id ? String(row.item_id) : null,
    templateRef: row.template_ref ? String(row.template_ref) : null,
    adminTemplateId: row.admin_template_id ? String(row.admin_template_id) : null,
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "INR"),
    status: String(row.status ?? "created"),
    provider: String(row.provider ?? "razorpay"),
    razorpayOrderId: row.razorpay_order_id ? String(row.razorpay_order_id) : null,
    razorpayPaymentId: row.razorpay_payment_id ? String(row.razorpay_payment_id) : null,
    refundId: row.refund_id ? String(row.refund_id) : null,
    metadata: (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>,
    createdAt: String(row.created_at),
  }));
}

function normalizePaymentRecord(row: {
  id: unknown;
  user_id: unknown;
  plan_id?: unknown;
  item_type?: unknown;
  item_id?: unknown;
  template_ref?: unknown;
  admin_template_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  metadata?: unknown;
}): PaymentRecord {
  const rawStatus = String(row.status ?? "created");
  return {
    id: String(row.id),
    userId: String(row.user_id),
    planId: row.plan_id ? String(row.plan_id) : null,
    itemType: row.item_type === "project_unlock" ? "project_unlock" : "plan",
    itemId: row.item_id ? String(row.item_id) : null,
    templateRef: row.template_ref ? String(row.template_ref) : null,
    adminTemplateId: row.admin_template_id ? String(row.admin_template_id) : null,
    amount: Number(row.amount ?? 0),
    currency: String(row.currency ?? "INR"),
    status: ["created", "paid", "failed", "refunded"].includes(rawStatus)
      ? (rawStatus as PaymentStatus)
      : "created",
    metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? row.metadata as Record<string, unknown>
      : {},
  };
}

function subscriptionExpiry(period?: BillingPeriod, currentExpiry?: string | null, trialDays = 7): string | null {
  if (!period || period === "lifetime") return null;
  const base = currentExpiry && Date.parse(currentExpiry) > Date.now()
    ? new Date(currentExpiry)
    : new Date();
  if (period === "monthly") base.setUTCMonth(base.getUTCMonth() + 1);
  if (period === "quarterly") base.setUTCMonth(base.getUTCMonth() + 3);
  if (period === "yearly") base.setUTCFullYear(base.getUTCFullYear() + 1);
  if (period === "trial") base.setUTCDate(base.getUTCDate() + Math.max(1, trialDays));
  return base.toISOString();
}

function isBillingPeriod(value: unknown): value is BillingPeriod {
  return value === "monthly" || value === "quarterly" || value === "yearly" || value === "lifetime" || value === "trial";
}

function paymentInvoiceNumber(orderId?: string): string {
  const suffix = (orderId || crypto.randomUUID()).replace(/[^a-z0-9]/gi, "").slice(-18).toUpperCase();
  return `TL-${new Date().getUTCFullYear()}-${suffix}`;
}

function metadataString(metadata: Record<string, unknown> | undefined, key: string): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 500) : null;
}

function metadataNumber(metadata: Record<string, unknown> | undefined, key: string): number {
  const value = Number(metadata?.[key] ?? 0);
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
}

function metadataRecord(metadata: Record<string, unknown> | undefined, key: string): Record<string, unknown> {
  const value = metadata?.[key];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
