"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { recordAdminAudit } from "@/lib/admin-config";
import { markPaymentRefunded } from "@/lib/billing";
import { getAdminPaymentById } from "@/lib/admin-payments";
import { createRazorpayRefund } from "@/lib/razorpay";
import {
  refreshPaymentGateway,
  runDueReminders,
  saveNotificationTemplate,
  saveReminderRule,
  updatePaymentOperation,
  updateSubscriptionFromPayment,
  uploadPaymentProof,
} from "@/lib/admin-payment-operations";

const PAYMENTS_PATH = "/dashboard/admin/payments";

export async function refundPaymentAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  const paymentRowId = String(formData.get("paymentRowId") ?? "");
  const razorpayPaymentId = String(formData.get("razorpayPaymentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!paymentRowId || !razorpayPaymentId) redirect(`${PAYMENTS_PATH}?error=Missing+payment+id`);
  if (!reason) redirect(`${PAYMENTS_PATH}?error=Refund+reason+is+required`);
  const payment = await getAdminPaymentById(paymentRowId);
  if (!payment || payment.razorpayPaymentId !== razorpayPaymentId) {
    redirect(`${PAYMENTS_PATH}?error=Payment+identity+mismatch`);
  }

  try {
    const refund = await createRazorpayRefund(razorpayPaymentId);
    const ok = await markPaymentRefunded({ paymentRowId, refundId: refund.id, adminUserId: admin.id, reason });
    if (!ok) {
      await recordAdminAudit(admin.id, "payment.refund_failed", "payment", paymentRowId, {
        razorpayPaymentId,
        reason: "Refund created but local row was not updated.",
      });
    }
    revalidatePath(PAYMENTS_PATH);
    redirect(`${PAYMENTS_PATH}?${ok ? "updated=Refund+created" : "error=Refund+created+but+local+row+was+not+updated"}`);
  } catch (error) {
    await recordAdminAudit(admin.id, "payment.refund_failed", "payment", paymentRowId, {
      razorpayPaymentId,
      reason: error instanceof Error ? error.message : "Could not create refund.",
    });
    redirect(`${PAYMENTS_PATH}?error=Could+not+create+refund`);
  }
}

export async function paymentOperationAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  finish(await updatePaymentOperation(
    admin,
    String(formData.get("paymentRowId") ?? ""),
    String(formData.get("paymentAction") ?? ""),
    String(formData.get("notes") ?? ""),
  ));
}

export async function uploadPaymentProofAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  const file = formData.get("proof");
  finish(await uploadPaymentProof(
    admin,
    String(formData.get("paymentRowId") ?? ""),
    file instanceof File ? file : new File([], ""),
    String(formData.get("notes") ?? ""),
  ));
}

export async function refreshPaymentGatewayAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  finish(await refreshPaymentGateway(admin, String(formData.get("paymentRowId") ?? "")));
}

export async function updatePaymentSubscriptionAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  finish(await updateSubscriptionFromPayment(
    admin,
    String(formData.get("paymentRowId") ?? ""),
    stringFields(formData),
  ));
}

export async function saveNotificationTemplateAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  finish(await saveNotificationTemplate(admin, stringFields(formData)));
}

export async function saveReminderRuleAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  finish(await saveReminderRule(admin, stringFields(formData)));
}

export async function runRemindersAction() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  const result = await runDueReminders("manual");
  revalidatePath(PAYMENTS_PATH);
  redirect(`${PAYMENTS_PATH}?updated=${encodeURIComponent(`Reminder run completed: ${result.delivered} delivered, ${result.skipped} skipped, ${result.failed} failed.`)}`);
}

function stringFields(formData: FormData): Record<string, string> {
  return Object.fromEntries([...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function finish(result: { ok: boolean; message?: string; error?: string }): never {
  revalidatePath(PAYMENTS_PATH);
  revalidatePath("/dashboard/admin/users");
  const key = result.ok ? "updated" : "error";
  redirect(`${PAYMENTS_PATH}?${key}=${encodeURIComponent(result.ok ? result.message ?? "Payment operations updated." : result.error ?? "Operation failed.")}`);
}
