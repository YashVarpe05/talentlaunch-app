import { expect, test } from "@playwright/test";

import { MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("Settings keeps profile and account controls clear across viewports", async ({ page, context }) => {
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));

  seedMockPlans({ [MOCK_USER_ID]: "resume_ats" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/settings", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");

  await expect(page).toHaveTitle(/Settings/);
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  const sectionNavigation = page.getByRole("navigation", { name: "Settings sections" });
  await expect(sectionNavigation).toBeVisible();
  for (const label of ["Profile", "Preferences", "Account & security", "Danger zone"]) {
    await expect(sectionNavigation.getByRole("link", { name: label, exact: true })).toBeVisible();
  }

  const profile = page.locator("#profile");
  await expect(profile.getByRole("heading", { name: "Profile overview" })).toBeVisible();
  await expect(profile.getByText("Playwright Tester", { exact: true })).toBeVisible();
  await expect(profile.getByText("test-playwright@example.com", { exact: true })).toBeVisible();
  await expect(profile.getByText("Resume ATS", { exact: true })).toBeVisible();

  const preferences = page.getByTestId("settings-preferences-form");
  await expect(preferences).toBeVisible();
  const timezone = preferences.getByLabel("Time zone");
  const accountNotifications = preferences.getByRole("checkbox", { name: /Account notifications/ });
  await timezone.focus();
  await expect(timezone).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(accountNotifications).toBeFocused();
  await expect(preferences.getByRole("button", { name: "Save preferences" })).toBeVisible();

  await expect(page.getByTestId("settings-account-controls")).toBeVisible();
  const deleteButton = page.getByTestId("delete-account-button");
  await deleteButton.click();
  await expect(page.getByTestId("delete-account-confirmation")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(deleteButton).toBeVisible();

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(sectionNavigation).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow, `${viewport.width}px Settings should not overflow horizontally`).toBe(false);
  }

  expect(browserErrors).toEqual([]);
});
