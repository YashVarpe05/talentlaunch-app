import * as Sentry from "@sentry/nextjs";
import {
  sanitizeSentryEvent,
  sanitizeSentrySpan,
  sanitizeSentryTransaction,
  telemetrySampleRate,
} from "@/lib/telemetry-privacy";

Sentry.init({
  dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate: telemetrySampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE, 0.05),
  beforeSend: sanitizeSentryEvent,
  beforeSendSpan: sanitizeSentrySpan,
  beforeSendTransaction: sanitizeSentryTransaction,
});
