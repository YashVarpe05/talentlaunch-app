import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { activatePaidPlan, getPaymentByOrderId, markPaymentPaid, recordPayment } from "@/lib/billing";
import { getTemplateForUser } from "@/lib/admin-projects";
import { grantProjectUnlock } from "@/lib/project-unlocks";
import { recordAdminAudit } from "@/lib/admin-config";

export const runtime = "nodejs";

const MAX_WEBHOOK_BYTES = 256 * 1024;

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
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_WEBHOOK_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const raw = await req.text(); // raw body required for the HMAC
  if (Buffer.byteLength(raw, "utf8") > MAX_WEBHOOK_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const signature = req.headers.get("x-razorpay-signature");

  if (!(await verifyWebhookSignature(raw, signature))) {
    await recordAdminAudit(null, "payment.webhook_rejected", "payment", null, {
      module: "payments",
      method: "webhook",
      success: false,
      severity: "critical",
      reason: "Invalid Razorpay webhook signature.",
    });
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
    await recordAdminAudit(null, "payment.webhook_rejected", "payment", null, {
      module: "payments",
      method: "webhook",
      success: false,
      severity: "warning",
      reason: "Razorpay webhook body was not valid JSON.",
    });
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }

  let processedOrderId: string | null = null;
  let processedPaymentId: string | null = null;
  let affectedUserId: string | null = null;
  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    const order = event.payload?.order?.entity;
    const orderId = payment?.order_id ?? order?.id;
    const paymentId = payment?.id ?? "";
    const notes = payment?.notes ?? order?.notes ?? {};
    processedOrderId = orderId ?? null;
    processedPaymentId = paymentId || null;
    affectedUserId = notes.userId ?? null;

    if (orderId) {
      const existingPayment = await getPaymentByOrderId(orderId);
      if (existingPayment?.status === "refunded") {
        await recordAdminAudit(null, "payment.webhook_skipped", "payment", orderId, {
          affectedUserId: existingPayment.userId,
          module: "payments",
          method: "webhook",
          feature: event.event,
          reason: "The payment was already refunded.",
          next: { orderId, paymentId, skipped: "refunded" },
        });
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
      if (!rec && notes.userId && notes.plan) {
        await recordPayment({
          userId: notes.userId,
          planId: notes.plan,
          orderId,
          paymentId,
          amount: money.amount,
          currency: money.currency,
          status: "paid",
          metadata: {
            recoveredFrom: "webhook",
            billingPeriod: notes.billingPeriod ?? "lifetime",
            couponId: notes.couponId || null,
            discountAmount: Number(notes.discountAmount ?? 0) || 0,
            taxAmount: Number(notes.taxAmount ?? 0) || 0,
            taxPercent: Number(notes.taxPercent ?? 0) || 0,
          },
        });
        rec = await markPaymentPaid(orderId, paymentId);
      }
      const itemType = rec?.itemType ?? (notes.itemType === "project_unlock" ? "project_unlock" : "plan");
      const userId = rec?.userId ?? notes.userId;
      affectedUserId = userId ?? affectedUserId;
      if (itemType === "plan") {
        const planId = rec?.planId ?? notes.plan;
        if (userId && planId && rec) {
          await activatePaidPlan(rec);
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

  await recordAdminAudit(null, "payment.webhook_processed", "payment", processedOrderId, {
    affectedUserId,
    module: "payments",
    method: "webhook",
    feature: event.event ?? "unknown_event",
    next: { orderId: processedOrderId, paymentId: processedPaymentId, event: event.event ?? "unknown" },
  });

  return NextResponse.json({ received: true });
}
