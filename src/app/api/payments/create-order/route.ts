import { apiLogError, readApiJson, withApiContract } from "@/lib/api-contract";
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
import { enforceFixedWindowLimit } from "@/lib/usage";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";
import { activateCareerGuidanceBooking, createCareerGuidanceBooking, parseCareerGuidanceIntake } from "@/lib/career-guidance";
import { getCareerGuidancePricing } from "@/lib/admin-config";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await enforceFixedWindowLimit(userId, "payment_order", 20, 60 * 60);
  if (limited) return limited;

  const body = await readApiJson(req, 16_384);
  if (body.itemType === "project_unlock") {
    if (typeof body.templateId !== "string" || !body.templateId.trim() || body.templateId.length > 160) {
      return NextResponse.json({ error: "A valid templateId is required." }, { status: 400 });
    }
    return createProjectUnlockOrder(userId, body.templateId);
  }
  if (body.itemType === "career_call") return createCareerGuidanceOrder(req, userId, body.intake);

  const planId = String(body.planId ?? "");
  const plan = await getPurchasablePlan(planId);
  const billingPeriod = typeof body.billingPeriod === "string" ? body.billingPeriod : null;
  const price = plan ? choosePlanPrice(plan, billingPeriod) : null;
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
  const mockCheckoutAllowed = process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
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
      return NextResponse.json({ error: "Supabase is not ready, so the plan could not be saved." }, { status: 503 });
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
  if (!recorded) apiLogError(req, "payment.order_persist_failed", new Error("Payment order was not persisted."));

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
  if (!template) return NextResponse.json({ error: "Project template not found." }, { status: 404 });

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
    if (!granted.ok) return NextResponse.json({ error: granted.error }, { status: 503 });
    return NextResponse.json({ unlocked: true, mock: true, itemType: "project_unlock", templateId });
  }

  if (!(await isPaymentsConfigured())) {
    return NextResponse.json(
      { error: "Razorpay is not configured. Set Razorpay keys or lower the project unlock price to 0." },
      { status: 503 },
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

async function createCareerGuidanceOrder(req: Request, userId: string, rawIntake: unknown) {
  const parsed = parseCareerGuidanceIntake(rawIntake);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const pricing = await getCareerGuidancePricing();
  if (!pricing.isActive) return NextResponse.json({ error: "Career guidance bookings are currently paused." }, { status: 409 });

  const bookingResult = await createCareerGuidanceBooking({ userId, intake: parsed.value });
  if (!bookingResult.ok) return NextResponse.json({ error: bookingResult.error }, { status: 503 });
  const booking = bookingResult.booking;
  const metadata = { title: pricing.label, bookingId: booking.id, targetRole: parsed.value.targetRole };
  const paymentsConfigured = await isPaymentsConfigured();
  const mockCheckoutAllowed = process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
  if (pricing.amount > 0 && !paymentsConfigured && !mockCheckoutAllowed) {
    return NextResponse.json({ error: "Payments are temporarily unavailable. Please try again later." }, { status: 503 });
  }

  if (pricing.amount === 0 || !paymentsConfigured) {
    const orderId = `mock_call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await recordPayment({
      userId,
      itemType: "career_call",
      itemId: booking.id,
      orderId,
      amount: pricing.amount,
      currency: pricing.currency,
      provider: pricing.amount === 0 ? "free" : "mock",
      status: "paid",
      metadata,
    });
    const payment = await getPaymentByOrderId(orderId);
    if (!payment) return NextResponse.json({ error: "Could not activate the guidance booking." }, { status: 503 });
    const activated = await activateCareerGuidanceBooking({ userId, bookingId: booking.id, paymentId: payment.id });
    if (!activated) return NextResponse.json({ error: "Could not activate the guidance booking." }, { status: 503 });
    return NextResponse.json({ mock: true, itemType: "career_call", bookingId: booking.id, activated: true });
  }

  const client = await razorpay();
  const config = await getRazorpayRuntimeConfig();
  const order = await client.orders.create({
    amount: pricing.amount,
    currency: pricing.currency,
    receipt: `tl_call_${Date.now()}`,
    notes: { itemType: "career_call", userId, bookingId: booking.id },
  });
  const recorded = await recordPayment({
    userId,
    itemType: "career_call",
    itemId: booking.id,
    orderId: order.id,
    amount: pricing.amount,
    currency: pricing.currency,
    status: "created",
    metadata,
  });
  if (!recorded) apiLogError(req, "payment.career_call_persist_failed", new Error("Career call payment order was not persisted."));
  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: config.keyId,
    itemType: "career_call",
    bookingId: booking.id,
    itemLabel: pricing.label,
  });
}

export const POST = withApiContract(POSTHandler);
