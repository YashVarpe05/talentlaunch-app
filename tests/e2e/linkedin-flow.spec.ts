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
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Target position").fill("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Priority competencies").fill("React, TypeScript");
  await page.getByRole("button", { name: "Use these priorities", exact: true }).click();
  await page.getByTestId("linkedin-upload-input").setInputFiles({
    name: "profile.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await page.getByRole("button", { name: "Analyze profile evidence", exact: true }).click();

  await expect(page.getByRole("alert").filter({ hasText: "Analysis boundary reached." })).toHaveCount(1);
  await expect(page.getByText("Private evidence storage returned an incomplete upload plan.", { exact: true })).toHaveCount(0);
  expect(signedUploadReached).toBe(true);
  expect(analysisReached).toBe(true);
});

test("members without LinkedIn Save to PDF can use guided profile capture", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Target position").fill("Frontend Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Priority competencies").fill("React, TypeScript");
  await page.getByRole("button", { name: "Use these priorities", exact: true }).click();

  await expect(page.getByRole("heading", { name: "LinkedIn profile-data export is the best source", exact: true })).toBeVisible();
  await expect(page.getByText(/Do not include Messages, Connections, or unrelated activity/i)).toBeVisible();
  await page.getByText("No LinkedIn “Save to PDF” option?", { exact: true }).click();
  await expect(page.getByText(/desktop-only, English-only, and not available to every member/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open my profile to print", exact: true })).toHaveAttribute(
    "href",
    "https://www.linkedin.com/in/avery-morgan-example",
  );
  await page.getByRole("button", { name: "Use guided copy", exact: true }).click();
  await expect(page.getByRole("button", { name: "Manual paste", exact: true })).toHaveAttribute("aria-pressed", "true");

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
  await page.getByRole("button", { name: "Analyze profile evidence", exact: true }).click();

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
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("What is your LinkedIn profile?");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByPlaceholder("linkedin.com/in/your-name").press("Enter");
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("What position are you targeting?");
  await expect(page.getByLabel("Target position")).toBeFocused();
  await expect(page.getByText("linkedin.com/in/avery-morgan-example", { exact: true })).toBeVisible();
  await page.getByLabel("Target position").fill("Frontend Developer");
  await page.getByLabel("Target position").press("Enter");
  await expect(page.getByTestId("linkedin-coach-active-question")).toHaveText("Which competencies should your profile emphasize?");
  await expect(page.getByLabel("Priority competencies")).toBeFocused();
  await expect(page.getByText("Frontend Developer", { exact: true })).toBeVisible();
  await page.getByLabel("Priority competencies").fill("React, TypeScript, accessibility");
  await page.getByRole("button", { name: "Use these priorities", exact: true }).click();
  const identityConnection = page.getByRole("link", { name: "Connect LinkedIn" });
  await expect(identityConnection).toBeVisible();
  await expect(identityConnection).toHaveAttribute("href", "/api/linkedin/connect?intent=identity");
  await expect(page.getByText(/requests basic identity and the current profile photo only.*cannot read your headline.*cannot publish posts/i)).toBeVisible();
  await expect(page.getByText(/standard LinkedIn sign-in connection.*does not provide banner images/i)).toBeVisible();
  const onePixelPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZyKsAAAAASUVORK5CYII=", "base64");
  await page.getByLabel("Profile photo").setInputFiles({ name: "profile.png", mimeType: "image/png", buffer: onePixelPng });
  await page.getByLabel("Banner image").setInputFiles({ name: "banner.png", mimeType: "image/png", buffer: onePixelPng });

  const archive = await makeLinkedInExportZip();
  const archiveBytes = Array.from(archive);
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], "Basic_LinkedInDataExport.zip", { type: "application/zip" }));
    return transfer;
  }, archiveBytes);
  await page.getByTestId("linkedin-upload-dropzone").dispatchEvent("drop", { dataTransfer });
  await expect(page.getByText("Basic_LinkedInDataExport.zip")).toBeVisible();
  await page.getByRole("button", { name: "Analyze profile evidence" }).click();

  await expect(page.getByTestId("linkedin-result-overview").getByText("LinkedIn data export", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("linkedin-result-overview").getByText("70% source confidence", { exact: true })).toBeVisible();
  await expect(page.getByTestId("linkedin-result-overview").getByText("Cross-source support not measured", { exact: true })).toBeVisible();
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
  await expect(page.getByTestId("linkedin-result-overview").getByText(/not an official LinkedIn score/i)).toBeVisible();
  const evidenceJourney = page.getByRole("list", { name: "LinkedIn evidence journey" });
  await expect(
    evidenceJourney.getByRole("listitem").filter({ hasText: "Review evidence" }),
  ).toHaveAttribute("aria-current", "step");

  const coachReport = page.getByTestId("linkedin-coach-report");
  await expect(coachReport).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your evidence-led profile review", exact: true })).toBeVisible();
  const coachSummary = page.getByLabel("Coach finding summary");
  await expect(coachSummary.getByText("Strong signals", { exact: true })).toBeVisible();
  await expect(coachSummary.getByText("Needs attention", { exact: true })).toBeVisible();
  await expect(coachSummary.getByText("Needs verification", { exact: true })).toBeVisible();
  await expect(coachReport.getByTestId("linkedin-coach-active-finding")).toHaveCount(1);
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Finding 1 of 14");
  await expect(coachReport.getByTestId("linkedin-coach-conversation-finding")).toBeVisible();
  await expect(coachReport.getByTestId("linkedin-coach-question")).toHaveText(
    "Does this still match what is currently on your LinkedIn profile?",
  );

  const firstCoachStep = coachReport.getByTestId("linkedin-coach-step-1");
  const secondCoachStep = coachReport.getByTestId("linkedin-coach-step-2");
  const thirdCoachStep = coachReport.getByTestId("linkedin-coach-step-3");
  await expect(firstCoachStep).toHaveAttribute("aria-current", "step");
  await expect(firstCoachStep).toContainText("Active finding");
  await expect(coachReport.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await expect(coachReport.getByRole("button", { name: "Next finding", exact: true })).toBeDisabled();
  const persistedCoachProgress: Record<string, { decision: string; updatedAt: string }> = {};
  await page.route("**/api/linkedin/analyze", async (route) => {
    const request = route.request();
    if (request.method() !== "PATCH") {
      await route.continue();
      return;
    }
    const body = request.postDataJSON() as { coachStepId?: string; decision?: string };
    if (!body.coachStepId || !body.decision) {
      await route.continue();
      return;
    }
    persistedCoachProgress[body.coachStepId] = {
      decision: body.decision,
      updatedAt: new Date().toISOString(),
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
  await coachReport.getByRole("button", { name: "Confirm finding", exact: true }).click();
  const firstDecisionRequest = await firstDecisionRequestPromise;
  expect(firstDecisionRequest.postDataJSON()).toMatchObject({
    coachStepId: "custom-url",
    decision: "confirmed",
  });

  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Finding 2 of 14");
  await expect(firstCoachStep).toContainText("Confirmed finding");
  await expect(secondCoachStep).toHaveAttribute("aria-current", "step");
  await expect(
    coachReport.getByRole("heading", { name: "Frontend Developer is saved as review context", exact: true }),
  ).toBeFocused();
  await expect(page.getByText("User-supplied target: Frontend Developer", { exact: true })).toBeVisible();

  await secondCoachStep.focus();
  await secondCoachStep.press("ArrowRight");
  await expect(thirdCoachStep).toBeFocused();
  await expect(thirdCoachStep).toHaveAttribute("aria-current", "step");
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Finding 3 of 14");
  await expect(secondCoachStep).toContainText("To review");
  await expect(coachReport.getByText(/1 reviewed .* 14 total/)).toBeVisible();

  await coachReport.getByTestId("linkedin-coach-step-5").click();
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Finding 5 of 14");
  await expect(page.getByAltText("Locally selected LinkedIn profile photo preview")).toBeVisible();
  await expect(page.getByAltText("Locally selected LinkedIn banner preview")).toHaveCount(0);
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  await expect(coachReport.getByTestId("linkedin-coach-step-5")).toContainText("Added to checklist");

  await coachReport.getByTestId("linkedin-coach-step-6").click();
  await expect(coachReport.getByTestId("linkedin-coach-progress")).toHaveText("Finding 6 of 14");
  await expect(page.getByAltText("Locally selected LinkedIn banner preview")).toBeVisible();
  await expect(page.getByAltText("Locally selected LinkedIn profile photo preview")).toHaveCount(0);
  await coachReport.getByRole("button", { name: "Add to checklist", exact: true }).click();
  await expect(coachReport.getByTestId("linkedin-coach-step-6")).toContainText("Added to checklist");

  await coachReport.getByTestId("linkedin-coach-step-11").click();
  const roleFindings = coachReport.getByRole("region", { name: "Role-by-role findings" });
  await expect(roleFindings).toBeVisible();
  await expect(roleFindings.getByRole("listitem")).toHaveCount(1);
  await expect(roleFindings.getByRole("heading", { name: /Software Engineer/i })).toBeVisible();
  await expect(roleFindings.getByText("Evidence", { exact: true })).toBeVisible();
  await expect(roleFindings.getByText("Action", { exact: true })).toBeVisible();
  await expect(
    roleFindings.getByText(/^(Looks strong|Needs attention|Review|Not verified)$/).first(),
  ).toBeVisible();

  for (let stepNumber = 2; stepNumber <= 14; stepNumber += 1) {
    const stepButton = coachReport.getByTestId(`linkedin-coach-step-${stepNumber}`);
    if (await stepButton.getByText(/Added to checklist|Keep current|Confirmed finding/).count()) continue;
    await stepButton.click();
    const decisionButtonName = "Keep current";
    await coachReport.getByRole("button", { name: decisionButtonName, exact: true }).click();
    await expect(stepButton).toContainText("Keep current");
  }
  const coachCompletion = coachReport.getByTestId("linkedin-coach-completion");
  await expect(coachCompletion).toBeVisible();
  await expect(coachCompletion).toBeFocused();
  await expect(coachCompletion).toContainText("All 14 findings reviewed");
  await expect(coachCompletion).toContainText("No LinkedIn recommendation or profile change was applied.");
  await expect(coachReport.getByText(/14 reviewed .* 14 total/)).toBeVisible();
  await expect(coachReport.getByRole("button", { name: "Review complete", exact: true })).toBeDisabled();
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
  await expect(coachReport.getByRole("button", { name: "Keep current", exact: true })).toBeDisabled();
  await expect(coachReport.getByText(/checklist delivery has locked this decision/i)).toBeVisible();

  await page.getByText("Priority improvement roadmap", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Path to 90+", exact: true })).toBeVisible();
  const scoreSummary = page.getByLabel("LinkedIn score summary");
  await expect(scoreSummary.getByText("Source confidence", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("Cross-source skill support", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("Not measured", { exact: true })).toBeVisible();
  await expect(scoreSummary.getByText("No separate Resume or GitHub evidence", { exact: true })).toBeVisible();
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

test("manual LinkedIn profile import produces grounded intelligence", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "resume_linkedin" });
  await signInAsMockUser(context);
  await page.goto("/dashboard/linkedin");
  await page.getByPlaceholder("linkedin.com/in/your-name").fill("linkedin.com/in/avery-morgan-example");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Target position").fill("Full-Stack Developer");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Priority competencies").fill("React, TypeScript");
  await page.getByRole("button", { name: "Use these priorities", exact: true }).click();
  await page.getByRole("button", { name: "Manual paste" }).click();
  await expect(page.getByRole("button", { name: "Manual paste" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Paste all at once", exact: true }).click();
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
  await page.getByRole("button", { name: "Analyze profile evidence" }).click();

  await expect(page.getByTestId("linkedin-result-overview").getByText("Manual profile", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("status").filter({ hasText: "Temporary report — not saved" })).toBeVisible();
  await expect(page.getByText("Saved analysis controls", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Analysis history", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirm finding", exact: true })).toBeDisabled();
  await expect(page.getByText("Save this report to email its checklist", { exact: true })).toBeVisible();
  await page.getByText("Diagnostics and supporting evidence", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Recruiter search visibility", exact: true })).toBeVisible();
  await expect(page.getByText("Priority improvement roadmap", { exact: true })).toBeVisible();
  await expect(page.getByText(/never overwrites your Base Resume/i)).toBeVisible();
});
