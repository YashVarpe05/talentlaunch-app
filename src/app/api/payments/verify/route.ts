import { apiLogError, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getAuthUserId } from "@/lib/server-auth";
import { razorpay, verifyCheckoutSignature } from "@/lib/razorpay";
import { activatePaidPlan, getPaymentByOrderId, markPaymentPaid, recordPayment } from "@/lib/billing";
import { getTemplateForUser } from "@/lib/admin-projects";
import { grantProjectUnlock } from "@/lib/project-unlocks";
import { activateCareerGuidanceBooking } from "@/lib/career-guidance";

export const runtime = "nodejs";

type RazorpayOrderDetails = {
  id?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  notes?: Record<string, string>;
};

type RazorpayPaymentDetails = {
  id?: string;
  order_id?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
};

function orderMoney(
  payment: RazorpayPaymentDetails,
  order: RazorpayOrderDetails,
  fallback?: { amount: number; currency: string },
) {
  return {
    amount: Number(payment.amount ?? order.amount ?? fallback?.amount ?? 0) || 0,
    currency: String(payment.currency ?? order.currency ?? fallback?.currency ?? "INR").toUpperCase(),
  };
}

function paymentField(value: unknown, pattern: RegExp): string | null {
  return typeof value === "string" && pattern.test(value) ? value : null;
}

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await readApiJson(req, 8_192);
  const razorpay_order_id = paymentField(body.razorpay_order_id, /^order_[A-Za-z0-9]{6,200}$/);
  const razorpay_payment_id = paymentField(body.razorpay_payment_id, /^pay_[A-Za-z0-9]{6,200}$/);
  const razorpay_signature = paymentField(body.razorpay_signature, /^[0-9a-f]{64}$/i);
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return NextResponse.json({ error: "Missing payment fields." }, { status: 400 });
  }

  if (!(await verifyCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature))) {
    return NextResponse.json({ error: "Invalid payment signature." }, { status: 400 });
  }

  const existingPayment = await getPaymentByOrderId(razorpay_order_id);
  if (existingPayment && existingPayment.userId !== userId) {
    return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  }
  if (existingPayment?.status === "refunded") {
    return NextResponse.json({ error: "This payment has already been refunded." }, { status: 409 });
  }

  let order: RazorpayOrderDetails;
  let payment: RazorpayPaymentDetails;
  try {
    const client = await razorpay();
    [order, payment] = await Promise.all([
      client.orders.fetch(razorpay_order_id) as Promise<RazorpayOrderDetails>,
      client.payments.fetch(razorpay_payment_id) as Promise<RazorpayPaymentDetails>,
    ]);
  } catch (error) {
    apiLogError(req, "payment.verify_provider_lookup_failed", error);
    return NextResponse.json({ error: "Payment confirmation is temporarily unavailable." }, { status: 502 });
  }

  if (payment.id !== razorpay_payment_id || payment.order_id !== razorpay_order_id || order.id !== razorpay_order_id) {
    return NextResponse.json({ error: "Payment attribution does not match this order." }, { status: 400 });
  }
  if (payment.status !== "captured") {
    return NextResponse.json(
      { ok: false, pending: true, error: "Payment is awaiting capture. Refresh shortly." },
      { status: 202 },
    );
  }
  const money = orderMoney(payment, order, existingPayment ?? undefined);
  if (
    existingPayment
    && (existingPayment.amount !== money.amount || existingPayment.currency.toUpperCase() !== money.currency)
  ) {
    apiLogError(req, "payment.verify_amount_mismatch", new Error("Provider amount or currency did not match the stored order."));
    return NextResponse.json({ error: "Payment amount does not match the order." }, { status: 409 });
  }

  // Primary path: our payments row tells us which plan this order was for.
  const rec = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
  if (rec && rec.itemType === "plan" && rec.planId && await activatePaidPlan(rec)) {
    return NextResponse.json({ ok: true, plan: rec.planId });
  }
  if (rec && rec.itemType === "project_unlock" && rec.itemId) {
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
  if (rec && rec.itemType === "career_call" && rec.itemId) {
    const activated = await activateCareerGuidanceBooking({ userId, bookingId: rec.itemId, paymentId: rec.id });
    if (activated) return NextResponse.json({ ok: true, itemType: "career_call", bookingId: rec.itemId });
  }

  // Recovery path: the payments row is missing (insert failed at order time).
  // Provider lookup confirmed the captured payment; recover attribution from
  // the order notes when our initial database insert was unavailable.
  try {
    const notedPlan = order.notes?.plan;
    const notedUser = order.notes?.userId;
    if (notedUser === userId && notedPlan) {
      await recordPayment({
        userId,
        planId: notedPlan,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        amount: money.amount,
        currency: money.currency,
        status: "paid",
        metadata: {
          recoveredFrom: "verify",
          billingPeriod: order.notes?.billingPeriod ?? "lifetime",
          couponId: order.notes?.couponId || null,
          discountAmount: Number(order.notes?.discountAmount ?? 0) || 0,
          taxAmount: Number(order.notes?.taxAmount ?? 0) || 0,
          taxPercent: Number(order.notes?.taxPercent ?? 0) || 0,
        },
      });
      const recovered = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
      if (recovered && await activatePaidPlan(recovered)) {
        return NextResponse.json({ ok: true, plan: notedPlan, recovered: true });
      }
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
    if (notedUser === userId && order.notes?.itemType === "career_call" && order.notes.bookingId) {
      await recordPayment({
        userId,
        itemType: "career_call",
        itemId: order.notes.bookingId,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        amount: money.amount,
        currency: money.currency,
        status: "paid",
        metadata: { recoveredFrom: "verify", title: "Career Launch 1:1" },
      });
      const recovered = await markPaymentPaid(razorpay_order_id, razorpay_payment_id);
      if (recovered && await activateCareerGuidanceBooking({ userId, bookingId: order.notes.bookingId, paymentId: recovered.id })) {
        return NextResponse.json({ ok: true, itemType: "career_call", bookingId: order.notes.bookingId, recovered: true });
      }
    }
  } catch (e) {
    apiLogError(req, "payment.verify_recovery_failed", e);
  }

  // Signature was valid but we couldn't attribute the payment — don't lie to
  // the client. The webhook (source of truth) may still complete activation.
  return NextResponse.json(
    { ok: false, pending: true, error: "Payment received — activation pending. Refresh shortly." },
    { status: 202 },
  );
}

export const POST = withApiContract(POSTHandler);
