import { expect, test } from "@playwright/test";
import type { CanonicalResumeDocument } from "../../src/lib/resume-foundation";
import type { ResumeBuilderSettings } from "../../src/lib/resume-templates";
import {
  gotoWithDevRetry,
  MIN_TAP_TARGET_PX,
  seedMockPlans,
  signInAsMockUser,
} from "./helpers";

const STRUCTURED_BUILDER_USER_ID = "test_playwright_structured_builder";

type BuilderSaveRequest = {
  baseVersionId: string;
  title: string;
  markdown: string;
  document: CanonicalResumeDocument;
  source: "document" | "markdown";
  expectedRevision: number;
  activeVariantId: string | null;
  targetRole: string;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
};

test.setTimeout(180_000);

test("structured Resume editor preserves identity, accessibility, and autosave recovery", async ({
  page,
  context,
}) => {
  seedMockPlans({ [STRUCTURED_BUILDER_USER_ID]: "resume_ats" });
  await signInAsMockUser(context, STRUCTURED_BUILDER_USER_ID);
  await page.setViewportSize({ width: 1_600, height: 1_000 });

  let serverRevision = 0;
  const saveRequests: BuilderSaveRequest[] = [];
  const receivedRevisions: Array<{ expected: number; current: number }> = [];
  const builderPostModes: string[] = [];

  await page.route("**/api/v1/resume-builder", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const body = request.postDataJSON() as { mode?: string };
      builderPostModes.push(body.mode ?? "analyze");
      await route.continue();
      return;
    }
    if (request.method() !== "PUT") {
      await route.continue();
      return;
    }

    const body = request.postDataJSON() as BuilderSaveRequest;
    saveRequests.push(structuredClone(body));
    receivedRevisions.push({
      expected: body.expectedRevision,
      current: serverRevision,
    });
    serverRevision += 1;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          id: "draft-e2e",
          baseResumeId: "resume-e2e",
          baseVersionId: body.baseVersionId,
          title: body.title,
          markdown: body.markdown,
          document: body.document,
          settings: body.settings,
          hiddenSections: body.hiddenSections,
          revision: serverRevision,
          activeVariantId: body.activeVariantId,
          targetRole: body.targetRole || null,
          updatedAt: new Date().toISOString(),
        },
      }),
    });
  });

  await gotoWithDevRetry(page, "/dashboard/builder");
  await expect(page.getByTestId("standalone-resume-builder")).toBeVisible();
  await expect(page.locator("[data-shell-ready='true']")).toBeVisible();

  const workspaceViews = page.getByRole("navigation", {
    name: "Builder workspace views",
  });
  if (await workspaceViews.isVisible()) {
    await workspaceViews.getByRole("button", {
      name: "Outline",
      exact: true,
    }).click();
  }
  await page.getByRole("button", {
    name: /^Experience, .*Alt plus arrow keys reorder\.$/i,
  }).click();

  const structured = page.getByTestId("builder-structured-content");
  const tablist = structured.getByRole("tablist", {
    name: "Resume content sections",
  });
  const experienceTab = tablist.getByRole("tab", { name: /^Experience/ });
  const projectsTab = tablist.getByRole("tab", { name: /^Projects/ });

  await expect(structured).toBeVisible();
  await expect(experienceTab).toHaveAttribute("aria-selected", "true");
  await experienceTab.focus();
  await experienceTab.press("ArrowRight");
  await expect(projectsTab).toHaveAttribute("aria-selected", "true");
  await expect(projectsTab).toBeFocused();

  const projectsTabId = await projectsTab.getAttribute("id");
  const projectsPanelId = await projectsTab.getAttribute("aria-controls");
  expect(projectsTabId).toBeTruthy();
  expect(projectsPanelId).toBeTruthy();
  const projectsPanel = page.locator(`#${projectsPanelId}`);
  await expect(projectsPanel).toHaveAttribute(
    "aria-labelledby",
    projectsTabId ?? "",
  );

  const cards = structured.locator("article.structured-entry");
  await expect(cards).toHaveCount(2);
  const initialTitles = await cards
    .locator(".structured-entry-summary strong")
    .allTextContents();
  expect(new Set(initialTitles).size).toBe(2);

  const saveStatus = page.locator("[data-save-state]").first();
  const savesBeforeBlankEntry = saveRequests.length;
  await structured.getByRole("button", { name: "Add project" }).click();
  await expect(cards).toHaveCount(3);

  const blankCard = cards.last();
  const blankProjectName = blankCard.getByLabel("Project name");
  await expect(blankProjectName).toBeFocused();
  await expect(structured.locator(".structured-editor-warning")).toContainText(
    "Project entries cannot be empty.",
  );
  await expect(saveStatus).toHaveAttribute("data-save-state", "unsaved");

  // The invalid-draft gate runs after the 1.2 second autosave debounce.
  await page.waitForTimeout(1_500);
  expect(saveRequests).toHaveLength(savesBeforeBlankEntry);

  const addedProjectName = "Structured Editor Journey";
  await blankProjectName.fill(addedProjectName);
  await expect
    .poll(() => saveRequests.length, { timeout: 15_000 })
    .toBe(savesBeforeBlankEntry + 1);
  await expect(saveStatus).toHaveAttribute(
    "data-save-state",
    /^saved(?:_just_now)?$/,
  );

  const completedSave = saveRequests.at(-1);
  expect(completedSave?.source).toBe("document");
  expect(completedSave?.expectedRevision).toBe(0);
  expect(
    completedSave?.document.projects?.some(
      (project) => project.name === addedProjectName,
    ),
  ).toBe(true);
  expect(completedSave?.markdown).toContain(addedProjectName);

  const firstTitle = initialTitles[0];
  const secondTitle = initialTitles[1];
  const savesBeforeMove = saveRequests.length;
  await cards.nth(1).getByRole("button", {
    name: `Move ${secondTitle} up`,
  }).click();
  await expect(
    cards.locator(".structured-entry-summary strong"),
  ).toHaveText([secondTitle, firstTitle, addedProjectName]);
  await expect
    .poll(() => saveRequests.length, { timeout: 15_000 })
    .toBe(savesBeforeMove + 1);
  expect(
    saveRequests.at(-1)?.document.projects?.map((project) => project.name),
  ).toEqual([secondTitle, firstTitle, addedProjectName]);

  const savesBeforeDuplicate = saveRequests.length;
  await cards.first().getByRole("button", {
    name: `Duplicate ${secondTitle}`,
  }).click();
  await expect(cards).toHaveCount(4);

  const duplicatedCard = cards.nth(1);
  const duplicatedProjectName = duplicatedCard.getByLabel("Project name");
  await expect(duplicatedProjectName).toBeFocused();
  const entryIds = await cards.evaluateAll((entries) =>
    entries.map((entry) => entry.getAttribute("data-entry-id")),
  );
  expect(entryIds.every(Boolean)).toBe(true);
  expect(new Set(entryIds).size).toBe(entryIds.length);

  const copyTitle = `${secondTitle} Copy`;
  await duplicatedProjectName.fill(copyTitle);
  await expect
    .poll(() => saveRequests.length, { timeout: 15_000 })
    .toBe(savesBeforeDuplicate + 1);
  expect(
    saveRequests.at(-1)?.document.projects?.map((project) => project.name),
  ).toEqual([secondTitle, copyTitle, firstTitle, addedProjectName]);

  const copiedEntryId = await duplicatedCard.getAttribute("data-entry-id");
  expect(copiedEntryId).toBeTruthy();
  await duplicatedCard.getByRole("button", {
    name: `Remove ${copyTitle}`,
  }).click();

  const removeDialog = page.getByRole("dialog", {
    name: "Remove resume entry",
  });
  await expect(removeDialog).toBeVisible();
  await expect(removeDialog).toContainText(
    "Undo restores only this entry",
  );
  await removeDialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(removeDialog).toBeHidden();
  await expect(cards).toHaveCount(3);
  await expect(
    structured.locator(`article[data-entry-id="${copiedEntryId}"]`),
  ).toHaveCount(0);

  const editedAfterDeleteCard = cards.last();
  const editedAfterDeleteSummary = editedAfterDeleteCard.locator(
    ".structured-entry-summary",
  );
  if (await editedAfterDeleteSummary.getAttribute("aria-expanded") !== "true") {
    await editedAfterDeleteSummary.click();
  }
  const editedAfterDeleteField = editedAfterDeleteCard.getByLabel(
    "Project name",
  );
  const editedAfterDeleteName = `${addedProjectName} Revised`;
  await editedAfterDeleteField.fill(editedAfterDeleteName);

  await structured.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(cards).toHaveCount(4);
  const restoredCard = structured.locator(
    `article[data-entry-id="${copiedEntryId}"]`,
  );
  await expect(restoredCard).toHaveCount(1);
  await expect(restoredCard.getByLabel("Project name")).toBeFocused();
  await expect(editedAfterDeleteField).toHaveValue(editedAfterDeleteName);

  await expect.poll(() => {
    const projects = saveRequests.at(-1)?.document.projects ?? [];
    return projects.some((project) => project.name === copyTitle)
      && projects.some((project) => project.name === editedAfterDeleteName);
  }, { timeout: 15_000 }).toBe(true);
  const savedAfterUndo = saveRequests.at(-1)?.document.projects ?? [];
  expect(savedAfterUndo.some((project) => project.name === copyTitle)).toBe(true);
  expect(
    savedAfterUndo.some((project) => project.name === editedAfterDeleteName),
  ).toBe(true);

  const restoredSummary = restoredCard.locator(".structured-entry-summary");
  await expect(restoredSummary).toHaveAttribute("aria-expanded", "true");
  const restoredBodyId = await restoredSummary.getAttribute("aria-controls");
  expect(restoredBodyId).toBeTruthy();
  await restoredSummary.click();
  await expect(restoredSummary).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(`#${restoredBodyId}`)).toBeHidden();

  const cardForOfflineEdit = cards.first();
  const cardForOfflineSummary = cardForOfflineEdit.locator(
    ".structured-entry-summary",
  );
  if (await cardForOfflineSummary.getAttribute("aria-expanded") !== "true") {
    await cardForOfflineSummary.click();
  }
  const offlineField = cardForOfflineEdit.getByLabel("Project name");
  const offlineValue = `${await offlineField.inputValue()} Offline Revision`;
  const savesBeforeOfflineEdit = saveRequests.length;

  await context.setOffline(true);
  await offlineField.fill(offlineValue);
  await expect(saveStatus).toHaveAttribute("data-save-state", "offline");
  await page.waitForTimeout(1_500);
  expect(saveRequests).toHaveLength(savesBeforeOfflineEdit);

  await context.setOffline(false);
  await expect
    .poll(() => saveRequests.length, { timeout: 15_000 })
    .toBeGreaterThan(savesBeforeOfflineEdit);
  await expect(saveStatus).toHaveAttribute(
    "data-save-state",
    /^saved(?:_just_now)?$/,
  );
  expect(
    saveRequests.at(-1)?.document.projects?.some(
      (project) => project.name === offlineValue,
    ),
  ).toBe(true);

  const inspector = page.getByTestId("builder-contextual-inspector");
  await inspector
    .locator(".builder-inspector-tabs")
    .getByRole("button", { name: "Review", exact: true })
    .click();

  const liveReview = inspector.getByTestId("builder-live-review");
  await expect(liveReview).toBeVisible({ timeout: 30_000 });
  await expect(liveReview).toHaveAttribute("aria-busy", "false", {
    timeout: 30_000,
  });

  const nextRecommendation = liveReview.locator(
    '[data-testid="builder-recommendation"][data-priority="next"]',
  );
  await expect(nextRecommendation).toBeVisible();
  await nextRecommendation
    .getByRole("button", { name: "Start fix", exact: true })
    .click();

  let studio = inspector.getByTestId("resume-improvement-studio");
  await expect(studio).toBeVisible();
  const recommendationSelect = studio.locator("select").first();
  const recommendationValues = await recommendationSelect.count()
    ? await recommendationSelect.locator("option").evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value),
    )
    : [];
  const selectedRecommendationValue = recommendationValues.length
    ? await recommendationSelect.inputValue()
    : null;
  const recommendationOrder = selectedRecommendationValue
    ? [
      selectedRecommendationValue,
      ...recommendationValues.filter(
        (value) => value !== selectedRecommendationValue,
      ),
    ]
    : [null];
  let canAccept = false;

  for (const [index, recommendationValue] of recommendationOrder.entries()) {
    studio = inspector.getByTestId("resume-improvement-studio");
    if (index > 0 && recommendationValue) {
      await studio.locator("select").first().selectOption(recommendationValue);
      studio = inspector.getByTestId("resume-improvement-studio");
      await expect(studio).toBeVisible();
    }

    const outcome = studio.getByRole("textbox", { name: "Outcome" });
    if (!await outcome.isVisible()) {
      await studio
        .locator("summary")
        .filter({ hasText: /Add (?:a supporting fact|supporting details)/ })
        .click();
    }
    await outcome.fill("Improved recruiter review clarity.");
    await studio
      .getByRole("textbox", { name: "Scope" })
      .fill("Used across the structured Resume workflow.");

    const generate = studio.getByTestId("improvement-generate");
    if (!await generate.isEnabled()) continue;
    await generate.click();
    await expect(studio.getByTestId("improvement-diff-viewer")).toBeVisible({
      timeout: 30_000,
    });
    canAccept = await studio.getByTestId("improvement-accept").isEnabled();
    if (canAccept) break;
  }

  expect(canAccept).toBe(true);
  const savesBeforeAcceptedImprovement = saveRequests.length;
  const markdownBeforeAcceptedImprovement = saveRequests.at(-1)?.markdown;
  await studio.getByTestId("improvement-accept").click();
  await expect(studio.getByTestId("improvement-accept")).toContainText(
    "Applied to Draft",
  );
  await expect(studio.getByTestId("improvement-applied")).toContainText(
    "approved change",
  );

  await expect
    .poll(() => saveRequests.length, { timeout: 20_000 })
    .toBeGreaterThan(savesBeforeAcceptedImprovement);
  await expect(saveStatus).toHaveAttribute(
    "data-save-state",
    /^saved(?:_just_now)?$/,
  );
  expect(saveRequests.at(-1)?.markdown).not.toBe(
    markdownBeforeAcceptedImprovement,
  );

  await studio
    .getByRole("button", { name: "Back to improvement queue" })
    .click();
  await expect
    .poll(() => builderPostModes.filter((mode) => mode === "verify_exports").length, {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);

  const exportVerification = inspector.getByTestId(
    "builder-export-verification",
  );
  await expect(exportVerification).toBeVisible({ timeout: 60_000 });
  await expect(
    exportVerification.getByRole("definition").filter({ hasText: "Certified" }),
  ).toHaveCount(2);
  await expect(
    exportVerification.locator('[aria-label="Draft and export scores"]'),
  ).toContainText("PDF");
  await expect(
    exportVerification.locator('[aria-label="Draft and export scores"]'),
  ).toContainText("DOCX");

  expect(receivedRevisions.map(({ expected }) => expected)).toEqual(
    receivedRevisions.map((_, index) => index),
  );
  expect(
    receivedRevisions.every(({ expected, current }) => expected === current),
  ).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await workspaceViews
    .getByRole("button", { name: "Outline", exact: true })
    .click();
  await page.getByRole("button", {
    name: /^Experience, .*Alt plus arrow keys reorder\.$/i,
  }).click();
  await expect(structured).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2,
    ),
  ).toBe(true);
  expect(
    await tablist.evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);

  const visibleActionSizes = await structured
    .locator(".structured-entry-actions button:visible")
    .evaluateAll((buttons) => buttons.map((button) => {
      const bounds = button.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height };
    }));
  expect(visibleActionSizes.length).toBeGreaterThan(0);
  for (const size of visibleActionSizes) {
    expect(size.width).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
    expect(size.height).toBeGreaterThanOrEqual(MIN_TAP_TARGET_PX);
  }
});
