import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import type { PaidPlanId, Plan } from "./plans";

/** Set the user's plan in Supabase. Returns false if Supabase isn't configured. */
export async function setUserPlan(userId: string, plan: Plan): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("app_users")
    .upsert({ id: userId, current_plan: plan }, { onConflict: "id" });
  return !error;
}

export async function recordPayment(row: {
  userId: string;
  planId: PaidPlanId;
  orderId?: string;
  paymentId?: string;
  amount: number;
  status: "created" | "paid" | "failed";
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase.from("payments").insert({
    user_id: row.userId,
    plan_id: row.planId,
    razorpay_order_id: row.orderId ?? null,
    razorpay_payment_id: row.paymentId ?? null,
    amount: row.amount,
    status: row.status,
  });
}

/** Mark a payment row paid by order id; returns the user + plan it was for. */
export async function markPaymentPaid(
  orderId: string,
  paymentId: string,
): Promise<{ userId: string; planId: string } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data } = await supabase
    .from("payments")
    .update({ status: "paid", razorpay_payment_id: paymentId })
    .eq("razorpay_order_id", orderId)
    .select("user_id, plan_id")
    .single();
  if (!data) return null;
  return { userId: data.user_id as string, planId: data.plan_id as string };
}
