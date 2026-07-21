import { sanitizeAnalyticsPath } from "./telemetry-privacy";

export const ROUTE_PERFORMANCE_EVENT = "talentlaunch:route-performance";

type RoutePhase = "commit" | "settled";

type PendingRouteTransition = {
  fromPath: string;
  toPath: string;
  navigationType: string;
  startedAt: number;
  committed: boolean;
};

type PerformanceWindow = Window & {
  __talentlaunchRoutePerformance?: PendingRouteTransition;
};

export type RoutePerformanceProperties = {
  route_from: string;
  route_to: string;
  duration_ms: number;
  phase: RoutePhase;
  navigation_type: string;
  device_class: "mobile" | "tablet" | "desktop";
  experience: "client_navigation";
};

type WebVitalMetric = {
  name: string;
  value: number;
  delta: number;
  rating?: string;
  navigationType?: string;
};

const WEB_VITALS = new Set(["CLS", "FCP", "FID", "INP", "LCP", "TTFB"]);

export function classifyPerformanceDevice(width: number): RoutePerformanceProperties["device_class"] {
  if (width < 640) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

export function sanitizePerformancePath(value: string, origin = "http://localhost"): string {
  try {
    return sanitizeAnalyticsPath(new URL(value, origin).pathname);
  } catch {
    return sanitizeAnalyticsPath(value.split(/[?#]/, 1)[0] || "/");
  }
}

export function createWebVitalProperties(metric: WebVitalMetric, pathname: string, viewportWidth: number) {
  if (!WEB_VITALS.has(metric.name) || !Number.isFinite(metric.value) || !Number.isFinite(metric.delta)) return null;
  const precision = metric.name === "CLS" ? 1_000 : 1;
  return {
    path: sanitizePerformancePath(pathname),
    metric_name: metric.name,
    metric_value: Math.round(metric.value * precision) / precision,
    metric_delta: Math.round(metric.delta * precision) / precision,
    rating: metric.rating ?? "unknown",
    navigation_type: metric.navigationType ?? "unknown",
    device_class: classifyPerformanceDevice(viewportWidth),
    experience: "page_load" as const,
  };
}

export function markRouteTransition(destination: string, navigationType: string): void {
  if (typeof window === "undefined" || typeof performance === "undefined") return;
  const target = window as PerformanceWindow;
  const fromPath = sanitizePerformancePath(window.location.pathname, window.location.origin);
  const toPath = sanitizePerformancePath(destination, window.location.origin);
  if (target.__talentlaunchRoutePerformance?.toPath === toPath) return;
  if (fromPath === toPath) {
    delete target.__talentlaunchRoutePerformance;
    return;
  }
  target.__talentlaunchRoutePerformance = {
    fromPath,
    toPath,
    navigationType,
    startedAt: performance.now(),
    committed: false,
  };
}

export function measureRouteTransition(pathname: string, phase: RoutePhase): RoutePerformanceProperties | null {
  if (typeof window === "undefined" || typeof performance === "undefined") return null;
  const target = window as PerformanceWindow;
  const pending = target.__talentlaunchRoutePerformance;
  if (!pending || pending.toPath !== sanitizePerformancePath(pathname, window.location.origin)) return null;
  if (phase === "commit" && pending.committed) return null;

  pending.committed = true;
  if (phase === "settled") delete target.__talentlaunchRoutePerformance;
  return {
    route_from: pending.fromPath,
    route_to: pending.toPath,
    duration_ms: Math.max(0, Math.round(performance.now() - pending.startedAt)),
    phase,
    navigation_type: pending.navigationType,
    device_class: classifyPerformanceDevice(window.innerWidth),
    experience: "client_navigation",
  };
}
