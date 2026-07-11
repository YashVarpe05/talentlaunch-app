import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";
import { sanitizeSentryEvent, sanitizeTelemetry, telemetrySampleRate } from "@/lib/telemetry-privacy";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn: sentryDsn,
  enabled: Boolean(sentryDsn),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate: telemetrySampleRate(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE, 0.02),
  beforeSend: sanitizeSentryEvent,
});

const posthogToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
if (posthogToken) {
  posthog.init(posthogToken, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
    defaults: "2026-05-30",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: process.env.NEXT_PUBLIC_POSTHOG_REPLAY !== "true",
    mask_all_text: true,
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "*",
      blockSelector: "[data-private], [data-resume-editor], [data-payment]",
    },
    sanitize_properties(properties) {
      return sanitizeTelemetry(properties) as typeof properties;
    },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
