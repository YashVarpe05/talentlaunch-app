"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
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

export function ProductAnalytics() {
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
    let cancelled = false;
    void loadPostHog().then((posthog) => {
      if (!posthog || cancelled) return;
      posthog.capture("$pageview", { $current_url: `${window.location.origin}${sanitizeAnalyticsPath(pathname)}` });
    });
    return () => { cancelled = true; };
  }, [pathname]);

  return null;
}
