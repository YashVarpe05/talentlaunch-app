import fs from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { MIN_TAP_TARGET_PX, signInAsMockUser } from "./helpers";

const connectedStatus = {
  connected: true,
  configured: true,
  cached: true,
  username: "evidence-builder",
  score: 74,
  repoCount: 8,
  gaps: [
    "Two recent repositories need a clear README before recruiters can evaluate them.",
    "Your strongest backend project does not explain measurable outcomes.",
  ],
};

const resumeReviewState = {
  sourceAvailable: true,
  reviewed: [],
  opportunities: [{
    recommendationId: "github:project:launch-tracker",
    projectName: "Launch Tracker",
    targetLabel: "Project bullet",
    currentContent: "Built a Node.js application tracker with PostgreSQL.",
    what: "Strengthen Launch Tracker with verified GitHub evidence",
    why: "Make existing public proof visible in the Resume without adding an unsupported claim.",
    evidence: ["Repository: launch-tracker | Language: TypeScript | Description: Application tracking with Node.js and PostgreSQL | URL: https://github.com/evidence-builder/launch-tracker"],
    confidence: 96,
    expectedImpact: "Clearer recruiter-visible project evidence; Resume Quality is measured again only after approval.",
    effort: "Under 5 min",
  }],
};

const profileReadmeMarkdown = [
  "<picture>",
  "  <source media=\"(prefers-color-scheme: dark)\" srcset=\"assets/profile/dark.svg\">",
  "  <img alt=\"Evidence Builder developer profile\" src=\"assets/profile/dark.svg\">",
  "</picture>",
  "",
  "# Evidence Builder",
  "",
  "Public work, reviewed before publishing.",
].join("\n");

const darkProfileBanner = '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="610" viewBox="0 0 1180 610"><rect width="1180" height="610" fill="#030712"/><text x="80" y="120" fill="#f8fafc">Evidence Builder</text></svg>';
const lightProfileBanner = '<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="610" viewBox="0 0 1180 610"><rect width="1180" height="610" fill="#ffffff"/><text x="80" y="120" fill="#0f172a">Evidence Builder</text></svg>';

async function mockGithubStatus(page: Page, status: Record<string, unknown> = connectedStatus, reviewState: Record<string, unknown> = resumeReviewState) {
  await page.route("**/api/github/status*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(status) });
  });
  await page.route("**/api/github/resume-review", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: reviewState }) });
  });
}

test("GitHub status waits for the client session and authenticates once", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page, { connected: false, configured: true });
  const statusResponses: number[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/api/github/status") statusResponses.push(response.status());
  });

  const statusResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/github/status");
  await page.goto("/dashboard/github");
  const response = await statusResponse;

  expect(response.status()).toBe(200);
  expect(response.request().headers().authorization).toBe("Bearer playwright-session-token");
  await expect(page.getByText(/Checking your GitHub connection/)).toHaveCount(0);
  expect(statusResponses).not.toContain(401);
});

test("GitHub disconnected state explains the audit before asking for access", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page, { connected: false, configured: true });

  await page.goto("/dashboard/github");

  await expect(page.getByRole("heading", { level: 1, name: "GitHub evidence" })).toBeVisible();
  await expect(page.getByTestId("github-connect-card")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What the audit checks" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect GitHub" })).toHaveAttribute("href", "/api/github/connect");
  await expect(page.getByRole("link", { name: "Career Mission" })).toBeVisible();
});

test("GitHub connected state carries verified evidence into a reviewable Resume handoff", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page);

  await page.goto("/dashboard/github");

  await expect(page.getByTestId("github-evidence-overview")).toContainText("74/100");
  await expect(page.getByTestId("github-evidence-overview")).toContainText("Highest-priority evidence gap");
  await expect(page.getByTestId("github-resume-review")).toBeVisible();
  await expect(page.getByTestId("github-resume-opportunity")).toContainText("Launch Tracker");
  await expect(page.getByTestId("github-resume-opportunity")).toContainText("96% evidence confidence");
  const builderLink = page.getByTestId("github-resume-review-link");
  await expect(builderLink).toHaveAttribute("href", /githubRecommendationId=github%3Aproject%3Alaunch-tracker/);
  await expect(page.getByTestId("github-profile-readme")).toBeVisible();
  await expect(page.getByTestId("github-project-library")).toBeVisible();
  await expect(page.getByRole("button", { name: "Web Dev" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("github-project-card").first()).toBeVisible();

  await page.getByRole("button", { name: "AI / ML" }).click();
  await expect(page.getByRole("button", { name: "AI / ML" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("github-project-card").first()).toBeVisible();
});

test("created project becomes verified Career evidence without repeating repository creation", async ({ page, context }) => {
  await signInAsMockUser(context);
  let pushRequests = 0;
  let verificationRequests = 0;
  await page.route("**/api/github/status*", async (route) => {
    const refreshed = new URL(route.request().url()).searchParams.get("refresh") === "1";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(refreshed ? { ...connectedStatus, cached: false, score: 82, repoCount: 9 } : connectedStatus),
    });
  });
  await page.route("**/api/github/resume-review", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: resumeReviewState }) });
  });
  await page.route("**/api/payments/create-order", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ unlocked: true, mock: true }) });
  });
  await page.route("**/api/github/push-project", async (route) => {
    pushRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        projectId: "11111111-1111-4111-8111-111111111111",
        repoUrl: "https://github.com/evidence-builder/launch-tracker",
        filesPushed: 4,
      }),
    });
  });
  await page.route("**/api/github/project-verification?*", async (route) => {
    verificationRequests += 1;
    expect(new URL(route.request().url()).searchParams.get("projectId")).toBe("11111111-1111-4111-8111-111111111111");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          mode: "github",
          status: "verified",
          syncStatus: "complete",
          skills: ["TypeScript", "PostgreSQL"],
          checks: [
            { id: "repository", label: "Public repository", status: "pass", detail: "The repository is publicly inspectable." },
            { id: "readme", label: "README", status: "pass", detail: "A README explains the project and its setup." },
            { id: "files", label: "Project depth", status: "pass", detail: "4 of 4 expected files are visible." },
            { id: "activity", label: "Repository activity", status: "pass", detail: "Latest repository push detected; primary language TypeScript." },
          ],
          recommendationId: "github:project:launch-tracker",
        },
      }),
    });
  });

  await page.goto("/dashboard/github");
  const card = page.getByTestId("github-project-card").first();
  await card.getByRole("button", { name: /create/i }).click();

  await expect(card.getByTestId("github-project-verification-result")).toBeVisible();
  await expect(card.getByText("Repository evidence verified")).toBeVisible();
  await expect(card.getByText("4 of 4 expected files are visible.")).toBeVisible();
  await expect(card.getByText("Career evidence refreshed. Your Base Resume was not edited.")).toBeVisible();
  await expect(card.getByRole("link", { name: "Review Resume evidence" })).toHaveAttribute("href", /githubRecommendationId=/);
  await expect(card.getByRole("button", { name: /create/i })).toHaveCount(0);
  await expect(page.getByTestId("github-evidence-overview")).toContainText("82/100");
  expect(pushRequests).toBe(1);
  expect(verificationRequests).toBe(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("GitHub evidence decisions leave only unresolved work in the review queue", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page, connectedStatus, {
    sourceAvailable: true,
    opportunities: [],
    reviewed: [{
      ...resumeReviewState.opportunities[0],
      decision: {
        recommendationId: "github:project:launch-tracker",
        outcome: "accepted",
        reasonCode: null,
        resumeQualityScore: 81,
      },
    }],
  });

  await page.goto("/dashboard/github");

  await expect(page.getByText("GitHub evidence review complete", { exact: true })).toBeVisible();
  await expect(page.getByTestId("github-resume-reviewed-item")).toContainText("Applied to draft");
  await expect(page.getByTestId("github-resume-reviewed-item")).toContainText("Resume Quality 81/100");
  await expect(page.getByTestId("github-resume-review-link")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)).toBe(false);
});

test("GitHub profile README remains reviewable before push", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/github/profile-readme", async (route) => {
    const body = route.request().postDataJSON() as { action?: string; markdown?: string };
    if (body.action === "push") {
      expect(body.markdown).toBe("# Evidence Builder\n\nVerified public work.");
    }
    const response = body.action === "push"
      ? {
          repoUrl: "https://github.com/evidence-builder",
          pushedFiles: ["README.md", "assets/profile/dark.svg", "assets/profile/light.svg"],
        }
      : {
          markdown: profileReadmeMarkdown,
          profilePackage: {
            schemaVersion: "1.0",
            files: [
              { path: "README.md", content: profileReadmeMarkdown },
              { path: "assets/profile/dark.svg", content: darkProfileBanner },
              { path: "assets/profile/light.svg", content: lightProfileBanner },
            ],
          },
        };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(response) });
  });

  await page.goto("/dashboard/github");
  await page.getByRole("button", { name: "Generate README" }).click();

  const editor = page.getByLabel("Review generated Markdown");
  await expect(editor).toHaveValue(/Public work, reviewed before publishing/);
  await expect(page.getByTestId("github-profile-readme-preview")).toBeVisible();
  await expect(page.getByTestId("github-profile-readme-banner")).toHaveAttribute("alt", /dark theme/);
  await page.getByRole("button", { name: "Light" }).click();
  await expect(page.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("github-profile-readme-banner")).toHaveAttribute("alt", /light theme/);
  await editor.fill("# Evidence Builder\n\nVerified public work.");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("talentlaunch-evidence-builder-profile-readme.zip");
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const archive = await JSZip.loadAsync(await fs.readFile(downloadPath!));
  expect(Object.keys(archive.files).sort()).toEqual([
    "README.md",
    "assets/",
    "assets/profile/",
    "assets/profile/dark.svg",
    "assets/profile/light.svg",
  ]);
  await expect(archive.file("README.md")?.async("string")).resolves.toBe("# Evidence Builder\n\nVerified public work.");
  await expect(archive.file("assets/profile/dark.svg")?.async("string")).resolves.toBe(darkProfileBanner);
  await expect(archive.file("assets/profile/light.svg")?.async("string")).resolves.toBe(lightProfileBanner);
  await expect(page.getByRole("button", { name: "ZIP downloaded" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.getByRole("button", { name: "Push to GitHub profile" }).click();
  await expect(page.getByText("Profile README is live")).toBeVisible();
});

test("GitHub evidence workspace remains usable from 320px through desktop", async ({ page, context }) => {
  await signInAsMockUser(context);
  await mockGithubStatus(page);

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 900 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/dashboard/github");
    await expect(page.getByTestId("github-evidence-overview")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    if (viewport.width <= 390) {
      const undersizedControls = await page.locator("main").evaluate((root, minimum) =>
        [...root.querySelectorAll<HTMLElement>("button, a[href]")]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (rect.width < minimum || rect.height < minimum);
          })
          .map((element) => element.textContent?.trim() || element.getAttribute("aria-label") || element.tagName),
      MIN_TAP_TARGET_PX);
      expect(undersizedControls).toEqual([]);

      const [assistantBox, refreshBox, disconnectBox] = await Promise.all([
        page.getByRole("button", { name: /Open AI workspace/ }).boundingBox(),
        page.getByRole("button", { name: "Refresh audit" }).boundingBox(),
        page.getByRole("button", { name: "Disconnect" }).boundingBox(),
      ]);
      expect(assistantBox).not.toBeNull();
      for (const actionBox of [refreshBox, disconnectBox]) {
        expect(actionBox).not.toBeNull();
        const overlaps = actionBox != null && assistantBox != null
          && actionBox.x < assistantBox.x + assistantBox.width
          && actionBox.x + actionBox.width > assistantBox.x
          && actionBox.y < assistantBox.y + assistantBox.height
          && actionBox.y + actionBox.height > assistantBox.y;
        expect(overlaps, `${viewport.width}px audit controls should stay clear of the AI entry point`).toBe(false);
      }
    }
  }
});

test("Dashboard GitHub evidence continues into Career Mission", async ({ page, context }) => {
  test.slow();
  await signInAsMockUser(context);
  await mockGithubStatus(page);

  await page.goto("/dashboard");
  await page.getByRole("link", { name: /Open GitHub/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/github/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1, name: "GitHub evidence" })).toBeVisible();

  await page.getByRole("link", { name: "Career Mission", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/career/, { timeout: 60_000 });
  await expect(page).toHaveTitle(/Career Mission/);
  await expect(
    page.getByRole("link", { name: /Open Resume Checker|Back to dashboard/ }),
  ).toBeVisible({ timeout: 60_000 });
});
