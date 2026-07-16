"use client";

import posthog from "posthog-js";
import { sanitizeTelemetry } from "./telemetry-privacy";

export type ProductEvent =
  | "resume_upload_started"
  | "resume_report_generated"
  | "resume_report_shared"
  | "resume_fix_applied"
  | "resume_exported"
  | "project_unlocked"
  | "payment_completed";

export function trackProductEvent(event: ProductEvent, properties: Record<string, unknown> = {}): void {
  if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return;
  posthog.capture(event, sanitizeTelemetry(properties) as Record<string, unknown>);
}
