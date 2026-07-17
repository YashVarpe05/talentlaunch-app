import { test, expect } from "@playwright/test";
import { makeResumeDocx, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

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
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: (data: ShareData) => Boolean(data.files?.length),
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: ShareData) => {
        (window as Window & { __reportShare?: { title: string; fileCount: number } }).__reportShare = {
          title: data.title ?? "",
          fileCount: data.files?.length ?? 0,
        };
      },
    });
  });

  await page.goto("/dashboard/checker");
  await expect(page.getByRole("heading", { name: "Resume Checker" })).toBeVisible();
  await expect(page.getByText(/Upload once\. Build your Base Resume\.|Update your Base Resume\./)).toBeVisible();
  await expect(page.getByTestId("checker-target-role")).toHaveCount(0);
  await expect(page.getByTestId("checker-job-description")).toHaveCount(0);
  await expect(page.getByTestId("checker-application-jd-card")).toHaveCount(0);
  const targetJobDisclosure = page.getByRole("button", { name: /Add a target job/ });
  await expect(targetJobDisclosure).toHaveAttribute("aria-controls", "checker-job-context");
  await targetJobDisclosure.click();
  await expect(page.getByTestId("checker-target-role")).toBeVisible();
  await expect(page.getByTestId("checker-job-description")).toBeVisible();
  await page.getByRole("button", { name: "Close target job fields" }).click();
  await expect(page.getByTestId("checker-target-role")).toHaveCount(0);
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

  const invalidTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["not a resume"], "resume.txt", { type: "text/plain" }));
    return transfer;
  });
  await page.getByTestId("checker-upload-dropzone").dispatchEvent("drop", { dataTransfer: invalidTransfer });
  await expect(page.getByText("Only PDF and DOCX Resume files are supported.")).toBeVisible();
  await expect(page.locator("#checker-resume-error")).toBeVisible();
  await expect(page.getByTestId("checker-resume-input")).toHaveAttribute("aria-invalid", "true");
  const analyzeButton = page.getByRole("button", { name: /Build my Base Resume|Analyze updated Resume/ });
  await expect(analyzeButton).toHaveAttribute("type", "submit");
  await expect(analyzeButton).toBeDisabled();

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
    await expect(page.locator("#checker-resume-error")).toHaveCount(0);
    await expect(page.getByTestId("checker-resume-input")).toHaveAttribute("aria-invalid", "false");
    await expect(page.getByRole("button", { name: /Build my Base Resume|Analyze updated Resume/ })).toBeEnabled();
    await page.getByRole("button", { name: /Build my Base Resume|Analyze updated Resume/ }).click();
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
  await expect(page.getByRole("heading", { name: "Resume report" })).toBeVisible();
  await expect(page.getByTestId("checker-draft-save-status")).toHaveAttribute("role", "status");
  await expect(page.getByTestId("checker-draft-save-status")).toContainText(/All changes saved|Session draft/);
  const reportNavigation = page.getByTestId("checker-report-navigation");
  await expect(reportNavigation).toBeVisible();
  await expect(reportNavigation.getByRole("link", { name: "Report details" })).toHaveAttribute("href", "#report-overview");
  await expect(reportNavigation.getByRole("link", { name: "Fix and edit" })).toHaveAttribute("href", "#report-diagnostics");
  await expect(reportNavigation.getByRole("link", { name: "Improve Resume" })).toHaveAttribute("href", "#report-improvements");
  const priorityAction = page.getByTestId("checker-priority-action");
  await expect(priorityAction).toBeVisible();
  await expect(priorityAction).toContainText("Start here");
  await expect(priorityAction).toContainText("Estimated score impact");
  await priorityAction.getByTestId("report-explanation-toggle").click();
  await expect(priorityAction.getByText("What", { exact: true })).toBeVisible();
  await expect(priorityAction.getByText("Why", { exact: true })).toBeVisible();
  await expect(priorityAction.getByText("Expected improvement", { exact: true })).toBeVisible();
  await expect(priorityAction.getByText("Evidence", { exact: true })).toBeVisible();
  await expect(priorityAction.getByText("Score impact", { exact: true })).toBeVisible();
  await priorityAction.getByRole("button", { name: "Open guided improvement" }).click();
  await expect(page.locator("#report-improvements")).toBeInViewport();
  await expect(page.getByTestId("resume-improvement-studio")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("resume-report-dashboard")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Report details" })).toBeVisible();
  await expect(page.getByText("ATS compatibility", { exact: true })).toBeVisible();
  await expect(page.getByTestId("report-tab-keywords")).toContainText("Role match");
  await expect(page.getByTestId("report-tab-roadmap")).toContainText("Action plan");
  await expect(page.getByTestId("report-tab-compare")).toContainText("Versions");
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
  await expect(page.getByTestId("resume-builder-workspace")).toBeVisible();
  await expect(page.getByTestId("resume-document-page")).toContainText("Yash Varpe");
  await expect(page.getByTestId("resume-document-page")).toContainText("I built dashboard features");

  const desktopFixLayout = await page.getByTestId("checker-fix-workspace").evaluate((workspace) => {
    const diagnostic = workspace.querySelector<HTMLElement>('[data-testid="checker-diagnostic-panel"]');
    const builder = workspace.querySelector<HTMLElement>('[data-testid="resume-builder-workspace"]');
    const scoreRail = workspace.querySelector<HTMLElement>('[data-testid="checker-score-rail"]');
    if (!diagnostic || !builder || !scoreRail) throw new Error("Fix workspace panels are missing.");
    const diagnosticRect = diagnostic.getBoundingClientRect();
    const builderRect = builder.getBoundingClientRect();
    return {
      diagnosticTop: diagnosticRect.top,
      diagnosticRight: diagnosticRect.right,
      builderTop: builderRect.top,
      builderLeft: builderRect.left,
      scoreRailDisplay: getComputedStyle(scoreRail).display,
    };
  });
  expect(Math.abs(desktopFixLayout.diagnosticTop - desktopFixLayout.builderTop)).toBeLessThan(8);
  expect(desktopFixLayout.builderLeft).toBeGreaterThanOrEqual(desktopFixLayout.diagnosticRight);
  expect(desktopFixLayout.scoreRailDisplay).toBe("none");

  const inspectorToggle = page.getByTestId("resume-inspector-toggle");
  if (await inspectorToggle.isVisible()) {
    await expect(inspectorToggle).toHaveAttribute("aria-expanded", "false");
    await inspectorToggle.click();
    await expect(inspectorToggle).toHaveAttribute("aria-expanded", "true");
  }
  await expect(page.getByTestId("resume-builder-inspector")).toBeVisible();

  const diagnosticPanel = page.getByTestId("checker-diagnostic-panel");
  await expect(diagnosticPanel).toContainText("Rule-based only. No facts added.");
  await expect(diagnosticPanel.getByTestId("checker-apply-safe-fixes")).toContainText(/Apply \d+ local fix/);

  const inspectorLayout = await page.getByTestId("resume-builder-workspace").evaluate((builder) => {
    const canvas = builder.querySelector<HTMLElement>(".resume-builder-canvas");
    const inspector = builder.querySelector<HTMLElement>('[data-testid="resume-builder-inspector"]');
    const toggle = builder.querySelector<HTMLElement>('[data-testid="resume-inspector-toggle"]');
    if (!canvas || !inspector || !toggle) throw new Error("Resume builder controls are missing.");
    const builderRect = builder.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const inspectorRect = inspector.getBoundingClientRect();
    return {
      builderWidth: builderRect.width,
      builderRight: builderRect.right,
      canvasRight: canvasRect.right,
      inspectorLeft: inspectorRect.left,
      inspectorRight: inspectorRect.right,
      inspectorPosition: getComputedStyle(inspector).position,
      toggleDisplay: getComputedStyle(toggle).display,
    };
  });
  if (inspectorLayout.builderWidth >= 920) {
    expect(inspectorLayout.inspectorLeft).toBeGreaterThanOrEqual(inspectorLayout.canvasRight - 1);
    expect(inspectorLayout.inspectorPosition).toBe("sticky");
    expect(inspectorLayout.toggleDisplay).toBe("none");
  } else {
    expect(inspectorLayout.inspectorPosition).toBe("absolute");
    expect(inspectorLayout.inspectorRight).toBeLessThanOrEqual(inspectorLayout.builderRight + 1);
    expect(inspectorLayout.toggleDisplay).not.toBe("none");
  }

  await page.getByTestId("resume-template-tech-modern").click();
  await expect(page.getByTestId("resume-template-tech-modern")).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("resume-inspector-template").focus();
  await page.getByTestId("resume-inspector-template").press("ArrowRight");
  await expect(page.getByTestId("resume-inspector-design")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("resume-inspector-design").press("End");
  await expect(page.getByTestId("resume-inspector-content")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("button", { name: "Move Skills up" })).toBeVisible();
  await page.getByTestId("resume-inspector-content").press("Home");
  await expect(page.getByTestId("resume-inspector-template")).toHaveAttribute("aria-selected", "true");

  await page.getByTestId("checker-filter-warning").click();
  await expect(page.getByTestId("checker-filter-warning")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("checker-filter-warning")).toHaveAttribute("aria-label", /Warnings: \d+ checks/);
  await page.getByTestId("checker-filter-all").click();

  const evidenceRow = page
    .getByTestId("checker-evidence-fix-row")
    .filter({ hasText: "I built dashboard features" });
  await expect(evidenceRow).toBeVisible();
  await expect(evidenceRow.getByTestId("checker-fix-mode")).toContainText("Rule-based edit");
  await expect(evidenceRow.getByTestId("checker-fix-preview-before")).toContainText("I built dashboard features");
  await expect(evidenceRow.getByTestId("checker-fix-preview-after")).toContainText("Built dashboard features");
  await expect(evidenceRow.getByRole("button", { name: "Review AI rewrite" })).toBeVisible();
  await evidenceRow.getByRole("button", { name: "Apply local fix" }).click();
  await expect(page.getByTestId("resume-document-page")).toContainText("Built dashboard features");
  await expect(page.getByTestId("resume-document-page")).not.toContainText("I built dashboard features");

  await page.getByTestId("checker-reanalyze-draft").click();
  const scoreChange = page.getByTestId("checker-score-change");
  await expect(scoreChange).toBeVisible({ timeout: 45_000 });
  await expect(scoreChange).toContainText("Resume Quality updated");
  await expect(scoreChange).toHaveAttribute("role", "status");
  await expect(scoreChange).toHaveAttribute("aria-live", "polite");

  const studio = page.getByTestId("resume-improvement-studio");
  await expect(studio).toBeVisible();
  await expect(studio.getByTestId("improvement-diff-viewer")).toBeVisible({ timeout: 30_000 });
  await studio.getByText("Add supporting details (optional)").click();
  await studio.getByRole("textbox", { name: "Outcome" }).fill("Reduced report load time by 34%.");
  await studio.getByRole("textbox", { name: "Scope" }).fill("Served 1,200 candidates during the private beta.");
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
  await expect(studio.getByTestId("improvement-accept")).toContainText("Applied to Draft");
  await expect(studio.getByTestId("improvement-applied")).toContainText("session draft");

  await expect(page.getByTestId("checker-save-draft")).toBeDisabled();
  await expect(page.getByTestId("checker-start-interview")).toBeDisabled();

  await page.getByTestId("checker-share-report").click();
  await expect(page.getByText("Report PDF shared from your device.")).toBeVisible({ timeout: 30_000 });
  const sharedReport = await page.evaluate(() => (window as Window & { __reportShare?: { title: string; fileCount: number } }).__reportShare);
  expect(sharedReport).toEqual({ title: "TalentLaunch Resume Report", fileCount: 1 });

  const reportDownload = page.waitForEvent("download");
  await page.getByTestId("checker-export-report").click();
  expect((await reportDownload).suggestedFilename()).toBe("resume-checker-report.pdf");

  const resumeDownload = page.waitForEvent("download");
  await page.getByTestId("checker-download-resume").click();
  expect((await resumeDownload).suggestedFilename()).toBe("fixed-resume.pdf");

  const docxDownload = page.waitForEvent("download");
  await page.getByTestId("checker-download-docx").click();
  expect((await docxDownload).suggestedFilename()).toBe("fixed-resume.docx");

  await page.setViewportSize({ width: 2200, height: 1000 });
  const wideBuilderLayout = await page.getByTestId("resume-builder-workspace").evaluate((builder) => {
    const canvas = builder.querySelector<HTMLElement>(".resume-builder-canvas");
    const inspector = builder.querySelector<HTMLElement>('[data-testid="resume-builder-inspector"]');
    const toggle = builder.querySelector<HTMLElement>('[data-testid="resume-inspector-toggle"]');
    if (!canvas || !inspector || !toggle) throw new Error("Resume builder controls are missing.");
    return {
      builderWidth: builder.getBoundingClientRect().width,
      canvasRight: canvas.getBoundingClientRect().right,
      inspectorLeft: inspector.getBoundingClientRect().left,
      inspectorPosition: getComputedStyle(inspector).position,
      toggleDisplay: getComputedStyle(toggle).display,
    };
  });
  expect(wideBuilderLayout.builderWidth).toBeGreaterThanOrEqual(920);
  expect(wideBuilderLayout.inspectorLeft).toBeGreaterThanOrEqual(wideBuilderLayout.canvasRight - 1);
  expect(wideBuilderLayout.inspectorPosition).toBe("sticky");
  expect(wideBuilderLayout.toggleDisplay).toBe("none");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("checker-workbench")).toBeVisible();
  const mobileFixLayout = await page.getByTestId("checker-fix-workspace").evaluate((workspace) => {
    const diagnostic = workspace.querySelector<HTMLElement>('[data-testid="checker-diagnostic-panel"]');
    const builder = workspace.querySelector<HTMLElement>('[data-testid="resume-builder-workspace"]');
    const scoreRail = workspace.querySelector<HTMLElement>('[data-testid="checker-score-rail"]');
    if (!diagnostic || !builder || !scoreRail) throw new Error("Fix workspace panels are missing.");
    return {
      diagnosticTop: diagnostic.getBoundingClientRect().top,
      builderTop: builder.getBoundingClientRect().top,
      scoreRailDisplay: getComputedStyle(scoreRail).display,
    };
  });
  expect(mobileFixLayout.builderTop).toBeGreaterThan(mobileFixLayout.diagnosticTop);
  expect(mobileFixLayout.scoreRailDisplay).toBe("none");

  const closeInspector = page.getByRole("button", { name: "Close resume inspector" });
  if (!(await closeInspector.isVisible())) {
    await inspectorToggle.click();
  }
  await expect(closeInspector).toBeVisible();
  await closeInspector.click();
  await expect(page.getByTestId("resume-builder-inspector")).toBeHidden();
  await expect(inspectorToggle).toHaveAttribute("aria-expanded", "false");
  await expect(inspectorToggle).toBeFocused();
  await inspectorToggle.click();
  await expect(page.getByTestId("resume-builder-inspector")).toBeVisible();
  await page.getByTestId("resume-inspector-template").press("Escape");
  await expect(page.getByTestId("resume-builder-inspector")).toBeHidden();
  await expect(inspectorToggle).toBeFocused();

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("resume-document-page")).toContainText("Yash Varpe");
  const qualityMap = page.getByRole("button", { name: /Quality map/ });
  await expect(qualityMap).toBeVisible();

  const selectedResumeBlock = page.getByTestId("resume-document-page").locator(".resume-tiptap [data-resume-id]").first();
  await page.getByTestId("resume-document-page").locator(".resume-tiptap").evaluate((editor) => {
    const block = editor.querySelector<HTMLElement>("[data-resume-id]");
    if (!block) throw new Error("Editable Resume block is missing.");
    const range = document.createRange();
    range.selectNodeContents(block);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    block.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  const inlineToolbar = page.getByTestId("resume-inline-ai-toolbar");
  await expect(inlineToolbar).toBeVisible();
  await expect(inlineToolbar.getByRole("button", { name: "Bold selected text" })).toBeVisible();
  await expect(selectedResumeBlock).toHaveAttribute("data-editor-active", "true");

  await qualityMap.click();
  await expect(page.getByTestId("resume-document-page")).toHaveAttribute("data-quality-map", "off");
  await qualityMap.click();
  await expect(page.getByTestId("resume-document-page")).toHaveAttribute("data-quality-map", "on");

  await page.setViewportSize({ width: 390, height: 844 });
  const builderHasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(builderHasHorizontalOverflow).toBe(false);
});
