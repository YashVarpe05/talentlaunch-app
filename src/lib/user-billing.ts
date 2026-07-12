import "server-only";

import { getSupabaseAdmin } from "./supabase/admin";

export type UserBillingSummary = {
  subscription: { status: string; startedAt: string | null; renewalAt: string | null; expiresAt: string | null };
  payments: Array<{ id: string; item: string; amount: number; currency: string; status: string; provider: string; transactionId: string | null; orderId: string | null; createdAt: string }>;
};

export async function getUserBillingSummary(userId: string): Promise<UserBillingSummary> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { subscription: { status: "unavailable", startedAt: null, renewalAt: null, expiresAt: null }, payments: [] };
  const [profile, payments] = await Promise.all([
    supabase.from("app_users").select("subscription_status, plan_started_at, plan_renewal_at, plan_expires_at").eq("id", userId).maybeSingle(),
    supabase.from("payments").select("id, plan_id, item_type, item_id, amount, currency, status, provider, razorpay_payment_id, razorpay_order_id, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
  ]);
  return {
    subscription: {
      status: String(profile.data?.subscription_status ?? "inactive"),
      startedAt: value(profile.data?.plan_started_at),
      renewalAt: value(profile.data?.plan_renewal_at),
      expiresAt: value(profile.data?.plan_expires_at),
    },
    payments: (payments.data ?? []).map((payment) => ({
      id: String(payment.id),
      item: String(payment.plan_id ?? payment.item_id ?? payment.item_type ?? "Purchase"),
      amount: Number(payment.amount ?? 0),
      currency: String(payment.currency ?? "INR").toUpperCase(),
      status: String(payment.status ?? "unknown"),
      provider: String(payment.provider ?? "razorpay"),
      transactionId: value(payment.razorpay_payment_id),
      orderId: value(payment.razorpay_order_id),
      createdAt: String(payment.created_at),
    })),
  };
}

function value(input: unknown): string | null {
  return typeof input === "string" && input ? input : null;
}
