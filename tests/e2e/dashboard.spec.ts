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
  await expect(page.getByRole("heading", { name: "Career overview" })).toBeVisible();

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
  await expect(page.locator("h1")).toContainText("Career overview");
  const nextAction = page.getByRole("heading", { name: "Create your career foundation" });
  const evidence = page.getByRole("heading", { name: "Career evidence" });
  const careerHealth = page.getByTestId("dashboard-career-health");
  const missionCenter = page.getByTestId("dashboard-mission-center");
  const evidenceLedger = page.getByTestId("dashboard-evidence-ledger");
  const recentProgress = page.getByTestId("dashboard-recent-progress");
  await expect(nextAction).toBeVisible();
  await expect(missionCenter).toBeVisible();
  await expect(careerHealth).toBeVisible();
  await expect(evidence).toBeVisible();
  await expect(evidenceLedger).toBeVisible();
  await expect(recentProgress).toBeVisible();
  await expect(evidenceLedger.locator("article")).toHaveCount(4);
  expect((await careerHealth.boundingBox())?.y ?? Infinity).toBeLessThan((await evidence.boundingBox())?.y ?? 0);
  expect((await nextAction.boundingBox())?.y ?? Infinity).toBeLessThan((await evidence.boundingBox())?.y ?? 0);
  await expect(page.getByText(/Applications add the role context/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Book Career Launch 1:1" })).toBeVisible();
  for (const source of ["Open Resume", "Open LinkedIn", "Open GitHub", "Open Applications"]) {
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
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { name: "Create your career foundation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Career Mission" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Career evidence" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Book Career Launch 1:1" })).toBeVisible();
    await expect(page.getByTestId("dashboard-evidence-ledger")).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow, `${viewport.width}px dashboard should not overflow horizontally`).toBe(false);

    if (viewport.width <= 390) {
      const [actionBox, assistantBox] = await Promise.all([
        page.getByRole("link", { name: "Upload Resume" }).boundingBox(),
        page.getByRole("button", { name: /Open AI workspace/ }).boundingBox(),
      ]);
      expect(actionBox).not.toBeNull();
      expect(assistantBox).not.toBeNull();
      const overlaps = actionBox != null && assistantBox != null
        && actionBox.x < assistantBox.x + assistantBox.width
        && actionBox.x + actionBox.width > assistantBox.x
        && actionBox.y < assistantBox.y + assistantBox.height
        && actionBox.y + actionBox.height > assistantBox.y;
      expect(overlaps, `${viewport.width}px primary action should stay clear of the AI entry point`).toBe(false);
    }
  }
});

test("Dashboard keeps the Career Mission journey connected", async ({ page, context }) => {
  await signInAsMockUser(context);

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Open Career Mission" }).click();
  await expect(page).toHaveURL(/\/dashboard\/career$/, { timeout: 60_000 });
  await expect(page).toHaveTitle(/Career Mission/);

  const missionAction = page.getByRole("link", { name: /Open Resume Checker|Back to dashboard/ });
  await expect(missionAction).toBeVisible();
  await missionAction.click();
  await expect(page).toHaveURL(/\/dashboard(?:\/checker)?$/);

  if (new URL(page.url()).pathname !== "/dashboard") {
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Overview", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("dashboard-mission-center")).toBeVisible();
});

test("Interview Coach is promoted while retired modules stay out of navigation", async ({ page, context }) => {
  await signInAsMockUser(context);
  await page.goto("/dashboard");

  const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(sidebar.getByRole("link", { name: "Interview Coach" })).toBeVisible();
  for (const label of ["Career Memory", "Organization", "Recruiter Sharing"]) {
    await expect(sidebar.getByRole("link", { name: label })).toHaveCount(0);
  }

  for (const route of ["memory", "organization", "sharing"]) {
    await page.goto(`/dashboard/${route}`, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(route === "memory" ? /\/dashboard\/career$/ : /\/dashboard$/, { timeout: 30_000 });
  }
});
