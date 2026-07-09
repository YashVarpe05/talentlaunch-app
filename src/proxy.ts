import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Next 16 "proxy" file convention (renamed from the deprecated middleware.ts).
// Routes that require a signed-in user.
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

function isLocalPlaywrightRequest(req: { nextUrl: URL }): boolean {
  return (
    process.env.PLAYWRIGHT_TEST === "true" &&
    ["localhost", "127.0.0.1", "::1"].includes(req.nextUrl.hostname)
  );
}

export default clerkMiddleware(async (auth, req) => {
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
});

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
