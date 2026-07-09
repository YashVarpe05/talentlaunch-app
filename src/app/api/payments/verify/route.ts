import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { razorpay, verifyCheckoutSignature } from "@/lib/razorpay";
import { getPaymentByOrderId, markPaymentPaid, recordPayment, upgradeUserPlan } from "@/lib/billing";
import { isPaidPlanId } from "@/lib/plans";
import { getTemplateForUser } from "@/lib/admin-projects";
import { grantProjectUnlock } from "@/lib/project-unlocks";

export const runtime = "nodejs";

type RazorpayOrderDetails = {
  id?: string;
  amount?: number | string;
  currency?: string;
  notes?: Record<string, string>;
};

function orderMoney(order: RazorpayOrderDetails, fallback?: { amount: number; currency: string }) {
  return {
    amount: Number(order.amount ?? fallback?.amount ?? 0) || 0,
    currency: String(order.currency ?? fallback?.currency ?? "INR").toUpperCase(),
  };
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: "Missing payment fields." }, { status: 400 });
  }

  if (!(await verifyCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature))) {
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  const existingPayment = await getPaymentByOrderId(razorpay_order_id);
  if (existingPayment?.status === "refunded") {
    return NextResponse.json({ error: "This payment has already been refunded." }, { status: 409 });
  }

  // Primary path: our payments row tells us which plan this order was for.
  const rec = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
  if (rec && rec.userId === userId && rec.itemType === "plan" && isPaidPlanId(rec.planId)) {
    await upgradeUserPlan(userId, rec.planId);
    return NextResponse.json({ ok: true, plan: rec.planId });
  }
  if (rec && rec.userId === userId && rec.itemType === "project_unlock" && rec.itemId) {
    const template = await getTemplateForUser(userId, rec.itemId);
    if (template) {
      const unlocked = await grantProjectUnlock({
        userId,
        template,
        amount: rec.amount,
        currency: rec.currency,
        source: "payment",
        paymentId: rec.id,
      });
      if (unlocked.ok) return NextResponse.json({ ok: true, itemType: "project_unlock", templateId: rec.itemId });
    }
  }

  // Recovery path: the payments row is missing (insert failed at order time).
  // The signature already proved this is a real payment — recover the plan
  // from the order's notes on Razorpay itself.
  try {
    const client = await razorpay();
    const order = (await client.orders.fetch(razorpay_order_id)) as RazorpayOrderDetails;
    const money = orderMoney(order, rec ?? undefined);
    const notedPlan = order.notes?.plan;
    const notedUser = order.notes?.userId;
    if (notedUser === userId && isPaidPlanId(notedPlan)) {
      await recordPayment({
        userId,
        planId: notedPlan,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        amount: money.amount,
        currency: money.currency,
        status: "paid",
        metadata: { recoveredFrom: "verify" },
      });
      await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
      await upgradeUserPlan(userId, notedPlan);
      return NextResponse.json({ ok: true, plan: notedPlan, recovered: true });
    }
    if (notedUser === userId && order.notes?.itemType === "project_unlock" && order.notes.templateId) {
      const template = await getTemplateForUser(userId, order.notes.templateId);
      if (template) {
        await recordPayment({
          userId,
          itemType: "project_unlock",
          itemId: order.notes.templateId,
          templateRef: order.notes.templateRef ?? template.templateRef ?? order.notes.templateId,
          adminTemplateId: order.notes.adminTemplateId || template.adminTemplateId || null,
          orderId: razorpay_order_id,
          paymentId: razorpay_payment_id,
          amount: money.amount,
          currency: money.currency,
          status: "paid",
          metadata: { recoveredFrom: "verify" },
        });
        const recovered = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
        const unlocked = await grantProjectUnlock({
          userId,
          template,
          amount: recovered?.amount ?? money.amount,
          currency: recovered?.currency ?? money.currency,
          source: "payment",
          paymentId: recovered?.id ?? null,
        });
        if (unlocked.ok) {
          return NextResponse.json({
            ok: true,
            itemType: "project_unlock",
            templateId: order.notes.templateId,
            recovered: true,
          });
        }
      }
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
