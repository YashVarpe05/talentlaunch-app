import "server-only";

import {
  APPLICATION_INTELLIGENCE_ENGINE_VERSION,
  APPLICATION_INTELLIGENCE_SCHEMA_VERSION,
  buildApplicationIntelligence,
  type ApplicationIntelligence,
} from "./application-intelligence";
import { getApplication, saveApplicationIntelligence, updateApplication } from "./applications";
import { getLatestLinkedInAnalysis } from "./linkedin-repository";
import { getLatestPortfolioAnalysis } from "./portfolio-intelligence-repository";
import { getLatestProfileVersion } from "./profile-sync-repository";
import { getResumeVariant } from "./resume-builder-repository";
import { getBaseResumeResource, getResumeVersion } from "./resume-repository";
import { sha256Hex, stableResumeJson } from "./resume-hash";
import { getSupabaseAdmin } from "./supabase/admin";
import type { GithubPublicScan } from "./github-public-scan";

export class ApplicationIntelligenceError extends Error {
  constructor(public readonly code: "APPLICATION_NOT_FOUND" | "BASE_RESUME_REQUIRED" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) {
    super(message);
    this.name = "ApplicationIntelligenceError";
  }
}

export async function analyzeApplication(userId: string, applicationId: string, force = false): Promise<ApplicationIntelligence> {
  const application = await getApplication(userId, applicationId);
  if (!application) throw new ApplicationIntelligenceError("APPLICATION_NOT_FOUND", "Application not found.", 404);
  const [base, profile, portfolio, linkedin, github] = await Promise.all([
    getBaseResumeResource(userId),
    getLatestProfileVersion(userId).catch(() => null),
    getLatestPortfolioAnalysis(userId).catch(() => null),
    getLatestLinkedInAnalysis(userId).catch(() => null),
    loadGithub(userId),
  ]);
  let versionId = application.resume_version_id ?? base?.currentVersionId ?? null;
  let document = versionId ? (await getResumeVersion(userId, versionId))?.document ?? null : null;
  if (application.resume_variant_id) {
    const variant = await getResumeVariant(userId, application.resume_variant_id).catch(() => null);
    if (variant) { document = variant.document; versionId = variant.baseVersionId; }
  }
  if (!document || !versionId) throw new ApplicationIntelligenceError("BASE_RESUME_REQUIRED", "Upload a Base Resume before analyzing this application.", 409);
  const sourceFingerprint = sha256Hex(stableResumeJson({
    engine: {
      schemaVersion: APPLICATION_INTELLIGENCE_SCHEMA_VERSION,
      engineVersion: APPLICATION_INTELLIGENCE_ENGINE_VERSION,
    },
    application: { id: application.id, company: application.company, role: application.role_title, jd: application.jd_text, department: application.department, location: application.location, employmentType: application.employment_type, stage: application.stage_key, deadline: application.deadline, offerExpiresAt: application.offer_expires_at },
    resumeVersionId: versionId,
    resumeVariantId: application.resume_variant_id,
    profile: profile?.source_fingerprint ?? null,
    portfolio: portfolio?.source_fingerprint ?? null,
    github: github?.lastScannedAt ?? null,
    linkedin: linkedin?.intelligence.generatedAt ?? null,
  }));
  if (!force && application.intelligence?.sourceFingerprint === sourceFingerprint) return application.intelligence;
  const intelligence = buildApplicationIntelligence({
    application: { id: application.id, company: application.company, roleTitle: application.role_title, jdText: application.jd_text, department: application.department, location: application.location, employmentType: application.employment_type, applicationSource: application.application_source, metadata: application.metadata, stageKey: application.stage_key, applicationDate: application.application_date, deadline: application.deadline, offerExpiresAt: application.offer_expires_at },
    document,
    resumeVersionId: versionId,
    resumeVariantId: application.resume_variant_id,
    profileVersionId: profile?.id ?? null,
    portfolioAnalysisId: portfolio?.id ?? null,
    portfolio: portfolio?.analysis_json ?? null,
    github,
    linkedin: linkedin?.intelligence ?? null,
    careerProfile: profile?.profile_json ?? null,
    sourceFingerprint,
  });
  const saved = await saveApplicationIntelligence(userId, intelligence);
  if (!saved) throw new ApplicationIntelligenceError("DEPENDENCY_UNAVAILABLE", "Apply the Application Intelligence migration before generating analysis.", 503);
  await updateApplication(userId, application.id, {
    resume_version_id: versionId,
    portfolio_analysis_id: portfolio?.id ?? null,
    github_snapshot: github ? { username: github.username, profileUrl: github.profileUrl, topLanguages: github.topLanguages.slice(0, 12), featuredRepos: github.featuredRepos.slice(0, 12), contributionStats: github.contributionStats, lastScannedAt: github.lastScannedAt } : null,
    linkedin_snapshot: linkedin ? { profile: linkedin.intelligence.profile, scores: linkedin.intelligence.scores, generatedAt: linkedin.intelligence.generatedAt } : null,
  });
  return intelligence;
}

async function loadGithub(userId: string): Promise<GithubPublicScan | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data } = await supabase.from("app_users").select("github_scan").eq("id", userId).maybeSingle();
  const value = data?.github_scan;
  return value && typeof value === "object" && !Array.isArray(value) && typeof (value as GithubPublicScan).username === "string" ? value as GithubPublicScan : null;
}
