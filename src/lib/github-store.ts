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
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("generated_projects").insert({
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
  });
  if (error) console.error("[github-store] project tracking failed:", error.message);
}
