import { expect, test } from "@playwright/test";
import { makeResumeDocx, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(180_000);

const RESUME_TEXT = `Yash Varpe
yashvarpe2005@gmail.com | +91 87660 80040 | github.com/YashVarpe05

Professional Summary
Frontend engineer building reliable career products with React and TypeScript.

Skills
React, TypeScript, Next.js, Playwright

Experience
Frontend Developer Intern | Talent Labs | Jan 2025 - Jun 2025
- Built dashboard workflows for candidates.

Projects
Resume Intelligence Workbench
- Built a Resume checker with section scoring and PDF export.

Education
B.Tech in Computer Science | 2026`;

test("Resume Check moves from upload to truthful analysis and a guided report reveal", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_ats" });
  await signInAsMockUser(context);

  let delayAnalysis = true;
  await page.route("**/api/resume/check", async (route) => {
    if (delayAnalysis && route.request().method() === "POST") {
      delayAnalysis = false;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    await route.continue();
  });

  await page.goto("/dashboard/checker");
  const dropzone = page.getByTestId("checker-upload-dropzone");
  await expect(dropzone).toHaveAttribute("data-state", "empty");
  await expect(dropzone.getByText("Drop your Resume to begin")).toBeVisible();

  const resume = await makeResumeDocx(RESUME_TEXT);
  await page.getByTestId("checker-resume-input").setInputFiles({
    name: "product-experience-resume.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: resume,
  });
  await expect(dropzone).toHaveAttribute("data-state", "ready");
  await expect(dropzone.getByText("Validated and ready")).toBeVisible();

  await page.getByRole("button", { name: /Build my Base Resume|Analyze updated Resume/ }).click();
  const analysis = page.getByTestId("checker-analysis-state");
  await expect(analysis).toBeVisible();
  await expect(analysis.getByText("Resume intelligence in progress")).toBeVisible();
  await expect(analysis.getByText(/Base Resume and report|New version and report/)).toBeVisible();
  await expect(analysis.getByText("Next", { exact: true })).toBeVisible();

  await expect(page.getByTestId("checker-workbench")).toBeVisible({ timeout: 60_000 });
  const reveal = page.getByTestId("checker-report-reveal");
  await expect(reveal).toBeVisible();
  await expect(reveal.getByText("Analysis complete")).toBeVisible();
  await expect(reveal.getByText("Highest-value improvements")).toBeVisible();
  await expect(reveal.getByText("Evidence coverage")).toBeVisible();
  await expect(page.getByTestId("checker-review-first-fix")).toBeEnabled();

  await reveal.getByRole("button", { name: "Open editable Resume" }).click();
  await expect(page.getByTestId("resume-builder-workspace")).toBeInViewport();

  await page.setViewportSize({ width: 390, height: 844 });
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(horizontalOverflow).toBe(false);
  await expect(reveal).toBeVisible();
});
