import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test("legacy Resume match route enters the Job Tailoring journey", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_resume_compatibility");
  await page.goto("/dashboard/resume", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/dashboard\/applications\?start=job$/);
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Help TalentLaunch understand the job" })).toBeVisible();
});
