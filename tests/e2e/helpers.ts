import type { BrowserContext, Page } from "@playwright/test";
import { Document, Packer, Paragraph } from "docx";
import JSZip from "jszip";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const MOCK_USER_ID = "test_playwright_user";

// Smallest acceptable tap target in CSS pixels (WCAG 2.5.5). Layout boxes are floats: a control
// whose CSS height is exactly 44px measured 43.99993896484375px while its parent's entrance
// animation left it at a fractional y offset. The 0.01px tolerance absorbs that rounding noise
// and still fails any control that is genuinely smaller than 44px.
export const MIN_TAP_TARGET_PX = 44 - 0.01;
export const MOCK_DB_PATH = path.join(os.tmpdir(), "talentlaunch-mock-db.json");

type MockPlan = "free" | "resume_ats" | "resume_linkedin" | "full_package";

export function resetMockDb() {
  try {
    if (fs.existsSync(MOCK_DB_PATH)) fs.unlinkSync(MOCK_DB_PATH);
  } catch {
    // A missing or locked temp test file should not hide the real browser assertion.
  }
}

export function seedMockPlans(plans: Record<string, MockPlan>) {
  fs.writeFileSync(MOCK_DB_PATH, JSON.stringify({ plans }, null, 2), "utf8");
}

export async function makeResumeDocx(text: string) {
  const document = new Document({
    sections: [
      {
        children: text.split("\n").map((line) => new Paragraph({ text: line })),
      },
    ],
  });

  return Packer.toBuffer(document);
}

export async function makeLinkedInExportZip() {
  const zip = new JSZip();
  zip.file(
    "Profile.csv",
    'First Name,Last Name,Headline,Summary,Geo Location\nYash,Varpe,"Full Stack Developer | React | AI","I build measurable AI and web products for recruiting teams.","Pune, India"\n',
  );
  zip.file(
    "Positions.csv",
    'Company Name,Title,Description,Location,Started On,Finished On\nTalent Launch,Software Engineer,"Built React and TypeScript workflows used by 1200 candidates.",Remote,Jan 2025,Jun 2025\n',
  );
  zip.file("Skills.csv", "Name\nReact\nTypeScript\nNode.js\nPostgreSQL\nAI\n");
  zip.file("Education.csv", "School Name,Degree Name,Field Of Study,Start Date,End Date\nPune University,B.Tech,Computer Science,2022,2026\n");
  zip.file("Projects.csv", "Title,Description,Url\nResume Workbench,ATS checker and editor,https://example.com\n");
  return zip.generateAsync({ type: "nodebuffer" });
}

export async function signInAsMockUser(context: BrowserContext, userId = MOCK_USER_ID) {
  await context.addCookies([
    {
      name: "mock_user",
      value: userId,
      domain: "localhost",
      path: "/",
    },
  ]);
}

export async function gotoWithDevRetry(
  page: Page,
  url: string,
  options: Parameters<Page["goto"]>[1] = { waitUntil: "domcontentloaded" },
) {
  try {
    await page.goto(url, options);
  } catch (error) {
    if (!String(error).includes("ERR_ABORTED")) throw error;
    await page.goto(url, options);
  }
}
