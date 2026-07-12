import { apiProblem, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { activatePaidPlan, getPaymentByOrderId, markPaymentPaid, recordPayment } from "@/lib/billing";
import { getTemplateForUser } from "@/lib/admin-projects";
import { grantProjectUnlock } from "@/lib/project-unlocks";
import { recordAdminAudit } from "@/lib/admin-config";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase-errors";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";
import { activateCareerGuidanceBooking } from "@/lib/career-guidance";

export const runtime = "nodejs";

const MAX_WEBHOOK_BYTES = 256 * 1024;

type RazorpayWebhookEntity = {
  id?: string;
  order_id?: string;
  amount?: number | string;
  currency?: string;
  notes?: Record<string, string>;
};

type WebhookClaim = "claimed" | "duplicate" | "in_progress" | "untracked";

async function claimWebhookEvent(eventId: string, eventType: string, raw: string): Promise<WebhookClaim> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    if (process.env.NODE_ENV === "production" && !isLocalPlaywrightRuntime()) throw new Error("Webhook replay storage is unavailable.");
    return "untracked";
  }
  const { error } = await supabase.from("payment_webhook_events").insert({
    event_id: eventId,
    event_type: eventType.slice(0, 120),
    payload_sha256: createHash("sha256").update(raw).digest("hex"),
    status: "processing",
  });
  if (!error) return "claimed";
  if (error.code === "23505") {
    const existing = await supabase
      .from("payment_webhook_events")
      .select("status, created_at")
      .eq("event_id", eventId)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data?.status === "processed") return "duplicate";
    const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
    if (existing.data?.created_at && String(existing.data.created_at) < staleBefore) {
      const reclaimed = await supabase
        .from("payment_webhook_events")
        .update({ created_at: new Date().toISOString() })
        .eq("event_id", eventId)
        .eq("status", "processing")
        .lt("created_at", staleBefore)
        .select("event_id")
        .maybeSingle();
      if (reclaimed.error) throw reclaimed.error;
      if (reclaimed.data) return "claimed";
    }
    return "in_progress";
  }
  if (isMissingSchemaError(error)) {
    if (process.env.NODE_ENV === "production" && !isLocalPlaywrightRuntime()) throw error;
    return "untracked";
  }
  throw error;
}

async function finishWebhookEvent(eventId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("payment_webhook_events")
    .update({ status: "processed", processed_at: new Date().toISOString() })
    .eq("event_id", eventId);
  if (error) throw error;
}

async function releaseWebhookEvent(eventId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase.from("payment_webhook_events").delete().eq("event_id", eventId).eq("status", "processing");
}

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
async function POSTHandler(req: Request) {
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
    return apiProblem(req, 401, "INVALID_WEBHOOK_SIGNATURE", "The webhook signature is invalid.");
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
    if (!event || typeof event !== "object") throw new Error("object required");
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

  const eventId = req.headers.get("x-razorpay-event-id")?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{8,200}$/.test(eventId)) {
    return apiProblem(req, 400, "INVALID_WEBHOOK_EVENT_ID", "The webhook event ID is missing or invalid.");
  }
  const claim = await claimWebhookEvent(eventId, event.event ?? "unknown", raw);
  if (claim === "duplicate") return NextResponse.json({ received: true, duplicate: true });
  if (claim === "in_progress") {
    return apiProblem(req, 503, "WEBHOOK_EVENT_IN_PROGRESS", "This webhook event is still being processed.", true, undefined, { "Retry-After": "30" });
  }

  try {
  let processedOrderId: string | null = null;
  let processedPaymentId: string | null = null;
  let affectedUserId: string | null = null;
  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    const order = event.payload?.order?.entity;
    const orderId = payment?.order_id ?? order?.id;
    const paymentId = payment?.id ?? "";
    const paymentNotes = payment?.notes ?? {};
    const notes = Object.keys(paymentNotes).length > 0 ? paymentNotes : order?.notes ?? {};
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
        if (claim === "claimed") await finishWebhookEvent(eventId);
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
      if (!rec && notes.userId && notes.itemType === "career_call" && notes.bookingId) {
        await recordPayment({
          userId: notes.userId,
          itemType: "career_call",
          itemId: notes.bookingId,
          orderId,
          paymentId,
          amount: money.amount,
          currency: money.currency,
          status: "paid",
          metadata: { recoveredFrom: "webhook", title: "Career Launch 1:1" },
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
      const itemType = rec?.itemType ?? (notes.itemType === "project_unlock" || notes.itemType === "career_call" ? notes.itemType : "plan");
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
      if (itemType === "career_call" && userId) {
        const bookingId = rec?.itemId ?? notes.bookingId;
        if (bookingId && rec) await activateCareerGuidanceBooking({ userId, bookingId, paymentId: rec.id });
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

  if (claim === "claimed") await finishWebhookEvent(eventId);
  return NextResponse.json({ received: true });
  } catch (error) {
    if (claim === "claimed") await releaseWebhookEvent(eventId);
    throw error;
  }
}

export const POST = withApiContract(POSTHandler, { csrfProtection: false });
