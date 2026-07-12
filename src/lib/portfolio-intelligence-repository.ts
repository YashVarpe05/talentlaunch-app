import "server-only";

import type { PortfolioIntelligence, PortfolioRecommendation, PortfolioRecommendationStatus } from "./portfolio-intelligence";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export class PortfolioRepositoryError extends Error {
  constructor(public readonly code: "DEPENDENCY_UNAVAILABLE" | "RECOMMENDATION_NOT_FOUND" | "RECOMMENDATION_ALREADY_DECIDED", message: string, public readonly status: number) {
    super(message);
    this.name = "PortfolioRepositoryError";
  }
}

export type PortfolioAnalysisRow = {
  id: string;
  version_number: number;
  portfolio_url: string;
  source_fingerprint: string;
  analysis_json: PortfolioIntelligence;
  created_at: string;
  generated_at: string;
};

export type StoredPortfolioRecommendation = PortfolioRecommendation & {
  id: string;
  analysisId: string;
  decidedAt: string | null;
  decisionReason: string | null;
};

export type PortfolioIntelligenceState = {
  analysisId: string;
  versionNumber: number;
  intelligence: PortfolioIntelligence;
  recommendations: StoredPortfolioRecommendation[];
  history: Array<{ id: string; versionNumber: number; url: string; score: number; generatedAt: string }>;
};

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new PortfolioRepositoryError("DEPENDENCY_UNAVAILABLE", "Portfolio Intelligence storage is unavailable.", 503);
  return supabase;
}

function dependencyError(error: { code?: string; message?: string } | null): PortfolioRepositoryError {
  return new PortfolioRepositoryError("DEPENDENCY_UNAVAILABLE", isMissingSchemaError(error) ? "Apply the Portfolio Intelligence migration." : "Portfolio Intelligence storage could not complete the request.", 503);
}

export async function getLatestPortfolioAnalysis(userId: string, portfolioUrl?: string | null): Promise<PortfolioAnalysisRow | null> {
  let query = client().from("portfolio_analyses").select("id, version_number, portfolio_url, source_fingerprint, analysis_json, created_at, generated_at").eq("user_id", userId);
  if (portfolioUrl) query = query.eq("portfolio_url", portfolioUrl);
  const { data, error } = await query.order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (error) throw dependencyError(error);
  return data as PortfolioAnalysisRow | null;
}

export async function savePortfolioAnalysis(userId: string, intelligence: PortfolioIntelligence): Promise<{ id: string; versionNumber: number; created: boolean }> {
  const score = (id: string) => intelligence.scores.find((item) => item.id === id)?.score ?? 0;
  const { data, error } = await client().rpc("save_portfolio_analysis", {
    p_user_id: userId,
    p_portfolio_url: intelligence.url,
    p_source_fingerprint: intelligence.sourceFingerprint,
    p_schema_version: intelligence.schemaVersion,
    p_engine_version: intelligence.engineVersion,
    p_analysis_json: intelligence,
    p_overall_score: intelligence.overallScore,
    p_performance_score: score("performance"),
    p_seo_score: score("seo"),
    p_accessibility_score: score("accessibility"),
    p_project_quality_score: score("project_quality"),
    p_lighthouse_status: intelligence.lighthouse.status,
    p_generated_at: intelligence.generatedAt,
  });
  if (error) throw dependencyError(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.analysis_id) throw dependencyError(null);
  return { id: String(row.analysis_id), versionNumber: Number(row.version_number), created: Boolean(row.was_created) };
}

export async function savePortfolioRecommendations(userId: string, analysisId: string, recommendations: PortfolioRecommendation[]): Promise<void> {
  if (!recommendations.length) return;
  const supabase = client();
  const keys = recommendations.map((item) => item.key);
  const prior = await supabase.from("portfolio_recommendations").select("recommendation_key, status, decision_reason, decided_at, updated_at").eq("user_id", userId).in("recommendation_key", keys).neq("status", "pending").order("updated_at", { ascending: false }).limit(500);
  if (prior.error && !isMissingSchemaError(prior.error)) throw dependencyError(prior.error);
  const decisions = new Map<string, { status: PortfolioRecommendationStatus; reason: string | null; decidedAt: string | null }>();
  for (const row of prior.data ?? []) if (!decisions.has(String(row.recommendation_key))) decisions.set(String(row.recommendation_key), { status: row.status as PortfolioRecommendationStatus, reason: row.decision_reason ? String(row.decision_reason) : null, decidedAt: row.decided_at ? String(row.decided_at) : null });
  const rows = recommendations.map((item) => {
    const decision = decisions.get(item.key);
    const status = decision?.status ?? "pending";
    return { user_id: userId, analysis_id: analysisId, recommendation_key: item.key, category: item.category, priority: item.priority, status, recommendation_json: { ...item, status }, decision_reason: decision?.reason ?? null, decided_at: decision?.decidedAt ?? null };
  });
  const { error } = await supabase.from("portfolio_recommendations").upsert(rows, { onConflict: "analysis_id,recommendation_key" });
  if (error) throw dependencyError(error);
}

export async function recordPortfolioGenerated(userId: string, analysisId: string, intelligence: PortfolioIntelligence): Promise<void> {
  const { error } = await client().from("portfolio_audit_log").insert({ user_id: userId, analysis_id: analysisId, action: "analysis.generated", details: { sourceFingerprint: intelligence.sourceFingerprint, score: intelligence.overallScore, pages: intelligence.crawl.pages.length, projects: intelligence.crawl.projects.length, verifiedProjects: intelligence.verification.verifiedProjects.filter((project) => project.sources.length > 1).length } });
  if (error) throw dependencyError(error);
}

export async function getPortfolioStateByAnalysis(userId: string, analysis: PortfolioAnalysisRow): Promise<PortfolioIntelligenceState> {
  const supabase = client();
  const [recommendations, history] = await Promise.all([
    supabase.from("portfolio_recommendations").select("id, analysis_id, recommendation_key, category, priority, status, recommendation_json, decision_reason, decided_at").eq("user_id", userId).eq("analysis_id", analysis.id).order("created_at"),
    supabase.from("portfolio_analyses").select("id, version_number, portfolio_url, overall_score, generated_at").eq("user_id", userId).order("version_number", { ascending: false }).limit(30),
  ]);
  const failure = recommendations.error ?? history.error;
  if (failure) throw dependencyError(failure);
  const mapped = (recommendations.data ?? []).map((row) => {
    const payload = row.recommendation_json as PortfolioRecommendation;
    return { ...payload, id: String(row.id), analysisId: String(row.analysis_id), key: String(row.recommendation_key), category: row.category as PortfolioRecommendation["category"], priority: row.priority as PortfolioRecommendation["priority"], status: row.status as PortfolioRecommendationStatus, decidedAt: row.decided_at ? String(row.decided_at) : null, decisionReason: row.decision_reason ? String(row.decision_reason) : null };
  });
  return {
    analysisId: analysis.id,
    versionNumber: analysis.version_number,
    intelligence: { ...analysis.analysis_json, recommendations: mapped.map((item) => ({ key: item.key, category: item.category, priority: item.priority, title: item.title, why: item.why, evidence: item.evidence, expectedImpact: item.expectedImpact, difficulty: item.difficulty, estimatedTime: item.estimatedTime, status: item.status })) },
    recommendations: mapped,
    history: (history.data ?? []).map((row) => ({ id: String(row.id), versionNumber: Number(row.version_number), url: String(row.portfolio_url), score: Number(row.overall_score), generatedAt: String(row.generated_at) })),
  };
}

export async function decidePortfolioRecommendation(userId: string, recommendationId: string, status: Exclude<PortfolioRecommendationStatus, "pending">, reason: string | null): Promise<void> {
  const { data, error } = await client().rpc("review_portfolio_recommendation", { p_user_id: userId, p_recommendation_id: recommendationId, p_status: status, p_reason: reason });
  if (error) throw dependencyError(error);
  if (data === "not_found") throw new PortfolioRepositoryError("RECOMMENDATION_NOT_FOUND", "Portfolio recommendation was not found.", 404);
  if (data === "already_decided") throw new PortfolioRepositoryError("RECOMMENDATION_ALREADY_DECIDED", "This recommendation has already been reviewed.", 409);
  if (data !== "reviewed") throw dependencyError(null);
}
