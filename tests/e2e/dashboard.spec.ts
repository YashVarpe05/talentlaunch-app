import { test, expect } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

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
  await expect(page.getByRole("heading", { name: "Your career profile" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where to focus next" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Book Career Launch 1:1" })).toBeVisible();
  
  // Verify sidebar highlights "Overview" as active
  const activeLink = page.locator("nav[aria-label='Sidebar'] a[aria-current='page']");
  await expect(activeLink).toContainText("Overview");

  // Click on "Resume" in sidebar
  await page.click("nav[aria-label='Sidebar'] >> text=Resume");
  await page.waitForURL("**/dashboard/resume");
  await expect(page.locator("h1")).toContainText("Resume match");
  await expect(page.locator("nav[aria-label='Sidebar'] a[aria-current='page']")).toContainText("Resume");
});

test("Retired modules stay out of navigation and redirect safely", async ({ page, context }) => {
  await signInAsMockUser(context);
  await page.goto("/dashboard");

  const sidebar = page.getByRole("navigation", { name: "Sidebar" });
  for (const label of ["Career Memory", "Organization", "Interviews", "Recruiter Sharing"]) {
    await expect(sidebar.getByRole("link", { name: label })).toHaveCount(0);
  }

  for (const route of ["memory", "organization", "interviews", "sharing"]) {
    await page.goto(`/dashboard/${route}`);
    await expect(page).toHaveURL(route === "memory" ? /\/dashboard\/career$/ : /\/dashboard$/, { timeout: 30_000 });
  }
});
