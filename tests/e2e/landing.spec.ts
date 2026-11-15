import { test, expect } from "@playwright/test";
import { MIN_TAP_TARGET_PX, MOCK_USER_ID } from "./helpers";

test("Landing Page content and features", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Make every application");
  await expect(page.getByRole("img", { name: "Illustrative TalentLaunch career workspace" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A connected workspace, not another resume tool" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "From resume to ready-to-apply" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI that works like a review, not an autopilot" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Numbers we can stand behind" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start free. Upgrade when the work needs it." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Questions, answered plainly" })).toBeVisible();

  const atsQuestion = page.getByText("Does TalentLaunch guarantee an ATS score or interview?");
  await atsQuestion.click();
  await expect(page.getByText(/No tool can guarantee how every employer system/)).toBeVisible();
});

test("Landing Page signup triggers mock sign-in and redirects to dashboard", async ({ page, context }) => {
  await page.goto("/");

  await page.getByRole("button", { name: "Start free", exact: true }).first().click();

  await page.waitForURL("**/dashboard");
  await expect(page).toHaveURL(/.*dashboard/);

  const cookies = await context.cookies();
  const mockUserCookie = cookies.find((c) => c.name === "mock_user");
  expect(mockUserCookie).toBeDefined();
  expect(mockUserCookie?.value).toBe(MOCK_USER_ID);
});

test("Landing Page remains readable and overflow-free at supported breakpoints", async ({ page }) => {
  await page.goto("/");
  const viewports = [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const structure = await page.evaluate(() => {
      const headings = [...document.querySelectorAll("h1,h2,h3")];
      const levels = headings.map((heading) => Number(heading.tagName.slice(1)));
      return {
        h1Count: document.querySelectorAll("h1").length,
        mainCount: document.querySelectorAll("main").length,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        headingJump: levels.some((level, index) => index > 0 && level > levels[index - 1] + 1),
      };
    });
    expect(structure, `landing page at ${viewport.width}px`).toEqual({ h1Count: 1, mainCount: 1, overflow: false, headingJump: false });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const startFree = page.getByRole("button", { name: "Start free", exact: true }).first();
  const target = await startFree.boundingBox();
  expect(target?.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
});
