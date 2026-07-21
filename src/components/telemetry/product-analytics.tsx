"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import {
  createWebVitalProperties,
  measureRouteTransition,
  ROUTE_PERFORMANCE_EVENT,
  type RoutePerformanceProperties,
} from "@/lib/client-performance";
import { sanitizeAnalyticsPath, sanitizeTelemetry } from "@/lib/telemetry-privacy";

type PostHogClient = (typeof import("posthog-js"))["default"];

let clientPromise: Promise<PostHogClient | null> | null = null;

function loadPostHog(): Promise<PostHogClient | null> {
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  if (!token) return Promise.resolve(null);
  if (clientPromise) return clientPromise;

  clientPromise = import("posthog-js")
    .then(({ default: posthog }) => {
      posthog.init(token, {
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
      return posthog;
    })
    .catch(() => {
      clientPromise = null;
      return null;
    });

  return clientPromise;
}

function capturePerformance(event: "performance_route_transition" | "performance_web_vital", properties: Record<string, unknown>): void {
  if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return;
  void loadPostHog().then((posthog) => {
    posthog?.capture(event, sanitizeTelemetry(properties) as Record<string, unknown>);
  });
}

type ReportWebVitalsCallback = Parameters<typeof useReportWebVitals>[0];

const reportWebVital: ReportWebVitalsCallback = (metric) => {
  if (typeof window === "undefined") return;
  const properties = createWebVitalProperties(metric, window.location.pathname, window.innerWidth);
  if (properties) capturePerformance("performance_web_vital", properties);
};

export function ProductAnalytics() {
  useReportWebVitals(reportWebVital);
  const { isLoaded, userId } = useAuth();
  const pathname = usePathname();
  const identifiedUser = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return;
    let cancelled = false;
    void loadPostHog().then((posthog) => {
      if (!posthog || cancelled) return;
      if (userId && identifiedUser.current !== userId) {
        posthog.identify(userId);
        identifiedUser.current = userId;
      } else if (!userId && identifiedUser.current) {
        posthog.reset();
        identifiedUser.current = null;
      }
    });
    return () => { cancelled = true; };
  }, [isLoaded, userId]);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || !pathname) return;
    const routePerformance = measureRouteTransition(pathname, "commit");
    let cancelled = false;
    void loadPostHog().then((posthog) => {
      if (!posthog || cancelled) return;
      posthog.capture("$pageview", { $current_url: `${window.location.origin}${sanitizeAnalyticsPath(pathname)}` });
      if (routePerformance) posthog.capture("performance_route_transition", sanitizeTelemetry(routePerformance) as Record<string, unknown>);
    });
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    function reportSettledRoute(event: Event) {
      const properties = (event as CustomEvent<RoutePerformanceProperties>).detail;
      if (properties?.phase === "settled") capturePerformance("performance_route_transition", properties);
    }
    window.addEventListener(ROUTE_PERFORMANCE_EVENT, reportSettledRoute);
    return () => window.removeEventListener(ROUTE_PERFORMANCE_EVENT, reportSettledRoute);
  }, []);

  return null;
}
