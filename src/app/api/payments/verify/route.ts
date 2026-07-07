import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { razorpay, verifyCheckoutSignature } from "@/lib/razorpay";
import { markPaymentPaid, upgradeUserPlan } from "@/lib/billing";
import { isPaidPlanId } from "@/lib/plans";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: "Missing payment fields." }, { status: 400 });
  }

  if (!verifyCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  // Primary path: our payments row tells us which plan this order was for.
  const rec = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
  if (rec && rec.userId === userId && isPaidPlanId(rec.planId)) {
    await upgradeUserPlan(userId, rec.planId);
    return NextResponse.json({ ok: true, plan: rec.planId });
  }

  // Recovery path: the payments row is missing (insert failed at order time).
  // The signature already proved this is a real payment — recover the plan
  // from the order's notes on Razorpay itself.
  try {
    const order = (await razorpay().orders.fetch(razorpay_order_id)) as {
      notes?: Record<string, string>;
    };
    const notedPlan = order.notes?.plan;
    const notedUser = order.notes?.userId;
    if (notedUser === userId && isPaidPlanId(notedPlan)) {
      await upgradeUserPlan(userId, notedPlan);
      return NextResponse.json({ ok: true, plan: notedPlan, recovered: true });
    }
  } catch (e) {
    console.error("[payments] verify recovery failed:", e);
  }

  // Signature was valid but we couldn't attribute the payment — don't lie to
  // the client. The webhook (source of truth) may still complete activation.
  return NextResponse.json(
    { ok: false, pending: true, error: "Payment received — activation pending. Refresh shortly." },
    { status: 202 },
  );
}
