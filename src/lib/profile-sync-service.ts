import "server-only";

import { listApplications } from "./applications";
import type { GithubPublicScan } from "./github-public-scan";
import { getLatestLinkedInAnalysis } from "./linkedin-repository";
import { observedLinkedInIntelligence } from "./linkedin-source-policy";
import { getLatestPortfolioIntelligence } from "./portfolio-intelligence-service";
import { buildUnifiedCareerProfile, UNIFIED_PROFILE_SCHEMA_VERSION } from "./profile-sync";
import { refineProfileSyncSuggestions } from "./profile-sync-ai";
import {
  decideProfileSuggestion,
  getLatestProfileVersion,
  getProfileSyncStateByVersion,
  ProfileSyncRepositoryError,
  recordProfileGenerated,
  saveProfileSuggestions,
  saveProfileVersion,
  type ProfileSyncState,
} from "./profile-sync-repository";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import { getBaseResumeResource, getResumeVersion } from "./resume-repository";
import { getSupabaseAdmin } from "./supabase/admin";
import { recordAiFeedback } from "./ai-intelligence";
import { CAREER_EVIDENCE_SCHEMA_VERSION } from "./career-evidence";

export class ProfileSyncError extends Error {
  constructor(public readonly code: "BASE_RESUME_REQUIRED" | "DEPENDENCY_UNAVAILABLE" | "SUGGESTION_NOT_FOUND" | "SUGGESTION_ALREADY_DECIDED" | "DECISION_INVALID", message: string, public readonly status: number) {
    super(message);
    this.name = "ProfileSyncError";
  }
}

export async function getProfileSyncState(userId: string): Promise<ProfileSyncState> {
  try {
    const lineage = await getBaseResumeResource(userId);
    if (!lineage?.currentVersionId) throw new ProfileSyncError("BASE_RESUME_REQUIRED", "Upload a Base Resume before syncing your career profile.", 404);
    const version = await getResumeVersion(userId, lineage.currentVersionId);
    if (!version) throw new ProfileSyncError("BASE_RESUME_REQUIRED", "The current Base Resume version is unavailable.", 404);
    const supabase = getSupabaseAdmin();
    if (!supabase) throw new ProfileSyncError("DEPENDENCY_UNAVAILABLE", "Profile Sync storage is unavailable.", 503);

    const [userSignals, linkedin, portfolio, applications, generatedProjects] = await Promise.all([
      supabase.from("app_users").select("github_scan").eq("id", userId).maybeSingle(),
      getLatestLinkedInAnalysis(userId),
      getLatestPortfolioIntelligence(userId),
      listApplications(userId),
      supabase.from("generated_projects").select("id, repo_name, repo_url, skills, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    ]);
    if (userSignals.error || generatedProjects.error) throw new ProfileSyncError("DEPENDENCY_UNAVAILABLE", "Connected profile evidence could not be loaded.", 503);
    const github = githubScan(userSignals.data?.github_scan);
    const linkedinEvidence = observedLinkedInIntelligence(linkedin?.intelligence);
    const projects = (generatedProjects.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.repo_name ?? "Generated project"),
      url: row.repo_url ? String(row.repo_url) : null,
      skills: Array.isArray(row.skills) ? row.skills.filter((item): item is string => typeof item === "string").slice(0, 50) : [],
      createdAt: String(row.created_at),
    }));
    const sourceFingerprint = sha256Hex(stableResumeJson({
      profileSchemaVersion: UNIFIED_PROFILE_SCHEMA_VERSION,
      evidenceSchemaVersion: CAREER_EVIDENCE_SCHEMA_VERSION,
      resumeVersionId: version.id,
      resumeDocumentHash: version.documentHash,
      github,
      linkedin: linkedinEvidence,
      portfolio: portfolio ? { fingerprint: portfolio.sourceFingerprint, generatedAt: portfolio.generatedAt } : null,
      applications: applications.map((application) => ({ id: application.id, company: application.company, role: application.role_title, status: application.status, stage: application.stage_key, matchScore: application.match_score, intelligenceVersion: application.intelligence_version, jdHash: sha256Hex(application.jd_text), updatedAt: application.updated_at })),
      projects,
    }));
    const latest = await getLatestProfileVersion(userId);
    if (latest?.source_fingerprint === sourceFingerprint) return getProfileSyncStateByVersion(userId, latest);

    const profile = await refineProfileSyncSuggestions(userId, buildUnifiedCareerProfile({
      sourceFingerprint,
      resumeId: lineage.id,
      resumeVersionId: version.id,
      resumeVersionNumber: version.versionNumber,
      document: version.document,
      github,
      linkedin: linkedinEvidence,
      portfolio,
      applications,
      generatedProjects: projects,
    }));
    const saved = await saveProfileVersion(userId, profile);
    if (saved.created) {
      await saveProfileSuggestions(userId, saved.id, profile.suggestions);
      await recordProfileGenerated(userId, saved.id, profile);
    }
    const current = await getLatestProfileVersion(userId);
    if (!current) throw new ProfileSyncError("DEPENDENCY_UNAVAILABLE", "The generated profile could not be reloaded.", 503);
    return getProfileSyncStateByVersion(userId, current);
  } catch (error) {
    if (error instanceof ProfileSyncError) throw error;
    if (error instanceof ProfileSyncRepositoryError) throw new ProfileSyncError(error.code, error.message, error.status);
    throw new ProfileSyncError("DEPENDENCY_UNAVAILABLE", "The unified career profile is temporarily unavailable.", 503);
  }
}

export async function reviewProfileSyncSuggestion(input: { userId: string; suggestionId: string; decision: unknown; reason?: unknown }): Promise<ProfileSyncState> {
  const decision = input.decision === "approved" || input.decision === "rejected" ? input.decision : null;
  if (!decision) throw new ProfileSyncError("DECISION_INVALID", "Decision must be approved or rejected.", 400);
  const reason = typeof input.reason === "string" ? input.reason.replace(/\s+/g, " ").trim().slice(0, 500) || null : null;
  try {
    await decideProfileSuggestion(input.userId, input.suggestionId, decision, reason);
    await recordAiFeedback({
      userId: input.userId,
      feature: "profile_sync",
      promptId: "profile_sync.suggestions",
      suggestionId: input.suggestionId,
      outcome: decision === "approved" ? "accepted" : "rejected",
      reasonCode: reason ? "user_reason" : undefined,
    });
    return await getProfileSyncState(input.userId);
  } catch (error) {
    if (error instanceof ProfileSyncError) throw error;
    if (error instanceof ProfileSyncRepositoryError) throw new ProfileSyncError(error.code, error.message, error.status);
    throw new ProfileSyncError("DEPENDENCY_UNAVAILABLE", "The profile suggestion could not be reviewed.", 503);
  }
}

function githubScan(value: unknown): GithubPublicScan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const scan = value as Partial<GithubPublicScan>;
  return typeof scan.username === "string" && typeof scan.profileUrl === "string" && Array.isArray(scan.topLanguages) && Array.isArray(scan.featuredRepos) && typeof scan.lastScannedAt === "string"
    ? value as GithubPublicScan
    : null;
}
