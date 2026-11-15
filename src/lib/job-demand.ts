import "server-only";

import { getJobRecommendations, type JobRecommendation } from "./job-recommendations";
import type { LearningDemand } from "./learning-recommendations";
import { getSupabaseAdmin } from "./supabase/admin";

const TOP_JOBS = 10;
const DEMAND_SAMPLE_POSTINGS = 600;
const DEMAND_LOOKBACK_DAYS = 30;

/**
 * How many of the student's top matched jobs ask for each skill they do not yet show. Pure, so the
 * "Required by 4 of your top 10 jobs" line is reproducible from the ranked list.
 */
export function aggregateSkillDemand(items: ReadonlyArray<Pick<JobRecommendation, "missingRequiredSkills" | "missingPreferredSkills">>): Record<string, LearningDemand> {
  const top = items.slice(0, TOP_JOBS);
  const counts = new Map<string, { skill: string; count: number }>();
  for (const item of top) {
    const perJob = new Map<string, string>();
    for (const skill of [...item.missingRequiredSkills, ...item.missingPreferredSkills]) if (!perJob.has(skill.toLowerCase())) perJob.set(skill.toLowerCase(), skill);
    for (const [key, skill] of perJob) {
      const entry = counts.get(key) ?? { skill, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return Object.fromEntries([...counts.values()].map((entry) => [entry.skill, { count: entry.count, total: top.length }]));
}

/** Demand for the signed-in student, or nothing when they have no resume or the feed is empty. */
export async function getSkillDemandForUser(userId: string): Promise<Record<string, LearningDemand>> {
  try {
    const result = await getJobRecommendations(userId);
    return result.state === "ready" ? aggregateSkillDemand(result.items) : {};
  } catch {
    return {};
  }
}

/** Most frequent skills across recently seen open postings; decides which skills get YouTube searches. */
export function rankSkillsByFrequency(skillLists: ReadonlyArray<ReadonlyArray<string>>, limit: number): string[] {
  const counts = new Map<string, { skill: string; count: number }>();
  for (const list of skillLists) {
    const perPosting = new Map<string, string>();
    for (const skill of list) if (!perPosting.has(skill.toLowerCase())) perPosting.set(skill.toLowerCase(), skill);
    for (const [key, skill] of perPosting) {
      const entry = counts.get(key) ?? { skill, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill)).slice(0, limit).map((entry) => entry.skill);
}

export async function getInDemandSkillsFromFeed(limit = 24): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const since = new Date(Date.now() - DEMAND_LOOKBACK_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("job_postings")
    .select("skills")
    .is("closed_at", null)
    .gte("last_seen_at", since)
    .limit(DEMAND_SAMPLE_POSTINGS);
  if (error) return [];
  return rankSkillsByFrequency((data ?? []).map((row) => (Array.isArray(row.skills) ? row.skills.map(String) : [])), limit);
}
