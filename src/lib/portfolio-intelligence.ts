import type { GithubPublicScan } from "./github-public-scan";
import type { LinkedInIntelligence } from "./linkedin-intelligence";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import { textHasSkill } from "./skill-match";

export const PORTFOLIO_INTELLIGENCE_SCHEMA_VERSION = "1.1";
export const PORTFOLIO_INTELLIGENCE_ENGINE_VERSION = "1.1.0";

export type PortfolioPageType = "home" | "projects" | "about" | "experience" | "skills" | "contact" | "blog" | "resume" | "case_study" | "other";
export type PortfolioRecommendationStatus = "pending" | "approved" | "rejected";

export type PortfolioPage = {
  url: string;
  path: string;
  type: PortfolioPageType;
  title: string | null;
  description: string | null;
  canonicalUrl: string | null;
  headings: string[];
  textExcerpt: string;
  wordCount: number;
  internalLinks: number;
  externalLinks: number;
  externalUrls: string[];
  images: number;
  imagesMissingAlt: number;
  forms: number;
  hasMain: boolean;
  hasNav: boolean;
  hasViewport: boolean;
  hasOpenGraph: boolean;
  schemaTypes: string[];
  responseBytes: number;
  responseMs: number;
};

export type PortfolioProject = {
  id: string;
  name: string;
  description: string | null;
  technologies: string[];
  repositoryUrl: string | null;
  liveUrl: string | null;
  sourceUrl: string;
  imageCount: number;
};

export type PortfolioCrawlSnapshot = {
  requestedUrl: string;
  finalUrl: string;
  domain: string;
  platform: string;
  framework: string | null;
  rendering: "static" | "rendered" | "unavailable";
  robotsAllowed: boolean;
  crawledAt: string;
  pages: PortfolioPage[];
  projects: PortfolioProject[];
  discoveredSkills: string[];
  socialLinks: { github: string[]; linkedin: string[]; other: string[] };
  hasContact: boolean;
  hasResumeLink: boolean;
  hasBlog: boolean;
  hasCaseStudies: boolean;
  fetchErrors: Array<{ url: string; message: string }>;
};

export type PortfolioLighthouseSnapshot = {
  status: "available" | "unavailable" | "not_configured";
  strategy: "mobile";
  fetchedAt: string;
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  metrics: {
    firstContentfulPaintMs: number | null;
    largestContentfulPaintMs: number | null;
    cumulativeLayoutShift: number | null;
    totalBlockingTimeMs: number | null;
    timeToInteractiveMs: number | null;
    interactionToNextPaintMs: number | null;
  };
  coreWebVitals: "good" | "needs_improvement" | "poor" | "insufficient_data";
  opportunities: Array<{ id: string; title: string; description: string; estimatedSavingsMs: number | null }>;
  error: string | null;
};

export type PortfolioScore = {
  id: "performance" | "seo" | "accessibility" | "project_quality" | "professional_branding" | "technical_quality" | "content_quality" | "recruiter_experience" | "portfolio_completeness" | "ui_ux";
  label: string;
  score: number;
  what: string;
  why: string;
  evidence: string[];
  expectedImprovement: string;
};

export type PortfolioRecommendation = {
  key: string;
  category: PortfolioScore["id"];
  priority: "critical" | "high" | "medium" | "low";
  title: string;
  why: string;
  evidence: string[];
  expectedImpact: string;
  difficulty: "easy" | "moderate" | "advanced";
  estimatedTime: string;
  status: PortfolioRecommendationStatus;
};

export type PortfolioVerification = {
  verifiedSkills: string[];
  portfolioOnlySkills: string[];
  verifiedProjects: Array<{ name: string; sources: Array<"portfolio" | "github" | "resume" | "linkedin">; confidence: number }>;
  inconsistencies: Array<{ field: "project" | "skill" | "identity"; summary: string; evidence: string[] }>;
};

export type PortfolioIntelligence = {
  schemaVersion: typeof PORTFOLIO_INTELLIGENCE_SCHEMA_VERSION;
  engineVersion: typeof PORTFOLIO_INTELLIGENCE_ENGINE_VERSION;
  analysisId: string;
  generatedAt: string;
  sourceFingerprint: string;
  url: string;
  domain: string;
  platform: string;
  framework: string | null;
  crawl: PortfolioCrawlSnapshot;
  lighthouse: PortfolioLighthouseSnapshot;
  scores: PortfolioScore[];
  overallScore: number;
  recommendations: PortfolioRecommendation[];
  verification: PortfolioVerification;
  evidence: {
    skills: string[];
    projects: PortfolioProject[];
    searchableText: string;
  };
  limitations: string[];
  approvalPolicy: "explicit_approval_required";
};

export function buildPortfolioIntelligence(input: {
  crawl: PortfolioCrawlSnapshot;
  lighthouse: PortfolioLighthouseSnapshot;
  resumeDocument: CanonicalResumeDocument | null;
  github: GithubPublicScan | null;
  linkedin: LinkedInIntelligence | null;
  sourceFingerprint: string;
  generatedAt?: string;
}): PortfolioIntelligence {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const pages = input.crawl.pages;
  const home = pages.find((page) => page.type === "home") ?? pages[0];
  const pageTypes = new Set(pages.map((page) => page.type));
  const totalImages = sum(pages.map((page) => page.images));
  const missingAlt = sum(pages.map((page) => page.imagesMissingAlt));
  const metadataCoverage = ratio(pages.filter((page) => page.title && page.description).length, pages.length);
  const semanticCoverage = ratio(pages.filter((page) => page.hasMain && page.hasNav).length, pages.length);
  const averageResponseMs = mean(pages.map((page) => page.responseMs), 0);
  const lighthouse = input.lighthouse;
  const fallbackPerformance = clamp(100 - Math.max(0, averageResponseMs - 500) / 35 - sum(pages.map((page) => page.responseBytes)) / 180_000);
  const accessibilityFallback = clamp(55 + semanticCoverage * 25 + ratio(totalImages - missingAlt, totalImages) * 20);
  const seoFallback = clamp(35 + metadataCoverage * 35 + (home?.hasOpenGraph ? 10 : 0) + (pages.some((page) => page.schemaTypes.length) ? 10 : 0) + (input.crawl.hasResumeLink ? 5 : 0) + (input.crawl.hasContact ? 5 : 0));
  const projectQuality = clamp(input.crawl.projects.reduce((score, project) => score + 15 + (project.description && project.description.length >= 80 ? 10 : 0) + (project.repositoryUrl ? 10 : 0) + (project.liveUrl ? 10 : 0) + (project.imageCount ? 5 : 0), 10));
  const contentQuality = clamp(25 + (pageTypes.has("about") ? 18 : 0) + (pageTypes.has("projects") ? 18 : 0) + (pageTypes.has("case_study") ? 14 : 0) + (input.crawl.projects.some((project) => (project.description?.length ?? 0) >= 80) ? 15 : 0) + (pages.reduce((count, page) => count + page.wordCount, 0) >= 500 ? 10 : 0));
  const branding = clamp(25 + (pageTypes.has("about") ? 20 : 0) + (input.crawl.hasContact ? 20 : 0) + (input.crawl.socialLinks.github.length ? 10 : 0) + (input.crawl.socialLinks.linkedin.length ? 10 : 0) + (input.crawl.domain.split(".").length === 2 ? 15 : 5));
  const recruiterExperience = clamp(20 + (home?.hasNav ? 15 : 0) + (pageTypes.has("projects") ? 20 : 0) + (pageTypes.has("about") ? 10 : 0) + (input.crawl.hasContact ? 15 : 0) + (input.crawl.hasResumeLink ? 15 : 0) + (input.crawl.projects.some((project) => project.liveUrl || project.repositoryUrl) ? 5 : 0));
  const completeness = clamp(["home", "about", "projects", "skills", "experience", "contact"].filter((type) => pageTypes.has(type as PortfolioPageType)).length / 6 * 85 + (input.crawl.hasResumeLink ? 5 : 0) + (input.crawl.socialLinks.github.length ? 5 : 0) + (input.crawl.socialLinks.linkedin.length ? 5 : 0));
  const technical = clamp(mean([lighthouse.bestPractices ?? 55, input.crawl.fetchErrors.length ? 45 : 90, home?.hasViewport ? 90 : 35, input.crawl.finalUrl.startsWith("https:") ? 100 : 40], 55));
  const accessibility = lighthouse.accessibility ?? accessibilityFallback;
  const seo = lighthouse.seo ?? seoFallback;
  const performance = lighthouse.performance ?? fallbackPerformance;
  const uiUx = clamp(mean([accessibility, semanticCoverage * 100, home?.hasViewport ? 100 : 30, recruiterExperience], 50));

  const scores: PortfolioScore[] = [
    score("performance", "Performance", performance, "How quickly and smoothly the public portfolio loads.", "Slow portfolios lose recruiter attention before the work is visible.", lighthouse.performance != null ? [`Lighthouse mobile performance: ${lighthouse.performance}/100`, metricEvidence(lighthouse)] : [`Average server response: ${Math.round(averageResponseMs)} ms`, `${pages.length} bounded page fetches`], "Faster rendering and fewer layout delays improve first impressions."),
    score("seo", "SEO", seo, "Search metadata and machine-readable discoverability.", "Recruiters and search engines need clear titles, descriptions, and structured context.", [`${Math.round(metadataCoverage * 100)}% of crawled pages have title and description`, home?.hasOpenGraph ? "Open Graph metadata found" : "Open Graph metadata missing", pages.some((page) => page.schemaTypes.length) ? "Schema markup found" : "Schema markup missing"], "Clear metadata improves search previews and professional discoverability."),
    score("accessibility", "Accessibility", accessibility, "Semantic structure, image alternatives, and Lighthouse accessibility checks.", "Accessible interfaces are easier to use and demonstrate engineering care.", [lighthouse.accessibility != null ? `Lighthouse accessibility: ${lighthouse.accessibility}/100` : `${missingAlt} of ${totalImages} images are missing alt text`, `${Math.round(semanticCoverage * 100)}% semantic page coverage`], "Resolving accessibility failures improves usability and technical credibility."),
    score("project_quality", "Project quality", projectQuality, "How inspectable and well-explained portfolio projects are.", "Projects are the strongest proof that listed skills were applied.", [`${input.crawl.projects.length} projects detected`, `${input.crawl.projects.filter((project) => project.repositoryUrl).length} repository links`, `${input.crawl.projects.filter((project) => project.liveUrl).length} live links`], "Stronger project evidence makes technical claims easier to verify."),
    score("professional_branding", "Professional branding", branding, "Identity, positioning, social proof, and contact clarity.", "A consistent professional story helps recruiters understand fit quickly.", [pageTypes.has("about") ? "About content found" : "About content missing", input.crawl.hasContact ? "Contact path found" : "Contact path missing", `${input.crawl.socialLinks.github.length + input.crawl.socialLinks.linkedin.length} professional profile links`], "Consistent positioning increases trust across Resume, GitHub, LinkedIn, and Portfolio."),
    score("technical_quality", "Technical quality", technical, "HTTPS, responsive metadata, crawl reliability, and browser best practices.", "The portfolio itself is evidence of implementation quality.", [input.crawl.finalUrl.startsWith("https:") ? "HTTPS enabled" : "HTTPS missing", home?.hasViewport ? "Responsive viewport metadata found" : "Responsive viewport metadata missing", `${input.crawl.fetchErrors.length} crawl errors`], "Technical hygiene demonstrates production readiness."),
    score("content_quality", "Content quality", contentQuality, "Depth and clarity of About, project, and case-study writing.", "Recruiters need context, decisions, and outcomes rather than technology lists.", [`${pages.reduce((count, page) => count + page.wordCount, 0)} visible words analyzed`, pageTypes.has("case_study") ? "Case-study content found" : "No case-study page found", `${input.crawl.projects.filter((project) => (project.description?.length ?? 0) >= 80).length} detailed project descriptions`], "Outcome-focused writing makes work memorable and credible."),
    score("recruiter_experience", "Recruiter experience", recruiterExperience, "How quickly a visitor can find work, context, Resume, and contact details.", "Recruiters scan quickly and need predictable navigation to evidence.", [home?.hasNav ? "Primary navigation found" : "Primary navigation missing", input.crawl.hasResumeLink ? "Resume link found" : "Resume link missing", input.crawl.hasContact ? "Contact route found" : "Contact route missing"], "A shorter path to evidence increases the chance projects are inspected."),
    score("portfolio_completeness", "Portfolio completeness", completeness, "Coverage of essential professional sections and links.", "Missing sections leave important career claims unsupported.", [`${pageTypes.size} page types detected`, `${pages.length} pages crawled`, `${input.crawl.projects.length} projects imported`], "Completing essential sections creates a coherent professional profile."),
    score("ui_ux", "UI and UX", uiUx, "Responsive structure, navigation, semantics, and accessible interaction quality.", "The interface is part of the candidate's visible product judgment.", [`${Math.round(semanticCoverage * 100)}% semantic page coverage`, home?.hasViewport ? "Mobile viewport configured" : "Mobile viewport missing", `Recruiter experience: ${recruiterExperience}/100`], "Better hierarchy and interaction quality make the portfolio easier to scan."),
  ];

  const verification = verifyPortfolio(input.crawl, input.resumeDocument, input.github, input.linkedin);
  const recommendations = buildRecommendations(input.crawl, lighthouse, scores);
  const overallScore = weighted(scores, { performance: 0.12, seo: 0.08, accessibility: 0.1, project_quality: 0.16, professional_branding: 0.1, technical_quality: 0.1, content_quality: 0.12, recruiter_experience: 0.1, portfolio_completeness: 0.07, ui_ux: 0.05 });
  const searchableText = input.crawl.pages.map((page) => `${page.title ?? ""} ${page.headings.join(" ")} ${page.textExcerpt}`).join(" ").replace(/\s+/g, " ").trim().slice(0, 20_000);
  return {
    schemaVersion: PORTFOLIO_INTELLIGENCE_SCHEMA_VERSION,
    engineVersion: PORTFOLIO_INTELLIGENCE_ENGINE_VERSION,
    analysisId: `portfolio-${input.sourceFingerprint.slice(0, 20)}`,
    generatedAt,
    sourceFingerprint: input.sourceFingerprint,
    url: input.crawl.finalUrl,
    domain: input.crawl.domain,
    platform: input.crawl.platform,
    framework: input.crawl.framework,
    crawl: input.crawl,
    lighthouse,
    scores,
    overallScore,
    recommendations,
    verification,
    evidence: { skills: input.crawl.discoveredSkills, projects: input.crawl.projects, searchableText },
    limitations: [
      "Scores describe publicly visible portfolio evidence, not candidate ability or hiring probability.",
      "The crawler respects authentication, robots rules, and anti-bot controls; JavaScript rendering is used only when configured and the server response is an incomplete shell.",
      "Visual and runtime measurements come from PageSpeed Insights when available; static fallback checks do not claim to measure rendered color contrast or animation quality.",
      "Recommendations are review-only and never change portfolio content automatically.",
    ],
    approvalPolicy: "explicit_approval_required",
  };
}

function verifyPortfolio(crawl: PortfolioCrawlSnapshot, resume: CanonicalResumeDocument | null, github: GithubPublicScan | null, linkedin: LinkedInIntelligence | null): PortfolioVerification {
  const resumeText = resume ? [resume.summary?.text, ...(resume.skills ?? []).map((skill) => skill.displayName), ...(resume.projects ?? []).map((project) => `${project.name} ${project.technologies.join(" ")}`)].filter(Boolean).join(" ") : "";
  const githubText = github ? [...github.topLanguages.map((item) => item.name), ...[...github.featuredRepos, ...github.pinnedRepos].map((repo) => `${repo.name} ${repo.description ?? ""} ${repo.language ?? ""}`)].join(" ") : "";
  const linkedinText = linkedin ? [linkedin.profile.skills.join(" "), linkedin.profile.sections.projects?.evidence.join(" ")].filter(Boolean).join(" ") : "";
  const verifiedSkills = crawl.discoveredSkills.filter((skill) => [resumeText, githubText, linkedinText].filter((text) => textHasSkill(text, skill)).length >= 1);
  const portfolioOnlySkills = crawl.discoveredSkills.filter((skill) => !verifiedSkills.includes(skill));
  const resumeProjects = resume?.projects ?? [];
  const githubProjects = github ? [...github.featuredRepos, ...github.pinnedRepos] : [];
  const linkedInProjects = linkedin?.profile.sections.projects?.evidence.join(" ") ?? "";
  const verifiedProjects = crawl.projects.map((project) => {
    const sources: PortfolioVerification["verifiedProjects"][number]["sources"] = ["portfolio"];
    if (resumeProjects.some((item) => looseMatch(item.name, project.name))) sources.push("resume");
    if (githubProjects.some((item) => looseMatch(item.name, project.name) || item.url === project.repositoryUrl)) sources.push("github");
    if (looseMatch(linkedInProjects, project.name)) sources.push("linkedin");
    return { name: project.name, sources, confidence: clamp(35 + (sources.length - 1) * 22) };
  });
  const inconsistencies: PortfolioVerification["inconsistencies"] = [];
  for (const project of verifiedProjects.filter((item) => item.sources.length === 1)) inconsistencies.push({ field: "project", summary: `${project.name} appears only in the Portfolio.`, evidence: [project.name] });
  for (const skill of portfolioOnlySkills.slice(0, 12)) inconsistencies.push({ field: "skill", summary: `${skill} appears in the Portfolio but not in connected Resume, GitHub, or LinkedIn evidence.`, evidence: [skill] });
  return { verifiedSkills, portfolioOnlySkills, verifiedProjects, inconsistencies: inconsistencies.slice(0, 30) };
}

function buildRecommendations(crawl: PortfolioCrawlSnapshot, lighthouse: PortfolioLighthouseSnapshot, scores: PortfolioScore[]): PortfolioRecommendation[] {
  const values: PortfolioRecommendation[] = [];
  const add = (category: PortfolioScore["id"], priority: PortfolioRecommendation["priority"], title: string, why: string, evidence: string[], expectedImpact: string, difficulty: PortfolioRecommendation["difficulty"], estimatedTime: string) => values.push({ key: stableKey(`${category}:${title}`), category, priority, title, why, evidence, expectedImpact, difficulty, estimatedTime, status: "pending" });
  const byId = new Map(scores.map((item) => [item.id, item]));
  if (!crawl.pages.some((page) => page.type === "projects")) add("project_quality", "critical", "Create a dedicated projects path", "Recruiters need one predictable place to inspect completed work.", ["No Projects page detected"], "Makes project evidence discoverable within one navigation step.", "moderate", "2-4 hours");
  if (!crawl.hasContact) add("recruiter_experience", "critical", "Add a clear contact action", "A strong portfolio still fails if a recruiter cannot start a conversation.", ["No contact section, page, or email link detected"], "Removes the final conversion barrier.", "easy", "20-40 minutes");
  if (!crawl.hasResumeLink) add("portfolio_completeness", "high", "Link the current Resume", "The Portfolio should connect visual proof to the canonical career record.", ["No Resume link detected"], "Creates a direct path from projects to role history.", "easy", "15-30 minutes");
  const missingAlt = sum(crawl.pages.map((page) => page.imagesMissingAlt));
  if (missingAlt) add("accessibility", missingAlt >= 5 ? "critical" : "high", "Add useful image alternatives", "Project screenshots and interface images need equivalent text for assistive technology.", [`${missingAlt} images missing alt text`], "Improves accessibility and clarifies project context.", "easy", "30-90 minutes");
  if (!crawl.pages.find((page) => page.type === "case_study")) add("content_quality", "medium", "Turn one project into a case study", "A case study exposes decisions, constraints, and outcomes that a technology list cannot prove.", ["No case-study page detected"], "Adds higher-confidence evidence of problem solving.", "moderate", "3-6 hours");
  if ((byId.get("seo")?.score ?? 100) < 70) add("seo", "high", "Complete page metadata", "Search previews need unique titles, descriptions, and social metadata.", byId.get("seo")?.evidence ?? [], "Improves search and shared-link presentation.", "easy", "45-90 minutes");
  for (const opportunity of lighthouse.opportunities.slice(0, 4)) add("performance", opportunity.estimatedSavingsMs && opportunity.estimatedSavingsMs > 1_000 ? "high" : "medium", opportunity.title, "PageSpeed identified a measurable runtime opportunity.", [opportunity.description], opportunity.estimatedSavingsMs ? `Potential lab saving around ${Math.round(opportunity.estimatedSavingsMs)} ms.` : "Improves loading efficiency and runtime stability.", "moderate", "1-4 hours");
  return values.sort((left, right) => priorityRank(right.priority) - priorityRank(left.priority)).slice(0, 20);
}

function score(id: PortfolioScore["id"], label: string, value: number, what: string, why: string, evidence: string[], expectedImprovement: string): PortfolioScore {
  return { id, label, score: clamp(value), what, why, evidence: evidence.filter(Boolean).slice(0, 6), expectedImprovement };
}

function metricEvidence(lighthouse: PortfolioLighthouseSnapshot): string {
  const lcp = lighthouse.metrics.largestContentfulPaintMs;
  const cls = lighthouse.metrics.cumulativeLayoutShift;
  return [lcp != null ? `LCP ${Math.round(lcp)} ms` : null, cls != null ? `CLS ${cls.toFixed(3)}` : null].filter(Boolean).join("; ") || "Core Web Vitals field data unavailable";
}

function weighted(scores: PortfolioScore[], weights: Partial<Record<PortfolioScore["id"], number>>): number {
  return clamp(scores.reduce((total, item) => total + item.score * (weights[item.id] ?? 0), 0));
}

function stableKey(value: string): string {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `portfolio_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function looseMatch(left: string, right: string): boolean {
  const a = left.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const b = right.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return Boolean(a && b && (a.includes(b) || b.includes(a)));
}

function priorityRank(value: PortfolioRecommendation["priority"]): number { return value === "critical" ? 4 : value === "high" ? 3 : value === "medium" ? 2 : 1; }
function clamp(value: number): number { return Math.max(0, Math.min(100, Math.round((Number.isFinite(value) ? value : 0) * 10) / 10)); }
function sum(values: number[]): number { return values.reduce((total, value) => total + value, 0); }
function mean(values: number[], fallback: number): number { const finite = values.filter(Number.isFinite); return finite.length ? sum(finite) / finite.length : fallback; }
function ratio(value: number, total: number): number { return total > 0 ? value / total : 0; }

export function portfolioEvidenceSkills(intelligence: PortfolioIntelligence | null): string[] {
  return intelligence ? findKnownResumeSkills(`${intelligence.evidence.skills.join(" ")} ${intelligence.evidence.searchableText}`) : [];
}
