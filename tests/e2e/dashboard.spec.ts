import { test, expect } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test("Protected route redirection when unauthenticated", async ({ page }) => {
  await page.goto("/dashboard");
  // Middleware should redirect back to home page because no cookie is set
  await page.waitForURL("**/");
  await expect(page).toHaveURL(/\/$/);
});

test("Sign-in route creates a session and sign-out clears it", async ({ page, context }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("heading", { name: "Welcome, Playwright." })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/");
  const cookies = await context.cookies();
  expect(cookies.find((cookie) => cookie.name === "mock_user")).toBeUndefined();
});

test("Sign-up route creates a new authenticated session", async ({ page, context }) => {
  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Create your account" }).click();
  await page.waitForURL("**/dashboard");
  const cookies = await context.cookies();
  expect(cookies.find((cookie) => cookie.name === "mock_user")?.value).toBe("test_playwright_user");
});

test("Authenticated dashboard features", async ({ page, context }) => {
  await signInAsMockUser(context);

  await page.goto("/dashboard");
  await expect(page.locator("h1")).toContainText("Welcome, Playwright.");
  await expect(page.locator("text=Getting started")).toBeVisible();
  
  // Verify sidebar highlights "Overview" as active
  const activeLink = page.locator("nav[aria-label='Sidebar'] a[aria-current='page']");
  await expect(activeLink).toContainText("Overview");

  // Click on "Resume" in sidebar
  await page.click("nav[aria-label='Sidebar'] >> text=Resume");
  await page.waitForURL("**/dashboard/resume");
  await expect(page.locator("h1")).toContainText("Resume match");
  await expect(page.locator("nav[aria-label='Sidebar'] a[aria-current='page']")).toContainText("Resume");
});
