import "server-only";

import { assertSafeOutboundUrl } from "../network-security";
import { findKnownResumeSkills } from "../resume-skill-taxonomy";
import { learningSkillKey, learningSkillName, uniqueLearningSkills, type LearningResource } from "./types";

/**
 * YouTube Data API v3 quota: 10,000 units a day. search.list costs 100 units
 * and videos.list costs 1, so 80 searches (8,000 units) plus their
 * videos.list calls leave headroom for manual retries.
 */
export const YOUTUBE_DAILY_SEARCH_CAP = 80;
export const YOUTUBE_SEARCH_CACHE_DAYS = 14;
export const YOUTUBE_PUBLISHED_WITHIN_MONTHS = 24;
export const YOUTUBE_SEARCH_DURATIONS = ["medium", "long"] as const;
export const YOUTUBE_MIN_DURATION_MINUTES = 4;
const VIDEOS_PER_SEARCH = 3;
const DAY_MS = 86_400_000;

export type YouTubeSearchDuration = (typeof YOUTUBE_SEARCH_DURATIONS)[number];
export type YouTubeSearchPlanItem = { skill: string; duration: YouTubeSearchDuration; queryKey: string };

export function youtubeApiKey(): string | null {
  return process.env.YOUTUBE_API_KEY?.trim() || null;
}

export function youtubeQueryKey(skill: string, duration: YouTubeSearchDuration): string {
  return `${learningSkillKey(skill)}:${duration}`;
}

/**
 * Choose which searches to run now. Pure, so the quota guard is testable.
 * - Skills are searched in the given order (most in demand first).
 * - A query searched within the cache window is skipped.
 * - Searches already made in the last 24 hours count against the cap, so a
 *   rerun of the cron on the same day cannot exceed it.
 */
export function planYouTubeSearches(input: {
  skills: string[];
  lastSearchedAt: ReadonlyMap<string, string>;
  searchesInLast24Hours: number;
  now?: Date;
  cap?: number;
}): YouTubeSearchPlanItem[] {
  const now = (input.now ?? new Date()).getTime();
  const remaining = Math.max(0, (input.cap ?? YOUTUBE_DAILY_SEARCH_CAP) - Math.max(0, input.searchesInLast24Hours));
  const plan: YouTubeSearchPlanItem[] = [];
  for (const skill of uniqueLearningSkills(input.skills)) {
    for (const duration of YOUTUBE_SEARCH_DURATIONS) {
      if (plan.length >= remaining) return plan;
      const queryKey = youtubeQueryKey(skill, duration);
      const last = Date.parse(input.lastSearchedAt.get(queryKey) ?? "");
      if (Number.isFinite(last) && now - last < YOUTUBE_SEARCH_CACHE_DAYS * DAY_MS) continue;
      plan.push({ skill, duration, queryKey });
    }
  }
  return plan;
}

export function youtubePublishedAfter(now = new Date()): string {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - YOUTUBE_PUBLISHED_WITHIN_MONTHS);
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildYouTubeSearchUrl(item: Pick<YouTubeSearchPlanItem, "skill" | "duration">, apiKey: string, now = new Date()): string {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({
    part: "snippet",
    type: "video",
    q: `${learningSkillName(item.skill)} tutorial`,
    videoDuration: item.duration,
    safeSearch: "strict",
    publishedAfter: youtubePublishedAfter(now),
    relevanceLanguage: "en",
    regionCode: "IN",
    order: "relevance",
    maxResults: "10",
    key: apiKey,
  }).toString();
  return url.toString();
}

export function buildYouTubeVideosUrl(videoIds: string[], apiKey: string): string {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.search = new URLSearchParams({ part: "snippet,contentDetails,statistics", id: videoIds.join(","), key: apiKey }).toString();
  return url.toString();
}

/** ISO 8601 duration (PT1H2M3S, P1DT2H) to whole minutes, or null. */
export function parseIsoDurationMinutes(value: string): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!match || value === "P" || value === "PT") return null;
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return Math.round(days * 1440 + hours * 60 + minutes + seconds / 60);
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(object) : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Video ids from a search.list response, in result order. */
export function youtubeSearchVideoIds(payload: unknown): string[] {
  return list(object(payload).items)
    .map((item) => text(object(item.id).videoId))
    .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id));
}

/**
 * Turn a videos.list response into learning resources for one skill. Pure.
 * Keeps search order (relevance), drops shorts, stale, and age-restricted
 * videos, and returns at most three.
 */
export function normalizeYouTubeVideos(payload: unknown, skill: string, now = new Date()): LearningResource[] {
  const verifiedAt = now.toISOString();
  const oldest = Date.parse(youtubePublishedAfter(now));
  const resources: LearningResource[] = [];
  for (const item of list(object(payload).items)) {
    const id = text(item.id);
    const snippet = object(item.snippet);
    const details = object(item.contentDetails);
    const title = text(snippet.title).trim();
    const published = Date.parse(text(snippet.publishedAt));
    const minutes = parseIsoDurationMinutes(text(details.duration));
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || !title) continue;
    if (!Number.isFinite(published) || published < oldest) continue;
    if (minutes === null || minutes < YOUTUBE_MIN_DURATION_MINUTES) continue;
    if (object(details.contentRating).ytRating === "ytAgeRestricted") continue;
    const views = Number(object(item.statistics).viewCount);
    resources.push({
      provider: "youtube",
      externalId: id,
      title: title.slice(0, 300),
      url: `https://www.youtube.com/watch?v=${id}`,
      kind: "video",
      skills: uniqueLearningSkills([skill, ...findKnownResumeSkills(title)]).slice(0, 6),
      level: null,
      isFree: true,
      hasCertificate: false,
      durationMinutes: minutes,
      publishedAt: new Date(published).toISOString(),
      lastVerifiedAt: verifiedAt,
      metadata: {
        channelTitle: text(snippet.channelTitle).slice(0, 200) || null,
        viewCount: Number.isFinite(views) ? views : null,
      },
    });
    if (resources.length >= VIDEOS_PER_SEARCH) break;
  }
  return resources;
}

async function getJson(raw: string, fetchImpl: typeof fetch): Promise<unknown> {
  const url = await assertSafeOutboundUrl(raw);
  const response = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  // Never echo the URL: it carries the API key.
  if (!response.ok) throw new Error(`YouTube Data API returned ${response.status}.`);
  return response.json();
}

/** One search.list (100 units) plus one videos.list (1 unit). */
export async function searchYouTubeForSkill(item: YouTubeSearchPlanItem, apiKey: string, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<LearningResource[]> {
  const ids = youtubeSearchVideoIds(await getJson(buildYouTubeSearchUrl(item, apiKey, now), fetchImpl));
  if (!ids.length) return [];
  return normalizeYouTubeVideos(await getJson(buildYouTubeVideosUrl(ids, apiKey), fetchImpl), item.skill, now);
}
