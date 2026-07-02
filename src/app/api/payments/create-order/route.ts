import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { PLANS, isPaidPlanId } from "@/lib/plans";
import { paymentsConfigured, razorpay } from "@/lib/razorpay";
import { recordPayment, setUserPlan } from "@/lib/billing";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { planId } = await req.json().catch(() => ({}));
  if (!isPaidPlanId(planId)) {
    return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
  }
  const plan = PLANS[planId];

  // ── Mock mode (no Razorpay keys): upgrade instantly so gating is testable.
  if (!paymentsConfigured) {
    const ok = await setUserPlan(userId, planId);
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
  await recordPayment({ userId, planId, orderId: order.id, amount: plan.amount, status: "created" });

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
    planLabel: plan.label,
  });
}
