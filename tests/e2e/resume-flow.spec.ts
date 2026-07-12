import { test, expect } from "@playwright/test";
import { makeResumeDocx, resetMockDb, signInAsMockUser } from "./helpers";

test.setTimeout(120_000);

const RESUME_TEXT = `# Aditya Bhagat
adityabhagat007@gmail.com | +91 98765 43210

## Experience
**Web Developer Intern — Acme Labs** (Jan 2025 – Jun 2025)
- Built a React dashboard used by 2,000 students, reducing support tickets 35%
- Developed REST APIs with Node.js and PostgreSQL handling 10k requests/day

## Skills
React, TypeScript, Node.js, Kubernetes
`;

test("Resume upload and ATS match scoring flow", async ({ page, context }) => {
  resetMockDb();

  page.on("pageerror", (err) => console.error(`[BROWSER ERROR] ${err.message}`));

  await signInAsMockUser(context);

  await page.goto("/dashboard/resume");

  // Interact with a React control first so the file change cannot race hydration.
  await page.getByRole("button", { name: "Web Dev" }).click();

  // Upload a real DOCX so the test exercises production file validation.
  const resume = await makeResumeDocx(RESUME_TEXT);
  await page.setInputFiles("input[type='file']", {
    name: "resume.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: resume,
  });

  // Paste a job description containing skills
  await page.fill(
    "textarea",
    "We are looking for a Software Engineer with expertise in React, TypeScript, Node.js, and Kubernetes."
  );

  // Submit scoring form
  await page.click("button:has-text('Check my match')");

  // Verify match results view loaded successfully
  await expect(page.locator("text=Matched skills")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("text=Missing — add these")).toBeVisible();
  await expect(page.locator("text=/ 100")).toBeVisible(); // Score gauge text
});
