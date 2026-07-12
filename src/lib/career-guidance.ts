import "server-only";

import { getIntegrationRuntimeConfig } from "./admin-config";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

export const CAREER_GUIDANCE_FOCUS_AREAS = ["resume", "linkedin", "github", "career_path", "learning_roadmap"] as const;
export type CareerGuidanceFocus = typeof CAREER_GUIDANCE_FOCUS_AREAS[number];
export type CareerGuidanceStatus = "payment_pending" | "ready_to_schedule" | "scheduled" | "completed" | "cancelled" | "refunded";

export type CareerGuidanceIntake = {
  targetRole: string;
  experienceLevel: "student" | "fresher" | "early_career" | "experienced";
  focusAreas: CareerGuidanceFocus[];
  currentChallenge: string;
  timezone: string;
};

export type CareerGuidanceBooking = {
  id: string;
  userId: string;
  paymentId: string | null;
  reportId: string | null;
  status: CareerGuidanceStatus;
  intake: CareerGuidanceIntake;
  providerBookingId: string | null;
  providerBookingUrl: string | null;
  scheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminCareerGuidanceBooking = CareerGuidanceBooking & {
  userName: string | null;
  userEmail: string | null;
  mentorUserId: string | null;
};

export function parseCareerGuidanceIntake(value: unknown): { ok: true; value: CareerGuidanceIntake } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Complete the guidance form first." };
  const input = value as Record<string, unknown>;
  const targetRole = cleanText(input.targetRole, 120);
  const currentChallenge = cleanText(input.currentChallenge, 1_000);
  const timezone = cleanText(input.timezone, 80);
  const experienceLevel = String(input.experienceLevel ?? "");
  const focusAreas = Array.isArray(input.focusAreas)
    ? [...new Set(input.focusAreas.map(String).filter((area): area is CareerGuidanceFocus => CAREER_GUIDANCE_FOCUS_AREAS.includes(area as CareerGuidanceFocus)))]
    : [];
  if (targetRole.length < 2) return { ok: false, error: "Enter the role or career direction you want to discuss." };
  if (!["student", "fresher", "early_career", "experienced"].includes(experienceLevel)) return { ok: false, error: "Choose your experience level." };
  if (focusAreas.length === 0) return { ok: false, error: "Choose at least one guidance topic." };
  if (currentChallenge.length < 10) return { ok: false, error: "Describe your current challenge in at least 10 characters." };
  if (!/^[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)*$/.test(timezone)) return { ok: false, error: "Select a valid time zone." };
  return { ok: true, value: { targetRole, experienceLevel: experienceLevel as CareerGuidanceIntake["experienceLevel"], focusAreas, currentChallenge, timezone } };
}

export async function createCareerGuidanceBooking(input: {
  userId: string;
  intake: CareerGuidanceIntake;
  reportId?: string | null;
}): Promise<{ ok: true; booking: CareerGuidanceBooking } | { ok: false; error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Guidance booking is temporarily unavailable." };
  const { data, error } = await supabase.from("career_guidance_bookings").insert({
    user_id: input.userId,
    report_id: input.reportId ?? null,
    intake: input.intake,
  }).select("id, user_id, payment_id, report_id, status, intake, provider_booking_id, provider_booking_url, scheduled_at, created_at, updated_at").single();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[career-guidance] create failed:", error.message);
    return { ok: false, error: isMissingSchemaError(error) ? "Apply the Career Launch guidance migration before accepting bookings." : "Could not create the booking." };
  }
  return { ok: true, booking: normalizeBooking(data) };
}

export async function getLatestCareerGuidanceBooking(userId: string): Promise<CareerGuidanceBooking | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("career_guidance_bookings")
    .select("id, user_id, payment_id, report_id, status, intake, provider_booking_id, provider_booking_url, scheduled_at, created_at, updated_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[career-guidance] read failed:", error.message);
    return null;
  }
  return data ? normalizeBooking(data) : null;
}

export async function activateCareerGuidanceBooking(input: { userId: string; bookingId: string; paymentId: string }): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { data, error } = await supabase.from("career_guidance_bookings").update({
    payment_id: input.paymentId,
    status: "ready_to_schedule",
    updated_at: new Date().toISOString(),
  }).eq("id", input.bookingId).eq("user_id", input.userId).in("status", ["payment_pending", "ready_to_schedule"]).select("id").maybeSingle();
  if (error && !isMissingSchemaError(error)) console.error("[career-guidance] activation failed:", error.message);
  return Boolean(data?.id);
}

export async function refundCareerGuidanceBooking(paymentId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("career_guidance_bookings").update({ status: "refunded", updated_at: new Date().toISOString() }).eq("payment_id", paymentId).neq("status", "completed");
  if (error && !isMissingSchemaError(error)) console.error("[career-guidance] refund sync failed:", error.message);
}

export async function getCareerGuidanceBookingUrl(bookingId: string): Promise<string | null> {
  const config = await getIntegrationRuntimeConfig("calcom");
  if (!config.booking_url) return null;
  try {
    const url = new URL(config.booking_url);
    url.searchParams.set("utm_source", "talentlaunch");
    url.searchParams.set("utm_content", bookingId);
    return url.toString();
  } catch {
    return null;
  }
}

export async function syncCareerGuidanceProviderBooking(input: {
  bookingId?: string | null;
  attendeeEmail?: string | null;
  providerBookingId: string;
  providerBookingUrl?: string | null;
  status: "scheduled" | "cancelled" | "completed";
  scheduledAt?: string | null;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  let bookingId = input.bookingId ?? null;
  if (!bookingId && input.attendeeEmail) {
    const user = await supabase.from("app_users").select("id").eq("email", input.attendeeEmail.toLowerCase()).maybeSingle();
    if (user.data?.id) {
      const booking = await supabase.from("career_guidance_bookings").select("id")
        .eq("user_id", user.data.id).in("status", ["ready_to_schedule", "scheduled"])
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      bookingId = booking.data?.id ? String(booking.data.id) : null;
    }
  }
  if (!bookingId) return false;
  const update: Record<string, unknown> = {
    provider_booking_id: input.providerBookingId,
    provider_booking_url: input.providerBookingUrl ?? null,
    status: input.status,
    scheduled_at: input.scheduledAt ?? null,
    updated_at: new Date().toISOString(),
  };
  if (input.status === "completed") update.completed_at = new Date().toISOString();
  const { data, error } = await supabase.from("career_guidance_bookings").update(update)
    .eq("id", bookingId).neq("status", "refunded").select("id").maybeSingle();
  if (error && !isMissingSchemaError(error)) console.error("[career-guidance] provider sync failed:", error.message);
  return Boolean(data?.id);
}

export async function listAdminCareerGuidanceBookings(limit = 100): Promise<AdminCareerGuidanceBooking[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase.from("career_guidance_bookings")
    .select("id, user_id, payment_id, report_id, mentor_user_id, status, intake, provider_booking_id, provider_booking_url, scheduled_at, created_at, updated_at")
    .order("created_at", { ascending: false }).limit(Math.max(1, Math.min(limit, 200)));
  if (error) {
    if (!isMissingSchemaError(error)) console.error("[career-guidance] admin list failed:", error.message);
    return [];
  }
  const rows = (data ?? []) as Record<string, unknown>[];
  const userIds = [...new Set(rows.flatMap((row) => [String(row.user_id), row.mentor_user_id ? String(row.mentor_user_id) : ""]).filter(Boolean))];
  const users = userIds.length ? await supabase.from("app_users").select("id, name, email").in("id", userIds) : { data: [] };
  const userMap = new Map((users.data ?? []).map((user) => [String(user.id), { name: user.name ? String(user.name) : null, email: user.email ? String(user.email) : null }]));
  return rows.map((row) => {
    const booking = normalizeBooking(row);
    const user = userMap.get(booking.userId);
    return { ...booking, userName: user?.name ?? null, userEmail: user?.email ?? null, mentorUserId: row.mentor_user_id ? String(row.mentor_user_id) : null };
  });
}

export async function updateCareerGuidanceBooking(input: {
  bookingId: string;
  status: CareerGuidanceStatus;
  mentorUserId?: string | null;
  scheduledAt?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(input.bookingId)) return { ok: false, error: "Invalid booking ID." };
  if (!["ready_to_schedule", "scheduled", "completed", "cancelled"].includes(input.status)) return { ok: false, error: "Unsupported booking status." };
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) return { ok: false, error: "Invalid scheduled date." };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  if (input.mentorUserId) {
    const mentor = await supabase.from("app_users").select("id, is_admin").eq("id", input.mentorUserId).maybeSingle();
    if (!mentor.data?.id || mentor.data.is_admin !== true) return { ok: false, error: "Mentor must be an existing admin user." };
  }
  const update: Record<string, unknown> = {
    status: input.status,
    mentor_user_id: input.mentorUserId || null,
    scheduled_at: scheduledAt?.toISOString() ?? null,
    updated_at: new Date().toISOString(),
  };
  if (input.status === "completed") update.completed_at = new Date().toISOString();
  const { data, error } = await supabase.from("career_guidance_bookings").update(update).eq("id", input.bookingId).neq("status", "refunded").select("id").maybeSingle();
  if (error) return { ok: false, error: "Could not update the booking." };
  return data?.id ? { ok: true } : { ok: false, error: "Booking not found or already refunded." };
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function normalizeBooking(row: Record<string, unknown>): CareerGuidanceBooking {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    paymentId: row.payment_id ? String(row.payment_id) : null,
    reportId: row.report_id ? String(row.report_id) : null,
    status: String(row.status ?? "payment_pending") as CareerGuidanceStatus,
    intake: row.intake as CareerGuidanceIntake,
    providerBookingId: row.provider_booking_id ? String(row.provider_booking_id) : null,
    providerBookingUrl: row.provider_booking_url ? String(row.provider_booking_url) : null,
    scheduledAt: row.scheduled_at ? String(row.scheduled_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
