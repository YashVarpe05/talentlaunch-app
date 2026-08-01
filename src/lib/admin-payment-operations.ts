import "server-only";

import type { AdminUser } from "./admin";
import { recordAdminAudit, getIntegrationRuntimeConfig } from "./admin-config";
import { getAdminPaymentById } from "./admin-payments";
import { updateAdminUserSubscription, type MutationResult } from "./admin-user-management";
import { upgradeUserPlan } from "./billing";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import { razorpay } from "./razorpay";
import { getTemplateForUser } from "./admin-projects";
import { grantProjectUnlock } from "./project-unlocks";
import { activateCareerGuidanceBooking } from "./career-guidance";

export type NotificationTemplate = {
  key: string;
  name: string;
  eventType: string;
  subject: string;
  body: string;
  channels: string[];
  placeholders: string[];
  isActive: boolean;
};

export type ReminderRule = {
  id: string;
  name: string;
  offsetDays: number;
  templateKey: string;
  channels: string[];
  deliveryTimeUtc: string;
  isActive: boolean;
};

export type NotificationDelivery = {
  id: string;
  userId: string;
  channel: string;
  recipient: string | null;
  status: string;
  result: string | null;
  retryCount: number;
  scheduledFor: string;
  sentAt: string | null;
};

export type SubscriptionTimelineEvent = {
  id: string;
  userId: string;
  type: string;
  fromPlan: string | null;
  toPlan: string | null;
  source: string;
  createdAt: string;
  metadata: Record<string, unknown>;
};

export type PaymentOperationsData = {
  ready: boolean;
  templates: NotificationTemplate[];
  rules: ReminderRule[];
  deliveries: NotificationDelivery[];
  timelines: Record<string, SubscriptionTimelineEvent[]>;
};

const CHANNELS = new Set(["email", "in_app", "push", "sms", "whatsapp"]);
const PROOF_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf"]);
const REMINDER_CATCH_UP_WINDOW_MS = 72 * 60 * 60 * 1_000;

function detectedProofMime(bytes: Uint8Array): string | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((value, index) => bytes[index] === value)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12) {
    const header = Buffer.from(bytes.subarray(0, 12)).toString("ascii");
    if (header.startsWith("RIFF") && header.endsWith("WEBP")) return "image/webp";
  }
  if (bytes.length >= 5 && Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-") {
    const source = Buffer.from(bytes).toString("latin1");
    if (/\/(?:JavaScript|JS|Launch)\b/.test(source)) return null;
    return "application/pdf";
  }
  return null;
}

export async function getPaymentOperationsData(userIds: string[] = []): Promise<PaymentOperationsData> {
  const supabase = getSupabaseAdmin();
  const empty = { ready: false, templates: [], rules: [], deliveries: [], timelines: {} };
  if (!supabase) return empty;
  const timelineQuery = supabase
    .from("subscription_events")
    .select("id, user_id, from_plan_id, to_plan_id, event_type, source, metadata, created_at")
    .order("created_at", { ascending: false })
    .limit(250);
  const paymentTimelineQuery = userIds.length
    ? supabase.from("payments").select("id, user_id, plan_id, provider, amount, currency, status, created_at").in("user_id", userIds).in("status", ["paid", "captured", "completed", "success", "successful"]).order("created_at", { ascending: false }).limit(250)
    : Promise.resolve({ data: [], error: null });
  const [templates, rules, deliveries, timelineResult, paymentTimelineResult] = await Promise.all([
    supabase.from("notification_templates").select("key, name, event_type, subject, body, channels, placeholders, is_active").order("name"),
    supabase.from("subscription_reminder_rules").select("id, name, offset_days, template_key, channels, delivery_time_utc, is_active").order("offset_days", { ascending: false }),
    supabase.from("notification_deliveries").select("id, user_id, channel, recipient, status, delivery_result, retry_count, scheduled_for, sent_at").order("created_at", { ascending: false }).limit(50),
    userIds.length ? timelineQuery.in("user_id", userIds) : timelineQuery,
    paymentTimelineQuery,
  ]);
  const firstError = templates.error ?? rules.error ?? deliveries.error ?? timelineResult.error ?? paymentTimelineResult.error;
  if (firstError) {
    if (!isMissingSchemaError(firstError)) console.error("[payment-operations] read failed:", firstError.message);
    return empty;
  }
  const timelines: Record<string, SubscriptionTimelineEvent[]> = {};
  for (const row of timelineResult.data ?? []) {
    const userId = String(row.user_id);
    (timelines[userId] ??= []).push({
      id: String(row.id),
      userId,
      type: String(row.event_type),
      fromPlan: row.from_plan_id ? String(row.from_plan_id) : null,
      toPlan: row.to_plan_id ? String(row.to_plan_id) : null,
      source: String(row.source ?? "system"),
      createdAt: String(row.created_at),
      metadata: record(row.metadata),
    });
  }
  for (const row of paymentTimelineResult.data ?? []) {
    const userId = String(row.user_id);
    (timelines[userId] ??= []).push({
      id: `payment:${row.id}`,
      userId,
      type: "payment_completed",
      fromPlan: null,
      toPlan: row.plan_id ? String(row.plan_id) : null,
      source: String(row.provider ?? "payment"),
      createdAt: String(row.created_at),
      metadata: { amount: Number(row.amount) || 0, currency: String(row.currency ?? "INR"), status: String(row.status) },
    });
  }
  for (const events of Object.values(timelines)) {
    events.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
  }
  return {
    ready: true,
    templates: (templates.data ?? []).map((row) => ({
      key: String(row.key),
      name: String(row.name),
      eventType: String(row.event_type),
      subject: String(row.subject),
      body: String(row.body),
      channels: strings(row.channels),
      placeholders: strings(row.placeholders),
      isActive: row.is_active !== false,
    })),
    rules: (rules.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      offsetDays: Number(row.offset_days) || 0,
      templateKey: String(row.template_key),
      channels: strings(row.channels),
      deliveryTimeUtc: String(row.delivery_time_utc).slice(0, 5),
      isActive: row.is_active !== false,
    })),
    deliveries: (deliveries.data ?? []).map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      channel: String(row.channel),
      recipient: row.recipient ? String(row.recipient) : null,
      status: String(row.status),
      result: row.delivery_result ? String(row.delivery_result) : null,
      retryCount: Number(row.retry_count) || 0,
      scheduledFor: String(row.scheduled_for),
      sentAt: row.sent_at ? String(row.sent_at) : null,
    })),
    timelines,
  };
}

export async function uploadPaymentProof(
  admin: AdminUser,
  paymentId: string,
  file: File,
  notes: string,
): Promise<MutationResult> {
  if (!validPaymentId(paymentId)) return { ok: false, error: "Payment ID is invalid." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a payment proof image or PDF." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Payment proof must be 5 MB or smaller." };
  if (!PROOF_TYPES.has(file.type)) return { ok: false, error: "Payment proof must be PNG, JPEG, WebP, or PDF." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (detectedProofMime(bytes) !== file.type) return { ok: false, error: "Payment proof contents do not match the selected file type." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const payment = await getAdminPaymentById(paymentId);
  if (!payment) return { ok: false, error: "Payment not found." };
  const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${payment.userId}/${paymentId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from("payment-proofs").upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploadError) return { ok: false, error: "Could not upload payment proof. Apply the latest migration first." };
  const { error } = await supabase.from("payments").update({
    proof_path: path,
    verification_status: "pending",
    verification_notes: clean(notes, 1000) || null,
    updated_at: new Date().toISOString(),
  }).eq("id", paymentId);
  if (error) {
    await supabase.storage.from("payment-proofs").remove([path]);
    return { ok: false, error: "Could not attach payment proof." };
  }
  if (payment.proofPath) await supabase.storage.from("payment-proofs").remove([payment.proofPath]);
  await recordAdminAudit(admin.id, "payment.proof_uploaded", "payment", paymentId, {
    affectedUserId: payment.userId,
    module: "payments",
    reason: clean(notes, 1000),
    previous: { proofPath: payment.proofPath, verificationStatus: payment.verificationStatus },
    next: { proofPath: path, verificationStatus: "pending" },
  });
  return { ok: true, message: "Payment proof uploaded." };
}

export async function updatePaymentOperation(
  admin: AdminUser,
  paymentId: string,
  action: string,
  notes: string,
): Promise<MutationResult> {
  if (!validPaymentId(paymentId)) return { ok: false, error: "Payment ID is invalid." };
  if (!["verify", "reject", "mark_failed", "add_note"].includes(action)) return { ok: false, error: "Payment action is invalid." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const payment = await getAdminPaymentById(paymentId);
  if (!payment) return { ok: false, error: "Payment not found." };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (action === "verify") Object.assign(patch, { verification_status: "verified", verification_notes: clean(notes, 1000) || null, verified_by: admin.id, verified_at: now, status: payment.successful ? payment.status : "paid" });
  if (action === "reject") Object.assign(patch, { verification_status: "rejected", verification_notes: clean(notes, 1000) || "Rejected by administrator", verified_by: admin.id, verified_at: now });
  if (action === "mark_failed") Object.assign(patch, { status: "failed", internal_notes: clean(notes, 2000) || "Marked failed by administrator" });
  if (action === "add_note") patch.internal_notes = clean(notes, 2000);
  const { error } = await supabase.from("payments").update(patch).eq("id", paymentId);
  if (error) return { ok: false, error: "Could not update payment. Apply the latest migration first." };
  if (action === "verify" && payment.itemType === "plan" && payment.planId && !payment.successful) {
    await upgradeUserPlan(payment.userId, payment.planId, {
      billingPeriod: isBillingPeriod(payment.billingCycle) ? payment.billingCycle : "lifetime",
      paymentId,
      source: "admin_verification",
    });
  }
  if (action === "verify" && payment.itemType === "project_unlock" && payment.itemId && !payment.successful) {
    const template = await getTemplateForUser(payment.userId, payment.itemId);
    if (template) {
      await grantProjectUnlock({
        userId: payment.userId,
        template,
        amount: payment.finalAmount,
        currency: payment.currency,
        source: "admin",
        paymentId,
      });
    }
  }
  if (action === "verify" && payment.itemType === "career_call" && payment.itemId && !payment.successful) {
    await activateCareerGuidanceBooking({ userId: payment.userId, bookingId: payment.itemId, paymentId });
  }
  await recordAdminAudit(admin.id, `payment.${action}`, "payment", paymentId, {
    affectedUserId: payment.userId,
    module: "payments",
    reason: clean(notes, 1000),
    previous: { status: payment.status, verificationStatus: payment.verificationStatus, internalNotes: payment.internalNotes },
    next: patch,
    severity: action === "reject" || action === "mark_failed" ? "warning" : "info",
  });
  return { ok: true, message: "Payment updated." };
}

export async function refreshPaymentGateway(admin: AdminUser, paymentId: string): Promise<MutationResult> {
  const payment = await getAdminPaymentById(paymentId);
  if (!payment?.razorpayPaymentId) return { ok: false, error: "This payment has no Razorpay payment ID." };
  try {
    const client = await razorpay();
    const response = await client.payments.fetch(payment.razorpayPaymentId);
    const safeResponse = sanitizeGatewayResponse(response as unknown as Record<string, unknown>);
    const supabase = getSupabaseAdmin();
    if (!supabase) return { ok: false, error: "Supabase is not configured." };
    const { error } = await supabase.from("payments").update({
      gateway_response: safeResponse,
      payment_method: typeof safeResponse.method === "string" ? safeResponse.method : payment.paymentMethod,
      receipt_url: typeof safeResponse.short_url === "string" ? safeResponse.short_url : payment.receiptUrl,
      updated_at: new Date().toISOString(),
    }).eq("id", paymentId);
    if (error) return { ok: false, error: "Could not save the gateway response." };
    await recordAdminAudit(admin.id, "payment.gateway_refreshed", "payment", paymentId, {
      affectedUserId: payment.userId,
      module: "payments",
      method: "api",
      next: { gatewayStatus: safeResponse.status, method: safeResponse.method },
    });
    return { ok: true, message: "Gateway response refreshed." };
  } catch (error) {
    await recordAdminAudit(admin.id, "payment.gateway_refresh_failed", "payment", paymentId, {
      affectedUserId: payment.userId,
      module: "payments",
      method: "api",
      success: false,
      severity: "warning",
      reason: error instanceof Error ? error.message : "Gateway request failed.",
    });
    return { ok: false, error: "Could not fetch the Razorpay payment." };
  }
}

export async function updateSubscriptionFromPayment(
  admin: AdminUser,
  paymentId: string,
  input: Record<string, string>,
): Promise<MutationResult> {
  const payment = await getAdminPaymentById(paymentId);
  if (!payment) return { ok: false, error: "Payment not found." };
  return updateAdminUserSubscription(admin, payment.userId, input);
}

export async function saveNotificationTemplate(
  admin: AdminUser,
  input: Record<string, string>,
): Promise<MutationResult> {
  const key = clean(input.key, 60).toLowerCase();
  if (!/^[a-z][a-z0-9_]{1,59}$/.test(key)) return { ok: false, error: "Template key is invalid." };
  const name = clean(input.name, 100);
  const subject = clean(input.subject, 300);
  const body = clean(input.body, 5000);
  if (!name || !subject || !body) return { ok: false, error: "Name, subject, and body are required." };
  const channels = parseChannels(input.channels);
  if (!channels.length) return { ok: false, error: "Choose at least one notification channel." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: previous } = await supabase.from("notification_templates").select("*").eq("key", key).maybeSingle();
  const next = {
    key,
    name,
    event_type: clean(input.eventType, 80) || key,
    subject,
    body,
    channels,
    placeholders: templatePlaceholders(`${subject} ${body}`),
    is_active: input.isActive === "true",
    updated_by: admin.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("notification_templates").upsert(next, { onConflict: "key" });
  if (error) return { ok: false, error: "Could not save notification template." };
  await recordAdminAudit(admin.id, "notification_template.updated", "notifications", key, {
    module: "notifications",
    reason: clean(input.reason, 500),
    previous,
    next,
  });
  return { ok: true, message: "Notification template saved." };
}

export async function saveReminderRule(admin: AdminUser, input: Record<string, string>): Promise<MutationResult> {
  const id = clean(input.id, 80);
  const name = clean(input.name, 120);
  const offsetDays = Number(input.offsetDays);
  const deliveryTime = clean(input.deliveryTimeUtc, 5);
  const channels = parseChannels(input.channels);
  if (!name || !Number.isInteger(offsetDays) || offsetDays < -365 || offsetDays > 365) return { ok: false, error: "Reminder name or day offset is invalid." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(deliveryTime)) return { ok: false, error: "Delivery time must be HH:MM UTC." };
  if (!channels.length) return { ok: false, error: "Choose at least one notification channel." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const next = {
    ...(id ? { id } : {}),
    name,
    offset_days: offsetDays,
    template_key: clean(input.templateKey, 60),
    channels,
    delivery_time_utc: deliveryTime,
    is_active: input.isActive === "true",
    updated_by: admin.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("subscription_reminder_rules").upsert(next, { onConflict: id ? "id" : "name" });
  if (error) return { ok: false, error: "Could not save reminder rule." };
  await recordAdminAudit(admin.id, "reminder_rule.updated", "notifications", id || name, {
    module: "notifications",
    reason: clean(input.reason, 500),
    next,
  });
  return { ok: true, message: "Reminder rule saved." };
}

export async function runDueReminders(source: "manual" | "scheduled_job" = "scheduled_job"): Promise<{ queued: number; delivered: number; skipped: number; failed: number }> {
  const supabase = getSupabaseAdmin();
  const totals = { queued: 0, delivered: 0, skipped: 0, failed: 0 };
  if (!supabase) return totals;
  const [{ data: rules }, { data: templates }, { data: users }] = await Promise.all([
    supabase.from("subscription_reminder_rules").select("*").eq("is_active", true),
    supabase.from("notification_templates").select("*").eq("is_active", true),
    supabase.from("app_users").select("id, email, name, current_plan, plan_expires_at, subscription_metadata").not("plan_expires_at", "is", null),
  ]);
  const templateMap = new Map((templates ?? []).map((row) => [String(row.key), row]));
  const now = Date.now();
  const emailConfig = await getIntegrationRuntimeConfig("email");
  for (const user of users ?? []) {
    const expiry = Date.parse(String(user.plan_expires_at));
    if (Number.isNaN(expiry)) continue;
    for (const rule of rules ?? []) {
      const template = templateMap.get(String(rule.template_key));
      if (!template) continue;
      const scheduledFor = scheduledReminderFor(
        expiry,
        Number(rule.offset_days),
        String(rule.delivery_time_utc),
      );
      if (!scheduledFor) continue;
      if (!isScheduledReminderDue(scheduledFor, now)) continue;
      const variables = {
        user_name: String(user.name ?? "there"),
        plan_name: String(user.current_plan ?? "your plan").replaceAll("_", " "),
        expiry_date: new Date(expiry).toLocaleDateString("en-IN", { timeZone: "UTC" }),
        amount: nextBillingAmount(user.subscription_metadata),
        invoice_number: "",
      };
      for (const channel of strings(rule.channels).filter((entry) => CHANNELS.has(entry))) {
        const delivery = {
          user_id: user.id,
          rule_id: rule.id,
          template_key: template.key,
          channel,
          recipient: channel === "email" ? user.email : String(user.id),
          scheduled_for: scheduledFor,
          status: "queued",
          payload: { subject: renderTemplate(String(template.subject), variables), body: renderTemplate(String(template.body), variables) },
          updated_at: new Date().toISOString(),
        };
        const { data: inserted, error } = await supabase.from("notification_deliveries").insert(delivery).select("id").maybeSingle();
        if (error?.code === "23505") continue;
        if (error || !inserted) {
          totals.failed += 1;
          continue;
        }
        totals.queued += 1;
        const outcome = await deliverNotification(channel, String(user.id), user.email ? String(user.email) : null, delivery.payload, emailConfig);
        await supabase.from("notification_deliveries").update({
          status: outcome.status,
          delivery_result: outcome.result,
          provider_message_id: outcome.providerMessageId,
          sent_at: outcome.status === "delivered" ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        }).eq("id", inserted.id);
        totals[outcome.status === "delivered" ? "delivered" : outcome.status === "skipped" ? "skipped" : "failed"] += 1;
      }
    }
  }
  await recordAdminAudit(null, "reminder.run", "notifications", null, {
    module: "notifications",
    method: source,
    next: totals,
    success: totals.failed === 0,
    severity: totals.failed ? "warning" : "info",
  });
  return totals;
}

export function scheduledReminderFor(
  expiry: number,
  offsetDays: number,
  deliveryTimeUtc: string,
): string | null {
  const time = deliveryTimeUtc.slice(0, 5);
  if (
    !Number.isFinite(expiry)
    || !Number.isInteger(offsetDays)
    || offsetDays < -365
    || offsetDays > 365
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  ) {
    return null;
  }
  return scheduledUtc(utcDay(expiry) - offsetDays * 86_400_000, time);
}

export function isScheduledReminderDue(scheduledFor: string, now = Date.now()): boolean {
  const scheduledAt = Date.parse(scheduledFor);
  return Number.isFinite(scheduledAt)
    && scheduledAt <= now
    && now - scheduledAt <= REMINDER_CATCH_UP_WINDOW_MS;
}

async function deliverNotification(
  channel: string,
  userId: string,
  email: string | null,
  payload: { subject: string; body: string },
  emailConfig: Record<string, string>,
): Promise<{ status: "delivered" | "failed" | "skipped"; result: string; providerMessageId: string | null }> {
  const supabase = getSupabaseAdmin();
  if (channel === "in_app" && supabase) {
    const { error } = await supabase.from("user_notifications").insert({ user_id: userId, title: payload.subject, body: payload.body });
    return error
      ? { status: "failed", result: error.message, providerMessageId: null }
      : { status: "delivered", result: "In-app notification created.", providerMessageId: null };
  }
  if (channel === "email") {
    if (!email || emailConfig.provider.toLowerCase() !== "resend" || !emailConfig.api_key || !emailConfig.from_email) {
      return { status: "skipped", result: "Resend email provider is not configured.", providerMessageId: null };
    }
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${emailConfig.api_key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: emailConfig.from_email, to: [email], subject: payload.subject, text: payload.body }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      const data = await response.json().catch(() => ({})) as { id?: string; message?: string };
      return response.ok
        ? { status: "delivered", result: "Email accepted by Resend.", providerMessageId: data.id ?? null }
        : { status: "failed", result: data.message ?? `Email provider returned ${response.status}.`, providerMessageId: null };
    } catch (error) {
      return { status: "failed", result: error instanceof Error ? error.message : "Email request failed.", providerMessageId: null };
    }
  }
  return { status: "skipped", result: `${channel} provider is not configured.`, providerMessageId: null };
}

function sanitizeGatewayResponse(value: Record<string, unknown>): Record<string, unknown> {
  const allowed = ["id", "entity", "amount", "currency", "status", "method", "order_id", "invoice_id", "international", "captured", "description", "refund_status", "amount_refunded", "bank", "wallet", "vpa", "fee", "tax", "error_code", "error_description", "created_at", "short_url"];
  return Object.fromEntries(allowed.filter((key) => value[key] !== undefined).map((key) => [key, value[key]]));
}

function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/{{\s*([a-z0-9_]+)\s*}}/gi, (_, key: string) => values[key] ?? "");
}

function templatePlaceholders(value: string): string[] {
  return [...new Set([...value.matchAll(/{{\s*([a-z0-9_]+)\s*}}/gi)].map((match) => match[1]))];
}

function parseChannels(value: string): string[] {
  return [...new Set(value.split(",").map((entry) => entry.trim()).filter((entry) => CHANNELS.has(entry)))];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function clean(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

function validPaymentId(value: string): boolean {
  return /^[a-f0-9-]{20,50}$/i.test(value);
}

function isBillingPeriod(value: string): value is "monthly" | "quarterly" | "yearly" | "lifetime" | "trial" {
  return ["monthly", "quarterly", "yearly", "lifetime", "trial"].includes(value);
}

function utcDay(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function scheduledUtc(day: number, time: string): string {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  return new Date(day + (hours || 0) * 3_600_000 + (minutes || 0) * 60_000).toISOString();
}

function nextBillingAmount(metadata: unknown): string {
  const amount = Number(record(metadata).nextBillingAmount ?? 0);
  return amount > 0 ? `Rs ${Math.round(amount / 100).toLocaleString("en-IN")}` : "your configured plan price";
}
