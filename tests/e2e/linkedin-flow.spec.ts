import { expect, test } from "@playwright/test";
import { makeLinkedInExportZip, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("LinkedIn data export produces a multi-role optimization report", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/yashvarpe");
  await page.getByLabel("Target job description 1").fill(
    "We need a full stack developer with React, TypeScript, Node.js, PostgreSQL, and measurable product delivery experience.",
  );
  await page.getByRole("button", { name: "Add another target" }).click();
  await page.getByLabel("Target job description 2").fill(
    "Software engineer role requiring React, TypeScript, AI product experience, collaboration, and strong communication.",
  );

  const archive = await makeLinkedInExportZip();
  const archiveBytes = Array.from(archive);
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "Basic_LinkedInDataExport.zip", { type: "application/zip" }));
    return transfer;
  }, archiveBytes);
  await page.getByTestId("linkedin-upload-dropzone").dispatchEvent("drop", { dataTransfer });
  await expect(page.getByText("Basic_LinkedInDataExport.zip")).toBeVisible();
  await page.getByRole("button", { name: "Analyze my profile" }).click();

  await expect(page.getByText("LinkedIn data export", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("2 target roles", { exact: true })).toBeVisible();
  await expect(page.getByText(/1 positions · 5 skills · 1 projects/)).toBeVisible();
  await expect(page.getByText("Suggested headline", { exact: true })).toBeVisible();
  await expect(page.getByText("Optimization checklist", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
});
