import "server-only";

import { listApplicationEvents, listApplications } from "./applications";
import { clearCareerAiContextCache } from "./career-ai-context";
import {
  buildCareerMemory,
  CAREER_AI_CONTEXT_SCHEMA_VERSION,
  CAREER_MEMORY_ENGINE_VERSION,
  CAREER_MEMORY_SCHEMA_VERSION,
  type CareerRecommendationMemory,
} from "./career-memory";
import {
  CareerMemoryRepositoryError,
  deleteCareerMemory,
  exportCareerMemory,
  getCareerMemorySettings,
  getCareerMemoryStateBySnapshot,
  getLatestCareerMemorySnapshot,
  listCareerGoals,
  listCareerLearning,
  listCareerRecommendations,
  saveCareerMemory,
  seedCareerRecommendations,
  type CareerMemoryState,
} from "./career-memory-repository";
import { normalizeGithubPublicScan } from "./github-public-scan";
import { getProfileSyncState, ProfileSyncError } from "./profile-sync-service";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import { getBaseResumeResource, getResumeVersion, listResumeVersions } from "./resume-repository";
import { getSupabaseAdmin } from "./supabase/admin";

export class CareerMemoryError extends Error {
  constructor(public readonly code: "BASE_RESUME_REQUIRED" | "MEMORY_DISABLED" | "DEPENDENCY_UNAVAILABLE" | "NOT_FOUND", message: string, public readonly status: number) {
    super(message);
    this.name = "CareerMemoryError";
  }
}

const backgroundRefreshes = new Map<string, Promise<void>>();

export async function getCareerMemoryState(userId: string, force = false): Promise<CareerMemoryState> {
  try {
    const settings = await getCareerMemorySettings(userId);
    const latest = await getLatestCareerMemorySnapshot(userId);
    if (!settings.memoryEnabled) {
      if (latest) return getCareerMemoryStateBySnapshot(userId, latest);
      throw new CareerMemoryError("MEMORY_DISABLED", "Career Memory is disabled in privacy settings.", 409);
    }

    const [profileState, lineage] = await Promise.all([getProfileSyncState(userId), getBaseResumeResource(userId)]);
    if (!lineage?.currentVersionId) throw new CareerMemoryError("BASE_RESUME_REQUIRED", "Upload a Base Resume before creating Career Memory.", 404);
    const [version, goals, learning, storedRecommendations, applications, applicationEvents, resumeHistory, sourceRows] = await Promise.all([
      getResumeVersion(userId, lineage.currentVersionId),
      listCareerGoals(userId),
      settings.includeLearning ? listCareerLearning(userId) : Promise.resolve([]),
      listCareerRecommendations(userId),
      settings.includeApplications ? listApplications(userId) : Promise.resolve([]),
      settings.includeApplications ? listApplicationEvents(userId, null, 250) : Promise.resolve([]),
      listResumeVersions(userId, lineage.id, { limit: 50 }),
      loadMemorySources(userId, settings.includeInterviews),
    ]);
    if (!version) throw new CareerMemoryError("BASE_RESUME_REQUIRED", "The current Base Resume version is unavailable.", 404);

    const importedRecommendations = sourceRows.recommendations;
    await seedCareerRecommendations(userId, importedRecommendations);
    const recommendations = mergeRecommendations(storedRecommendations, importedRecommendations);
    const sourceFingerprint = sha256Hex(stableResumeJson({
      memorySchema: CAREER_MEMORY_SCHEMA_VERSION,
      memoryEngine: CAREER_MEMORY_ENGINE_VERSION,
      aiContextSchema: CAREER_AI_CONTEXT_SCHEMA_VERSION,
      profile: profileState.profile.sourceFingerprint,
      resumeVersions: resumeHistory.items.map((item) => [item.id, item.versionNumber, item.createdAt]),
      applications: applications.map((item) => [item.id, item.updated_at, item.intelligence_version, item.stage_key]),
      applicationEvents: applicationEvents.map((item) => [item.id, item.occurredAt]),
      projects: sourceRows.generatedProjects.map((item) => [item.id, item.createdAt, item.url, item.skills, item.mock, item.commitSha]),
      interviews: sourceRows.interviews.map((item) => [item.id, item.interviewType, item.completedAt, item.score]),
      linkedin: sourceRows.linkedinVersions,
      portfolio: sourceRows.portfolioVersions,
      github: sourceRows.github?.lastScannedAt ?? null,
      goals,
      learning,
      recommendations,
      settings,
    }));
    if (!force && latest?.source_fingerprint === sourceFingerprint) return getCareerMemoryStateBySnapshot(userId, latest);

    const memory = buildCareerMemory({
      userId,
      sourceFingerprint,
      profileVersionId: profileState.profileVersionId,
      profile: profileState.profile,
      document: version.document,
      github: sourceRows.github,
      applications,
      applicationEvents,
      resumeVersions: resumeHistory.items.map((item) => ({ id: item.id, version: item.versionNumber, createdAt: item.createdAt, reason: item.creationReason })),
      portfolioVersions: sourceRows.portfolioVersions,
      linkedinVersions: sourceRows.linkedinVersions,
      generatedProjects: sourceRows.generatedProjects,
      interviews: sourceRows.interviews,
      goals,
      learning,
      recommendations,
      previous: latest?.memory_json ?? null,
    });
    await saveCareerMemory(userId, memory);
    clearCareerAiContextCache(userId);
    const current = await getLatestCareerMemorySnapshot(userId);
    if (!current) throw new CareerMemoryError("DEPENDENCY_UNAVAILABLE", "Career Memory could not be reloaded.", 503);
    return getCareerMemoryStateBySnapshot(userId, current);
  } catch (error) {
    if (error instanceof CareerMemoryError) throw error;
    if (error instanceof ProfileSyncError) {
      const code = error.code === "BASE_RESUME_REQUIRED" ? "BASE_RESUME_REQUIRED" : "DEPENDENCY_UNAVAILABLE";
      throw new CareerMemoryError(code, error.message, error.status);
    }
    if (error instanceof CareerMemoryRepositoryError) throw new CareerMemoryError(error.code, error.message, error.status);
    console.error("[career-memory] generation failed", { error: error instanceof Error ? error.message : "unknown" });
    throw new CareerMemoryError("DEPENDENCY_UNAVAILABLE", "Career Memory is temporarily unavailable.", 503);
  }
}

export async function exportUserCareerMemory(userId: string): Promise<Record<string, unknown>> {
  try { return await exportCareerMemory(userId); }
  catch (error) { if (error instanceof CareerMemoryRepositoryError) throw new CareerMemoryError(error.code, error.message, error.status); throw error; }
}

export async function removeUserCareerMemory(userId: string): Promise<number> {
  try { return await deleteCareerMemory(userId); }
  catch (error) { if (error instanceof CareerMemoryRepositoryError) throw new CareerMemoryError(error.code, error.message, error.status); throw error; }
}

export async function refreshCareerMemoryInBackground(userId: string): Promise<void> {
  const active = backgroundRefreshes.get(userId);
  if (active) return active;
  const refresh = getCareerMemoryState(userId, true)
    .then(() => undefined)
    .catch((error: unknown) => {
      if (!(error instanceof CareerMemoryError) || error.code !== "DEPENDENCY_UNAVAILABLE") console.error("[career-memory] background refresh skipped", { code: error instanceof CareerMemoryError ? error.code : "unknown" });
    })
    .finally(() => backgroundRefreshes.delete(userId));
  backgroundRefreshes.set(userId, refresh);
  return refresh;
}

async function loadMemorySources(userId: string, includeInterviews: boolean) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new CareerMemoryError("DEPENDENCY_UNAVAILABLE", "Career Memory source storage is unavailable.", 503);
  const [user, projects, interviews, portfolios, linkedin, profileSuggestions, portfolioRecommendations] = await Promise.all([
    supabase.from("app_users").select("github_scan").eq("id", userId).maybeSingle(),
    supabase.from("generated_projects").select("id, repo_name, repo_url, skills, mock, commit_sha, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    includeInterviews
      ? supabase.from("resume_interview_sessions").select("id, target_role, metadata, final_report, completed_at, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("portfolio_analyses").select("id, portfolio_url, overall_score, generated_at").eq("user_id", userId).order("generated_at", { ascending: false }).limit(30),
    supabase.from("linkedin_audits").select("id, score, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(30),
    supabase.from("profile_sync_suggestions").select("suggestion_key, status, decided_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(500),
    supabase.from("portfolio_recommendations").select("recommendation_key, status, decided_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(500),
  ]);
  const error = user.error ?? projects.error ?? interviews.error ?? portfolios.error ?? linkedin.error ?? profileSuggestions.error ?? portfolioRecommendations.error;
  if (error) throw new CareerMemoryError("DEPENDENCY_UNAVAILABLE", "Career Memory source records could not be loaded.", 503);
  return {
    github: normalizeGithubPublicScan(user.data?.github_scan),
    generatedProjects: (projects.data ?? []).map((row) => ({ id: String(row.id), name: String(row.repo_name ?? "Generated project"), url: row.repo_url ? String(row.repo_url) : null, skills: strings(row.skills, 50), mock: row.mock === true, commitSha: typeof row.commit_sha === "string" ? row.commit_sha.slice(0, 100) : null, createdAt: String(row.created_at) })),
    interviews: (interviews.data ?? []).map((row) => {
      const report = object(row.final_report); const metadata = object(row.metadata); const score = Number(report.readinessScore);
      return { id: String(row.id), applicationId: typeof metadata.applicationId === "string" ? metadata.applicationId : null, role: row.target_role ? String(row.target_role) : null, interviewType: typeof metadata.interviewType === "string" ? metadata.interviewType : "resume", score: Number.isFinite(score) ? score : null, completedAt: row.completed_at ? String(row.completed_at) : null, createdAt: String(row.created_at) };
    }),
    portfolioVersions: (portfolios.data ?? []).map((row) => ({ id: String(row.id), url: String(row.portfolio_url), score: Number(row.overall_score), generatedAt: String(row.generated_at) })),
    linkedinVersions: (linkedin.data ?? []).map((row) => ({ id: String(row.id), score: Number(row.score), createdAt: String(row.created_at) })),
    recommendations: [
      ...(profileSuggestions.data ?? []).map((row) => recommendation("profile_sync", row.suggestion_key, row.status, row.decided_at)),
      ...(portfolioRecommendations.data ?? []).map((row) => recommendation("portfolio", row.recommendation_key, row.status, row.decided_at)),
    ],
  };
}

function recommendation(sourceType: string, sourceKey: unknown, status: unknown, at: unknown): CareerRecommendationMemory {
  const normalized = status === "approved" ? "accepted" : status === "rejected" ? "rejected" : "pending";
  return { sourceType, sourceKey: String(sourceKey), status: normalized, effectiveness: null, lastDecisionAt: at ? String(at) : null };
}

function mergeRecommendations(stored: CareerRecommendationMemory[], imported: CareerRecommendationMemory[]): CareerRecommendationMemory[] {
  const values = new Map(imported.map((item) => [`${item.sourceType}:${item.sourceKey}`, item]));
  for (const item of stored) values.set(`${item.sourceType}:${item.sourceKey}`, item);
  return [...values.values()].slice(0, 500);
}

function strings(value: unknown, limit: number): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, limit) : []; }
function object(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
