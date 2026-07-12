"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentAdmin } from "@/lib/admin";
import { recordAdminAudit } from "@/lib/admin-config";
import { updateCareerGuidanceBooking, type CareerGuidanceStatus } from "@/lib/career-guidance";

const PATH = "/dashboard/admin/guidance";

export async function updateGuidanceBookingAction(formData: FormData) {
  const admin = await getCurrentAdmin();
  if (!admin) redirect(`${PATH}?error=Admin+access+required`);
  const bookingId = String(formData.get("bookingId") ?? "").trim();
  const status = String(formData.get("status") ?? "") as CareerGuidanceStatus;
  const mentorUserId = String(formData.get("mentorUserId") ?? "").trim() || null;
  const scheduledAt = String(formData.get("scheduledAt") ?? "").trim() || null;
  const result = await updateCareerGuidanceBooking({ bookingId, status, mentorUserId, scheduledAt });
  await recordAdminAudit(admin.id, result.ok ? "career_guidance.updated" : "career_guidance.update_failed", "career_guidance_booking", bookingId || null, {
    status,
    mentorUserId,
    scheduledAt,
    success: result.ok,
    reason: result.ok ? null : result.error,
  });
  revalidatePath(PATH);
  redirect(`${PATH}?${result.ok ? "updated=Booking+updated" : `error=${encodeURIComponent(result.error)}`}`);
}
