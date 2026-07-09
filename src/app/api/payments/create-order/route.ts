import { NextResponse } from "next/server";
import { PLANS, isPaidPlanId, planRank } from "@/lib/plans";
import { getRazorpayRuntimeConfig, isPaymentsConfigured, razorpay } from "@/lib/razorpay";
import { recordPayment, upgradeUserPlan } from "@/lib/billing";
import { ensureAppUser } from "@/lib/users";
import { getTemplateForUser } from "@/lib/admin-projects";
import { getProjectUnlockStatus, grantProjectUnlock } from "@/lib/project-unlocks";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (body.itemType === "project_unlock") {
    return createProjectUnlockOrder(userId, String(body.templateId ?? ""));
  }

  const { planId } = body;
  if (!isPaidPlanId(planId)) {
    return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
  }
  const plan = PLANS[planId];

  // Never sell a downgrade: buying a tier at or below the current one is a mistake.
  const user = await ensureAppUser();
  const current = user?.current_plan ?? "free";
  if (current !== "free" && planRank(planId) <= planRank(current)) {
    return NextResponse.json(
      { error: "You already have this plan (or a higher one) — nothing to buy." },
      { status: 400 },
    );
  }

  // ── Mock mode (no Razorpay keys): upgrade instantly so gating is testable.
  if (!(await isPaymentsConfigured())) {
    const { ok } = await upgradeUserPlan(userId, planId);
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
  const client = await razorpay();
  const config = await getRazorpayRuntimeConfig();
  const order = await client.orders.create({
    amount: plan.amount,
    currency: "INR",
    receipt: `tl_${planId}_${Date.now()}`,
    notes: { plan: planId, userId },
  });
  const recorded = await recordPayment({
    userId,
    planId,
    orderId: order.id,
    amount: plan.amount,
    currency: "INR",
    status: "created",
  });
  if (!recorded) {
    // Order exists on Razorpay; verify() can still recover the plan from order
    // notes, but log loudly — the payments audit row is missing.
    console.error(`[payments] failed to record order ${order.id} for ${userId}`);
  }

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: config.keyId,
    planLabel: plan.label,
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
