import "server-only";

import {
  normalizeCareerTargetRole,
  runCareerIntelligence,
  type CareerIntelligenceReport,
  type CareerProjectCandidate,
} from "./career-intelligence";
import {
  getLatestCareerIntelligenceSnapshot,
  listCareerScoreHistory,
  saveCareerIntelligenceSnapshot,
} from "./career-intelligence-repository";
import { listGithubProjectTemplates } from "./admin-projects";
import { listApplications } from "./applications";
import { getBaseResumeResource, getResumeVersion, listResumeTimeline } from "./resume-repository";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";
import { getLatestPortfolioIntelligence } from "./portfolio-intelligence-service";
import { normalizeGithubPublicScan } from "./github-public-scan";

export class CareerIntelligenceError extends Error {
  constructor(public readonly code: "CAREER_TARGET_ROLE_INVALID" | "BASE_RESUME_REQUIRED" | "DEPENDENCY_UNAVAILABLE", message: string, public readonly status: number) {
    super(message);
    this.name = "CareerIntelligenceError";
  }
}

export type CareerIntelligenceResult = { report: CareerIntelligenceReport; persisted: boolean };

export async function getSavedCareerIntelligence(userId: string): Promise<CareerIntelligenceResult> {
  const report = await getLatestCareerIntelligenceSnapshot(userId);
  return report ? { report, persisted: true } : getCareerIntelligence(userId);
}

type UserSignals = {
  targetRole: string | null;
  githubScan: unknown;
  linkedinScan: unknown;
};

async function loadUserSignals(userId: string): Promise<UserSignals> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { targetRole: null, githubScan: null, linkedinScan: null };
  const full = await supabase.from("app_users").select("career_target_role, github_scan, linkedin_scan").eq("id", userId).maybeSingle();
  if (!full.error) return { targetRole: normalizeCareerTargetRole(full.data?.career_target_role), githubScan: full.data?.github_scan ?? null, linkedinScan: full.data?.linkedin_scan ?? null };
  if (!isMissingSchemaError(full.error)) console.error("[career-intelligence] user signals failed", { code: full.error.code ?? "unknown" });
  const legacy = await supabase.from("app_users").select("github_scan, linkedin_scan").eq("id", userId).maybeSingle();
  return { targetRole: null, githubScan: legacy.data?.github_scan ?? null, linkedinScan: legacy.data?.linkedin_scan ?? null };
}

async function loadResumeReport(userId: string, versionId: string): Promise<ResumeIntelligenceReport | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("resume_intelligence_analyses")
    .select("report_json")
    .eq("user_id", userId)
    .eq("resume_version_id", versionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data?.report_json as ResumeIntelligenceReport | null) ?? null;
}

async function loadExternalEvidence(userId: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { interviews: [], projects: [] };
  const [interviews, projects] = await Promise.all([
    supabase.from("resume_interview_sessions").select("id, final_report, completed_at").eq("user_id", userId).eq("status", "completed").order("completed_at", { ascending: false }).limit(30),
    supabase.from("generated_projects").select("id, repo_name, repo_url, skills, mock, commit_sha, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  return {
    interviews: (interviews.data ?? []).map((row) => {
      const final = row.final_report && typeof row.final_report === "object" ? row.final_report as Record<string, unknown> : {};
      const score = Number(final.readinessScore);
      return { id: String(row.id), score: Number.isFinite(score) ? score : null, completedAt: row.completed_at ? String(row.completed_at) : null };
    }),
    projects: (projects.data ?? []).map((row) => ({
      id: String(row.id),
      title: String(row.repo_name ?? "Generated project"),
      skills: Array.isArray(row.skills) ? row.skills.filter((item): item is string => typeof item === "string") : [],
      url: row.repo_url ? String(row.repo_url) : null,
      mock: row.mock === true,
      commitSha: typeof row.commit_sha === "string" ? row.commit_sha.slice(0, 100) : null,
      createdAt: String(row.created_at),
    })),
  };
}

async function saveTargetRole(userId: string, targetRole: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("app_users").update({ career_target_role: targetRole, updated_at: new Date().toISOString() }).eq("id", userId);
  if (error && !isMissingSchemaError(error)) console.error("[career-intelligence] target role save failed", { code: error.code ?? "unknown" });
}

export async function getCareerIntelligence(userId: string, requestedRole?: string | null): Promise<CareerIntelligenceResult> {
  const lineage = await getBaseResumeResource(userId);
  if (!lineage?.currentVersionId) throw new CareerIntelligenceError("BASE_RESUME_REQUIRED", "Upload a Base Resume before generating Career Intelligence.", 404);
  const [version, signals, latestSnapshot, report, portfolio, applications, external, projectTemplates, platformTimeline, history] = await Promise.all([
    getResumeVersion(userId, lineage.currentVersionId),
    loadUserSignals(userId),
    getLatestCareerIntelligenceSnapshot(userId),
    loadResumeReport(userId, lineage.currentVersionId),
    getLatestPortfolioIntelligence(userId),
    listApplications(userId),
    loadExternalEvidence(userId),
    listGithubProjectTemplates(userId),
    listResumeTimeline(userId, { limit: 40 }).catch(() => ({ items: [], nextCursor: null, hasMore: false })),
    listCareerScoreHistory(userId),
  ]);
  if (!version) throw new CareerIntelligenceError("BASE_RESUME_REQUIRED", "The current Base Resume version is unavailable.", 404);
  const targetRole = normalizeCareerTargetRole(requestedRole) ?? signals.targetRole ?? latestSnapshot?.targetRole ?? report?.context.targetRole ?? "Full Stack Developer";
  if (requestedRole != null && !normalizeCareerTargetRole(requestedRole)) throw new CareerIntelligenceError("CAREER_TARGET_ROLE_INVALID", "Target role must contain 2 to 80 readable characters.", 400);
  const projectCatalog: CareerProjectCandidate[] = projectTemplates.map((template) => ({
    id: template.templateRef ?? template.id,
    title: template.title,
    description: template.description,
    skills: template.skills,
    href: "/dashboard/github",
    source: "project_library",
  }));
  const careerReport = runCareerIntelligence({
    document: version.document,
    resumeId: lineage.id,
    resumeVersionId: version.id,
    resumeReport: report,
    targetRole,
    githubScan: normalizeGithubPublicScan(signals.githubScan),
    linkedinScan: signals.linkedinScan,
    portfolio,
    applications: applications.map((application) => ({ id: application.id, company: application.company, roleTitle: application.role_title, status: application.stage_key || application.status, matchScore: application.match_score, createdAt: application.created_at })),
    interviews: external.interviews,
    generatedProjects: external.projects,
    projectCatalog,
    platformTimeline: platformTimeline.items.map((event) => ({ id: event.id, type: event.eventType, title: event.title, summary: event.summary, occurredAt: event.occurredAt })),
    previousSnapshots: history,
  });
  const persisted = await saveCareerIntelligenceSnapshot({ userId, resumeId: lineage.id, resumeVersionId: version.id, report: careerReport });
  if (requestedRole != null) await saveTargetRole(userId, targetRole);
  return { report: careerReport, persisted };
}
