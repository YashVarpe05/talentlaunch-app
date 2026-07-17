import { test, expect } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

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
  const nextAction = page.getByRole("heading", { name: "Create your career foundation" });
  const evidence = page.getByRole("heading", { name: "Career evidence" });
  await expect(nextAction).toBeVisible();
  await expect(evidence).toBeVisible();
  expect((await nextAction.boundingBox())?.y ?? Infinity).toBeLessThan((await evidence.boundingBox())?.y ?? 0);
  await expect(page.getByText("GitHub is optional technical proof, not a requirement.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Book Career Launch 1:1" })).toBeVisible();
  for (const source of ["Open Resume", "Open LinkedIn", "Open GitHub"]) {
    const sourceLink = page.getByRole("link", { name: new RegExp(`^${source}`) });
    await expect(sourceLink).toBeVisible();
    await sourceLink.focus();
    await expect(sourceLink).toBeFocused();
  }
  
  // Verify sidebar highlights "Overview" as active
  const navigation = page.getByRole("navigation", { name: "Primary navigation" });
  const activeLink = navigation.locator("a[aria-current='page']");
  await expect(activeLink).toContainText("Overview");

  await navigation.getByRole("link", { name: "Applications", exact: true }).click();
  await page.waitForURL("**/dashboard/applications");
  await expect(page.locator("h1")).toContainText("Applications");
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).locator("a[aria-current='page']")).toContainText("Applications");
});

test("Dashboard remains task-focused without horizontal overflow", async ({ page, context }) => {
  await signInAsMockUser(context);

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: "Create your career foundation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Career evidence" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Book Career Launch 1:1" })).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow, `${viewport.width}px dashboard should not overflow horizontally`).toBe(false);
  }
});

test("Retired modules stay out of navigation and redirect safely", async ({ page, context }) => {
  await signInAsMockUser(context);
  await page.goto("/dashboard");

  const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
  for (const label of ["Career Memory", "Organization", "Interviews", "Recruiter Sharing"]) {
    await expect(sidebar.getByRole("link", { name: label })).toHaveCount(0);
  }

  for (const route of ["memory", "organization", "interviews", "sharing"]) {
    await page.goto(`/dashboard/${route}`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(route === "memory" ? /\/dashboard\/career$/ : /\/dashboard$/, { timeout: 30_000 });
  }
});
