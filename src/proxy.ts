import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Next 16 "proxy" file convention (renamed from the deprecated middleware.ts).
// Routes that require a signed-in user.
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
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
