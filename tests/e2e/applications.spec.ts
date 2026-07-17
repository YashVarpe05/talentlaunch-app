import { expect, test } from "@playwright/test";
import { signInAsMockUser } from "./helpers";

test.setTimeout(180_000);

const COMPANY = "Talent Launch QA";
const ROLE = "Software Engineer";
const JD = "Build secure Next.js and TypeScript product features, write automated tests, optimize APIs, and collaborate across engineering and design.";
const EVIDENCE_INTELLIGENCE = {
  schemaVersion: "1.3",
  engineVersion: "1.3.0",
  applicationId: "00000000-0000-4000-8000-000000000002",
  generatedAt: "2026-07-16T00:00:00.000Z",
  sourceFingerprint: "e".repeat(64),
  target: { company: "Evidence Labs", role: "Platform Engineer", department: null, location: null, employmentType: null },
  sourceVersions: { resumeVersionId: "resume-version", resumeVariantId: null, profileVersionId: null, portfolioAnalysisId: null, githubScannedAt: null, linkedinGeneratedAt: null },
  overallScore: 72,
  confidence: 84,
  scores: [{ id: "overall", label: "Application match", score: 72, available: true, what: "Visible role evidence.", why: "Relevant proof matters.", how: "Compared with the Job Profile.", evidence: ["React and TypeScript visible"], expectedImprovement: "Close verified gaps." }],
  jobProfile: {
    schemaVersion: "1.0",
    sourceFingerprint: "f".repeat(64),
    generatedAt: "2026-07-16T00:00:00.000Z",
    source: { kind: "text", label: "Saved job description", url: null },
    target: { roleTitle: "Platform Engineer", company: "Evidence Labs", department: null, location: null, employmentType: null },
    skills: [
      { name: "React", priority: "required", evidence: "Required: React" },
      { name: "TypeScript", priority: "required", evidence: "Required: TypeScript" },
      { name: "Docker", priority: "required", evidence: "Required: Docker" },
      { name: "AWS", priority: "required", evidence: "Required: AWS" },
    ],
    responsibilities: ["Build scalable APIs and maintain reliable production services."],
    qualifications: [],
    requiredExperienceYears: null,
    educationRequirement: null,
    summary: "Platform role focused on reliable API delivery.",
  },
  jobProfileConfirmed: true,
  jobMatch: {
    score: 68,
    confidence: "high",
    targetRole: "Platform Engineer",
    breakdown: { skills: 66, contextualLanguage: 74, keywordCoverage: 62, experience: 78 },
    skills: [],
    requirements: [
      requirement("react", "React", "strong", "visible", 96, [{ source: "resume", label: "Resume / experience", detail: "Built scalable React APIs." }], null, 0),
      requirement("typescript", "TypeScript", "supported", "visible", 82, [{ source: "resume", label: "Resume / skills", detail: "TypeScript" }], null, 0),
      requirement("docker", "Docker", "weak", "hidden", 62, [{ source: "project_library", label: "Project Library evidence", detail: "Container Lab" }], "Review the project proof and surface it truthfully in the Resume.", 3),
      requirement("aws", "AWS", "missing", "missing", 68, [], "Build or connect inspectable AWS evidence before adding the claim.", 4),
    ],
    matchedSkills: ["React", "TypeScript"],
    missingRequiredSkills: ["Docker", "AWS"],
    missingPreferredSkills: [],
    hiddenSkills: ["Docker"],
    unsupportedSkills: ["AWS"],
    keywordCoverage: { critical: ["React", "TypeScript", "Docker", "AWS"], covered: ["React", "TypeScript"], weak: [], hidden: ["Docker"], missing: ["AWS"] },
    readiness: { match: 68, technicalSkills: 65, experience: 78, projects: 46, evidence: 64, recruiterClarity: 74, ats: 68 },
    improvement: { currentScore: 68, potentialScore: 75, potentialGain: 7, actions: ["Surface the verified Docker project in a tailored Resume.", "Build or connect inspectable AWS evidence before adding the claim."] },
    roleFocus: ["React", "TypeScript", "Docker", "AWS"],
    responsibilities: ["Build scalable APIs and maintain reliable production services."],
    requiredExperienceYears: null,
    resumeTimelineYears: 2,
    degreeRequired: false,
    educationEvidenceFound: true,
  },
  tailoringPlan: {
    schemaVersion: "1.0",
    currentScore: 68,
    potentialScore: 75,
    potentialGain: 7,
    sectionOpportunities: [
      { section: "skills", label: "Skills", currentScore: 65, potentialGain: 5, itemCount: 2 },
      { section: "summary", label: "Summary", currentScore: 74, potentialGain: 2, itemCount: 1 },
    ],
    effortBuckets: { quickWins: ["tailoring:summary:platform-engineer"], focusedWork: ["tailoring:surface:docker"], majorWork: ["tailoring:evidence:aws"] },
    verification: { valid: true, issues: [] },
    items: [
      tailoringItem({
        id: "tailoring:surface:docker",
        title: "Surface verified Docker evidence",
        action: "Review the connected Docker proof, then add the real project contribution to the most relevant Resume section.",
        why: "Docker is supported by connected evidence but is not visible to the ATS or recruiter in the current Resume.",
        factorId: "job_skill_hidden:docker",
        status: "needs_user_fact",
        risk: "medium",
        riskReason: "A truthful result or scope detail must come from the user before AI can draft the change.",
        evidence: [{ source: "project_library", label: "Project Library evidence", detail: "Container Lab" }],
        impact: { min: 2, max: 5 },
        roi: 45,
      }),
      tailoringItem({
        id: "tailoring:evidence:aws",
        title: "AWS needs real evidence",
        action: "Do not add AWS as a keyword yet. Build or connect inspectable evidence first.",
        why: "This required signal is absent from the current Resume and connected evidence.",
        factorId: "job_skill_gap:aws",
        status: "needs_external_evidence",
        risk: "high",
        riskReason: "No defensible evidence is available yet. Adding the claim now would be misleading.",
        evidence: [],
        impact: { min: 3, max: 4 },
        roi: 2,
      }),
    ],
  },
  missingRequirements: ["Docker", "AWS"],
  transferableSkills: ["PostgreSQL"],
  risks: [],
  recommendations: [],
  followUps: [],
  disclaimer: "Talent Launch measures visible evidence and preparation. It cannot predict hiring decisions.",
};

function requirement(id: string, name: string, status: string, visibility: string, confidence: number, evidence: Array<{ source: string; label: string; detail: string }>, nextAction: string | null, potentialScoreImpact: number) {
  return { id: `job_requirement_${id}`, kind: "skill", requirement: name, priority: "required", status, visibility, confidence, evidence, why: "The job marks this skill as required; visible Resume proof is evaluated separately from connected evidence.", nextAction, potentialScoreImpact };
}

function tailoringItem(input: { id: string; title: string; action: string; why: string; factorId: string; status: string; risk: string; riskReason: string; evidence: Array<{ source: string; label: string; detail: string }>; impact: { min: number; max: number }; roi: number }) {
  return {
    recommendation: { recommendationId: input.id, version: "1.0.0", priority: 90, severity: "high", title: input.title, action: input.action, categoryId: "job_match_keywords", factorIds: [input.factorId], evidenceTarget: null, expectedMechanicalDelta: input.impact, expectedUserValue: input.why, confidence: 0.82, effort: input.status === "needs_external_evidence" ? "multi_session" : "5_to_20_min", difficulty: input.status === "needs_external_evidence" ? "new_work" : "evidence_gathering", truthConstraints: ["Do not invent evidence."], resolutionTest: "Re-run job-fit analysis and confirm the evidence is visible and defensible." },
    review: { recommendationId: input.id, status: input.status, rank: 900, evidenceClaimIds: [], evidence: [], question: input.status === "needs_user_fact" ? "What did you build with Docker, and what was the truthful result?" : null },
    requirement: null,
    section: "skills",
    currentText: null,
    supportingEvidence: input.evidence,
    time: input.status === "needs_external_evidence" ? { label: "Multi-session", minMinutes: 180, maxMinutes: null } : { label: "5-20 minutes", minMinutes: 10, maxMinutes: 20 },
    risk: { level: input.risk, reason: input.riskReason },
    returnOnEffort: input.roi,
  };
}

test("application CRUD hands the selected JD to Resume Checker", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_applications");

  await page.goto("/dashboard/applications", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "+ Track a job" }).click();
  const intakeProgress = page.getByTestId("job-journey-progress");
  await expect(intakeProgress).toContainText("Understand job");
  await expect(intakeProgress.locator('[aria-current="step"]')).toContainText("Understand job");
  await page.getByLabel("Company").fill(COMPANY);
  await page.getByLabel("Role title").fill(ROLE);
  await page.getByRole("textbox", { name: "Job description", exact: true }).fill(JD);
  await page.getByRole("button", { name: "Understand this job" }).click();
  const understanding = page.getByTestId("job-understanding-review");
  await expect(understanding).toBeVisible({ timeout: 30_000 });
  await expect(understanding).toContainText("What TalentLaunch understood");
  await expect(understanding.getByRole("button", { name: "Confirm and save job" })).toBeEnabled();
  await understanding.getByRole("button", { name: "Confirm and save job" }).click();

  await expect(page.getByRole("heading", { name: `${COMPANY} — ${ROLE}` })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Use in Resume Checker" }).click();
  await expect(page).toHaveURL(/\/dashboard\/checker\?applicationId=/, { timeout: 30_000 });
  const applicationJdCard = page.getByTestId("checker-application-jd-card");
  await expect(applicationJdCard).toBeVisible({ timeout: 30_000 });
  await expect(applicationJdCard).toContainText(COMPANY);
  await expect(applicationJdCard).toContainText(ROLE);

  await page.getByRole("button", { name: "Use This JD" }).click();
  await expect(applicationJdCard).toContainText("Currently selected");
  await expect(page.getByRole("button", { name: "JD selected" })).toBeVisible();

  await page.getByRole("button", { name: "Use a different JD" }).click();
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

test("application intelligence explains requirement evidence and remains usable on mobile", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_job_evidence");
  let reviewStartPayload: Record<string, unknown> | null = null;
  await page.route("**/api/applications/*/analyze", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ intelligence: EVIDENCE_INTELLIGENCE }) });
  });
  await page.route("**/api/applications/*/tailoring-review/start", async (route) => {
    reviewStartPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ data: { href: "/dashboard/applications?tailoringReview=opened" } }),
    });
  });

  await page.goto("/dashboard/applications", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "+ Track a job" }).click();
  await page.getByLabel("Company").fill("Evidence Labs");
  await page.getByLabel("Role title").fill("Platform Engineer");
  await page.getByRole("textbox", { name: "Job description", exact: true }).fill(
    "Required: React, TypeScript, Docker, and AWS. Build scalable APIs and maintain reliable production services.",
  );
  await page.getByRole("button", { name: "Understand this job" }).click();
  const understanding = page.getByTestId("job-understanding-review");
  await expect(understanding).toBeVisible({ timeout: 30_000 });
  await understanding.getByRole("button", { name: "Confirm and save job" }).click();

  const [analysisResponse] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/applications/") && response.url().endsWith("/analyze") && response.request().method() === "POST"),
    page.getByRole("button", { name: "Analyze application" }).click(),
  ]);
  const analysisPayload = await analysisResponse.json();
  expect(analysisResponse.ok(), JSON.stringify(analysisPayload)).toBe(true);
  const evidence = page.getByTestId("job-evidence-match");
  await expect(evidence).toBeVisible({ timeout: 60_000 });
  await expect(evidence.getByRole("heading", { name: "Career readiness for this role" })).toBeVisible();
  await expect(evidence).toContainText("Resume match stays ATS-safe");
  await expect(evidence).toContainText("Cross-platform evidence");
  await expect(evidence).toContainText("GitHub");
  const journeyProgress = page.getByTestId("job-journey-progress");
  await expect(journeyProgress.locator('[aria-current="step"]')).toContainText("Review plan");
  expect(await evidence.getByTestId("job-requirement-row").count()).toBeGreaterThanOrEqual(4);

  const tailoringPlan = page.getByTestId("application-tailoring-plan");
  await expect(tailoringPlan).toBeVisible();
  await expect(tailoringPlan.getByRole("heading", { name: "AI tailoring plan" })).toBeVisible();
  await expect(tailoringPlan).toContainText("Nothing has been edited yet");
  await expect(tailoringPlan).toContainText("68%");
  await expect(tailoringPlan).toContainText("75%");
  await expect(tailoringPlan).toContainText("Your Resume can reach");
  await expect(tailoringPlan).toContainText("Ready now");
  await expect(tailoringPlan).toContainText("Review minutes");
  const dockerPlan = tailoringPlan.getByTestId("tailoring-plan-item").filter({ hasText: "Docker" }).first();
  await dockerPlan.getByText("Surface verified Docker evidence", { exact: true }).click();
  for (const label of ["What", "Why", "Supporting evidence", "Confidence", "Expected impact", "Time", "Risk", "Done when"]) await expect(dockerPlan.getByText(label, { exact: true })).toBeVisible();

  const reactRequirement = evidence.getByTestId("job-requirement-row").filter({ hasText: "React" }).first();
  await reactRequirement.getByText("React", { exact: true }).click();
  await expect(reactRequirement.getByText("Why this result")).toBeVisible();
  await expect(reactRequirement.getByText("Evidence", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(evidence).toBeVisible();
  await expect(tailoringPlan).toBeVisible();
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(horizontalOverflow).toBe(false);
  await expect(page.getByRole("link", { name: "Review tailoring plan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Resume Builder" })).toHaveCount(0);

  const reviewNavigation = page.waitForURL(/tailoringReview=opened/, { waitUntil: "commit", timeout: 30_000 });
  await tailoringPlan.getByRole("button", { name: "Review changes" }).click();
  await reviewNavigation;
  expect(reviewStartPayload).toEqual({ recommendationId: "tailoring:surface:docker" });
});
