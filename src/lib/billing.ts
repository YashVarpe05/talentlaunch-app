import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { recordAdminAudit } from "./admin-config";
import { planRank, type PaidPlanId, type Plan } from "./plans";

export type PaymentItemType = "plan" | "project_unlock";
export type PaymentStatus = "created" | "paid" | "failed" | "refunded";

type PaymentRecord = {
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
};

/** Set the user's plan unconditionally (admin/internal use). */
async function setUserPlan(userId: string, plan: Plan): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("app_users")
    .upsert({ id: userId, current_plan: plan }, { onConflict: "id" });
  if (error) console.error("[billing] setUserPlan failed:", error.message);
  return !error;
}

/** Apply a purchased plan, never downgrading: buying a cheaper plan while
 *  holding a higher one is a no-op (returns applied:false, kept plan). */
import { setMockUserPlan } from "./mock-db";

export async function upgradeUserPlan(
  userId: string,
  plan: PaidPlanId,
): Promise<{ ok: boolean; applied: boolean }> {
  if (process.env.PLAYWRIGHT_TEST === "true") {
    setMockUserPlan(userId, plan);
    return { ok: true, applied: true };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, applied: false };
  const { data } = await supabase
    .from("app_users")
    .select("current_plan")
    .eq("id", userId)
    .maybeSingle();
  const current = (data?.current_plan ?? "free") as Plan;
  if (planRank(plan) <= planRank(current) && current !== "free") {
    return { ok: true, applied: false }; // already on this tier or higher
  }
  const ok = await setUserPlan(userId, plan);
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
  if (process.env.PLAYWRIGHT_TEST === "true") return true;
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const payload = {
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
  if (row.orderId) {
    const existing = await getPaymentByOrderId(row.orderId);
    if (existing?.status === "refunded") {
      console.error(`[billing] refusing to overwrite refunded order ${row.orderId}`);
      return false;
    }
  }
  const { error } = row.orderId
    ? await supabase.from("payments").upsert(payload, { onConflict: "razorpay_order_id" })
    : await supabase.from("payments").insert(payload);
  if (error) console.error("[billing] recordPayment failed:", error.message);
  return !error;
}

export async function getPaymentByOrderId(orderId: string): Promise<PaymentRecord | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("payments")
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency, status")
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
    .select("id, user_id, plan_id, item_type, item_id, template_ref, admin_template_id, amount, currency, status")
    .maybeSingle();
  if (error) console.error("[billing] markPaymentPaid failed:", error.message);
  if (!data) return null;
  return normalizePaymentRecord(data);
}

export async function markPaymentRefunded(input: {
  paymentRowId: string;
  refundId?: string | null;
  adminUserId: string;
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
    });
  }
  await recordAdminAudit(input.adminUserId, "payment.refunded", "payment", input.paymentRowId, {
    refundId: input.refundId ?? null,
    itemType: payment.itemType,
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
  };
}
