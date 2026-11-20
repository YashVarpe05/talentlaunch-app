import { expect, test } from "@playwright/test";
import { gotoWithDevRetry, MOCK_USER_ID, seedMockPlans, signInAsMockUser } from "./helpers";

test.setTimeout(240_000);

// Chromium's fake capture device stands in for the microphone, so recording
// runs end to end without hardware or a permission prompt. The interview API
// is stubbed: this smoke covers the browser side (Permissions-Policy, mode
// switcher, MediaRecorder upload); tests/interview-voice.ts covers the routes.
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

const sessionId = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const now = "2026-11-08T10:00:00.000Z";
const question = {
  id: "q1",
  kind: "project",
  question: "Walk me through a project you are proud of.",
  whyAsked: "It shows ownership.",
  answerGuide: "Situation, actions, trade-offs, outcome.",
  topic: "Ownership",
};
const session = {
  id: sessionId,
  checkerReportId: null,
  targetRole: "Backend Engineer",
  status: "in_progress",
  questions: [question],
  answers: [] as unknown[],
  finalReport: null,
  interviewType: "technical",
  difficulty: "intermediate",
  company: null,
  applicationId: null,
  profile: null,
  readiness: null,
  plan: null,
  createdAt: now,
  updatedAt: now,
  completedAt: null,
};
const answered = {
  ...session,
  answers: [{
    questionId: "q1",
    answer: "I built a report cache that cut latency by a third.",
    score: 72,
    feedback: "Clear ownership; add the trade-off you made.",
    strengths: ["Owned the work"],
    risks: [],
    answeredAt: now,
  }],
};

test("a spoken answer is recorded from the microphone, uploaded, and scored", async ({ page, context }) => {
  seedMockPlans({ [MOCK_USER_ID]: "full_package" });
  await signInAsMockUser(context);

  let uploadedType = "";
  let uploadedBytes = 0;
  await page.route("**/api/v1/interviews", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data: session }) });
  });
  await page.route(`**/api/v1/interviews/${sessionId}/answer-audio**`, async (route) => {
    uploadedType = route.request().headers()["content-type"] ?? "";
    uploadedBytes = route.request().postDataBuffer()?.byteLength ?? 0;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { session: answered, transcript: answered.answers[0].answer, truncated: false } }) });
  });

  await gotoWithDevRetry(page, "/dashboard/interviews");
  const headers = (await page.request.get("/dashboard/interviews")).headers();
  expect(headers["permissions-policy"] ?? "").toContain("microphone=(self)");
  const elsewhere = (await page.request.get("/dashboard")).headers();
  expect(elsewhere["permissions-policy"] ?? "").toContain("microphone=()");
  await expect(page.getByTestId("interview-workspace")).toBeVisible({ timeout: 30_000 });

  // A fill that lands before hydration leaves the text in the DOM but not in
  // React state, and refilling the same text afterwards fires no change event.
  // Clear first so every attempt is a real change, until React has the value.
  const startPractice = page.getByRole("button", { name: "Start practice" });
  const targetRole = page.getByLabel("Target role");
  await expect(async () => {
    await targetRole.fill("");
    await targetRole.fill("Backend Engineer");
    await expect(startPractice).toBeEnabled({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await startPractice.click();
  await expect(page.getByTestId("interview-practice")).toBeVisible();

  const modes = page.getByTestId("interview-answer-mode");
  await expect(modes.getByRole("radio", { name: "Live call" })).toHaveCount(0);
  await modes.getByRole("radio", { name: "Text" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(modes.getByRole("radio", { name: "Voice" })).toBeChecked();

  const voice = page.getByTestId("interview-voice-answer");
  await expect(voice.getByText("How voice practice uses your microphone")).toBeVisible();
  await voice.getByRole("button", { name: "Start recording" }).click();
  // Chromium starts its fake capture device on first use, which can take over five seconds on a busy machine; the app shows "Waiting for microphone" until it does.
  await expect(voice.getByRole("button", { name: "Stop recording" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2_000);
  await voice.getByRole("button", { name: "Stop recording" }).click();
  await voice.getByRole("button", { name: "Submit spoken answer" }).click();

  await expect(page.getByTestId("interview-answer-feedback")).toBeVisible();
  expect(uploadedType).toMatch(/^audio\//);
  expect(uploadedBytes).toBeGreaterThan(0);
});
