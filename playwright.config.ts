import { defineConfig, devices } from "@playwright/test";

import path from "path";

const port = process.env.PLAYWRIGHT_PORT ?? "3000";
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;
const serverMode = process.env.PLAYWRIGHT_SERVER_MODE === "prod" ? "prod" : "dev";
const serverCommand =
  process.env.PLAYWRIGHT_SERVER_COMMAND ??
  (serverMode === "prod" ? `npx next start -p ${port}` : `npx next dev --webpack -p ${port}`);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "line",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: serverCommand,
    url: `${baseURL}/robots.txt`,
    reuseExistingServer: process.env.PW_REUSE_SERVER === "1",
    timeout: 120 * 1000,
    env: {
      PLAYWRIGHT_TEST: "true",
      TALENTLAUNCH_ADMIN_EMAILS: "test-playwright@example.com",
      NODE_OPTIONS: `--require "${path.resolve("./tests/_mock-clerk-preload.cjs").replace(/\\/g, "/")}"`,
    },
  },
});
