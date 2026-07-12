import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { getIntegrationRuntimeConfig } from "@/lib/admin-config";
import { withApiContract } from "@/lib/api-contract";
import { syncCareerGuidanceProviderBooking } from "@/lib/career-guidance";

export const runtime = "nodejs";

const MAX_BYTES = 128 * 1024;

async function POSTHandler(req: Request) {
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  const config = await getIntegrationRuntimeConfig("calcom");
  if (!config.webhook_secret) return NextResponse.json({ error: "Scheduling webhook is not configured." }, { status: 503 });
  const received = req.headers.get("x-cal-signature-256")?.trim().toLowerCase() ?? "";
  const expected = createHmac("sha256", config.webhook_secret).update(raw).digest("hex");
  if (!safeEqual(received, expected)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const trigger = String(event.triggerEvent ?? "").toUpperCase();
  if (!["BOOKING_CREATED", "BOOKING_RESCHEDULED", "BOOKING_CANCELLED", "MEETING_ENDED"].includes(trigger)) {
    return NextResponse.json({ received: true, ignored: true });
  }
  const payload = objectValue(event.payload) ?? event;
  const providerBookingId = firstText(payload, ["uid", "id", "bookingId"]);
  if (!providerBookingId) return NextResponse.json({ error: "Booking identifier is missing." }, { status: 400 });
  const bookingId = deepNamedText(payload, ["talentLaunchBookingId", "bookingId", "utm_content"]);
  const attendeeEmail = firstAttendeeEmail(payload);
  const scheduledAt = firstText(payload, ["startTime", "start"]);
  const providerBookingUrl = firstText(payload, ["rescheduleUrl", "bookingUrl"]);
  const status = trigger === "BOOKING_CANCELLED" ? "cancelled" : trigger === "MEETING_ENDED" ? "completed" : "scheduled";
  const updated = await syncCareerGuidanceProviderBooking({ bookingId, attendeeEmail, providerBookingId, providerBookingUrl, scheduledAt, status });
  return NextResponse.json({ received: true, updated });
}

function safeEqual(left: string, right: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(left) || left.length !== right.length) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function firstText(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) if (typeof record[key] === "string" && String(record[key]).trim()) return String(record[key]).trim().slice(0, 500);
  return null;
}

function deepNamedText(value: unknown, keys: string[], depth = 0): string | null {
  if (depth > 8) return null;
  if (Array.isArray(value)) for (const item of value) { const found = deepNamedText(item, keys, depth + 1); if (found) return found; }
  const record = objectValue(value);
  if (!record) return null;
  const direct = firstText(record, keys);
  if (direct) return direct;
  for (const child of Object.values(record)) { const found = deepNamedText(child, keys, depth + 1); if (found) return found; }
  return null;
}

function firstAttendeeEmail(payload: Record<string, unknown>): string | null {
  const attendees = Array.isArray(payload.attendees) ? payload.attendees : [];
  for (const attendee of attendees) {
    const email = objectValue(attendee)?.email;
    if (typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return email.trim().toLowerCase();
  }
  return null;
}

export const POST = withApiContract(POSTHandler, { csrfProtection: false });
