import "server-only";
import type { ResumeReport } from "./resume-checker";
import { normalizeGithubPublicScan, scanGithubPublicProfile, type GithubPublicScan } from "./github-public-scan";
import { extractResumeProfileLinks, normalizeLinkedInUrl, normalizeResumeProfileLinks, type ResumeProfileLinks } from "./resume-links";
import { removeResumeFiles, storeResumeFile } from "./resume-storage";
import { ResumeFoundationUnavailableError } from "./resume-repository";
import { saveResumeFoundation } from "./resume-service";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument, type CanonicalResumeDocument } from "./resume-foundation";
import type { ExtractedResumeDocument, ResumeParseEnvelope } from "./resume-parser-types";
import { getSupabaseAdmin } from "./supabase/admin";
import { normalizeLinkedInIntelligenceProjection, type LinkedInIntelligenceProjection } from "./linkedin-intelligence";

export type BaseResumeSummary = {
  id: string;
  resumeId: string | null;
  versionId: string;
  fileId: string | null;
  version: number;
  uploadedAt: string;
  documentHash: string | null;
  contentHash: string | null;
  links: ResumeProfileLinks;
  githubScan: GithubPublicScan | null;
  linkedinScan: LinkedinEnrichmentScan | null;
  filePath: string | null;
  parserResult?: ResumeParseEnvelope<CanonicalResumeDocument>;
};

export type LinkedinUrlScan = {
  url: string;
  reachable: boolean | null;
  status: "reachable" | "unreachable" | "unknown";
  lastCheckedAt: string;
};

export type LinkedinEnrichmentScan = LinkedinUrlScan | LinkedInIntelligenceProjection;

export type SaveBaseResumeInput = {
  userId: string;
  originalName?: string | null;
  fileBytes?: Uint8Array | null;
  fileMime?: string | null;
  fileSize?: number | null;
  resumeText: string;
  report: ResumeReport;
  targetRole?: string | null;
  links: ResumeProfileLinks;
  githubScan?: GithubPublicScan | null;
  extractedDocument?: ExtractedResumeDocument | null;
};

type BaseResumeRow = {
  id: string;
  resume_version_id: string | null;
  version: number;
  uploaded_at: string;
  file_path: string | null;
  resume_text: string | null;
  links: ResumeProfileLinks | null;
  github_scan: GithubPublicScan | null;
  linkedin_scan: LinkedinEnrichmentScan | null;
  parsed_data: unknown;
};

type SavedBaseResumeRow = {
  id: string;
  version: number;
  uploaded_at: string;
  file_path: string | null;
};

function isMissingBaseResumeSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  const msg = error?.message ?? "";
  return (
    error?.code === "42P01" ||
    error?.code === "42703" ||
    error?.code === "PGRST204" ||
    msg.includes("base_resumes") ||
    msg.includes("replace_base_resume") ||
    msg.includes("linkedin_url") ||
    msg.includes("github_url")
  );
}

function sanitizeOriginalName(name?: string | null): string | null {
  if (!name) return null;
  return name.replace(/[^\w .-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || null;
}

async function updateUserProfileLinks(userId: string, links: ResumeProfileLinks, version: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("app_users")
    .update({
      linkedin_url: links.linkedin?.url ?? null,
      github_url: links.github?.url ?? null,
      github_username: links.github?.username ?? null,
      base_resume_version: version,
    })
    .eq("id", userId);
  if (error && !isMissingBaseResumeSchema(error)) {
    console.error("[base-resume] app user link update failed:", error.message);
  }
}

export async function validateLinkedInUrl(value?: string | null): Promise<LinkedinUrlScan | null> {
  const url = normalizeLinkedInUrl(value);
  if (!url) return null;
  // LinkedIn is URL-only: avoid a slow, unreliable request to a profile we do not scrape.
  return { url, reachable: null, status: "unknown", lastCheckedAt: new Date().toISOString() };
}

async function saveBaseResumeCompat(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  input: SaveBaseResumeInput,
  filePath: string | null,
  links: ResumeProfileLinks,
  linkedinScan: LinkedinEnrichmentScan | null,
  document: CanonicalResumeDocument,
): Promise<BaseResumeSummary | null> {
  const [latestResult, currentResult] = await Promise.all([
    supabase
      .from("base_resumes")
      .select("version")
      .eq("user_id", input.userId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("base_resumes")
      .select("id")
      .eq("user_id", input.userId)
      .eq("is_current", true)
      .maybeSingle(),
  ]);
  if (latestResult.error || currentResult.error) return null;

  const version = Number(latestResult.data?.version ?? 0) + 1;
  const { data: inserted, error: insertError } = await supabase
    .from("base_resumes")
    .insert({
      user_id: input.userId,
      version,
      original_name: sanitizeOriginalName(input.originalName),
      file_path: filePath,
      file_mime: input.fileMime ?? null,
      file_size: input.fileSize ?? null,
      resume_text: input.resumeText,
      parsed_data: document,
      report: input.report,
      overall_score: input.report.overallScore,
      target_role: input.targetRole ?? input.report.targetRole ?? null,
      links,
      github_scan: input.githubScan ?? null,
      linkedin_scan: linkedinScan,
      is_current: false,
    })
    .select("id, version, uploaded_at, file_path")
    .single();
  if (insertError || !inserted) return null;

  const { error: deactivateError } = await supabase
    .from("base_resumes")
    .update({ is_current: false })
    .eq("user_id", input.userId)
    .eq("is_current", true);
  if (deactivateError) {
    await supabase.from("base_resumes").delete().eq("id", inserted.id);
    return null;
  }

  const { data: activated, error: activateError } = await supabase
    .from("base_resumes")
    .update({ is_current: true })
    .eq("id", inserted.id)
    .select("id, version, uploaded_at, file_path")
    .single();
  if (activateError || !activated) {
    if (currentResult.data?.id) {
      await supabase.from("base_resumes").update({ is_current: true }).eq("id", currentResult.data.id);
    }
    await supabase.from("base_resumes").delete().eq("id", inserted.id);
    return null;
  }

  await updateUserProfileLinks(input.userId, links, version);
  return {
    id: String(activated.id),
    resumeId: null,
    versionId: String(activated.id),
    fileId: null,
    version: Number(activated.version),
    uploadedAt: String(activated.uploaded_at),
    documentHash: null,
    contentHash: null,
    links,
    githubScan: input.githubScan ?? null,
    linkedinScan,
    filePath: activated.file_path ? String(activated.file_path) : filePath,
  };
}

export async function saveBaseResume(input: SaveBaseResumeInput): Promise<BaseResumeSummary | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const links = normalizeResumeProfileLinks(input.links);
  const current = links.linkedin ? await getCurrentBaseResume(input.userId) : null;
  const currentProjection = normalizeLinkedInIntelligenceProjection(current?.linkedin_scan);
  const currentLinkedInUrl = normalizeResumeProfileLinks(current?.links).linkedin?.url ?? null;
  const linkedinScan = links.linkedin
    ? currentProjection && currentLinkedInUrl === links.linkedin.url
      ? currentProjection
      : await validateLinkedInUrl(links.linkedin.url)
    : null;

  try {
    const saved = await saveResumeFoundation({
      userId: input.userId,
      originalName: input.originalName,
      fileBytes: input.fileBytes,
      fileMime: input.fileMime,
      resumeText: input.resumeText,
      legacyReport: input.report,
      overallScore: input.report.overallScore,
      targetRole: input.targetRole ?? input.report.targetRole ?? null,
      links,
      githubScan: input.githubScan ?? null,
      linkedinScan,
      extractedDocument: input.extractedDocument ?? null,
    });
    const summary: BaseResumeSummary = {
      id: saved.versionId,
      resumeId: saved.resumeId,
      versionId: saved.versionId,
      fileId: saved.fileId,
      version: saved.versionNumber,
      uploadedAt: saved.uploadedAt,
      documentHash: saved.documentHash,
      contentHash: saved.contentHash,
      links,
      githubScan: input.githubScan ?? null,
      linkedinScan,
      filePath: saved.filePath,
    };
    if (saved.parserResult) Object.defineProperty(summary, "parserResult", { value: saved.parserResult, enumerable: false });
    return summary;
  } catch (error) {
    if (!(error instanceof ResumeFoundationUnavailableError)) {
      console.error("[base-resume] foundation save failed:", error instanceof Error ? error.message : "unknown error");
      return null;
    }
  }

  const filePath = input.fileBytes
    ? await storeResumeFile(
        input.userId,
        `base-resume-${input.originalName ?? "resume"}`,
        input.fileBytes,
        input.fileMime || "application/octet-stream",
      )
    : null;
  if (input.fileBytes && !filePath) return null;
  const document = buildCanonicalResumeDocument(input.resumeText, {
    originalName: input.originalName,
    source: "upload",
  }).document;

  const { data, error } = await supabase.rpc("replace_base_resume", {
    p_user_id: input.userId,
    p_original_name: sanitizeOriginalName(input.originalName),
    p_file_path: filePath,
    p_file_mime: input.fileMime ?? null,
    p_file_size: input.fileSize ?? null,
    p_resume_text: input.resumeText,
    p_parsed_data: document,
    p_report: input.report,
    p_overall_score: input.report.overallScore,
    p_target_role: input.targetRole ?? input.report.targetRole ?? null,
    p_links: links,
    p_github_scan: input.githubScan ?? null,
    p_linkedin_scan: linkedinScan,
  })
    .single();

  if (error && isMissingBaseResumeSchema(error)) {
    const fallback = await saveBaseResumeCompat(supabase, input, filePath, links, linkedinScan, document);
    if (!fallback && filePath) await removeResumeFiles([filePath]);
    return fallback;
  }
  if (error || !data) {
    if (filePath) await removeResumeFiles([filePath]);
    if (error && !isMissingBaseResumeSchema(error)) console.error("[base-resume] save failed:", error.message);
    return null;
  }

  const saved = data as SavedBaseResumeRow;

  return {
    id: saved.id,
    resumeId: null,
    versionId: saved.id,
    fileId: null,
    version: saved.version,
    uploadedAt: saved.uploaded_at,
    documentHash: null,
    contentHash: null,
    links,
    githubScan: input.githubScan ?? null,
    linkedinScan,
    filePath: saved.file_path ?? filePath,
  };
}

export async function getCurrentBaseResume(
  userId: string,
  options: { throwOnError?: boolean } = {},
): Promise<BaseResumeRow | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("base_resumes")
    .select("id, resume_version_id, version, uploaded_at, file_path, resume_text, parsed_data, links, github_scan, linkedin_scan")
    .eq("user_id", userId)
    .eq("is_current", true)
    .maybeSingle();
  if (error) {
    if (options.throwOnError) throw error;
    if (!isMissingBaseResumeSchema(error)) console.error("[base-resume] current read failed:", error.message);
    return null;
  }
  if (!data) return null;
  return {
    ...(data as BaseResumeRow),
    github_scan: normalizeGithubPublicScan(data.github_scan),
  };
}

export async function updateBaseResumeAnalysisProjection(input: {
  userId: string;
  versionId: string;
  overallScore: number | null;
  report?: ResumeReport;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const values: Record<string, unknown> = {
    overall_score: input.overallScore,
    updated_at: new Date().toISOString(),
  };
  if (input.report) values.report = input.report;
  const { data, error } = await supabase
    .from("base_resumes")
    .update(values)
    .eq("id", input.versionId)
    .eq("user_id", input.userId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (!isMissingBaseResumeSchema(error)) console.error("[base-resume] analysis projection update failed:", error.message);
    return false;
  }
  return Boolean(data?.id);
}

export async function getCurrentBaseResumeLinkedInUrl(userId: string): Promise<string | null> {
  const resume = await getCurrentBaseResume(userId);
  return normalizeResumeProfileLinks(resume?.links).linkedin?.url ?? null;
}

export async function hasCurrentBaseResume(userId: string): Promise<boolean | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("base_resumes")
    .select("id")
    .eq("user_id", userId)
    .eq("is_current", true)
    .limit(1)
    .maybeSingle();
  if (error) {
    if (!isMissingBaseResumeSchema(error)) console.error("[base-resume] onboarding read failed:", error.message);
    return null;
  }
  return Boolean(data?.id);
}

export async function refreshCurrentBaseGithubScan(userId: string): Promise<{
  baseResume: BaseResumeSummary;
  githubScan: GithubPublicScan;
} | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const current = await getCurrentBaseResume(userId);
  if (!current?.resume_text) return null;

  const links = normalizeResumeProfileLinks(current.links ?? extractResumeProfileLinks(current.resume_text));
  if (!links.github) return null;
  let document: CanonicalResumeDocument;
  try {
    document = normalizeCanonicalResumeDocument(current.parsed_data);
  } catch {
    document = buildCanonicalResumeDocument(current.resume_text, { source: "migration" }).document;
  }

  const githubScan = await scanGithubPublicProfile({
    githubUrl: links.github.url,
    username: links.github.username,
    resumeText: current.resume_text,
    document,
  });
  if (!githubScan) return null;

  const { error } = await supabase
    .from("base_resumes")
    .update({ github_scan: githubScan, links, updated_at: new Date().toISOString() })
    .eq("id", current.id)
    .eq("user_id", userId);
  if (error) {
    if (!isMissingBaseResumeSchema(error)) console.error("[base-resume] github scan update failed:", error.message);
    return null;
  }
  await updateUserProfileLinks(userId, links, current.version);

  return {
    githubScan,
    baseResume: {
      id: current.id,
      resumeId: null,
      versionId: current.id,
      fileId: null,
      version: current.version,
      uploadedAt: current.uploaded_at,
      documentHash: null,
      contentHash: null,
      links,
      githubScan,
      linkedinScan: current.linkedin_scan,
      filePath: current.file_path,
    },
  };
}
