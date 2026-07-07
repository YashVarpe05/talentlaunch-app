import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { markPaymentPaid, upgradeUserPlan } from "@/lib/billing";
import { isPaidPlanId } from "@/lib/plans";

export const runtime = "nodejs";

// Razorpay → us. The SOURCE OF TRUTH for unlocking a plan.
// Configure this URL + secret in the Razorpay dashboard (Settings → Webhooks),
// subscribe to `payment.captured` and `order.paid`.
export async function POST(req: Request) {
  const raw = await req.text(); // raw body required for the HMAC
  const signature = req.headers.get("x-razorpay-signature");

  if (!verifyWebhookSignature(raw, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; notes?: Record<string, string> } };
      order?: { entity?: { id?: string } };
    };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }

  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    const orderId = payment?.order_id ?? event.payload?.order?.entity?.id;
    const paymentId = payment?.id ?? "";
    const notes = payment?.notes ?? {};

    if (orderId) {
      const rec = await markPaymentPaid(orderId, paymentId);
      const planId = rec?.planId ?? notes.plan;
      const userId = rec?.userId ?? notes.userId;
      if (userId && isPaidPlanId(planId)) {
        await upgradeUserPlan(userId, planId);
      }
    }
  }

  return NextResponse.json({ received: true });
}
