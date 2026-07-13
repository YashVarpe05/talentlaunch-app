import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

const ROUTES = [
  ["/dashboard", /^Welcome, Playwright\.$/],
  ["/dashboard/checker", /^Resume Checker$/],
  ["/dashboard/resume", /^Resume match$/],
  ["/dashboard/builder", /^(Build the first draft through a conversation\.|Resume Builder is unavailable)$/],
  ["/dashboard/career", /^(Start with your Base Resume|Career Intelligence is unavailable)$/],
  ["/dashboard/github", /^GitHub auto-setup$/],
  ["/dashboard/linkedin", /LinkedIn/],
  ["/dashboard/portfolio", /^Portfolio Intelligence$/],
  ["/dashboard/applications", /^Applications$/],
  ["/dashboard/billing", /^Billing$/],
  ["/dashboard/settings", /^Settings$/],
  ["/dashboard/admin", /^Admin console$/],
  ["/dashboard/admin/projects", /^Admin console$/],
  ["/dashboard/admin/users", /^Admin console$/],
  ["/dashboard/admin/ai", /^Admin console$/],
  ["/dashboard/admin/integrations", /^Admin console$/],
  ["/dashboard/admin/pricing", /^Admin console$/],
  ["/dashboard/admin/payments", /^Admin console$/],
  ["/dashboard/admin/audit", /^Admin console$/],
  ["/recruiter", /^(Recruiter Workspace|Create your recruiter workspace)$/],
] as const;

test("authenticated product routes render without runtime or server failures", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_product_smoke");
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`);
  });

  for (const [route, heading] of ROUTES) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await page.waitForLoadState("load");
    await expect(page.locator("main")).not.toContainText("Internal Server Error");
  }

  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});

test("primary workspaces do not overflow on mobile", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_mobile_smoke");
  await page.setViewportSize({ width: 390, height: 844 });

  for (const route of ["/dashboard", "/dashboard/checker", "/dashboard/resume", "/dashboard/portfolio", "/dashboard/applications", "/dashboard/billing", "/dashboard/admin"]) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow, `${route} should not overflow horizontally`).toBe(false);
  }
});

test("dashboard shell exposes route context and accessible mobile navigation", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_dashboard_shell");
  await page.goto("/dashboard/resume", { waitUntil: "domcontentloaded" });

  await expect(page.getByRole("banner")).toContainText("Career profile");
  await expect(page.getByRole("banner")).toContainText("Resume");
  await expect(page.getByRole("link", { name: "Resume", exact: true }).first()).toHaveAttribute("aria-current", "page");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForLoadState("load");
  const trigger = page.getByRole("button", { name: "Open navigation menu" });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const drawer = page.getByRole("dialog", { name: "Talent Launch navigation" });
  await expect(drawer).toBeVisible();
  expect(await drawer.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(800);
  const currentLink = drawer.getByRole("link", { name: "Resume", exact: true });
  await expect(currentLink).toBeVisible();
  await expect(currentLink).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});
