import { test, expect } from "@playwright/test";
import { gotoWithDevRetry, resetMockDb, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("Billing checkout flow and feature gating validation", async ({ page, context }) => {
  resetMockDb();

  page.on("pageerror", (err) => console.error(`[BROWSER ERROR] ${err.message}`));

  await signInAsMockUser(context);

  // Ensure user is on free plan: visit LinkedIn page which should be locked
  await gotoWithDevRetry(page, "/dashboard/linkedin");
  await page.waitForLoadState("networkidle");
  const unlockLink = page.getByRole("link", { name: "Unlock LinkedIn", exact: true });
  await expect(unlockLink).toBeVisible();

  // Click on Unlock which should redirect to Billing page
  await unlockLink.click();
  await page.waitForURL("**/dashboard/billing");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("h1")).toContainText("Billing");

  // Locating the upgrade button within the "Resume + LinkedIn" pricing card precisely
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Resume + LinkedIn" }),
  });
  const upgradeBtn = card.getByRole("button", { name: /Choose plan|Activate \(dev\)/ });
  
  await expect(upgradeBtn).toBeVisible();
  await upgradeBtn.click();

  // Wait for the "Active" badge to appear on that specific card
  const activeBadge = card.locator("text=Active");
  await expect(activeBadge).toBeVisible({ timeout: 30_000 });

  // Now that the plan is upgraded, visit LinkedIn page again. It should be unlocked!
  await gotoWithDevRetry(page, "/dashboard/linkedin");
  await expect(page.getByRole("heading", { name: "Improve your LinkedIn profile", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Unlock LinkedIn", exact: true })).not.toBeVisible();
  await expect(page.getByRole("textbox", { name: "LinkedIn profile link", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
});
