export function isLocalPlaywrightRuntime(): boolean {
  return process.env.PLAYWRIGHT_TEST === "true"
    && process.env.VERCEL !== "1"
    && !process.env.VERCEL_ENV;
}
