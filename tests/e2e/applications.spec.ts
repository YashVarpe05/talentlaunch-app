import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

const COMPANY = "Talent Launch QA";
const ROLE = "Software Engineer";
const JD = "Build secure Next.js and TypeScript product features, write automated tests, optimize APIs, and collaborate across engineering and design.";

test("application CRUD hands the selected JD to Resume Checker", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_applications");

  await page.goto("/dashboard/applications", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "+ Track a job" }).click();
  await page.getByPlaceholder("Company (e.g. Zerodha)").fill(COMPANY);
  await page.getByPlaceholder("Role (e.g. SDE 1 — Backend)").fill(ROLE);
  await page.getByPlaceholder("Paste the full job description…").fill(JD);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("heading", { name: `${COMPANY} — ${ROLE}` })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Use in Resume Checker" }).click();
  await expect(page).toHaveURL(/\/dashboard\/checker\?applicationId=/, { timeout: 30_000 });
  await expect(page.getByTestId("checker-application-jd-card")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("checker-application-jd-card")).toContainText(COMPANY);
  await expect(page.getByTestId("checker-application-jd-card")).toContainText(ROLE);

  await page.getByRole("button", { name: "Use This JD" }).click();
  await expect(
    page.getByText("Currently using this JD for ATS analysis, keyword matching, scoring, and suggestions.", {
      exact: true,
    }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Upload Different JD" }).click();
  await expect(page.getByTestId("checker-target-role")).toBeVisible();
  await expect(page.getByTestId("checker-job-description")).toBeVisible();
  await page.getByTestId("checker-target-role").fill("Platform Engineer");
  await page.getByTestId("checker-job-description").fill(`${JD} Kubernetes and observability are required.`);

  await page.goto("/dashboard/applications", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `${COMPANY} ${ROLE}` }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: `${COMPANY} ${ROLE}` })).toHaveCount(0);
});
