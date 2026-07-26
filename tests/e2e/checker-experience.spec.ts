import { expect, test } from "@playwright/test";
import { makeResumeDocx, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(180_000);

const RESUME_TEXT = `Avery Morgan
avery.morgan@example.com | +1 202-555-0147 | github.com/avery-morgan-example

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

test("Resume Check moves from upload to truthful analysis and the direct report workspace", async ({ page, context }) => {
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
  const reportBreakdown = page.getByRole("region", { name: "Resume report breakdown" });
  const report = reportBreakdown.getByTestId("enhancv-report");
  const scoreSidebar = report.getByTestId("report-score-sidebar");
  await expect(report).toBeVisible();
  await expect(scoreSidebar.getByText("Your Score")).toBeVisible();
  await expect(scoreSidebar).toHaveAttribute("data-finding-count", /\d+/);
  expect(Number(await scoreSidebar.getAttribute("data-finding-count"))).toBeGreaterThan(0);
  await expect(report.getByText(/evidence coverage/i).first()).toBeVisible();

  const reviewAction = report.getByRole("button", { name: "Review this in the resume editor" }).first();
  await expect(reviewAction).toBeEnabled();
  await reviewAction.click();
  await expect(page.locator('article[id^="resume-check-"]:focus')).toBeVisible();

  const editor = page.getByTestId("resume-builder-workspace");
  await editor.scrollIntoViewIfNeeded();
  await expect(editor).toBeInViewport();

  await page.setViewportSize({ width: 390, height: 844 });
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(horizontalOverflow).toBe(false);
  await expect(report).toBeVisible();
});
