import "server-only";
import type { BaseResumeSummary } from "./base-resume";
import type { GithubPublicScan } from "./github-public-scan";
import type { ResumeReport } from "./resume-checker";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import { normalizeResumeProfileLinks, type ResumeProfileLinks } from "./resume-links";
import { signResumeUrls } from "./resume-storage";
import { getSupabaseAdmin } from "./supabase/admin";
import {
  DEFAULT_BUILDER_SETTINGS,
  normalizeBuilderSettings,
  type ResumeBuilderSettings,
} from "./resume-templates";

export type CheckerReportHistoryRow = {
  id: string;
  originalName: string | null;
  overallScore: number | null;
  createdAt: string;
  updatedAt: string;
  reportPdfUrl: string | null;
  hasReportPdf: boolean;
  report: ResumeReport | null;
  resumeText: string;
  builderMarkdown: string;
  builderSettings: ResumeBuilderSettings;
  resumeDocument: CanonicalResumeDocument | null;
  targetRole: string | null;
  jobDescription: string | null;
  baseResume: {
    id: string;
    resumeId: string | null;
    versionId: string;
    version: number;
    uploadedAt: string;
    links: ResumeProfileLinks;
    githubScan: GithubPublicScan | null;
  } | null;
  githubScan: GithubPublicScan | null;
};

export type SaveCheckerReportInput = {
  userId: string;
  originalName?: string | null;
  resumeText: string;
  builderMarkdown: string;
  resumeDocument: CanonicalResumeDocument;
  report: ResumeReport;
  redFlagsNote?: string | null;
  builderSettings?: ResumeBuilderSettings | null;
  targetRole?: string | null;
  jobDescription?: string | null;
  links?: ResumeProfileLinks | null;
  githubScan?: GithubPublicScan | null;
  baseResume?: BaseResumeSummary | null;
};

export type CheckerReportRecord = {
  id: string;
  original_name: string | null;
  resume_text: string | null;
  builder_markdown: string | null;
  report: ResumeReport | null;
  overall_score: number | null;
  report_pdf_path: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type CheckerAnalysisHistoryContext = {
  resumeDocument: CanonicalResumeDocument;
  targetRole: string | null;
  jobDescription: string | null;
};

function missingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  const msg = error?.message ?? "";
  return error?.code === "42P01" || msg.includes("resume_checker_reports");
}

function missingFoundationColumns(error: { code?: string; message?: string } | null | undefined): boolean {
  const message = error?.message ?? "";
  return error?.code === "42703" || error?.code === "PGRST204" || /resume_version_id|document_hash|schema_version/.test(message);
}

function sanitizeReportName(name?: string | null): string | null {
  if (!name) return null;
  return name.replace(/[^\w .-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || null;
}

function readBuilderSettings(metadata: unknown): ResumeBuilderSettings {
  const raw =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>).builderSettings
      : null;
  return normalizeBuilderSettings(raw ?? DEFAULT_BUILDER_SETTINGS);
}

function readTargetRole(metadata: unknown): string | null {
  const raw =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>).targetRole
      : null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  return cleaned || null;
}

function readJobDescription(metadata: unknown): string | null {
  const raw =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>).jobDescription
      : null;
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  return cleaned || null;
}

export function readCheckerAnalysisHistoryContext(metadata: unknown): {
  resumeDocument: CanonicalResumeDocument | null;
  targetRole: string | null;
  jobDescription: string | null;
} {
  return {
    resumeDocument: readResumeDocument(metadata),
    targetRole: readTargetRole(metadata),
    jobDescription: readJobDescription(metadata),
  };
}

export function mergeCheckerAnalysisHistoryMetadata(
  metadata: unknown,
  context: CheckerAnalysisHistoryContext,
): Record<string, unknown> {
  return {
    ...(metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? metadata as Record<string, unknown>
      : {}),
    resumeDocument: context.resumeDocument,
    targetRole: context.targetRole,
    jobDescription: context.jobDescription,
  };
}

function readMetadataObject(metadata: unknown, key: string): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as Record<string, unknown>)[key];
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function readGithubScan(metadata: unknown): GithubPublicScan | null {
  const value = readMetadataObject(metadata, "githubScan");
  return value && typeof value.username === "string" && typeof value.profileUrl === "string"
    ? value as GithubPublicScan
    : null;
}

function readResumeDocument(metadata: unknown): CanonicalResumeDocument | null {
  if (!metadata || typeof metadata !== "object") return null;
  try {
    return normalizeCanonicalResumeDocument((metadata as Record<string, unknown>).resumeDocument);
  } catch {
    return null;
  }
}

function readBaseResume(metadata: unknown) {
  const value = readMetadataObject(metadata, "baseResume");
  if (!value || typeof value.id !== "string" || typeof value.versionId !== "string") return null;
  const version = Number(value.version);
  const uploadedAt = typeof value.uploadedAt === "string" ? value.uploadedAt : "";
  if (!Number.isInteger(version) || version < 1 || Number.isNaN(Date.parse(uploadedAt))) return null;
  const links = readMetadataObject(metadata, "links") as ResumeProfileLinks | null;
  const githubScan = readGithubScan(metadata);
  return {
    id: value.id,
    resumeId: typeof value.resumeId === "string" ? value.resumeId : null,
    versionId: value.versionId,
    version,
    uploadedAt,
    links: normalizeResumeProfileLinks(links),
    githubScan,
  };
}

export async function saveCheckerReport(input: SaveCheckerReportInput): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const payload = {
    user_id: input.userId,
    original_name: sanitizeReportName(input.originalName),
    resume_text: input.resumeText,
    builder_markdown: input.builderMarkdown,
    report: input.report,
    overall_score: input.report.overallScore,
    metadata: {
      redFlagsNote: input.redFlagsNote ?? null,
      builderSettings: normalizeBuilderSettings(input.builderSettings ?? DEFAULT_BUILDER_SETTINGS),
      resumeDocument: input.resumeDocument,
      targetRole: input.targetRole ?? input.report.targetRole ?? null,
      jobDescription: input.jobDescription ?? null,
      links: input.links ?? null,
      githubScan: input.githubScan ?? null,
      baseResume: input.baseResume
        ? {
            id: input.baseResume.id,
            resumeId: input.baseResume.resumeId,
            versionId: input.baseResume.versionId,
            fileId: input.baseResume.fileId,
            version: input.baseResume.version,
            uploadedAt: input.baseResume.uploadedAt,
            documentHash: input.baseResume.documentHash,
            contentHash: input.baseResume.contentHash,
          }
        : null,
    },
  };

  let { data, error } = await supabase
    .from("resume_checker_reports")
    .insert({
      ...payload,
      resume_version_id: input.baseResume?.resumeId ? input.baseResume.versionId : null,
      document_hash: input.baseResume?.documentHash ?? null,
      schema_version: "checker-v1",
    })
    .select("id")
    .single();

  if (error && missingFoundationColumns(error)) {
    const legacy = await supabase.from("resume_checker_reports").insert(payload).select("id").single();
    data = legacy.data;
    error = legacy.error;
  }

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] save failed:", error.message);
    return null;
  }
  return data?.id ?? null;
}

export async function updateCheckerReportDraft(
  userId: string,
  reportId: string,
  builderMarkdown: string,
  builderSettings?: ResumeBuilderSettings | null,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const { data: existing, error: readError } = await supabase
    .from("resume_checker_reports")
    .select("metadata")
    .eq("id", reportId)
    .eq("user_id", userId)
    .maybeSingle();

  if (readError) {
    if (!missingTable(readError)) console.error("[resume-checker-history] draft read failed:", readError.message);
    return false;
  }
  if (!existing) return false;

  const metadata = {
    ...((existing?.metadata as Record<string, unknown> | null) ?? {}),
    ...(builderSettings ? { builderSettings: normalizeBuilderSettings(builderSettings) } : {}),
    resumeDocument: buildCanonicalResumeDocument(builderMarkdown, { source: "builder" }).document,
  };

  const { error } = await supabase
    .from("resume_checker_reports")
    .update({ builder_markdown: builderMarkdown, metadata, updated_at: new Date().toISOString() })
    .eq("id", reportId)
    .eq("user_id", userId);

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] draft update failed:", error.message);
    return false;
  }
  return true;
}

export async function updateCheckerReportAnalysis(
  userId: string,
  reportId: string,
  resumeText: string,
  builderMarkdown: string,
  report: ResumeReport,
  context: CheckerAnalysisHistoryContext,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const { data: existing, error: readError } = await supabase
    .from("resume_checker_reports")
    .select("metadata")
    .eq("id", reportId)
    .eq("user_id", userId)
    .maybeSingle();

  if (readError) {
    if (!missingTable(readError)) console.error("[resume-checker-history] analysis read failed:", readError.message);
    return false;
  }
  if (!existing) return false;

  const { data, error } = await supabase
    .from("resume_checker_reports")
    .update({
      resume_text: resumeText,
      builder_markdown: builderMarkdown,
      report,
      overall_score: report.overallScore,
      metadata: mergeCheckerAnalysisHistoryMetadata(existing.metadata, context),
      updated_at: new Date().toISOString(),
    })
    .eq("id", reportId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] analysis update failed:", error.message);
    return false;
  }
  return Boolean(data?.id);
}

export async function getCheckerReport(userId: string, reportId: string): Promise<CheckerReportRecord | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("resume_checker_reports")
    .select("id, original_name, resume_text, builder_markdown, report, overall_score, report_pdf_path, metadata, created_at, updated_at")
    .eq("id", reportId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] read failed:", error.message);
    return null;
  }
  return (data as CheckerReportRecord | null) ?? null;
}

export async function listCheckerReports(userId: string, limit = 20, offset = 0): Promise<CheckerReportHistoryRow[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("resume_checker_reports")
    .select("id, original_name, resume_text, builder_markdown, report, overall_score, report_pdf_path, metadata, created_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .range(Math.max(0, offset), Math.max(0, offset) + Math.max(1, Math.min(limit, 51)) - 1);

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] list failed:", error.message);
    return [];
  }

  const rows = (data ?? []) as CheckerReportRecord[];
  const signedUrls = await signResumeUrls(rows.map((row) => row.report_pdf_path).filter((path): path is string => Boolean(path)));
  return rows.map((row) => {
    const analysisContext = readCheckerAnalysisHistoryContext(row.metadata);
    return {
      id: row.id,
      originalName: row.original_name,
      overallScore: row.overall_score,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      reportPdfUrl: row.report_pdf_path ? signedUrls.get(row.report_pdf_path) ?? null : null,
      hasReportPdf: Boolean(row.report_pdf_path),
      report: row.report,
      resumeText: row.resume_text ?? "",
      builderMarkdown: row.builder_markdown ?? "",
      builderSettings: readBuilderSettings(row.metadata),
      resumeDocument: analysisContext.resumeDocument,
      targetRole: analysisContext.targetRole,
      jobDescription: analysisContext.jobDescription,
      baseResume: readBaseResume(row.metadata),
      githubScan: readGithubScan(row.metadata),
    };
  });
}

export async function attachCheckerReportPdf(
  userId: string,
  reportId: string,
  reportPdfPath: string,
): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const { error } = await supabase
    .from("resume_checker_reports")
    .update({ report_pdf_path: reportPdfPath, updated_at: new Date().toISOString() })
    .eq("id", reportId)
    .eq("user_id", userId);

  if (error) {
    if (!missingTable(error)) console.error("[resume-checker-history] attach pdf failed:", error.message);
    return false;
  }
  return true;
}
