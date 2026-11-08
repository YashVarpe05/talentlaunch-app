import "server-only";

import { listCareerRoleProfiles } from "../career-roles";
import { fetchMicrosoftLearnCatalog } from "./microsoft-learn";
import { readLearningSearchLog, recordLearningSearch, upsertLearningResources } from "./repository";
import { SEED_LEARNING_RESOURCES } from "./seed";
import { uniqueLearningSkills } from "./types";
import { planYouTubeSearches, searchYouTubeForSkill, youtubeApiKey } from "./youtube";

const PRIORITY_WEIGHT = { core: 3, supporting: 2, emerging: 1 } as const;
const YOUTUBE_CONCURRENCY = 4;
/** Stop starting searches after this, so the cron finishes inside maxDuration. */
const YOUTUBE_TIME_BUDGET_MS = 40_000;

type SourceResult = { status: "ok" | "skipped" | "failed"; resources: number; detail?: string };
export type LearningCatalogSyncResult = {
  seed: SourceResult;
  microsoftLearn: SourceResult;
  youtube: SourceResult & { searches: number; planned: number };
};

/**
 * Skills worth spending YouTube quota on, most in demand first. Skills the
 * caller supplies (job-feed demand, current users' gaps) lead, then the role
 * baselines weighted by how many roles need each skill and how centrally.
 */
export function inDemandLearningSkills(priority: readonly string[] = []): string[] {
  const weight = new Map<string, number>();
  for (const profile of listCareerRoleProfiles()) {
    for (const skill of profile.skills) weight.set(skill.name, (weight.get(skill.name) ?? 0) + PRIORITY_WEIGHT[skill.priority]);
  }
  const baseline = [...weight].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).map(([name]) => name);
  return uniqueLearningSkills([...priority, ...baseline]);
}

function failure(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : "Unknown error.";
}

async function syncYouTube(skills: string[], now: Date, fetchImpl: typeof fetch): Promise<LearningCatalogSyncResult["youtube"]> {
  const apiKey = youtubeApiKey();
  if (!apiKey) return { status: "skipped", resources: 0, searches: 0, planned: 0, detail: "YOUTUBE_API_KEY is not set." };
  const log = await readLearningSearchLog("youtube", now);
  const plan = planYouTubeSearches({ skills, lastSearchedAt: log.lastSearchedAt, searchesInLast24Hours: log.searchesInLast24Hours, now });
  const startedAt = Date.now();
  let next = 0;
  let searches = 0;
  let resources = 0;
  let stopped: string | null = null;
  async function worker() {
    while (!stopped && next < plan.length && Date.now() - startedAt < YOUTUBE_TIME_BUDGET_MS) {
      const item = plan[next++];
      try {
        searches += 1;
        const found = await searchYouTubeForSkill(item, apiKey!, fetchImpl, now);
        if (found.length) resources += await upsertLearningResources(found);
        await recordLearningSearch("youtube", item.queryKey, found.length, now);
      } catch (error) {
        // A failed search may still have spent quota (quotaExceeded is a 403), so stop rather than retry.
        stopped = failure(error);
      }
    }
  }
  await Promise.all(Array.from({ length: YOUTUBE_CONCURRENCY }, worker));
  return { status: stopped ? "failed" : "ok", resources, searches, planned: plan.length, ...(stopped ? { detail: stopped } : {}) };
}

/**
 * Refresh the learning catalog: curated seed, Microsoft Learn, then YouTube
 * for in-demand skills. Each source fails independently.
 */
export async function runLearningCatalogSync(options: { now?: Date; inDemandSkills?: string[]; fetchImpl?: typeof fetch } = {}): Promise<LearningCatalogSyncResult> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const result: LearningCatalogSyncResult = {
    seed: { status: "skipped", resources: 0 },
    microsoftLearn: { status: "skipped", resources: 0 },
    youtube: { status: "skipped", resources: 0, searches: 0, planned: 0 },
  };
  try { result.seed = { status: "ok", resources: await upsertLearningResources(SEED_LEARNING_RESOURCES) }; }
  catch (error) { result.seed = { status: "failed", resources: 0, detail: failure(error) }; }
  try { result.microsoftLearn = { status: "ok", resources: await upsertLearningResources(await fetchMicrosoftLearnCatalog(fetchImpl, now)) }; }
  catch (error) { result.microsoftLearn = { status: "failed", resources: 0, detail: failure(error) }; }
  try { result.youtube = await syncYouTube(inDemandLearningSkills(options.inDemandSkills), now, fetchImpl); }
  catch (error) { result.youtube = { status: "failed", resources: 0, searches: 0, planned: 0, detail: failure(error) }; }
  return result;
}
