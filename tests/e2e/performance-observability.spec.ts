import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("sidebar navigation emits a privacy-safe settled performance measurement", async ({ page, context }) => {
  await context.addInitScript(() => {
    const measurements: unknown[] = [];
    Object.defineProperty(window, "__talentlaunchTestPerformance", { value: measurements });
    window.addEventListener("talentlaunch:route-performance", (event) => {
      measurements.push((event as CustomEvent).detail);
    });
  });
  await signInAsMockUser(context);
  await page.goto("/dashboard");

  await page.getByRole("link", { name: "Career", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/career$/, { timeout: 60_000 });
  await expect.poll(async () => page.evaluate(() => {
    const values = (window as Window & { __talentlaunchTestPerformance?: Array<Record<string, unknown>> }).__talentlaunchTestPerformance ?? [];
    return values.find((value) => value.phase === "settled") ?? null;
  }, { timeout: 30_000 })).not.toBeNull();
  const measurement = await page.evaluate(() => {
    const values = (window as Window & { __talentlaunchTestPerformance?: Array<Record<string, unknown>> }).__talentlaunchTestPerformance ?? [];
    return values.find((value) => value.phase === "settled") ?? null;
  });

  expect(measurement).toMatchObject({
    route_from: "/dashboard",
    route_to: "/dashboard/career",
    phase: "settled",
    experience: "client_navigation",
  });
  expect(measurement).not.toHaveProperty("url");
  expect(measurement).not.toHaveProperty("query");
  expect(Number((measurement as Record<string, unknown>).duration_ms)).toBeGreaterThanOrEqual(0);
});
