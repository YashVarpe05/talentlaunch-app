import { test, expect } from "@playwright/test";
import { makeResumeDocx, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

const RESUME_TEXT = `Yash Varpe
yashvarpe2005@gmail.com | +91 87660 80040 | linkedin.com/in/yashvarpe | github.com/YashVarpe05

Professional Summary
Frontend engineer building AI products, dashboards, and resume tooling with React, TypeScript, Next.js, Node.js, and PostgreSQL.

Skills
React, TypeScript, Next.js, Node.js, PostgreSQL, Supabase, Tailwind CSS, Playwright, GitHub Actions, AI APIs

Experience
Frontend Developer Intern - Talent Labs | Jan 2025 - Jun 2025 | Remote
- I built dashboard features for 1,200 candidates during the private beta.
- Reduced report load time by 34% by parallelizing API calls and caching static scoring metadata.
- Collaborated with design and backend teams to ship editor workflows, export controls, and analytics events.

Projects
Resume Intelligence Workbench
- Built an ATS-friendly resume checker with section scoring, keyword analysis, and PDF export.
- Added apply-fix buttons that rewrite individual bullets while preserving document structure.

Education
B.Tech in Computer Science | 2026
`;

test("checker upload generates workbench with templates, filters, fixes, and PDF exports", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_ats" });
  await signInAsMockUser(context);

  await page.goto("/dashboard/checker");
  await expect(page.getByRole("heading", { name: "Resume Checker" })).toBeVisible();
  await expect(page.getByText("Upload once. Build your Base Resume.")).toBeVisible();
  await expect(page.getByTestId("checker-target-role")).toHaveCount(0);
  await expect(page.getByTestId("checker-job-description")).toHaveCount(0);
  await expect(page.getByTestId("checker-application-jd-card")).toHaveCount(0);
  await page.getByRole("button", { name: "How it works" }).click();
  const howItWorks = page.getByRole("dialog", { name: "How Base Resume works" });
  const closeDialog = howItWorks.getByRole("button", { name: "Close dialog" });
  await expect(howItWorks).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(closeDialog).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeDialog).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(howItWorks).toBeHidden();
  const resumeBytes = Array.from(await makeResumeDocx(RESUME_TEXT));

  async function uploadAndRunCheck() {
    const dataTransfer = await page.evaluateHandle((bytes) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(bytes)], "checker-resume.docx", {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
      );
      return transfer;
    }, resumeBytes);
    await page.getByTestId("checker-upload-dropzone").dispatchEvent("drop", { dataTransfer });
    await expect(page.getByText("checker-resume.docx")).toBeVisible();
    await expect(page.getByRole("button", { name: "Build my Base Resume" })).toBeEnabled();
    await page.getByRole("button", { name: "Build my Base Resume" }).click();
  }

  await uploadAndRunCheck();
  const loaded = await expect(page.getByTestId("checker-workbench"))
    .toBeVisible({ timeout: 45_000 })
    .then(() => true)
    .catch(() => false);
  if (!loaded) {
    // Next dev can Fast Refresh after the first browser-connected route compile.
    await expect(page.getByRole("heading", { name: "Resume Checker" })).toBeVisible();
    await uploadAndRunCheck();
  }

  await expect(page.getByTestId("checker-workbench")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("resume-report-dashboard")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Keyword analysis/ })).toBeVisible();
  await expect(page.getByTestId("career-profile-completeness")).toBeVisible();
  await expect(page.getByTestId("career-profile-completeness")).toContainText("Base Resume");
  await expect(page.getByTestId("checker-recommendations")).toBeVisible();
  await expect(page.getByText("Category score chart")).toBeVisible();
  await expect(page.getByText("Section scores")).toBeVisible();
  const overviewTab = page.getByTestId("report-tab-overview");
  await overviewTab.focus();
  await overviewTab.press("ArrowRight");
  await expect(page.getByTestId("report-tab-skills")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("report-tab-skills").press("Home");
  await expect(overviewTab).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("resume-report-dashboard").getByTestId("report-explanation-toggle").first().click();
  await expect(page.getByTestId("resume-report-dashboard").getByText("Expected improvement", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("resume-report-dashboard").getByText("Score impact", { exact: true }).first()).toBeVisible();
  await page.getByTestId("report-tab-skills").click();
  await expect(page.getByText("Detected skills")).toBeVisible();
  await page.getByTestId("report-tab-experience").click();
  await expect(page.getByText("Experience coverage")).toBeVisible();
  await page.getByTestId("report-tab-projects").click();
  await expect(page.getByText("Project inventory")).toBeVisible();
  await page.getByTestId("report-tab-education").click();
  await expect(page.getByText("Education review")).toBeVisible();
  await page.getByTestId("report-tab-keywords").click();
  await expect(page.getByText("Missing skills or terms")).toBeVisible();
  await page.getByTestId("report-tab-timeline").click();
  await expect(page.getByText("Resume timeline")).toBeVisible();
  await page.getByTestId("report-tab-roadmap").click();
  await expect(page.getByTestId("checker-recommendation-roadmap")).toBeVisible();
  await page.getByTestId("report-tab-compare").click();
  await expect(page.getByText("No earlier version to compare")).toBeVisible();
  await page.getByTestId("report-tab-overview").click();
  await expect(page.getByText(/ATS compatibility is an estimate/)).toBeVisible();
  await expect(page.getByTestId("report-explanation-toggle").filter({ hasText: "How this score works" })).toBeVisible();
  await expect(page.getByTestId("resume-builder-workspace")).toBeVisible();
  await expect(page.getByTestId("resume-document-page")).toContainText("Yash Varpe");
  await expect(page.getByTestId("resume-document-page")).toContainText("I built dashboard features");

  await page.getByTestId("resume-template-tech-modern").click();
  await expect(page.getByTestId("resume-template-tech-modern")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("resume-inspector-design").click();
  await expect(page.getByTestId("resume-inspector-design")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("resume-inspector-content").click();
  await expect(page.getByTestId("resume-inspector-content")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Move Skills up" })).toBeVisible();
  await page.getByTestId("resume-inspector-template").click();

  await page.getByTestId("checker-filter-warning").click();
  await expect(page.getByTestId("checker-filter-warning")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("checker-filter-all").click();

  const evidenceRow = page
    .getByTestId("checker-evidence-fix-row")
    .filter({ hasText: "I built dashboard features" });
  await expect(evidenceRow).toBeVisible();
  await evidenceRow.getByRole("button", { name: "Apply exact line" }).click();
  await expect(page.getByTestId("resume-document-page")).toContainText("Built dashboard features");
  await expect(page.getByTestId("resume-document-page")).not.toContainText("I built dashboard features");

  await page.getByTestId("checker-reanalyze-draft").click();
  await expect(page.getByText(/Draft re-analyzed at \d+\/100/)).toBeVisible({ timeout: 45_000 });

  const studio = page.getByTestId("resume-improvement-studio");
  await expect(studio).toBeVisible();
  await studio.getByRole("textbox", { name: "Confirmed details" }).fill("served 1,200 candidates and reduced load time by 34%");
  const recommendationSelect = studio.locator("select").first();
  const recommendationCount = await recommendationSelect.locator("option").count();
  let canAccept = false;
  for (let index = 0; index < recommendationCount; index += 1) {
    await recommendationSelect.selectOption({ index });
    await studio.getByTestId("improvement-generate").click();
    await expect(studio.getByTestId("improvement-diff-viewer")).toBeVisible({ timeout: 30_000 });
    canAccept = await studio.getByTestId("improvement-accept").isEnabled();
    if (canAccept) break;
  }
  expect(canAccept).toBe(true);
  await studio.getByTestId("improvement-accept").click();
  await expect(studio.getByTestId("improvement-accept")).toContainText("Accepted into Draft");
  await expect(page.getByText(/AI suggestion accepted into the Resume Draft/)).toBeVisible();

  await expect(page.getByTestId("checker-save-draft")).toBeDisabled();
  await expect(page.getByTestId("checker-start-interview")).toBeDisabled();

  const reportDownload = page.waitForEvent("download");
  await page.getByTestId("checker-export-report").click();
  expect((await reportDownload).suggestedFilename()).toBe("resume-checker-report.pdf");

  const resumeDownload = page.waitForEvent("download");
  await page.getByTestId("checker-download-resume").click();
  expect((await resumeDownload).suggestedFilename()).toBe("fixed-resume.pdf");

  const docxDownload = page.waitForEvent("download");
  await page.getByTestId("checker-download-docx").click();
  expect((await docxDownload).suggestedFilename()).toBe("fixed-resume.docx");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("checker-workbench")).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
});
