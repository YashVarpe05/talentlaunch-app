"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import posthog from "posthog-js";
import { sanitizeAnalyticsPath } from "@/lib/telemetry-privacy";

export function ProductAnalytics() {
  const { isLoaded, userId } = useAuth();
  const pathname = usePathname();
  const identifiedUser = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN) return;
    if (userId && identifiedUser.current !== userId) {
      posthog.identify(userId);
      identifiedUser.current = userId;
    } else if (!userId && identifiedUser.current) {
      posthog.reset();
      identifiedUser.current = null;
    }
  }, [isLoaded, userId]);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN || !pathname) return;
    posthog.capture("$pageview", { $current_url: `${window.location.origin}${sanitizeAnalyticsPath(pathname)}` });
  }, [pathname]);

  return null;
}
