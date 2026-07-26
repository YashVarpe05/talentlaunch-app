import * as Sentry from "@sentry/nextjs";
import { markRouteTransition } from "@/lib/client-performance";
import {
  sanitizeSentryEvent,
  sanitizeSentrySpan,
  sanitizeSentryTransaction,
  telemetrySampleRate,
} from "@/lib/telemetry-privacy";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn: sentryDsn,
  enabled: Boolean(sentryDsn),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate: telemetrySampleRate(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE, 0.02),
  beforeSend: sanitizeSentryEvent,
  beforeSendSpan: sanitizeSentrySpan,
  beforeSendTransaction: sanitizeSentryTransaction,
});

export function onRouterTransitionStart(url: string, navigationType: string) {
  markRouteTransition(url, navigationType);
  Sentry.captureRouterTransitionStart(url, navigationType);
}
