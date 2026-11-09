import { expect, test } from "@playwright/test";
import { gotoWithDevRetry, MIN_TAP_TARGET_PX, signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

const ROUTES = [
  ["/dashboard", /^Career overview$/],
  ["/dashboard/checker", /^Resume Checker$/],
  ["/dashboard/resume", /^Applications$/],
  ["/dashboard/builder", /^(Build the first draft through a conversation\.|Resume Builder is unavailable)$/],
  ["/dashboard/career", /^(Start with your Base Resume|Career Intelligence is unavailable)$/],
  ["/dashboard/github", /^GitHub evidence$/],
  // The Coach redesign renamed this page header. The heading here is a sentinel
  // that the route rendered at all, not a naming convention, so it tracks the
  // real title rather than forcing the page back to a worse one.
  ["/dashboard/linkedin", /^Improve your LinkedIn profile$/],
  ["/dashboard/portfolio", /^Portfolio evidence$/],
  ["/dashboard/applications", /^Applications$/],
  ["/dashboard/billing", /^Billing$/],
  ["/dashboard/settings", /^Settings$/],
  ["/dashboard/admin", /^Admin console$/],
  ["/dashboard/admin/projects", /^Admin console$/],
  ["/dashboard/admin/users", /^Admin console$/],
  ["/dashboard/admin/ai", /^Admin console$/],
  ["/dashboard/admin/interviews", /^Admin console$/],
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
    await gotoWithDevRetry(page, route);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("load");
    await expect(page.locator("main")).not.toContainText("Internal Server Error");
  }

  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});

test("primary workspaces do not overflow on mobile", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_mobile_smoke");
  await page.setViewportSize({ width: 390, height: 844 });

  for (const route of ["/dashboard", "/dashboard/checker", "/dashboard/resume", "/dashboard/builder", "/dashboard/portfolio", "/dashboard/applications", "/dashboard/billing", "/dashboard/admin"]) {
    await gotoWithDevRetry(page, route);
    await page.waitForLoadState("load");
    await expect(page.locator("main")).toBeVisible();
    await expect(async () => {
      const overflow = await page.evaluate(() => ({
        overflowing: document.documentElement.scrollWidth > window.innerWidth + 2,
        width: document.documentElement.scrollWidth,
        elements: [...document.querySelectorAll<HTMLElement>("body *")]
          .map((element) => ({ element, rect: element.getBoundingClientRect() }))
          .filter(({ rect }) => rect.right > window.innerWidth + 2 || rect.left < -2)
          .slice(0, 8)
          .map(({ element, rect }) => ({ tag: element.tagName, className: element.className, left: Math.round(rect.left), right: Math.round(rect.right) })),
      }));
      expect(overflow.overflowing, `${route} should not overflow horizontally: ${JSON.stringify(overflow)}`).toBe(false);
    }).toPass({ timeout: 10_000 });
  }
});

test("polished journeys remain structurally consistent across supported breakpoints", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_responsive_consistency");
  const routes = ["/dashboard", "/dashboard/checker", "/dashboard/builder", "/dashboard/portfolio", "/dashboard/applications", "/dashboard/career", "/dashboard/settings", "/dashboard/admin/interviews"];
  const breakpoints = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 900 },
    { width: 1366, height: 900 },
    { width: 1440, height: 900 },
  ];

  for (const route of routes) {
    await gotoWithDevRetry(page, route);
    await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
    for (const viewport of breakpoints) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.locator("main")).toBeVisible();
      const structure = await page.evaluate(() => {
        const visible = (element: Element) => {
          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
        };
        const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visible);
        const levels = headings.map((heading) => Number(heading.tagName.slice(1)));
        return {
          mainCount: [...document.querySelectorAll("main")].filter(visible).length,
          h1Count: [...document.querySelectorAll("h1")].filter(visible).length,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
          headingJump: levels.some((level, index) => index > 0 && level > levels[index - 1] + 1),
        };
      });
      expect(structure, `${route} at ${viewport.width}px`).toEqual({ mainCount: 1, h1Count: 1, overflow: false, headingJump: false });
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await gotoWithDevRetry(page, "/dashboard");
  const notificationTarget = page.getByRole("button", { name: /Notifications/ });
  await expect(notificationTarget).toBeVisible();
  const targetBox = await notificationTarget.boundingBox();
  expect(targetBox?.width).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
  expect(targetBox?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
});

test("dashboard shell exposes route context and accessible mobile navigation", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_dashboard_shell");
  await gotoWithDevRetry(page, "/dashboard/resume");
  await expect(page).toHaveURL(/\/dashboard\/applications\?start=job$/, { timeout: 30_000 });

  await expect(page.getByRole("banner")).toContainText("Opportunities");
  await expect(page.getByRole("banner")).toContainText("Applications");
  const primaryNavigation = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(primaryNavigation.locator("a[aria-current='page']")).toHaveText("Applications");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForLoadState("load");
  const trigger = page.getByRole("button", { name: "Open navigation menu" });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const drawer = page.getByRole("dialog", { name: "Talent Launch navigation" });
  await expect(drawer).toBeVisible();
  expect(await drawer.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(800);
  const currentLink = drawer.getByRole("link", { name: "Applications", exact: true });
  await expect(currentLink).toBeVisible();
  await expect(currentLink).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("application shell commands and global actions are keyboard accessible", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_shell_actions");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  await expect(page.locator("[data-shell-ready='true']")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search Talent Launch" })).toBeVisible();

  await page.keyboard.press("Control+k");
  const command = page.getByRole("dialog", { name: "Search workspace" });
  await expect(command).toBeVisible();
  const search = command.getByRole("textbox", { name: "Search pages and actions" });
  await expect(search).toBeFocused();
  await search.fill("builder");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard\/builder$/, { timeout: 30_000 });

  await page.getByRole("button", { name: /Open AI workspace/ }).click();
  await expect(page.getByRole("dialog", { name: "AI workspace" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible();
  await page.keyboard.press("Escape");

  const collapse = page.getByRole("button", { name: "Collapse sidebar" });
  await collapse.click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("talentlaunch.shell.collapsed"))).toBe("true");
});
