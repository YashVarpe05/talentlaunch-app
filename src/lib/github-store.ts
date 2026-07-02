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
  return !error;
}

export async function getIntegration(userId: string): Promise<GithubIntegration | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data } = await supabase
    .from("github_integrations")
    .select("github_username, access_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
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
  await supabase.from("github_integrations").delete().eq("user_id", userId);
}

export async function updateAudit(userId: string, score: number, repoCount: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase
    .from("github_integrations")
    .update({ profile_score: score, repo_count: repoCount })
    .eq("user_id", userId);
}

export async function recordProject(row: {
  userId: string;
  repoName: string;
  repoUrl: string;
  category: string;
  skills: string[];
  readme: string;
  files: string[];
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase.from("generated_projects").insert({
    user_id: row.userId,
    repo_name: row.repoName,
    repo_url: row.repoUrl,
    category: row.category,
    skills: row.skills,
    readme: row.readme,
    pushed_files: row.files,
  });
}
