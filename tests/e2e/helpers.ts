import type { BrowserContext, Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MOCK_USER_ID = "test_playwright_user";
export const MOCK_DB_PATH = path.join(os.tmpdir(), "talentlaunch-mock-db.json");

type MockPlan = "free" | "resume_ats" | "resume_linkedin" | "full_package";

export function resetMockDb() {
  try {
    if (fs.existsSync(MOCK_DB_PATH)) fs.unlinkSync(MOCK_DB_PATH);
  } catch {
    // A missing or locked temp test file should not hide the real browser assertion.
  }
}

export function seedMockPlans(plans: Record<string, MockPlan>) {
  fs.writeFileSync(MOCK_DB_PATH, JSON.stringify({ plans }, null, 2), "utf8");
}

export async function signInAsMockUser(context: BrowserContext, userId = MOCK_USER_ID) {
  await context.addCookies([
    {
      name: "mock_user",
      value: userId,
      domain: "localhost",
      path: "/",
    },
  ]);
}

export async function gotoWithDevRetry(
  page: Page,
  url: string,
  options: Parameters<Page["goto"]>[1] = { waitUntil: "domcontentloaded" },
) {
  try {
    await page.goto(url, options);
  } catch (error) {
    if (!String(error).includes("ERR_ABORTED")) throw error;
    await page.goto(url, options);
  }
}
