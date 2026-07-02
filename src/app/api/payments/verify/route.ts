import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { verifyCheckoutSignature } from "@/lib/razorpay";
import { markPaymentPaid, setUserPlan } from "@/lib/billing";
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

  // Source of truth is the webhook; this just gives the user instant access.
  const rec = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
  if (rec && rec.userId === userId && isPaidPlanId(rec.planId)) {
    await setUserPlan(userId, rec.planId);
    return NextResponse.json({ ok: true, plan: rec.planId });
  }
  return NextResponse.json({ ok: true });
}
