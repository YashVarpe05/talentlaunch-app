import { expect, test } from "@playwright/test";
import { gotoWithDevRetry, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(180_000);

test("Admin user detail shows provenance or an explicit unavailable state on mobile", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "full_package" });
  await signInAsMockUser(context);
  await page.setViewportSize({ width: 390, height: 844 });

  await gotoWithDevRetry(page, `/dashboard/admin/users/${MOCK_USER_ID}`);

  await expect(page.getByRole("heading", { name: "Admin console" })).toBeVisible();
  const provenance = page.getByTestId("admin-user-data-provenance");
  const unavailable = page.getByText("User detail is unavailable", { exact: true });
  await expect(provenance.or(unavailable)).toBeVisible();
  if (await provenance.isVisible()) {
    await expect(page.getByText("Lifetime revenue", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Identity and profile" })).toBeVisible();
  } else {
    await expect(page.getByText("Supabase is not configured.", { exact: true })).toBeVisible();
  }

  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
});
