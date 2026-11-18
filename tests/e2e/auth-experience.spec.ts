import { expect, test } from "@playwright/test";
import { MIN_TAP_TARGET_PX } from "./helpers";

test.setTimeout(120_000);

const ROUTES = [
  { path: "/sign-in", heading: "Welcome back", action: "Sign in", mode: "sign-in" },
  { path: "/sign-up", heading: "Create your account", action: "Create your account", mode: "sign-up" },
] as const;

test("authentication routes share one responsive Talent Launch entry shell", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("pageerror", (error) => browserErrors.push(error.message));

  for (const route of ROUTES) {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 640 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(route.path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle");

      const shell = page.getByTestId("auth-shell");
      await expect(shell).toHaveAttribute("data-mode", route.mode);
      await expect(page.getByRole("heading", { name: route.heading, level: 1 })).toBeVisible();
      await expect(page.getByRole("button", { name: route.action, exact: true })).toBeVisible();
      const backHome = page.getByRole("link", { name: "Back home" });
      await expect(backHome).toBeVisible();

      const brandPanel = page.getByTestId("auth-brand-panel");
      if (viewport.width >= 1024) await expect(brandPanel).toBeVisible();
      else await expect(brandPanel).toBeHidden();

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      expect(overflow, `${route.path} should not overflow at ${viewport.width}x${viewport.height}`).toBe(false);

      if (viewport.width === 390) {
        const backHomeBox = await backHome.boundingBox();
        const actionBox = await page.getByRole("button", { name: route.action, exact: true }).boundingBox();
        expect(backHomeBox?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
        expect(actionBox?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
      }
    }
  }

  expect(browserErrors).toEqual([]);
});

test("sign-in primary action works from the keyboard", async ({ page }) => {
  await page.goto("/sign-in", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  await signIn.focus();
  await expect(signIn).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
});
