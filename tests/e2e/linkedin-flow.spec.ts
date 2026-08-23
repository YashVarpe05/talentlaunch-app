import { expect, test } from "@playwright/test";
import { makeLinkedInExportZip, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(180_000);

test("LinkedIn connection failures are actionable without reflecting query text", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin?publishingError=Untrusted%20query%20message");

  const connectionAlert = page.getByRole("alert").filter({ hasText: "LinkedIn connection failed" });
  await expect(connectionAlert).toHaveCount(1);
  await expect(connectionAlert).toContainText("LinkedIn could not complete the connection. Start the connection again.");
  await expect(page.getByText("Untrusted query message", { exact: true })).toHaveCount(0);
});

test("a URL-only newcomer is guided to provide profile content without a fake score", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");

  await expect(page.getByRole("heading", { name: "Improve your LinkedIn profile", exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Paste your LinkedIn profile link");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/brand-new-member");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Job you want").fill("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Skills to highlight").fill("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Let's check your LinkedIn profile", exact: true })).toBeVisible();
  await expect(page.getByText("Profile link saved", { exact: true })).toBeVisible();
  await expect(page.getByText(/does not give TalentLaunch the text shown on LinkedIn/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Paste profile text", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Check my profile", exact: true })).toBeDisabled();
  await expect(page.getByText("Paste the visible text from your profile to continue.", { exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview")).toHaveCount(0);
  await expect(page.getByText(/\/100/)).toHaveCount(0);

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow, `unexpected URL-only flow overflow at ${viewport.width}px`).toBe(false);
  }
});

test("LinkedIn signed uploads accept the canonical nested API envelope", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);

  let signedUploadReached = false;
  let analysisReached = false;
  await page.route("**/api/linkedin/uploads", async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { removed: true, count: 1 } }),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          uploadTargets: [{
            kind: "profile",
            objectPath: "owner/upload-id/upload.pdf",
            signedUrl: new URL(
              "/storage/v1/object/upload/sign/linkedin/profile?token=test-token",
              route.request().url(),
            ).toString(),
            expiresAt: "2026-07-24T12:00:00.000Z",
            fileName: "profile.pdf",
            contentType: "application/pdf",
            maxBytes: 5 * 1024 * 1024,
          }],
        },
      }),
    });
  });
  await page.route("**/storage/v1/object/upload/sign/**", async (route) => {
    signedUploadReached = true;
    expect(route.request().method()).toBe("PUT");
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/api/linkedin/analyze", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    analysisReached = true;
    expect(route.request().postData()).toContain("owner/upload-id/upload.pdf");
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ error: "Analysis boundary reached." }),
    });
  });

  await page.goto("/dashboard/linkedin");
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Paste your LinkedIn profile link");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("What kind of job do you want?");
  await page.getByLabel("Job you want").fill("Frontend Developer");
  await expect(page.getByLabel("Job you want")).toHaveValue("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Which skills should recruiters notice first?");
  await page.getByLabel("Skills to highlight").fill("React, TypeScript");
  await expect(page.getByLabel("Skills to highlight")).toHaveValue("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Let's check your LinkedIn profile", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Upload LinkedIn export", exact: true }).click();
  await page.getByTestId("linkedin-upload-input").setInputFiles({
    name: "profile.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await page.getByRole("button", { name: "Check my profile", exact: true }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Analysis boundary reached." })).toHaveCount(1);
  await expect(page.getByText("Private evidence storage returned an incomplete upload plan.", { exact: true })).toHaveCount(0);
  expect(signedUploadReached).toBe(true);
  expect(analysisReached).toBe(true);
});

test("members can paste profile content without PDF or image uploads", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Job you want").fill("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Skills to highlight").fill("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();

  await expect(page.getByRole("button", { name: "Paste profile text", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: "Open my profile", exact: true })).toHaveAttribute(
    "href",
    "https://www.linkedin.com/in/avery-morgan-example",
  );
  await expect(page.getByLabel("Profile photo")).toHaveCount(0);
  await expect(page.getByLabel("Banner image")).toHaveCount(0);
  await expect(page.getByText(/does not silently scrape the page/i)).toBeVisible();
  await page.getByRole("button", { name: "Enter sections separately", exact: true }).click();
  await expect(page.getByRole("button", { name: "Enter sections separately", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.getByLabel("Profile header").fill("Avery Morgan\nFrontend Developer | React | TypeScript\nPune, India");
  await page.getByLabel("About section").fill("I build accessible web products with React and TypeScript.");
  await page.getByLabel("Experience section").fill("Frontend Developer at Example Labs\nJanuary 2025 - Present\nBuilt responsive product workflows.");
  await page.getByLabel("Skills").fill("React\nTypeScript\nDesign systems");
  await page.getByLabel("Projects (optional)").fill("Project Atlas\nBuilt an accessible design-system workbench.");
  await page.getByLabel("Certifications (optional)").fill("Web Accessibility Specialist - Example Institute");

  let submittedEvidence = "";
  await page.route("**/api/linkedin/analyze", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    submittedEvidence = route.request().postData() ?? "";
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ error: "Guided capture boundary reached." }),
    });
  });
  await page.getByRole("button", { name: "Check my profile", exact: true }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Guided capture boundary reached." })).toHaveCount(1);
  expect(submittedEvidence).toContain("Avery Morgan");
  expect(submittedEvidence).toContain("About");
  expect(submittedEvidence).toContain("Experience");
  expect(submittedEvidence).toContain("Skills");
  expect(submittedEvidence).toContain("Projects");
  expect(submittedEvidence).toContain("Certifications");
});

test("LinkedIn data export produces an optimization report", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await expect(page.getByTestId("linkedin-coach-intake")).toBeVisible();
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Paste your LinkedIn profile link");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByPlaceholder("linkedin.com/in/your-name").press("Enter");
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("What kind of job do you want?");
  await expect(page.getByLabel("Job you want")).toBeFocused();
  await expect(page.getByText("linkedin.com/in/avery-morgan-example", { exact: true })).toBeVisible();
  const roleSuggestions = page.getByRole("group", { name: "Suggested jobs for you" });
  await expect(roleSuggestions).toBeVisible();
  await roleSuggestions.getByRole("button", { name: "Frontend Developer", exact: true }).click();
  await expect(roleSuggestions.getByRole("button", { name: "Frontend Developer", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Job you want")).toHaveValue("Frontend Developer");
  await page.getByLabel("Job you want").press("Enter");
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Which skills should recruiters notice first?");
  await expect(page.getByLabel("Skills to highlight")).toBeFocused();
  await expect(page.getByText("Frontend Developer", { exact: true })).toBeVisible();
  const competencySuggestions = page.getByRole("group", { name: /Suggested skills for/ });
  await expect(competencySuggestions).toBeVisible();
  await competencySuggestions.getByRole("button", { name: "React", exact: true }).click();
  await competencySuggestions.getByRole("button", { name: "TypeScript", exact: true }).click();
  await expect(competencySuggestions.getByRole("button", { name: "React", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(competencySuggestions.getByRole("button", { name: "TypeScript", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Skills to highlight")).toHaveValue("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();
  const identityConnection = page.getByRole("link", { name: "Connect LinkedIn" });
  await expect(identityConnection).toBeVisible();
  await expect(identityConnection).toHaveAttribute("href", "/api/linkedin/connect?intent=identity");
  await expect(page.getByText(/standard connection can authorize your name and current profile photo/i)).toBeVisible();
  await expect(page.getByText(/complete headline, About, experience, education, skills, and banner data can only come from a LinkedIn-approved profile API/i)).toBeVisible();
  await expect(page.getByLabel("Profile photo")).toHaveCount(0);
  await expect(page.getByLabel("Banner image")).toHaveCount(0);
  await page.getByRole("button", { name: "Upload LinkedIn export", exact: true }).click();

  const archive = await makeLinkedInExportZip();
  const archiveBytes = Array.from(archive);
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "Basic_LinkedInDataExport.zip", { type: "application/zip" }));
    return transfer;
  }, archiveBytes);
  await page.getByTestId("linkedin-upload-dropzone").dispatchEvent("drop", { dataTransfer });
  await expect(page.getByText("Basic_LinkedInDataExport.zip")).toBeVisible();

  const acceptedAchievementRewrite = "Built accessible React and TypeScript recruiting workflows used by 1,200 candidates.";
  const clarificationPrompt = "Replace the placeholder with a verified completion-rate improvement, or keep the current wording.";
  const completeExperienceDescription = "Built accessible React design-system workflows used by 1,200 candidates.";
  const groundedAboutRewrite = "I build measurable React and TypeScript web products for recruiting teams, with a focus on accessible candidate workflows.";
  const missingExperienceAction = "Add 2-3 evidence-led bullets for this exact role without changing its title, company, or dates.";
  const clarificationExperienceDescription = "Led a migration of shared UI components across three product teams.";
  const clarificationExperienceAction = "Confirm the exact role and company for Mar 2022 - Jun 2023, then resolve the Base Resume date mismatch before editing.";
  await page.route("**/api/linkedin/analyze", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    const payload = await response.json() as Record<string, unknown>;
    const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(
      value && typeof value === "object" && !Array.isArray(value),
    );
    const report = isRecord(payload.data) ? payload.data : payload;
    report.suggested_about = groundedAboutRewrite;
    const intelligence = isRecord(report.intelligence) ? report.intelligence : null;
    const coach = intelligence && isRecord(intelligence.coach) ? intelligence.coach : null;
    const steps = coach && Array.isArray(coach.steps)
      ? coach.steps.filter(isRecord)
      : [];
    const achievements = steps.find((step) => step.id === "achievements");
    if (!achievements) throw new Error("The LinkedIn coach response did not include the Achievements step.");
    achievements.presentation = {
      kind: "rewrite-pairs",
      items: [
        {
          id: "achievement-rewrite-1",
          before: "Built React and TypeScript workflows used by 1200 candidates.",
          after: acceptedAchievementRewrite,
          reason: "Keeps the verified scale while making the audience and workflow clearer.",
          roleLabel: "Software Engineer at Talent Launch",
          dateRange: "Jan 2025 - Jun 2025",
          requiresClarification: false,
          clarification: null,
        },
        {
          id: "achievement-rewrite-2",
          before: "Built React and TypeScript workflows used by 1200 candidates.",
          after: "Improved candidate completion by {percentage} through React and TypeScript workflows.",
          reason: "A verified outcome would make the impact easier for recruiters to evaluate.",
          roleLabel: "Software Engineer at Talent Launch",
          dateRange: "Jan 2025 - Jun 2025",
          requiresClarification: true,
          clarification: clarificationPrompt,
        },
      ],
    };
    achievements.status = "warning";
    const experience = steps.find((step) => step.id === "experience");
    if (!experience) throw new Error("The LinkedIn coach response did not include the Experience step.");
    experience.presentation = {
      kind: "experience-entries",
      decisionMode: "role-reminders",
      entries: [
        {
          id: "experience-role-complete",
          status: "pass",
          title: "Senior Frontend Developer at Product Labs - Jan 2024 - Present",
          evidence: "Role/company: Senior Frontend Developer at Product Labs. Dates: Jan 2024 - Present.",
          action: null,
          roleLabel: "Senior Frontend Developer at Product Labs",
          dateRange: "Jan 2024 - Present",
          currentDescription: completeExperienceDescription,
          issueCodes: [],
          requiresClarification: false,
        },
        {
          id: "experience-role-missing-description",
          status: "warning",
          title: "Frontend Developer at Example Labs - Jul 2023 - Dec 2023",
          evidence: "Role/company: Frontend Developer at Example Labs. Dates: Jul 2023 - Dec 2023. No substantive description was detected.",
          action: missingExperienceAction,
          roleLabel: "Frontend Developer at Example Labs",
          dateRange: "Jul 2023 - Dec 2023",
          currentDescription: null,
          issueCodes: ["missing_description"],
          requiresClarification: false,
        },
        {
          id: "experience-role-needs-clarification",
          status: "warning",
          title: "Role/company header needs confirmation - Mar 2022 - Jun 2023",
          evidence: "The role/company header was not resolved and the LinkedIn dates conflict with the Base Resume.",
          action: clarificationExperienceAction,
          roleLabel: "Role/company header needs confirmation",
          dateRange: "Mar 2022 - Jun 2023",
          currentDescription: clarificationExperienceDescription,
          issueCodes: ["missing_role_scope", "date_mismatch"],
          requiresClarification: true,
        },
      ],
    };
    experience.status = "warning";
    experience.title = "2 experience entries need attention";
    experience.summary = "3 dated roles detected. 2 need missing details or fact verification.";
    const skills = steps.find((step) => step.id === "skills");
    if (!skills) throw new Error("The LinkedIn coach response did not include the Skills step.");
    skills.presentation = {
      kind: "skills-evidence",
      current: ["React"],
      independentlySupported: ["TypeScript"],
      suggested: ["TypeScript", "Docker"],
      items: [
        {
          id: "evidence-typescript",
          kind: "skill",
          claim: "TypeScript",
          status: "supported",
          confidence: 60,
          sources: [
            { source: "resume", status: "found", count: 2, summary: "TypeScript appears in the Base Resume.", evidence: ["Built TypeScript workflows."] },
            { source: "github", status: "found", count: 3, summary: "TypeScript appears across 3 visible GitHub repositories.", evidence: ["Repository: talent-launch | Language: TypeScript"] },
            { source: "project_library", status: "not_found", count: 0, summary: "No project-library proof found.", evidence: [] },
            { source: "portfolio", status: "not_connected", count: 0, summary: "No portfolio is connected.", evidence: [] },
            { source: "applications", status: "not_found", count: 0, summary: "No role-demand signal found.", evidence: [] },
            { source: "linkedin", status: "not_found", count: 0, summary: "TypeScript is not currently listed on LinkedIn.", evidence: [] },
          ],
          explanation: "TypeScript has one inspectable source of evidence beyond the Resume.",
          nextAction: null,
          onProfile: false,
          recommendation: "add",
        },
        {
          id: "evidence-docker",
          kind: "skill",
          claim: "Docker",
          status: "needs_evidence",
          confidence: 35,
          sources: [
            { source: "resume", status: "found", count: 1, summary: "Docker appears in the Base Resume.", evidence: ["Docker"] },
            { source: "github", status: "not_found", count: 0, summary: "Docker was not found in visible GitHub evidence.", evidence: [] },
            { source: "project_library", status: "not_found", count: 0, summary: "No project-library proof found.", evidence: [] },
            { source: "portfolio", status: "not_connected", count: 0, summary: "No portfolio is connected.", evidence: [] },
            { source: "applications", status: "not_found", count: 0, summary: "No role-demand signal found.", evidence: [] },
            { source: "linkedin", status: "not_found", count: 0, summary: "Docker is not currently listed on LinkedIn.", evidence: [] },
          ],
          explanation: "Docker has no inspectable project, GitHub, or analyzed portfolio evidence.",
          nextAction: "Build or connect one inspectable project that demonstrates Docker.",
          onProfile: false,
          recommendation: "confirm",
        },
      ],
    };
    skills.status = "warning";
    skills.title = "Choose supported skills or claims to verify";
    await route.fulfill({ response, json: payload });
  });
  await page.getByRole("button", { name: "Check my profile" }).click();

  await expect(page.getByRole("heading", { name: "Improve your profile one step at a time", exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("linkedin-result-overview")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "What TalentLaunch understood", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Highest-impact improvement", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Paste-ready profile improvements", exact: true })).toHaveCount(0);
  const evidenceJourney = page.getByRole("list", { name: "LinkedIn profile review steps" });
  await expect(
    evidenceJourney.getByRole("listitem").filter({ hasText: "Review suggestions" }),
  ).toHaveAttribute("aria-current", "step");

  const coachReport = page.getByTestId("linkedin-coach-report");
  await expect(coachReport).toBeVisible();
  await expect(page.getByRole("heading", { name: "Improve your profile one step at a time", exact: true })).toBeVisible();
  const coachTimeline = coachReport.getByTestId("linkedin-coach-conversation-timeline");
  await expect(coachTimeline).toBeVisible();
  await expect(coachTimeline.getByTestId("linkedin-coach-introduction")).toContainText("Frontend Developer");
  await expect(coachTimeline.getByTestId("linkedin-coach-introduction")).toContainText("React, TypeScript");
  const coachProgressSummary = page.getByLabel("Coach review progress");
  await expect(coachProgressSummary.getByText("0 of 14 suggestions reviewed", { exact: true })).toBeVisible();
  await expect(coachProgressSummary.getByText("Your choices save as you go", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Finish the guided review before opening the full report", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show full report now", exact: true }).click();
  await expect(page.getByTestId("linkedin-result-overview").getByText("LinkedIn export imported", { exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview").getByText("Profile content checked", { exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview").getByText("Connected work not compared", { exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview").getByText(/not an official LinkedIn score/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "What TalentLaunch understood", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highest-impact improvement", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Paste-ready profile improvements", exact: true })).toBeVisible();
  const headlineRewriteTab = page.getByRole("tab", { name: "Headline", exact: true });
  const aboutRewriteTab = page.getByRole("tab", { name: "About", exact: true });
  await headlineRewriteTab.focus();
  await headlineRewriteTab.press("ArrowRight");
  await expect(aboutRewriteTab).toBeFocused();
  await expect(aboutRewriteTab).toHaveAttribute("aria-selected", "true");
  await aboutRewriteTab.press("Home");
  await expect(headlineRewriteTab).toBeFocused();
  await expect(headlineRewriteTab).toHaveAttribute("aria-selected", "true");
  await expect(coachReport.getByTestId("linkedin-coach-active-finding")).toHaveCount(1);
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 1 of 14");
  await expect(coachReport.getByTestId("linkedin-coach-conversation-finding")).toBeVisible();
  const firstSourceReasoning = coachReport
    .getByTestId("linkedin-coach-active-finding")
    .getByTestId("linkedin-coach-source-reasoning");
  await expect(firstSourceReasoning.getByRole("heading", { name: "Why this result", exact: true })).toBeVisible();
  await expect(firstSourceReasoning.getByText("Sources used", { exact: true })).toBeVisible();
  await expect(firstSourceReasoning.getByText("LinkedIn evidence", { exact: true })).toBeVisible();
  await expect(firstSourceReasoning.getByText("Profile observation — authored, not proof", { exact: true })).toBeVisible();
  await expect(coachReport.getByTestId("linkedin-coach-question")).toHaveText(
    "Does this still match what is currently on your LinkedIn profile?",
  );

  const firstCoachStep = coachReport.getByTestId("linkedin-coach-step-1");
  const secondCoachStep = coachReport.getByTestId("linkedin-coach-step-2");
  const thirdCoachStep = coachReport.getByTestId("linkedin-coach-step-3");
  await expect(firstCoachStep).toHaveAttribute("aria-current", "step");
  await expect(firstCoachStep).toContainText("Open suggestion");
  await expect(coachReport.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await expect(coachReport.getByRole("button", { name: "Next suggestion", exact: true })).toBeDisabled();
  const persistedCoachProgress: Record<string, {
    decision: string;
    updatedAt: string;
    selection?: {
      optionId?: string;
      skillIds?: string[];
      rewriteIds?: string[];
      clarificationIds?: string[];
      experienceActionIds?: string[];
      experienceClarificationIds?: string[];
    };
  }> = {};
  await page.route("**/api/linkedin/analyze", async (route) => {
    const request = route.request();
    if (request.method() !== "PATCH") {
      await route.continue();
      return;
    }
    const body = request.postDataJSON() as {
      coachStepId?: string;
      decision?: string;
      selection?: {
        optionId?: string;
        skillIds?: string[];
        rewriteIds?: string[];
        clarificationIds?: string[];
        experienceActionIds?: string[];
        experienceClarificationIds?: string[];
      };
    };
    if (!body.coachStepId || !body.decision) {
      await route.continue();
      return;
    }
    persistedCoachProgress[body.coachStepId] = {
      decision: body.decision,
      updatedAt: new Date().toISOString(),
      ...(body.selection ? { selection: body.selection } : {}),
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ coachStepProgress: persistedCoachProgress }),
    });
  });
  const firstDecisionRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze") && request.method() === "PATCH",
  );
  await coachReport.getByRole("button", { name: "This is correct", exact: true }).click();
  const firstDecisionRequest = await firstDecisionRequestPromise;
  expect(firstDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "custom-url",
    decision: "confirmed",
  });

  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 2 of 14");
  const firstReviewedExchange = coachReport.getByTestId("linkedin-coach-reviewed-turn-1");
  await expect(firstReviewedExchange).toBeVisible();
  await expect(firstReviewedExchange.getByText("Your saved answer", { exact: true })).toBeVisible();
  await expect(firstReviewedExchange).toContainText("This suggestion matches the information I provided.");
  await expect(firstCoachStep).toContainText("Confirmed as correct");
  await expect(secondCoachStep).toHaveAttribute("aria-current", "step");
  await expect(
    coachReport.getByRole("heading", { name: "Frontend Developer is saved as review context", exact: true }),
  ).toBeFocused();
  await expect(
    coachReport
      .getByTestId("linkedin-coach-presentation-context-tags")
      .getByText("Frontend Developer", { exact: true }),
  ).toBeVisible();
  await expect(firstReviewedExchange.getByTestId("linkedin-coach-presentation-profile-value")).toBeVisible();
  await expect(firstReviewedExchange.getByText("What we checked", { exact: true })).toBeVisible();
  await expect(firstReviewedExchange.getByText("Why this helps", { exact: true })).toBeVisible();
  await expect(firstReviewedExchange.getByText("Recommended change", { exact: true })).toBeVisible();
  await expect(firstReviewedExchange.getByText("Recommended next step", { exact: true })).toBeVisible();
  await expect(firstReviewedExchange.getByRole("button", { name: "Change this answer", exact: true })).toBeVisible();
  await firstReviewedExchange.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await expect(firstCoachStep).toHaveAttribute("aria-current", "step");
  await secondCoachStep.click();
  await expect(secondCoachStep).toHaveAttribute("aria-current", "step");

  await secondCoachStep.focus();
  await secondCoachStep.press("ArrowRight");
  await expect(thirdCoachStep).toBeFocused();
  await expect(thirdCoachStep).toHaveAttribute("aria-current", "step");
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 3 of 14");
  await expect(secondCoachStep).toContainText("To review");
  await expect(coachReport.getByText(/1 reviewed .* 14 total/)).toBeVisible();
  await expect(firstReviewedExchange).toBeVisible();

  await coachReport.getByTestId("linkedin-coach-step-4").click();
  const headlineComparison = coachReport.getByTestId("linkedin-coach-presentation-copy-comparison");
  await expect(headlineComparison).toBeVisible();
  await expect(headlineComparison.getByText("Current LinkedIn headline", { exact: true })).toBeVisible();
  await expect(headlineComparison.getByText("Choose suggested wording", { exact: true })).toBeVisible();
  const recommendedHeadline = headlineComparison.getByRole("button").first();
  await expect(recommendedHeadline).toHaveAttribute("aria-pressed", "true");
  const headlineDecisionRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "headline",
  );
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  const headlineDecisionRequest = await headlineDecisionRequestPromise;
  expect(headlineDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "headline",
    decision: "add_to_checklist",
    selection: { optionId: "headline-recommended" },
  });

  await coachReport.getByTestId("linkedin-coach-step-5").click();
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 5 of 14");
  const activePhotoFinding = coachReport.getByTestId("linkedin-coach-active-finding");
  await expect(activePhotoFinding.getByTestId("linkedin-coach-presentation-media-diagnostic")).toBeVisible();
  await expect(activePhotoFinding.getByText(/No image file was available/i)).toBeVisible();
  await expect(activePhotoFinding.getByAltText(/Locally selected LinkedIn/)).toHaveCount(0);
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  await expect(coachReport.getByTestId("linkedin-coach-step-5")).toContainText("Added to checklist");

  await coachReport.getByTestId("linkedin-coach-step-6").click();
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 6 of 14");
  const activeBannerFinding = coachReport.getByTestId("linkedin-coach-active-finding");
  await expect(activeBannerFinding.getByText(/No image file was available/i)).toBeVisible();
  await expect(activeBannerFinding.getByAltText(/Locally selected LinkedIn/)).toHaveCount(0);
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  await expect(coachReport.getByTestId("linkedin-coach-step-6")).toContainText("Added to checklist");

  await coachReport.getByTestId("linkedin-coach-step-7").click();
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Suggestion 7 of 14");
  const acceptedRewriteCard = coachReport.getByTestId("linkedin-coach-rewrite-achievement-rewrite-1");
  const needsEvidenceCard = coachReport.getByTestId("linkedin-coach-rewrite-achievement-rewrite-2");
  await expect(acceptedRewriteCard).toContainText("Software Engineer at Talent Launch");
  await expect(acceptedRewriteCard).toContainText("Jan 2025 - Jun 2025");
  await expect(acceptedRewriteCard.getByText("Current wording", { exact: true })).toBeVisible();
  await expect(acceptedRewriteCard.getByText("Built React and TypeScript workflows used by 1200 candidates.", { exact: true })).toBeVisible();
  await expect(acceptedRewriteCard.getByText("Suggested wording", { exact: true })).toBeVisible();
  await expect(acceptedRewriteCard.getByText(acceptedAchievementRewrite, { exact: true })).toBeVisible();
  await expect(acceptedRewriteCard.getByText("Grounded to this role", { exact: true })).toBeVisible();
  await acceptedRewriteCard.getByRole("button", { name: "Keep current", exact: true }).click();
  await expect(acceptedRewriteCard.getByRole("button", { name: "Keep current", exact: true })).toHaveAttribute("aria-pressed", "true");
  await acceptedRewriteCard.getByRole("button", { name: "Use this rewrite", exact: true }).click();
  await expect(acceptedRewriteCard.getByRole("button", { name: "Use this rewrite", exact: true })).toHaveAttribute("aria-pressed", "true");

  await expect(needsEvidenceCard).toContainText("Software Engineer at Talent Launch");
  await expect(needsEvidenceCard).toContainText("Jan 2025 - Jun 2025");
  await expect(needsEvidenceCard.getByText("Evidence needed", { exact: true })).toBeVisible();
  await expect(needsEvidenceCard).toContainText(clarificationPrompt);
  await needsEvidenceCard.getByRole("button", { name: "Keep current", exact: true }).click();
  await expect(needsEvidenceCard.getByRole("button", { name: "Keep current", exact: true })).toHaveAttribute("aria-pressed", "true");
  await needsEvidenceCard.getByRole("button", { name: "Needs evidence", exact: true }).click();
  await expect(needsEvidenceCard.getByRole("button", { name: "Needs evidence", exact: true })).toHaveAttribute("aria-pressed", "true");

  const achievementsDecisionRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "achievements",
  );
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  const achievementsDecisionRequest = await achievementsDecisionRequestPromise;
  expect(achievementsDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "achievements",
    decision: "add_to_checklist",
    selection: {
      rewriteIds: ["achievement-rewrite-1"],
      clarificationIds: ["achievement-rewrite-2"],
    },
  });

  const reviewedAchievements = coachReport.getByTestId("linkedin-coach-reviewed-turn-7");
  await expect(reviewedAchievements).toBeVisible();
  await expect(reviewedAchievements.getByText("Your saved answer", { exact: true })).toBeVisible();
  await expect(reviewedAchievements).toContainText("Use 1 grounded rewrite; verify evidence for 1 more.");
  const savedAcceptedRewrite = reviewedAchievements.getByTestId("linkedin-coach-rewrite-achievement-rewrite-1");
  const savedNeedsEvidence = reviewedAchievements.getByTestId("linkedin-coach-rewrite-achievement-rewrite-2");
  await expect(savedAcceptedRewrite.getByRole("button", { name: "Use this rewrite", exact: true })).toBeDisabled();
  await expect(savedAcceptedRewrite.getByRole("button", { name: "Use this rewrite", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(savedNeedsEvidence.getByRole("button", { name: "Needs evidence", exact: true })).toBeDisabled();
  await expect(savedNeedsEvidence.getByRole("button", { name: "Needs evidence", exact: true })).toHaveAttribute("aria-pressed", "true");

  await coachReport.getByTestId("linkedin-coach-step-11").click();
  await expect(coachReport.getByTestId("linkedin-coach-presentation-experience-entries")).toBeVisible();
  const experienceReview = coachReport.getByRole("region", { name: "Experience role review" });
  await expect(experienceReview).toBeVisible();
  await expect(experienceReview.getByRole("listitem")).toHaveCount(3);

  const completeExperience = experienceReview.getByTestId("linkedin-coach-experience-experience-role-complete");
  await expect(completeExperience.getByRole("heading", { name: "Senior Frontend Developer at Product Labs", exact: true })).toBeVisible();
  await expect(completeExperience.getByText("Jan 2024 - Present", { exact: true })).toBeVisible();
  await expect(completeExperience.getByText(completeExperienceDescription, { exact: true })).toBeVisible();
  await expect(completeExperience.getByText("Details present", { exact: true })).toBeVisible();
  await expect(completeExperience.getByRole("button")).toHaveCount(0);

  const missingDescriptionExperience = experienceReview.getByTestId("linkedin-coach-experience-experience-role-missing-description");
  await expect(missingDescriptionExperience.getByRole("heading", { name: "Frontend Developer at Example Labs", exact: true })).toBeVisible();
  await expect(missingDescriptionExperience.getByText("Jul 2023 - Dec 2023", { exact: true })).toBeVisible();
  await expect(missingDescriptionExperience.getByText("Description missing", { exact: true })).toBeVisible();
  await expect(missingDescriptionExperience.getByText("Missing description", { exact: true })).toBeVisible();
  await expect(missingDescriptionExperience.getByText(missingExperienceAction, { exact: true })).toBeVisible();
  await missingDescriptionExperience.getByRole("button", { name: "Keep this role", exact: true }).click();
  await expect(missingDescriptionExperience.getByRole("button", { name: "Keep this role", exact: true })).toHaveAttribute("aria-pressed", "true");
  await missingDescriptionExperience.getByRole("button", { name: "Add role reminder", exact: true }).click();
  await expect(missingDescriptionExperience.getByRole("button", { name: "Add role reminder", exact: true })).toHaveAttribute("aria-pressed", "true");

  const clarificationExperience = experienceReview.getByTestId("linkedin-coach-experience-experience-role-needs-clarification");
  await expect(clarificationExperience.getByRole("heading", { name: "Role/company header needs confirmation", exact: true })).toBeVisible();
  await expect(clarificationExperience.getByText("Mar 2022 - Jun 2023", { exact: true })).toBeVisible();
  await expect(clarificationExperience.getByText("Role scope missing", { exact: true })).toBeVisible();
  await expect(clarificationExperience.getByText(clarificationExperienceDescription, { exact: true })).toBeVisible();
  await expect(clarificationExperience.getByText(clarificationExperienceAction, { exact: true })).toBeVisible();
  await clarificationExperience.getByRole("button", { name: "Keep this role", exact: true }).click();
  await expect(clarificationExperience.getByRole("button", { name: "Keep this role", exact: true })).toHaveAttribute("aria-pressed", "true");
  await clarificationExperience.getByRole("button", { name: "Needs clarification", exact: true }).click();
  await expect(clarificationExperience.getByRole("button", { name: "Needs clarification", exact: true })).toHaveAttribute("aria-pressed", "true");

  const experienceDecisionRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "experience",
  );
  await coachReport.getByRole("button", { name: "Add selected reminders", exact: true }).click();
  const experienceDecisionRequest = await experienceDecisionRequestPromise;
  expect(experienceDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "experience",
    decision: "add_to_checklist",
    selection: {
      experienceActionIds: ["experience-role-missing-description"],
      experienceClarificationIds: ["experience-role-needs-clarification"],
    },
  });

  const reviewedExperience = coachReport.getByTestId("linkedin-coach-reviewed-turn-11");
  await expect(reviewedExperience).toBeVisible();
  await expect(reviewedExperience.getByText("Your saved answer", { exact: true })).toBeVisible();
  await expect(reviewedExperience).toContainText("Add 1 role reminder; verify 1 role before editing.");
  const savedMissingDescriptionExperience = reviewedExperience.getByTestId("linkedin-coach-experience-experience-role-missing-description");
  const savedClarificationExperience = reviewedExperience.getByTestId("linkedin-coach-experience-experience-role-needs-clarification");
  await expect(savedMissingDescriptionExperience.getByRole("button", { name: "Add role reminder", exact: true })).toBeDisabled();
  await expect(savedMissingDescriptionExperience.getByRole("button", { name: "Add role reminder", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(savedMissingDescriptionExperience.getByRole("button", { name: "Keep this role", exact: true })).toBeDisabled();
  await expect(savedClarificationExperience.getByRole("button", { name: "Needs clarification", exact: true })).toBeDisabled();
  await expect(savedClarificationExperience.getByRole("button", { name: "Needs clarification", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(savedClarificationExperience.getByRole("button", { name: "Keep this role", exact: true })).toBeDisabled();

  await reviewedExperience.getByRole("button", { name: "Change this answer", exact: true }).click();
  const keepExperienceRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "experience"
      && request.postDataJSON()?.decision === "keep_current",
  );
  await coachReport.getByTestId("linkedin-coach-active-finding")
    .getByRole("button", { name: "Keep experience as is", exact: true })
    .click();
  const keepExperienceRequest = await keepExperienceRequestPromise;
  expect(keepExperienceRequest.postDataJSON()).toMatchObject({
    coachStepId: "experience",
    decision: "keep_current",
  });
  expect(keepExperienceRequest.postDataJSON().selection).toBeUndefined();
  await expect(savedMissingDescriptionExperience.getByRole("button", { name: "Add role reminder", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(savedMissingDescriptionExperience.getByRole("button", { name: "Keep this role", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(savedClarificationExperience.getByRole("button", { name: "Needs clarification", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(savedClarificationExperience.getByRole("button", { name: "Keep this role", exact: true })).toHaveAttribute("aria-pressed", "true");

  await reviewedExperience.getByRole("button", { name: "Change this answer", exact: true }).click();
  const reopenedExperienceReview = coachReport.getByRole("region", { name: "Experience role review" });
  const reopenedMissingDescription = reopenedExperienceReview.getByTestId("linkedin-coach-experience-experience-role-missing-description");
  const reopenedClarification = reopenedExperienceReview.getByTestId("linkedin-coach-experience-experience-role-needs-clarification");
  await expect(reopenedMissingDescription.getByRole("button", { name: "Add role reminder", exact: true })).toHaveAttribute("aria-pressed", "false");
  await reopenedMissingDescription.getByRole("button", { name: "Add role reminder", exact: true }).click();
  await reopenedClarification.getByRole("button", { name: "Needs clarification", exact: true }).click();
  const restoreExperienceRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "experience"
      && request.postDataJSON()?.decision === "add_to_checklist",
  );
  await coachReport.getByTestId("linkedin-coach-active-finding")
    .getByRole("button", { name: "Add selected reminders", exact: true })
    .click();
  const restoreExperienceRequest = await restoreExperienceRequestPromise;
  expect(restoreExperienceRequest.postDataJSON()).toMatchObject({
    coachStepId: "experience",
    decision: "add_to_checklist",
    selection: {
      experienceActionIds: ["experience-role-missing-description"],
      experienceClarificationIds: ["experience-role-needs-clarification"],
    },
  });

  await coachReport.getByTestId("linkedin-coach-step-12").click();
  const activeSkillsFinding = coachReport.getByTestId("linkedin-coach-active-finding");
  const skillsReview = activeSkillsFinding.getByTestId("linkedin-skills-evidence");
  const skillsSourceReasoning = activeSkillsFinding.getByTestId("linkedin-coach-source-reasoning");
  await expect(skillsSourceReasoning.getByText("Base Resume", { exact: true })).toBeVisible();
  await expect(skillsSourceReasoning.getByText("GitHub", { exact: true })).toBeVisible();
  await expect(skillsSourceReasoning.getByText("Saved applications", { exact: true })).toBeVisible();
  await expect(skillsSourceReasoning.getByText("Authored comparison — not proof", { exact: true })).toBeVisible();
  await expect(skillsSourceReasoning.getByText("Relevance only — not proof", { exact: true })).toHaveCount(2);
  await expect(skillsReview).toBeVisible();
  await expect(skillsReview.getByText("Choose supported skills or claims to verify", { exact: true })).toBeVisible();
  await expect(skillsReview.getByText("GitHub proof", { exact: true })).toBeVisible();
  await expect(skillsReview.getByText("Resume claim", { exact: true })).toHaveCount(2);
  await expect(skillsReview.getByText("Kubernetes", { exact: true })).toHaveCount(0);
  await expect(skillsReview.getByText("0 of 2 selected", { exact: true })).toBeVisible();
  const typeScriptOption = skillsReview.getByRole("button").filter({ hasText: "TypeScript" });
  const dockerOption = skillsReview.getByRole("button").filter({ hasText: "Docker" });
  await expect(typeScriptOption).toHaveAttribute("aria-pressed", "false");
  await expect(dockerOption).toHaveAttribute("aria-pressed", "false");
  const addSelectedSkills = activeSkillsFinding.getByRole("button", { name: "Add selected skill actions", exact: true });
  await expect(addSelectedSkills).toBeDisabled();
  await typeScriptOption.click();
  await expect(typeScriptOption).toHaveAttribute("aria-pressed", "true");
  await expect(dockerOption).toHaveAttribute("aria-pressed", "false");
  await expect(addSelectedSkills).toBeEnabled();

  const skillsDecisionRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "skills"
      && request.postDataJSON()?.decision === "add_to_checklist",
  );
  await addSelectedSkills.click();
  const skillsDecisionRequest = await skillsDecisionRequestPromise;
  expect(skillsDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "skills",
    decision: "add_to_checklist",
    selection: { skillIds: ["TypeScript"] },
  });

  const reviewedSkills = coachReport.getByTestId("linkedin-coach-reviewed-turn-12");
  await expect(reviewedSkills).toContainText("Add these skills: TypeScript.");
  const savedSkillsReview = reviewedSkills.getByTestId("linkedin-skills-evidence");
  await expect(savedSkillsReview.getByRole("button").filter({ hasText: "TypeScript" })).toHaveAttribute("aria-pressed", "true");
  await expect(savedSkillsReview.getByRole("button").filter({ hasText: "Docker" })).toHaveAttribute("aria-pressed", "false");

  await reviewedSkills.getByRole("button", { name: "Change this answer", exact: true }).click();
  const keepSkillsRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "skills"
      && request.postDataJSON()?.decision === "keep_current",
  );
  await coachReport.getByTestId("linkedin-coach-active-finding")
    .getByRole("button", { name: "Keep current", exact: true })
    .click();
  const keepSkillsRequest = await keepSkillsRequestPromise;
  expect(keepSkillsRequest.postDataJSON().selection).toBeUndefined();
  await expect(savedSkillsReview.getByRole("button").filter({ hasText: "TypeScript" })).toHaveAttribute("aria-pressed", "false");
  await expect(savedSkillsReview.getByRole("button").filter({ hasText: "Docker" })).toHaveAttribute("aria-pressed", "false");

  await reviewedSkills.getByRole("button", { name: "Change this answer", exact: true }).click();
  const reopenedSkillsReview = coachReport.getByTestId("linkedin-coach-active-finding")
    .getByTestId("linkedin-skills-evidence");
  const reopenedTypeScript = reopenedSkillsReview.getByRole("button").filter({ hasText: "TypeScript" });
  await expect(reopenedTypeScript).toHaveAttribute("aria-pressed", "false");
  await reopenedTypeScript.click();
  const restoreSkillsRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/analyze")
      && request.method() === "PATCH"
      && request.postDataJSON()?.coachStepId === "skills"
      && request.postDataJSON()?.decision === "add_to_checklist",
  );
  await coachReport.getByTestId("linkedin-coach-active-finding")
    .getByRole("button", { name: "Add selected skill actions", exact: true })
    .click();
  const restoreSkillsRequest = await restoreSkillsRequestPromise;
  expect(restoreSkillsRequest.postDataJSON()).toMatchObject({
    coachStepId: "skills",
    decision: "add_to_checklist",
    selection: { skillIds: ["TypeScript"] },
  });

  for (let stepNumber = 2; stepNumber <= 14; stepNumber += 1) {
    const stepButton = coachReport.getByTestId(`linkedin-coach-step-${stepNumber}`);
    if (await stepButton.getByText(/Added to checklist|Kept current|Confirmed as correct/).count()) continue;
    await stepButton.click();
    const decisionButtonName = "Keep current";
    await coachReport
      .getByTestId("linkedin-coach-active-finding")
      .getByRole("button", { name: decisionButtonName, exact: true })
      .click();
    await expect(stepButton).toContainText("Kept current");
  }
  const coachCompletion = coachReport.getByTestId("linkedin-coach-completion");
  await expect(coachCompletion).toBeVisible();
  await expect(coachCompletion).toBeFocused();
  await expect(coachCompletion).toContainText("All 14 suggestions reviewed");
  await expect(coachCompletion).toContainText("No LinkedIn recommendation or profile change was applied.");
  await expect(coachReport.getByText(/14 reviewed .* 14 total/)).toBeVisible();
  await expect(coachReport.getByRole("button", { name: "Review complete", exact: true })).toBeDisabled();
  const actionPlan = coachReport.getByTestId("linkedin-coach-action-plan");
  await expect(actionPlan).toBeVisible();
  await expect(coachTimeline.getByTestId("linkedin-coach-action-plan")).toBeVisible();
  await expect(actionPlan.getByRole("heading", { name: "Your LinkedIn action plan", exact: true })).toBeVisible();
  await expect(actionPlan.getByRole("list", { name: "Selected LinkedIn actions" }).getByRole("listitem")).toHaveCount(6);
  await expect(actionPlan.getByText("Update your LinkedIn headline to", { exact: true })).toBeVisible();
  await expect(actionPlan.getByText("Profile photo", { exact: true })).toBeVisible();
  await expect(actionPlan.getByText("Banner", { exact: true })).toBeVisible();
  await expect(actionPlan.getByText("Apply grounded rewrites and resolve the remaining evidence gaps", { exact: true })).toBeVisible();
  await expect(actionPlan.getByText(acceptedAchievementRewrite, { exact: true })).toBeVisible();
  await expect(actionPlan.getByText(clarificationPrompt, { exact: true })).toBeVisible();
  const skillsActionPlanItem = actionPlan
    .getByRole("listitem")
    .filter({ hasText: "Add these skills to your LinkedIn profile" });
  await expect(skillsActionPlanItem).toHaveCount(1);
  await expect(skillsActionPlanItem.getByText("TypeScript", { exact: true })).toBeVisible();
  await expect(skillsActionPlanItem.getByText("Docker", { exact: true })).toHaveCount(0);
  const experienceActionPlanItem = actionPlan
    .getByRole("listitem")
    .filter({ hasText: "Update these LinkedIn experience items" });
  await expect(experienceActionPlanItem).toHaveCount(1);
  await expect(experienceActionPlanItem).toContainText("Frontend Developer at Example Labs");
  await expect(experienceActionPlanItem).toContainText("Jul 2023 - Dec 2023");
  await expect(experienceActionPlanItem.getByText(missingExperienceAction, { exact: true })).toBeVisible();
  await expect(experienceActionPlanItem).toContainText("Role/company header needs confirmation");
  await expect(experienceActionPlanItem).toContainText("Mar 2022 - Jun 2023");
  await expect(experienceActionPlanItem).toContainText("Needs clarification");
  await expect(experienceActionPlanItem.getByText(clarificationExperienceAction, { exact: true })).toBeVisible();
  await expect(actionPlan.getByRole("button", { name: "Copy all actions", exact: true })).toBeVisible();
  const checklistEmail = coachReport.getByTestId("linkedin-coach-email");
  await expect(checklistEmail).toBeVisible();
  const resumeEvidenceLink = checklistEmail.getByRole("link", {
    name: "Review Resume evidence",
  });
  const resumeEvidenceHref = await resumeEvidenceLink.getAttribute("href");
  expect(resumeEvidenceHref).toBeTruthy();
  const resumeEvidenceUrl = new URL(
    resumeEvidenceHref ?? "",
    "http://localhost",
  );
  expect(resumeEvidenceUrl.pathname).toBe("/dashboard/builder");
  expect(resumeEvidenceUrl.searchParams.get("panel")).toBe("review");
  expect(resumeEvidenceUrl.searchParams.get("source")).toBe("linkedin");
  expect(resumeEvidenceUrl.searchParams.get("linkedinAnalysisId")).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
  expect(resumeEvidenceUrl.searchParams.get("linkedinStep")).toBe(
    "resume-match",
  );
  await expect(checklistEmail.getByText("test-playwright@example.com", { exact: true })).toBeVisible();
  await expect(checklistEmail.getByRole("button", { name: "Email my checklist", exact: true })).toBeVisible();
  await expect(checklistEmail.getByText("Nothing is sent until you press this button.", { exact: true })).toBeVisible();
  await page.route("**/api/linkedin/checklist-email", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        delivered: true,
        alreadySent: false,
        email: "original-recipient@example.com",
        sentAt: "2026-07-24T02:00:00.000Z",
        delivery: {
          status: "delivered",
          attemptedAt: "2026-07-24T02:00:00.000Z",
          sentAt: "2026-07-24T02:00:00.000Z",
          recipient: "original-recipient@example.com",
        },
      }),
    });
  });
  const checklistRequestPromise = page.waitForRequest(
    (request) => request.url().endsWith("/api/linkedin/checklist-email") && request.method() === "POST",
  );
  await checklistEmail.getByRole("button", { name: "Email my checklist", exact: true }).click();
  const checklistRequest = await checklistRequestPromise;
  expect(checklistRequest.postDataJSON()).toMatchObject({ analysisId: expect.any(String) });
  await expect(checklistEmail.getByText("Checklist sent", { exact: true })).toBeVisible();
  await expect(checklistEmail.getByText("original-recipient@example.com", { exact: true })).toBeVisible();
  await expect(checklistEmail.getByText("test-playwright@example.com", { exact: true })).toHaveCount(0);
  await expect(coachReport.getByRole("button", { name: "Add to checklist", exact: true })).toBeDisabled();
  await expect(
    coachReport
      .getByTestId("linkedin-coach-active-finding")
      .getByRole("button", { name: "Keep current", exact: true }),
  ).toBeDisabled();
  await expect(coachReport.getByText(/checklist delivery has locked this decision/i)).toBeVisible();

  await page.getByText("Priority improvement roadmap", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Path to 90+", exact: true })).toBeVisible();
  const scoreSummary = page.getByLabel("LinkedIn score summary");
  await expect(scoreSummary.getByText("Source confidence", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("Cross-source skill support", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("Not measured", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("No inspectable skill evidence connected", { exact: true })).toBeVisible();
  await page.getByText("Diagnostics and supporting evidence", { exact: true }).click();
  await expect(page.getByText("Optimization checklist", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Professional branding", exact: true })).toBeVisible();
  await expect(page.getByText("Skill verification", { exact: true })).toBeVisible();
  await page.locator("summary").filter({ hasText: "Compare fresh imports" }).click();
  await expect(page.getByRole("heading", { name: "Analysis history", exact: true })).toBeVisible();
  await expect(page.getByLabel("Mark Headline rewrite helpful")).toBeVisible();

  for (const viewport of [
    { width: 320, height: 800 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow, `unexpected page overflow at ${viewport.width}px`).toBe(false);
  }
});

test("source-changed server conflicts immediately make LinkedIn reports read-only", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Job you want").fill("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Skills to highlight").fill("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();
  await expect(page.getByRole("button", { name: "Paste profile text", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Paste everything", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Your LinkedIn profile details").fill(`Avery Morgan
Frontend Developer | React | TypeScript

About
I build accessible web products with React and TypeScript.

Experience
Frontend Developer at Example Labs
January 2025 - Present
Built responsive product workflows.

Skills
React
TypeScript`);

  let patchRequests = 0;
  let emailRequests = 0;
  await page.route("**/api/linkedin/analyze", async (route) => {
    if (route.request().method() === "PATCH") {
      patchRequests += 1;
      await route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Report is stale.",
          code: "LINKEDIN_ANALYSIS_NOT_CURRENT",
          evidenceFreshness: {
            status: "source_changed",
            changedSources: ["base_resume", "github"],
            actionable: false,
            reason: "source_evidence_changed",
          },
        }),
      });
      return;
    }
    await route.continue();
  });
  await page.route("**/api/linkedin/checklist-email", async (route) => {
    emailRequests += 1;
    await route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Report is stale." }) });
  });

  await page.getByRole("button", { name: "Check my profile", exact: true }).click();
  const coachReport = page.getByTestId("linkedin-coach-report");
  const confirmFinding = coachReport.getByRole("button", { name: "This is correct", exact: true });
  await expect(confirmFinding).toBeVisible({ timeout: 90_000 });
  await confirmFinding.click();
  const freshness = page.getByTestId("linkedin-evidence-freshness");
  await expect(freshness).toBeVisible();
  await expect(freshness.getByRole("heading", { name: "Connected evidence changed", exact: true })).toBeVisible();
  await expect(freshness).toContainText("Base Resume, GitHub changed after this report was created");
  await expect(freshness.getByRole("button", { name: "Re-analyze with current evidence", exact: true })).toBeVisible();

  await expect(coachReport.getByText("Saved decisions are read-only", { exact: true })).toBeVisible();
  await expect(coachReport.getByRole("button", { name: "Add to checklist", exact: true })).toHaveCount(0);
  await expect(coachReport.getByRole("button", { name: "Email my checklist", exact: true })).toHaveCount(0);
  await expect(coachReport.getByText("Fresh analysis required", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review Resume evidence", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Show full report now", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mark applied", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit suggestion", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Mark Headline rewrite helpful")).toHaveCount(0);
  await page.getByText("Optional publishing tools", { exact: true }).click();
  await expect(page.getByText("Re-analyze with current evidence before creating a post from this report.", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 320, height: 800 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
  expect(patchRequests).toBe(1);
  expect(emailRequests).toBe(0);
});

test("manual LinkedIn profile import produces grounded intelligence", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Job you want").fill("Full-Stack Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Skills to highlight").fill("React, TypeScript");
  await page.getByRole("button", { name: "Continue to profile check", exact: true }).click();
  await expect(page.getByRole("button", { name: "Paste profile text", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Paste everything", exact: true })).toHaveAttribute("aria-pressed", "true");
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
  await page.route("**/api/linkedin/analyze", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const payload = await response.json() as Record<string, unknown>;
    const report = payload.data && typeof payload.data === "object"
      ? payload.data as Record<string, unknown>
      : payload;
    delete report.analysisId;
    await route.fulfill({
      status: response.status(),
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
  await page.getByRole("button", { name: "Check my profile" }).click();

  await expect(page.getByRole("heading", { name: "Improve your profile one step at a time", exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("linkedin-result-overview")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Temporary report — not saved" })).toBeVisible();
  await expect(page.getByText("Saved analysis controls", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Analysis history", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "This is correct", exact: true })).toBeDisabled();
  await expect(page.getByText("Save this report to email its checklist", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show full report now", exact: true }).click();
  await expect(page.getByTestId("linkedin-result-overview").getByText("Profile text provided", { exact: true })).toBeVisible();
  await page.getByText("Diagnostics and supporting evidence", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Recruiter search visibility", exact: true })).toBeVisible();
  await expect(page.getByText("Priority improvement roadmap", { exact: true })).toBeVisible();
  await expect(page.getByText(/never overwrites your Base Resume/i)).toBeVisible();
});
