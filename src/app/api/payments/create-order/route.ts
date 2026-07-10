import { NextResponse } from "next/server";
import { getRazorpayRuntimeConfig, isPaymentsConfigured, razorpay } from "@/lib/razorpay";
import { getPaymentByOrderId, recordPayment, upgradeUserPlan } from "@/lib/billing";
import { ensureAppUser } from "@/lib/users";
import { getTemplateForUser } from "@/lib/admin-projects";
import { getProjectUnlockStatus, grantProjectUnlock } from "@/lib/project-unlocks";
import { getAuthUserId } from "@/lib/server-auth";
import {
  applyPricingCoupon,
  choosePlanPrice,
  getPurchasablePlan,
  getSubscriptionPlan,
  hasUsedPlanTrial,
  recordCouponRedemption,
} from "@/lib/pricing";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (body.itemType === "project_unlock") {
    return createProjectUnlockOrder(userId, String(body.templateId ?? ""));
  }

  const planId = String(body.planId ?? "");
  const plan = await getPurchasablePlan(planId);
  const price = plan ? choosePlanPrice(plan, body.billingPeriod) : null;
  if (!plan || !price) return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
  if (price.period === "trial" && await hasUsedPlanTrial(userId, planId)) {
    return NextResponse.json({ error: "This trial has already been used by your account." }, { status: 409 });
  }

  const coupon = await applyPricingCoupon({
    code: typeof body.couponCode === "string" ? body.couponCode : null,
    userId,
    planId,
    amount: price.amount,
    currency: price.currency,
  });
  if (!coupon.ok) return NextResponse.json({ error: coupon.error }, { status: 400 });
  const taxableAmount = coupon.finalAmount;
  const taxAmount = Math.round(taxableAmount * (plan.taxPercent / 100));
  const finalAmount = taxableAmount + taxAmount;

  const user = await ensureAppUser();
  const current = user?.current_plan ?? "free";
  const currentPlan = await getSubscriptionPlan(current);
  const sameRecurringPlan = current === planId && price.period !== "lifetime";
  if (!sameRecurringPlan && current !== "free" && plan.displayOrder <= (currentPlan?.displayOrder ?? 0)) {
    return NextResponse.json({ error: "You already have this plan or a higher one." }, { status: 400 });
  }

  const paymentMetadata = {
    billingPeriod: price.period,
    baseAmount: price.amount,
    planLabel: plan.name,
    couponId: coupon.couponId ?? null,
    couponCode: coupon.code ?? null,
    discountAmount: coupon.discountAmount,
    taxPercent: plan.taxPercent,
    taxAmount,
  };

  const paymentsConfigured = await isPaymentsConfigured();
  const mockCheckoutAllowed = process.env.NODE_ENV !== "production" || process.env.PLAYWRIGHT_TEST === "true";
  if (finalAmount > 0 && !paymentsConfigured && !mockCheckoutAllowed) {
    return NextResponse.json(
      { error: "Payments are temporarily unavailable. Please try again later." },
      { status: 503 },
    );
  }

  if (finalAmount === 0 || !paymentsConfigured) {
    const orderId = `mock_plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const recorded = await recordPayment({
      userId,
      planId,
      orderId,
      amount: finalAmount,
      currency: price.currency,
      provider: finalAmount === 0 ? "coupon" : "mock",
      status: "paid",
      metadata: paymentMetadata,
    });
    const payment = recorded ? await getPaymentByOrderId(orderId) : null;
    const { ok } = await upgradeUserPlan(userId, planId, {
      billingPeriod: price.period,
      paymentId: payment?.id ?? null,
      source: finalAmount === 0 ? "coupon" : "mock",
    });
    if (!ok) {
      return NextResponse.json({ error: "Supabase is not ready, so the plan could not be saved." }, { status: 500 });
    }
    if (payment?.id && coupon.couponId) {
      await recordCouponRedemption({
        couponId: coupon.couponId,
        userId,
        paymentId: payment.id,
        planId,
        discountAmount: coupon.discountAmount,
        currency: price.currency,
      });
    }
    return NextResponse.json({ mock: true, plan: planId, billingPeriod: price.period });
  }

  const client = await razorpay();
  const config = await getRazorpayRuntimeConfig();
  const order = await client.orders.create({
    amount: finalAmount,
    currency: price.currency,
    receipt: `tl_plan_${Date.now()}`,
    notes: {
      plan: planId,
      userId,
      billingPeriod: price.period,
      couponId: coupon.couponId ?? "",
      discountAmount: String(coupon.discountAmount),
      taxAmount: String(taxAmount),
      taxPercent: String(plan.taxPercent),
    },
  });
  const recorded = await recordPayment({
    userId,
    planId,
    orderId: order.id,
    amount: finalAmount,
    currency: price.currency,
    status: "created",
    metadata: paymentMetadata,
  });
  if (!recorded) console.error(`[payments] failed to record order ${order.id} for ${userId}`);

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: config.keyId,
    planLabel: plan.name,
    billingPeriod: price.period,
    discountAmount: coupon.discountAmount,
    taxAmount,
  });
}

async function createProjectUnlockOrder(userId: string, templateId: string) {
  const user = await ensureAppUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const template = await getTemplateForUser(userId, templateId);
  if (!template) return NextResponse.json({ error: "Unknown project template." }, { status: 400 });

  const status = await getProjectUnlockStatus(userId, template);
  if (status.unlocked) {
    return NextResponse.json({ unlocked: true, itemType: "project_unlock", templateId });
  }

  if (status.amount === 0) {
    await recordPayment({
      userId,
      itemType: "project_unlock",
      itemId: template.id,
      templateRef: status.templateRef,
      adminTemplateId: status.adminTemplateId,
      amount: 0,
      currency: status.currency,
      status: "paid",
      metadata: { freeUnlock: true, title: template.title },
    });
    const granted = await grantProjectUnlock({
      userId,
      template,
      amount: 0,
      currency: status.currency,
      source: "free",
    });
    if (!granted.ok) return NextResponse.json({ error: granted.error }, { status: 500 });
    return NextResponse.json({ unlocked: true, mock: true, itemType: "project_unlock", templateId });
  }

  if (!(await isPaymentsConfigured())) {
    return NextResponse.json(
      { error: "Razorpay is not configured. Set Razorpay keys or lower the project unlock price to 0." },
      { status: 500 },
    );
  }

  const client = await razorpay();
  const config = await getRazorpayRuntimeConfig();
  const order = await client.orders.create({
    amount: status.amount,
    currency: status.currency,
    receipt: `tl_project_${Date.now()}`,
    notes: {
      itemType: "project_unlock",
      userId,
      templateId: template.id,
      templateRef: status.templateRef,
      adminTemplateId: status.adminTemplateId ?? "",
    },
  });

  await recordPayment({
    userId,
    itemType: "project_unlock",
    itemId: template.id,
    templateRef: status.templateRef,
    adminTemplateId: status.adminTemplateId,
    orderId: order.id,
    amount: status.amount,
    currency: status.currency,
    status: "created",
    metadata: { title: template.title },
  });

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: config.keyId,
    itemType: "project_unlock",
    itemLabel: template.title,
  });
}
