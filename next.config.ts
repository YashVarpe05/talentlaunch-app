import type { NextConfig } from "next";
import path from "path";
import { withSentryConfig } from "@sentry/nextjs";

const localPlaywright = process.env.PLAYWRIGHT_TEST === "true" && process.env.VERCEL !== "1" && !process.env.VERCEL_ENV;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir: localPlaywright ? ".next-playwright" : ".next",
  turbopack: {},
  serverExternalPackages: ["@napi-rs/canvas", "tesseract.js"],
  experimental: {
    serverActions: {
      bodySizeLimit: "25mb",
    },
    proxyClientMaxBodySize: "25mb",
  },
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), usb=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
      ...(process.env.NODE_ENV === "production"
        ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
        : []),
    ];
    // Only the Interview Coach pages may use the microphone (voice answers and
    // live calls). A later rule overrides the same header for matching paths.
    const microphonePolicy = [{ key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), usb=()" }];
    return [
      { source: "/:path*", headers },
      { source: "/dashboard/interviews/:path*", headers: microphonePolicy },
      { source: "/dashboard/admin/interviews/:path*", headers: microphonePolicy },
    ];
  },
  webpack: (config) => {
    if (localPlaywright) {
      config.resolve.alias["@clerk/nextjs/server$"] = path.resolve("./tests/_mock-clerk-server.ts");
      config.resolve.alias["@clerk/nextjs$"] = path.resolve("./tests/_mock-clerk-client.tsx");
    }
    return config;
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: true,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  webpack: { treeshake: { removeDebugLogging: true } },
});
