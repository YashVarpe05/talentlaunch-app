import { test, expect } from "@playwright/test";
import { MOCK_USER_ID } from "./helpers";

test("Landing Page content and features", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Your profile, recruiter-ready.");
  await expect(page.locator("text=Resume ATS Match")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Clear pricing, configured in one place" })).toBeVisible();
});

test("Landing Page signup triggers mock sign-in and redirects to dashboard", async ({ page, context }) => {
  await page.goto("/");
  
  // Click on "Create your account" or "Get started"
  await page.click("text=Create your account");
  
  // Wait for redirect to dashboard
  await page.waitForURL("**/dashboard");
  await expect(page).toHaveURL(/.*dashboard/);
  
  // Verify cookie is set
  const cookies = await context.cookies();
  const mockUserCookie = cookies.find((c) => c.name === "mock_user");
  expect(mockUserCookie).toBeDefined();
  expect(mockUserCookie?.value).toBe(MOCK_USER_ID);
});
