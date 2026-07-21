import { expect, test } from "@playwright/test";
import { makeLinkedInExportZip, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

test("LinkedIn data export produces an optimization report", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/yashvarpe");

  const archive = await makeLinkedInExportZip();
  const archiveBytes = Array.from(archive);
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "Basic_LinkedInDataExport.zip", { type: "application/zip" }));
    return transfer;
  }, archiveBytes);
  await page.getByTestId("linkedin-upload-dropzone").dispatchEvent("drop", { dataTransfer });
  await expect(page.getByText("Basic_LinkedInDataExport.zip")).toBeVisible();
  await page.getByRole("button", { name: "Analyze profile evidence" }).click();

  await expect(page.getByTestId("linkedin-result-overview").getByText("LinkedIn data export", { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole("heading", { name: "What TalentLaunch understood", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highest-impact improvement", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Paste-ready profile improvements", exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview").getByText(/not an official LinkedIn score/i)).toBeVisible();

  await page.getByText("Priority improvement roadmap", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Path to 90+", exact: true })).toBeVisible();
  await page.getByText("Diagnostics and supporting evidence", { exact: true }).click();
  await expect(page.getByText("Optimization checklist", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Professional branding", exact: true })).toBeVisible();
  await expect(page.getByText("Skill verification", { exact: true })).toBeVisible();
  await page.locator("summary").filter({ hasText: "Compare fresh imports" }).click();
  await expect(page.getByRole("heading", { name: "Analysis history", exact: true })).toBeVisible();
  await expect(page.getByLabel("Mark Headline rewrite helpful")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
});

test("manual LinkedIn profile import produces grounded intelligence", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByRole("button", { name: "Manual paste" }).click();
  await expect(page.getByRole("button", { name: "Manual paste" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Your LinkedIn profile details").fill(`Yash Varpe
Full Stack Developer | React | TypeScript

Summary
I build web applications with React, TypeScript, Node.js, and PostgreSQL using evidence from real projects.

Experience
Software Engineer Intern at Talent Launch
January 2025 - June 2025
Built React and TypeScript workflows.

Skills
React
TypeScript
Node.js
PostgreSQL

Projects
Resume Workbench
Built an ATS checker and editor.`);
  await page.getByRole("button", { name: "Analyze profile evidence" }).click();

  await expect(page.getByTestId("linkedin-result-overview").getByText("Manual profile", { exact: true })).toBeVisible({ timeout: 45_000 });
  await page.getByText("Diagnostics and supporting evidence", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Recruiter search visibility", exact: true })).toBeVisible();
  await expect(page.getByText("Priority improvement roadmap", { exact: true })).toBeVisible();
  await expect(page.getByText(/never overwrites your Base Resume/i)).toBeVisible();
});
