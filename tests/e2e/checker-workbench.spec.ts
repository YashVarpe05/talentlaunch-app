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

  await page.goto("/dashboard/applications");
  const application = await page.evaluate(async () => {
    const res = await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: "Google",
        roleTitle: "Software Engineer Intern",
        jdText:
          "Software Engineer Intern\nWe are looking for a candidate with React, TypeScript, Node.js, PostgreSQL, Playwright, and strong product engineering instincts.",
      }),
    });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()).application as { id: string };
  });

  await page.goto(`/dashboard/checker?applicationId=${application.id}`);
  await expect(page.getByRole("heading", { name: "Resume Checker" })).toBeVisible();
  await expect(page.getByTestId("checker-application-jd-card")).toContainText("Application JD Found");
  await expect(page.getByTestId("checker-application-jd-card")).toContainText("Software Engineer Intern");
  await expect(page.getByTestId("checker-application-jd-card")).toContainText("Google");
  await page.getByTestId("checker-use-application-jd").click();
  await expect(page.getByTestId("checker-job-description")).toHaveValue(/React, TypeScript/);
  await expect(page.getByTestId("checker-target-role")).toHaveValue("Software Engineer Intern");
  const resumeBytes = Array.from(await makeResumeDocx(RESUME_TEXT));

  async function uploadAndRunCheck() {
    if (!(await page.getByTestId("checker-target-role").inputValue())) {
      await page.getByTestId("checker-target-role").fill("Full Stack Developer");
    }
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
    await expect(page.getByRole("button", { name: "Check my resume" })).toBeEnabled();
    await page.getByRole("button", { name: "Check my resume" }).click();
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
  await expect(page.getByText("JD match")).toBeVisible();
  await expect(page.getByTestId("checker-recommendations")).toBeVisible();
  await expect(page.locator("#cat-job_match")).toBeVisible();
  await expect(page.getByText("How this score works", { exact: true })).toBeVisible();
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

  await expect(page.getByTestId("checker-save-draft")).toBeDisabled();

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
