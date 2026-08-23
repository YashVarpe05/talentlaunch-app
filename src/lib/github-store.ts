import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { decryptToken, encryptToken } from "./crypto";

export type GithubIntegration = { username: string; token: string };

export async function saveIntegration(userId: string, username: string, token: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { error } = await supabase
    .from("github_integrations")
    .upsert(
      { user_id: userId, github_username: username, access_token_encrypted: encryptToken(token) },
      { onConflict: "user_id" },
    );
  if (error) console.error("[github-store] integration save failed:", error.message);
  return !error;
}

export async function getIntegration(userId: string): Promise<GithubIntegration | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("github_integrations")
    .select("github_username, access_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[github-store] integration read failed:", error.message);
    return null;
  }
  if (!data?.access_token_encrypted) return null;
  try {
    return { username: data.github_username as string, token: decryptToken(data.access_token_encrypted) };
  } catch {
    return null; // key rotated / corrupt — treat as disconnected
  }
}

export async function deleteIntegration(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("github_integrations").delete().eq("user_id", userId);
  if (error) console.error("[github-store] integration delete failed:", error.message);
}

export type CachedAudit = {
  score: number;
  repoCount: number;
  gaps: string[];
  auditedAt: string;
};

export async function saveAudit(
  userId: string,
  audit: { score: number; repoCount: number; gaps: string[] },
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("github_integrations")
    .update({
      profile_score: audit.score,
      repo_count: audit.repoCount,
      audit_gaps: audit.gaps,
      audited_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  if (error) console.error("[github-store] audit save failed:", error.message);
}

/** Cached audit if it exists and is younger than maxAgeMs. */
export async function getCachedAudit(
  userId: string,
  maxAgeMs: number,
): Promise<CachedAudit | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("github_integrations")
    .select("profile_score, repo_count, audit_gaps, audited_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[github-store] cached audit read failed:", error.message);
    return null;
  }
  if (!data?.audited_at || data.profile_score == null) return null;
  if (Date.now() - Date.parse(data.audited_at) > maxAgeMs) return null;
  return {
    score: data.profile_score as number,
    repoCount: (data.repo_count as number) ?? 0,
    gaps: (data.audit_gaps as string[]) ?? [],
    auditedAt: data.audited_at as string,
  };
}

export async function recordProject(row: {
  userId: string;
  repoName: string;
  repoUrl: string;
  category: string;
  skills: string[];
  readme: string;
  files: string[];
  templateRef?: string;
  adminTemplateId?: string | null;
  commitSha?: string | null;
  mock?: boolean;
}): Promise<string | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase.from("generated_projects").insert({
    user_id: row.userId,
    repo_name: row.repoName,
    repo_url: row.repoUrl,
    category: row.category,
    skills: row.skills,
    readme: row.readme,
    pushed_files: row.files,
    template_ref: row.templateRef ?? null,
    admin_template_id: row.adminTemplateId ?? null,
    commit_sha: row.commitSha ?? null,
    mock: row.mock ?? false,
  }).select("id").single();
  if (error) {
    console.error("[github-store] project tracking failed:", error.message);
    return null;
  }
  return typeof data?.id === "string" ? data.id : null;
}

export type GeneratedProjectEvidence = {
  id: string;
  repoUrl: string;
  skills: string[];
  readme: string;
  files: string[];
  mock: boolean;
  createdAt: string;
};

export type CareerGeneratedProjectEvidence = {
  id: string;
  name: string;
  url: string | null;
  skills: string[];
  mock: boolean;
  commitSha: string | null;
  createdAt: string;
};

const GENERATED_PROJECT_EVIDENCE_COLUMNS = "id, repo_url, skills, readme, pushed_files, mock, created_at";

export async function getGeneratedProjectEvidence(
  userId: string,
  projectId: string,
): Promise<GeneratedProjectEvidence | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("GitHub project storage is unavailable.");
  const { data, error } = await supabase
    .from("generated_projects")
    .select(GENERATED_PROJECT_EVIDENCE_COLUMNS)
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`GitHub project evidence could not be loaded: ${error.message}`);
  if (!data) return null;
  return generatedProjectEvidence(data);
}

export async function listCareerGeneratedProjectEvidence(
  userId: string,
  options: { throwOnError?: boolean } = {},
): Promise<CareerGeneratedProjectEvidence[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("generated_projects")
    .select("id, repo_name, repo_url, skills, mock, commit_sha, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (options.throwOnError) throw error;
    console.error("[github-store] career project evidence read failed:", error.message);
    return [];
  }
  return (data ?? []).flatMap((row) => {
    const id = typeof row.id === "string" ? row.id : "";
    const name = typeof row.repo_name === "string"
      ? row.repo_name.replace(/\s+/g, " ").trim().slice(0, 200)
      : "";
    if (!id || !name) return [];
    return [{
      id,
      name,
      url: typeof row.repo_url === "string" ? row.repo_url.slice(0, 500) : null,
      skills: Array.isArray(row.skills)
        ? row.skills
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.replace(/\s+/g, " ").trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 50)
        : [],
      mock: row.mock === true,
      commitSha: typeof row.commit_sha === "string" ? row.commit_sha.slice(0, 100) : null,
      createdAt: typeof row.created_at === "string" ? row.created_at : "",
    }];
  });
}

export async function findGeneratedProjectEvidenceByTemplate(
  userId: string,
  templateRef: string,
): Promise<GeneratedProjectEvidence | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("generated_projects")
    .select(GENERATED_PROJECT_EVIDENCE_COLUMNS)
    .eq("user_id", userId)
    .eq("template_ref", templateRef)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[github-store] existing project read failed:", error.message);
    throw new Error("Existing GitHub project evidence could not be checked.");
  }
  return data ? generatedProjectEvidence(data) : null;
}

function generatedProjectEvidence(data: Record<string, unknown>): GeneratedProjectEvidence {
  return {
    id: String(data.id),
    repoUrl: String(data.repo_url),
    skills: Array.isArray(data.skills) ? data.skills.filter((item): item is string => typeof item === "string") : [],
    readme: typeof data.readme === "string" ? data.readme : "",
    files: Array.isArray(data.pushed_files) ? data.pushed_files.filter((item): item is string => typeof item === "string") : [],
    mock: data.mock === true,
    createdAt: String(data.created_at),
  };
}
