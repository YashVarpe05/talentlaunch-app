import { expect, test } from "@playwright/test";
import { MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("Career Mission keeps its protected fallback actionable across viewports", async ({ page, context }) => {
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));

  seedMockPlans({ [MOCK_USER_ID]: "resume_ats" });
  await signInAsMockUser(context);

  await page.goto("/dashboard/career");
  await expect(page).toHaveTitle(/Career Mission/);
  await expect(page.getByRole("heading", { name: /Start with your Base Resume|Career Intelligence is unavailable/ })).toBeVisible();
  const recoveryAction = page.getByRole("link", { name: /Open Resume Checker|Back to dashboard/ });
  await expect(recoveryAction).toBeVisible();
  await recoveryAction.focus();
  await expect(recoveryAction).toBeFocused();

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(recoveryAction).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow, `${viewport.width}px Career Mission should not overflow horizontally`).toBe(false);
  }
  expect(browserErrors).toEqual([]);
});
