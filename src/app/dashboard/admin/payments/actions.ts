"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/admin";
import { recordAdminAudit } from "@/lib/admin-config";
import { markPaymentRefunded } from "@/lib/billing";
import { createRazorpayRefund } from "@/lib/razorpay";

const PAYMENTS_PATH = "/dashboard/admin/payments";

export async function refundPaymentAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PAYMENTS_PATH}?error=Admin+access+required`);
  const paymentRowId = String(formData.get("paymentRowId") ?? "");
  const razorpayPaymentId = String(formData.get("razorpayPaymentId") ?? "");
  if (!paymentRowId || !razorpayPaymentId) redirect(`${PAYMENTS_PATH}?error=Missing+payment+id`);

  try {
    const refund = await createRazorpayRefund(razorpayPaymentId);
    const ok = await markPaymentRefunded({ paymentRowId, refundId: refund.id, adminUserId: admin.id });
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
