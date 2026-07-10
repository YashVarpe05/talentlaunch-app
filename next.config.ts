import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  distDir: process.env.PLAYWRIGHT_TEST === "true" ? ".next-playwright" : ".next",
  serverExternalPackages: ["@napi-rs/canvas", "tesseract.js"],
  experimental: {
    serverActions: {
      bodySizeLimit: "25mb",
    },
    proxyClientMaxBodySize: "25mb",
  },
  webpack: (config) => {
    if (process.env.PLAYWRIGHT_TEST === "true") {
      config.resolve.alias["@clerk/nextjs/server$"] = path.resolve("./tests/_mock-clerk-server.ts");
      config.resolve.alias["@clerk/nextjs$"] = path.resolve("./tests/_mock-clerk-client.tsx");
    }
    return config;
  },
};

export default nextConfig;
