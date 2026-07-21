import { expect, test } from "@playwright/test";
import type { PortfolioIntelligenceState, StoredPortfolioRecommendation } from "../../src/lib/portfolio-intelligence-repository";
import type { PortfolioPage, PortfolioScore } from "../../src/lib/portfolio-intelligence";
import { signInAsMockUser } from "./helpers";

const PAGE = {
  url: "https://sample.dev/",
  path: "/",
  type: "home",
  title: "Sample Developer",
  description: "Selected projects and case studies",
  canonicalUrl: "https://sample.dev/",
  headings: ["Sample Developer", "Projects"],
  textExcerpt: "A portfolio of React and TypeScript products.",
  wordCount: 420,
  internalLinks: 5,
  externalLinks: 3,
  externalUrls: ["https://github.com/sample"],
  images: 4,
  imagesMissingAlt: 1,
  forms: 0,
  hasMain: true,
  hasNav: true,
  hasViewport: true,
  hasOpenGraph: true,
  schemaTypes: ["Person"],
  responseBytes: 42_000,
  responseMs: 310,
} satisfies PortfolioPage;

const RECOMMENDATIONS: StoredPortfolioRecommendation[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    analysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    key: "portfolio_contact",
    category: "recruiter_experience",
    priority: "critical",
    status: "pending",
    title: "Add a clear contact action",
    why: "Recruiters need a direct way to start a conversation after reviewing your work.",
    evidence: ["No contact section, page, or email link detected"],
    expectedImpact: "Removes the final conversion barrier.",
    difficulty: "easy",
    estimatedTime: "20-40 minutes",
    decidedAt: null,
    decisionReason: null,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    analysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    key: "portfolio_resume",
    category: "portfolio_completeness",
    priority: "high",
    status: "pending",
    title: "Link the current Resume",
    why: "The portfolio should connect public proof to the canonical career record.",
    evidence: ["No Resume link detected"],
    expectedImpact: "Creates a direct path from projects to role history.",
    difficulty: "easy",
    estimatedTime: "15-30 minutes",
    decidedAt: null,
    decisionReason: null,
  },
];

const SCORES: PortfolioScore[] = [
  { id: "performance", label: "Performance", score: 82, what: "Public loading quality.", why: "Recruiters need fast access to work.", evidence: ["Lighthouse mobile performance: 82/100"], expectedImprovement: "Faster rendering improves first impressions." },
  { id: "project_quality", label: "Project quality", score: 78, what: "Inspectable project proof.", why: "Projects show where skills were applied.", evidence: ["2 projects detected", "1 cross-verified project"], expectedImprovement: "Clearer proof improves recruiter confidence." },
  { id: "recruiter_experience", label: "Recruiter experience", score: 48, what: "Path to evidence and contact.", why: "Recruiters scan quickly.", evidence: ["No contact route found"], expectedImprovement: "A direct contact path removes friction." },
];

function portfolioState(): PortfolioIntelligenceState {
  const storedRecommendations = RECOMMENDATIONS.map((item) => ({ ...item }));
  return {
    analysisId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    versionNumber: 3,
    intelligence: {
      schemaVersion: "1.1",
      engineVersion: "1.1.0",
      analysisId: "portfolio-sample",
      generatedAt: "2026-07-19T09:30:00.000Z",
      sourceFingerprint: "a".repeat(64),
      url: "https://sample.dev/",
      domain: "sample.dev",
      platform: "Vercel",
      framework: "Next.js",
      crawl: {
        requestedUrl: "https://sample.dev/",
        finalUrl: "https://sample.dev/",
        domain: "sample.dev",
        platform: "Vercel",
        framework: "Next.js",
        rendering: "static",
        robotsAllowed: true,
        crawledAt: "2026-07-19T09:30:00.000Z",
        pages: [PAGE, { ...PAGE, url: "https://sample.dev/projects", path: "/projects", type: "projects", title: "Projects" }],
        projects: [{ id: "project-1", name: "Launch Tracker", description: "A measurable application workflow.", technologies: ["React", "TypeScript"], repositoryUrl: "https://github.com/sample/launch-tracker", liveUrl: "https://launch-tracker.example", sourceUrl: "https://sample.dev/projects", imageCount: 2 }],
        discoveredSkills: ["React", "TypeScript", "PostgreSQL"],
        socialLinks: { github: ["https://github.com/sample"], linkedin: [], other: [] },
        hasContact: false,
        hasResumeLink: false,
        hasBlog: false,
        hasCaseStudies: false,
        fetchErrors: [],
      },
      lighthouse: {
        status: "available",
        strategy: "mobile",
        fetchedAt: "2026-07-19T09:30:00.000Z",
        performance: 82,
        accessibility: 91,
        bestPractices: 88,
        seo: 84,
        metrics: { firstContentfulPaintMs: 1_100, largestContentfulPaintMs: 2_200, cumulativeLayoutShift: 0.04, totalBlockingTimeMs: 120, timeToInteractiveMs: 2_900, interactionToNextPaintMs: 180 },
        coreWebVitals: "good",
        opportunities: [{ id: "unused-javascript", title: "Reduce unused JavaScript", description: "Remove code that is not needed for the first view.", estimatedSavingsMs: 900 }],
        error: null,
      },
      scores: SCORES.map((item) => ({ ...item })),
      overallScore: 74,
      recommendations: storedRecommendations.map((item) => ({
        key: item.key,
        category: item.category,
        priority: item.priority,
        status: item.status,
        title: item.title,
        why: item.why,
        evidence: item.evidence,
        expectedImpact: item.expectedImpact,
        difficulty: item.difficulty,
        estimatedTime: item.estimatedTime,
      })),
      verification: {
        verifiedSkills: ["React", "TypeScript"],
        portfolioOnlySkills: ["PostgreSQL"],
        verifiedProjects: [{ name: "Launch Tracker", sources: ["portfolio", "github", "resume"], confidence: 79 }],
        inconsistencies: [{ field: "skill", summary: "PostgreSQL appears only in the Portfolio.", evidence: ["PostgreSQL"] }],
      },
      evidence: { skills: ["React", "TypeScript", "PostgreSQL"], projects: [], searchableText: "React TypeScript Launch Tracker" },
      limitations: ["Scores describe public portfolio evidence, not candidate ability or hiring probability.", "Recommendations never change portfolio content automatically."],
      approvalPolicy: "explicit_approval_required",
    },
    recommendations: storedRecommendations,
    history: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", versionNumber: 3, url: "https://sample.dev/", score: 74, generatedAt: "2026-07-19T09:30:00.000Z" }],
  };
}

test("Portfolio evidence journey prioritizes proof and reviewable improvements", async ({ page, context }) => {
  await signInAsMockUser(context, "test_playwright_portfolio_journey");
  let state = portfolioState();
  let analyzePayload: Record<string, unknown> | null = null;
  let decisionPayload: Record<string, unknown> | null = null;

  await page.route("**/api/portfolio", async (route) => {
    analyzePayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: state }) });
  });
  await page.route("**/api/portfolio/recommendations/*", async (route) => {
    decisionPayload = route.request().postDataJSON() as Record<string, unknown>;
    const recommendationId = route.request().url().split("/").at(-1);
    state = {
      ...state,
      recommendations: state.recommendations.map((item) => item.id === recommendationId ? { ...item, status: "approved", decidedAt: "2026-07-19T09:35:00.000Z" } : item),
    };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: state }) });
  });

  await page.goto("/dashboard/portfolio");
  await expect(page.getByRole("heading", { name: "Portfolio evidence", exact: true })).toBeVisible();
  await page.getByLabel("Portfolio URL").fill("https://sample.dev");
  await page.getByRole("button", { name: "Analyze portfolio evidence" }).click();

  await expect(page.getByTestId("portfolio-result-overview")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What TalentLaunch understood", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highest-impact improvement", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Verified project evidence", exact: true })).toBeVisible();
  expect(analyzePayload).toEqual({ url: "https://sample.dev", force: false });

  await page.getByRole("button", { name: "Approve recommendation: Add a clear contact action" }).click();
  await expect(page.getByText("Approved: Add a clear contact action. Your website was not changed.")).toBeVisible();
  await expect(page.locator("#portfolio-priority-improvement")).toBeFocused();
  await expect(page.getByTestId("portfolio-priority-improvement").getByRole("heading", { name: "Link the current Resume" })).toBeVisible();
  expect(decisionPayload).toEqual({ decision: "approved" });

  await page.getByText("Score diagnostics", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Project quality", exact: true })).toBeVisible();
  await page.getByText("Runtime, crawl, and history", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Crawled pages", exact: true })).toBeVisible();
});
