import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { getPaymentByOrderId, markPaymentPaid, recordPayment, upgradeUserPlan } from "@/lib/billing";
import { isPaidPlanId } from "@/lib/plans";
import { getTemplateForUser } from "@/lib/admin-projects";
import { grantProjectUnlock } from "@/lib/project-unlocks";

export const runtime = "nodejs";

type RazorpayWebhookEntity = {
  id?: string;
  order_id?: string;
  amount?: number | string;
  currency?: string;
  notes?: Record<string, string>;
};

function webhookMoney(
  payment: RazorpayWebhookEntity | undefined,
  order: RazorpayWebhookEntity | undefined,
  fallback?: { amount: number; currency: string } | null,
) {
  return {
    amount: Number(payment?.amount ?? order?.amount ?? fallback?.amount ?? 0) || 0,
    currency: String(payment?.currency ?? order?.currency ?? fallback?.currency ?? "INR").toUpperCase(),
  };
}

// Razorpay → us. The SOURCE OF TRUTH for unlocking a plan.
// Configure this URL + secret in the Razorpay dashboard (Settings → Webhooks),
// subscribe to `payment.captured` and `order.paid`.
export async function POST(req: Request) {
  const raw = await req.text(); // raw body required for the HMAC
  const signature = req.headers.get("x-razorpay-signature");

  if (!(await verifyWebhookSignature(raw, signature))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: RazorpayWebhookEntity };
      order?: { entity?: RazorpayWebhookEntity };
    };
  };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }

  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    const order = event.payload?.order?.entity;
    const orderId = payment?.order_id ?? order?.id;
    const paymentId = payment?.id ?? "";
    const notes = payment?.notes ?? order?.notes ?? {};

    if (orderId) {
      const existingPayment = await getPaymentByOrderId(orderId);
      if (existingPayment?.status === "refunded") {
        return NextResponse.json({ received: true, skipped: "refunded" });
      }
      let rec = await markPaymentPaid(orderId, paymentId);
      const money = webhookMoney(payment, order, rec);
      if (!rec && notes.userId && notes.itemType === "project_unlock" && notes.templateId) {
        await recordPayment({
          userId: notes.userId,
          itemType: "project_unlock",
          itemId: notes.templateId,
          templateRef: notes.templateRef ?? notes.templateId,
          adminTemplateId: notes.adminTemplateId || null,
          orderId,
          paymentId,
          amount: money.amount,
          currency: money.currency,
          status: "paid",
          metadata: { recoveredFrom: "webhook" },
        });
        rec = await markPaymentPaid(orderId, paymentId);
      }
      if (!rec && notes.userId && isPaidPlanId(notes.plan)) {
        await recordPayment({
          userId: notes.userId,
          planId: notes.plan,
          orderId,
          paymentId,
          amount: money.amount,
          currency: money.currency,
          status: "paid",
          metadata: { recoveredFrom: "webhook" },
        });
        rec = await markPaymentPaid(orderId, paymentId);
      }
      const itemType = rec?.itemType ?? (notes.itemType === "project_unlock" ? "project_unlock" : "plan");
      const userId = rec?.userId ?? notes.userId;
      if (itemType === "plan") {
        const planId = rec?.planId ?? notes.plan;
        if (userId && isPaidPlanId(planId)) {
          await upgradeUserPlan(userId, planId);
        }
      }
      if (itemType === "project_unlock" && userId) {
        const templateId = rec?.itemId ?? notes.templateId;
        if (templateId) {
          const template = await getTemplateForUser(userId, templateId);
          if (template) {
            await grantProjectUnlock({
              userId,
              template,
              amount: rec?.amount ?? money.amount,
              currency: rec?.currency ?? money.currency,
              source: "payment",
              paymentId: rec?.id ?? null,
            });
          }
        }
      }
    }
  }

  return NextResponse.json({ received: true });
}
