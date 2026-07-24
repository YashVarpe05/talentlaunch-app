import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

// Next 16 "proxy" file convention (renamed from the deprecated middleware.ts).
// Routes that require a signed-in user.
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)", "/recruiter(.*)"]);

function httpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

const telemetryOrigins = [
  httpsOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN),
  httpsOrigin(process.env.NEXT_PUBLIC_POSTHOG_HOST),
].filter((origin): origin is string => Boolean(origin));

function supabaseStorageOrigins(value: string | undefined): string[] {
  const origin = httpsOrigin(value);
  if (!origin) return [];
  const url = new URL(origin);
  const origins = new Set([origin]);
  if (url.hostname.includes(".supabase.")) {
    url.hostname = url.hostname.replace(".supabase.", ".storage.supabase.");
    origins.add(url.origin);
  }
  return [...origins];
}

const privateStorageOrigins = supabaseStorageOrigins(process.env.SUPABASE_URL);

function isLocalPlaywrightRequest(req: { nextUrl: URL }): boolean {
  return (
    isLocalPlaywrightRuntime() &&
    ["localhost", "127.0.0.1", "::1"].includes(req.nextUrl.hostname)
  );
}

export default clerkMiddleware(
  async (auth, req) => {
    if (isProtectedRoute(req)) {
      if (isLocalPlaywrightRequest(req)) {
        if (req.cookies.get("mock_user")?.value) return;
        const url = req.nextUrl.clone();
        url.pathname = "/";
        url.search = "";
        return NextResponse.redirect(url);
      }
      await auth.protect();
    }
  },
  {
    contentSecurityPolicy: {
      strict: process.env.NODE_ENV === "production",
      directives: {
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "object-src": ["'none'"],
        "script-src": ["https://checkout.razorpay.com"],
        "connect-src": ["https://api.razorpay.com", "https://lumberjack.razorpay.com", ...telemetryOrigins, ...privateStorageOrigins],
        "frame-src": ["https://api.razorpay.com", "https://checkout.razorpay.com"],
        "img-src": ["data:", "blob:", "https://*.razorpay.com"],
      },
    },
  },
);

export const config = {
  matcher: [
    // Run on everything except Next internals and static files…
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpg|jpeg|gif|png|svg|ico|webp|woff2?|ttf|map)).*)",
    // …and always run on API routes.
    "/(api|trpc)(.*)",
    // Clerk auto-proxy path (required by the Clerk CLI setup).
    "/__clerk/:path*",
  ],
};
