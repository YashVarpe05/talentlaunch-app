import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { planRank, type PaidPlanId, type Plan } from "./plans";

/** Set the user's plan unconditionally (admin/internal use). */
export async function setUserPlan(userId: string, plan: Plan): Promise<boolean> {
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
export async function upgradeUserPlan(
  userId: string,
  plan: PaidPlanId,
): Promise<{ ok: boolean; applied: boolean }> {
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
  planId: PaidPlanId;
  orderId?: string;
  paymentId?: string;
  amount: number;
  status: "created" | "paid" | "failed";
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase.from("payments").insert({
    user_id: row.userId,
    plan_id: row.planId,
    razorpay_order_id: row.orderId ?? null,
    razorpay_payment_id: row.paymentId ?? null,
    amount: row.amount,
    status: row.status,
  });
  if (error) console.error("[billing] recordPayment failed:", error.message);
  return !error;
}

/** Mark a payment row paid by order id; returns the user + plan it was for. */
export async function markPaymentPaid(
  orderId: string,
  paymentId: string,
): Promise<{ userId: string; planId: string } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("payments")
    .update({ status: "paid", razorpay_payment_id: paymentId })
    .eq("razorpay_order_id", orderId)
    .select("user_id, plan_id")
    .single();
  if (error) console.error("[billing] markPaymentPaid found no row:", error.message);
  if (!data) return null;
  return { userId: data.user_id as string, planId: data.plan_id as string };
}
