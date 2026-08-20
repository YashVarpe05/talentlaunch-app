import "server-only";

import { cache } from "react";
import { crawlPortfolio, fetchPageSpeedSnapshot, normalizePortfolioUrl, PortfolioCrawlError } from "./portfolio-crawler";
import { buildPortfolioIntelligence, type PortfolioIntelligence } from "./portfolio-intelligence";
import { refinePortfolioRecommendations } from "./portfolio-intelligence-ai";
import { decidePortfolioRecommendation, getLatestPortfolioAnalysis, getPortfolioStateByAnalysis, PortfolioRepositoryError, recordPortfolioGenerated, savePortfolioAnalysis, savePortfolioRecommendations, type PortfolioIntelligenceState } from "./portfolio-intelligence-repository";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import { getBaseResumeResource, getResumeVersion } from "./resume-repository";
import { getLatestLinkedInAnalysis } from "./linkedin-repository";
import { normalizeGithubPublicScan, type GithubPublicScan } from "./github-public-scan";
import { getSupabaseAdmin } from "./supabase/admin";
import { recordAiFeedback } from "./ai-intelligence";
import { isLocalPlaywrightRuntime } from "./runtime-mode";

export class PortfolioIntelligenceError extends Error {
  constructor(public readonly code: "URL_INVALID" | "ROBOTS_BLOCKED" | "SITE_UNREACHABLE" | "CONTENT_UNSUPPORTED" | "FETCH_LIMIT_EXCEEDED" | "DEPENDENCY_UNAVAILABLE" | "RECOMMENDATION_NOT_FOUND" | "RECOMMENDATION_ALREADY_DECIDED" | "DECISION_INVALID", message: string, public readonly status: number) {
    super(message);
    this.name = "PortfolioIntelligenceError";
  }
}

const CACHE_MS = 6 * 60 * 60 * 1_000;

export async function getPortfolioIntelligenceState(userId: string): Promise<PortfolioIntelligenceState | null> {
  try {
    const latest = await getLatestPortfolioAnalysis(userId);
    return latest ? getPortfolioStateByAnalysis(userId, latest) : null;
  } catch (error) { throw mapError(error); }
}

export const getLatestPortfolioIntelligence = cache(async (userId: string): Promise<PortfolioIntelligence | null> => {
  try { const latest = await getLatestPortfolioAnalysis(userId); return latest ? (await getPortfolioStateByAnalysis(userId, latest)).intelligence : null; }
  catch (error) { if (error instanceof PortfolioRepositoryError && error.code === "DEPENDENCY_UNAVAILABLE") return null; throw error; }
});

export async function getLatestPortfolioIntelligenceStrict(userId: string): Promise<PortfolioIntelligence | null> {
  // Local browser tests intentionally run without Supabase. Treat their in-memory
  // evidence set as complete while preserving fail-closed reads everywhere else.
  if (isLocalPlaywrightRuntime()) return null;
  const latest = await getLatestPortfolioAnalysis(userId);
  return latest ? (await getPortfolioStateByAnalysis(userId, latest)).intelligence : null;
}

export async function analyzePortfolio(input: { userId: string; url: string; force?: boolean }): Promise<PortfolioIntelligenceState> {
  try {
    const normalizedUrl = normalizePortfolioUrl(input.url);
    const cached = await getLatestPortfolioAnalysis(input.userId, normalizedUrl).catch(() => null);
    if (!input.force && cached && Date.now() - Date.parse(cached.created_at) < CACHE_MS) return getPortfolioStateByAnalysis(input.userId, cached);
    const [lineage, linkedin, userSignals, crawlAndLighthouse] = await Promise.all([
      getBaseResumeResource(input.userId).catch(() => null),
      getLatestLinkedInAnalysis(input.userId).catch(() => null),
      loadGithub(input.userId),
      Promise.all([crawlPortfolio(normalizedUrl), fetchPageSpeedSnapshot(normalizedUrl)]),
    ]);
    const version = lineage?.currentVersionId ? await getResumeVersion(input.userId, lineage.currentVersionId).catch(() => null) : null;
    const [crawl, lighthouse] = crawlAndLighthouse;
    const sourceFingerprint = portfolioFingerprint({ crawl, lighthouse, resumeVersionId: version?.id ?? null, github: userSignals, linkedinGeneratedAt: linkedin?.intelligence.generatedAt ?? null });
    const intelligence = await refinePortfolioRecommendations(input.userId, buildPortfolioIntelligence({ crawl, lighthouse, resumeDocument: version?.document ?? null, github: userSignals, linkedin: linkedin?.intelligence ?? null, sourceFingerprint }));
    const saved = await savePortfolioAnalysis(input.userId, intelligence);
    if (saved.created) {
      await savePortfolioRecommendations(input.userId, saved.id, intelligence.recommendations);
      await recordPortfolioGenerated(input.userId, saved.id, intelligence);
    }
    const current = await getLatestPortfolioAnalysis(input.userId);
    if (!current) throw new PortfolioIntelligenceError("DEPENDENCY_UNAVAILABLE", "Portfolio analysis could not be reloaded.", 503);
    return getPortfolioStateByAnalysis(input.userId, current);
  } catch (error) { throw mapError(error); }
}

export async function reviewPortfolioRecommendation(input: { userId: string; recommendationId: string; decision: unknown; reason?: unknown }): Promise<PortfolioIntelligenceState> {
  const decision = input.decision === "approved" || input.decision === "rejected" ? input.decision : null;
  if (!decision) throw new PortfolioIntelligenceError("DECISION_INVALID", "Decision must be approved or rejected.", 400);
  const reason = typeof input.reason === "string" ? input.reason.replace(/\s+/g, " ").trim().slice(0, 500) || null : null;
  try {
    await decidePortfolioRecommendation(input.userId, input.recommendationId, decision, reason);
    await recordAiFeedback({
      userId: input.userId,
      feature: "portfolio_recommendation",
      promptId: "portfolio.recommendations",
      suggestionId: input.recommendationId,
      outcome: decision === "approved" ? "accepted" : "rejected",
      reasonCode: reason ? "user_reason" : undefined,
    });
    const latest = await getLatestPortfolioAnalysis(input.userId);
    if (!latest) throw new PortfolioIntelligenceError("DEPENDENCY_UNAVAILABLE", "Portfolio analysis is unavailable.", 503);
    return getPortfolioStateByAnalysis(input.userId, latest);
  } catch (error) { throw mapError(error); }
}

function portfolioFingerprint(input: { crawl: Awaited<ReturnType<typeof crawlPortfolio>>; lighthouse: Awaited<ReturnType<typeof fetchPageSpeedSnapshot>>; resumeVersionId: string | null; github: GithubPublicScan | null; linkedinGeneratedAt: string | null }): string {
  return sha256Hex(stableResumeJson({
    url: input.crawl.finalUrl,
    pages: input.crawl.pages.map((item) => { const { responseMs, ...page } = item; void responseMs; return page; }),
    projects: input.crawl.projects,
    skills: input.crawl.discoveredSkills,
    errors: input.crawl.fetchErrors,
    lighthouse: { status: input.lighthouse.status, performance: input.lighthouse.performance, accessibility: input.lighthouse.accessibility, bestPractices: input.lighthouse.bestPractices, seo: input.lighthouse.seo, metrics: input.lighthouse.metrics, opportunities: input.lighthouse.opportunities },
    resumeVersionId: input.resumeVersionId,
    github: input.github?.lastScannedAt ?? null,
    linkedin: input.linkedinGeneratedAt,
  }));
}

async function loadGithub(userId: string): Promise<GithubPublicScan | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data } = await supabase.from("app_users").select("github_scan").eq("id", userId).maybeSingle();
  return normalizeGithubPublicScan(data?.github_scan);
}

function mapError(error: unknown): PortfolioIntelligenceError {
  if (error instanceof PortfolioIntelligenceError) return error;
  if (error instanceof PortfolioCrawlError) return new PortfolioIntelligenceError(error.code, error.message, error.status);
  if (error instanceof PortfolioRepositoryError) return new PortfolioIntelligenceError(error.code, error.message, error.status);
  return new PortfolioIntelligenceError("DEPENDENCY_UNAVAILABLE", "Portfolio Intelligence is temporarily unavailable.", 503);
}
