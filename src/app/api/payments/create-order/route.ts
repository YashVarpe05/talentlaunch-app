import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { PLANS, isPaidPlanId, planRank } from "@/lib/plans";
import { paymentsConfigured, razorpay } from "@/lib/razorpay";
import { recordPayment, upgradeUserPlan } from "@/lib/billing";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { planId } = await req.json().catch(() => ({}));
  if (!isPaidPlanId(planId)) {
    return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
  }
  const plan = PLANS[planId];

  // Never sell a downgrade: buying a tier at or below the current one is a mistake.
  const user = await ensureAppUser();
  const current = user?.current_plan ?? "free";
  if (current !== "free" && planRank(planId) <= planRank(current)) {
    return NextResponse.json(
      { error: "You already have this plan (or a higher one) — nothing to buy." },
      { status: 400 },
    );
  }

  // ── Mock mode (no Razorpay keys): upgrade instantly so gating is testable.
  if (!paymentsConfigured) {
    const { ok } = await upgradeUserPlan(userId, planId);
    if (!ok) {
      return NextResponse.json(
        { error: "Supabase isn't configured — can't save the plan. Add SUPABASE_* keys." },
        { status: 500 },
      );
    }
    await recordPayment({ userId, planId, amount: plan.amount, status: "paid" });
    return NextResponse.json({ mock: true, plan: planId });
  }

  // ── Real Razorpay order.
  const order = await razorpay().orders.create({
    amount: plan.amount,
    currency: "INR",
    receipt: `tl_${planId}_${Date.now()}`,
    notes: { plan: planId, userId },
  });
  const recorded = await recordPayment({
    userId,
    planId,
    orderId: order.id,
    amount: plan.amount,
    status: "created",
  });
  if (!recorded) {
    // Order exists on Razorpay; verify() can still recover the plan from order
    // notes, but log loudly — the payments audit row is missing.
    console.error(`[payments] failed to record order ${order.id} for ${userId}`);
  }

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    planLabel: plan.label,
  });
}
