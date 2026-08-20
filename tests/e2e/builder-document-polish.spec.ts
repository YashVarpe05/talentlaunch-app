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
- Built an ATS-friendly resume checker with section scoring and PDF export.

Education
B.Tech in Computer Science | 2026`;

test("active Resume block supports keyboard review, rejection, and acceptance", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_ats" });
  await signInAsMockUser(context);
  let improveRequestCount = 0;
  await page.route("**/api/resume/improve", async (route) => {
    const payload = route.request().postDataJSON() as {
      recommendation?: { id?: string };
    };
    if (payload.recommendation?.id?.startsWith("builder-")) improveRequestCount += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ suggestion: { suggestedContent: "Yash Varpe | Software Engineer" } }),
    });
  });

  await page.goto("/dashboard/checker");
  const howItWorks = page.getByRole("dialog", { name: "How Base Resume works" });
  await expect(async () => {
    if (!(await howItWorks.isVisible())) await page.getByRole("button", { name: "How it works" }).click();
    await expect(howItWorks).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  const resume = Array.from(await makeResumeDocx(RESUME_TEXT));
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "builder-polish.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }));
    return data;
  }, resume);
  await page.getByTestId("checker-upload-dropzone").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByText("builder-polish.docx")).toBeVisible();
  await expect(page.locator("#checker-resume-error")).toHaveCount(0);
  const analyze = page.getByRole("button", { name: /Build my Base Resume|Analyze updated Resume/ });
  await expect(analyze).toBeEnabled();
  await analyze.click();
  await expect(page.getByTestId("checker-workbench")).toBeVisible({ timeout: 60_000 });

  const editor = page.getByTestId("resume-document-page").locator(".resume-tiptap");
  const activeBlock = editor.locator("[data-resume-id]").first();
  await expect(page.getByTestId("resume-document-page")).toHaveAttribute("data-active-block-id", await activeBlock.getAttribute("data-resume-id") ?? "");
  await expect(activeBlock).toHaveAttribute("data-editor-active", "true");
  await activeBlock.click();
  await expect(editor).toBeFocused();

  await editor.press("Alt+Enter");
  await expect.poll(() => improveRequestCount).toBe(1);
  const review = page.getByTestId("editor-line-suggestion");
  await expect(review).toBeVisible({ timeout: 15_000 });
  await expect(review.getByTestId("editor-line-diff")).toContainText("Software Engineer");
  await expect(review.getByRole("button", { name: /Reject/ })).toContainText("Esc");
  await expect(review.getByRole("button", { name: /Accept/ })).toContainText("Ctrl");

  await page.keyboard.press("Escape");
  await expect(review).toBeHidden();
  await expect(editor).toContainText("Yash Varpe");
  await expect(editor).not.toContainText("Yash Varpe | Software Engineer");

  await editor.press("Alt+Enter");
  await expect(review).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Control+Enter");
  await expect(review).toBeHidden();
  await expect(editor).toContainText("Yash Varpe | Software Engineer");

  const qualityMap = page.getByRole("button", { name: /Quality map/ });
  await qualityMap.click();
  await expect(page.getByTestId("resume-document-page")).toHaveAttribute("data-quality-map", "off");
  await qualityMap.click();
  await expect(page.getByTestId("resume-document-page")).toHaveAttribute("data-quality-map", "on");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)).toBe(false);
});
