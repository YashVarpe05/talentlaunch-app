import "server-only";

import { getSupabaseAdmin } from "../supabase/admin";
import { learningSkillName, type LearningResource, type LearningResourceKind, type LearningResourceLevel } from "./types";

type ResourceRow = {
  provider: string;
  external_id: string;
  title: string;
  url: string;
  kind: LearningResourceKind;
  skills: string[] | null;
  level: LearningResourceLevel | null;
  is_free: boolean;
  has_certificate: boolean;
  duration_minutes: number | null;
  published_at: string | null;
  last_verified_at: string | null;
  metadata: LearningResource["metadata"] | null;
};

const COLUMNS = "provider, external_id, title, url, kind, skills, level, is_free, has_certificate, duration_minutes, published_at, last_verified_at, metadata";
const UPSERT_CHUNK = 200;

export class LearningCatalogUnavailableError extends Error {
  constructor(message = "The learning catalog database is not configured.") {
    super(message);
    this.name = "LearningCatalogUnavailableError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new LearningCatalogUnavailableError();
  return supabase;
}

function toRow(resource: LearningResource) {
  return {
    provider: resource.provider,
    external_id: resource.externalId,
    title: resource.title,
    url: resource.url,
    kind: resource.kind,
    skills: resource.skills,
    level: resource.level,
    is_free: resource.isFree,
    has_certificate: resource.hasCertificate,
    duration_minutes: resource.durationMinutes,
    published_at: resource.publishedAt,
    last_verified_at: resource.lastVerifiedAt,
    active: true,
    metadata: resource.metadata,
  };
}

function fromRow(row: ResourceRow): LearningResource {
  return {
    provider: row.provider,
    externalId: row.external_id,
    title: row.title,
    url: row.url,
    kind: row.kind,
    skills: row.skills ?? [],
    level: row.level,
    isFree: row.is_free,
    hasCertificate: row.has_certificate,
    durationMinutes: row.duration_minutes,
    publishedAt: row.published_at,
    lastVerifiedAt: row.last_verified_at,
    metadata: row.metadata ?? {},
  };
}

export async function upsertLearningResources(resources: readonly LearningResource[]): Promise<number> {
  const supabase = client();
  for (let start = 0; start < resources.length; start += UPSERT_CHUNK) {
    const { error } = await supabase
      .from("learning_resources")
      .upsert(resources.slice(start, start + UPSERT_CHUNK).map(toRow), { onConflict: "provider,external_id" });
    if (error) throw new Error(`Learning resources could not be saved: ${error.message}`);
  }
  return resources.length;
}

/** Active resources tagged with any of the skills (GIN overlap). */
export async function listLearningResourcesForSkills(skills: readonly string[], limit = 1500): Promise<LearningResource[]> {
  const names = [...new Set(skills.map(learningSkillName).filter(Boolean))];
  if (!names.length) return [];
  const { data, error } = await client()
    .from("learning_resources")
    .select(COLUMNS)
    .eq("active", true)
    .overlaps("skills", names)
    .limit(limit);
  if (error) throw new Error(`Learning resources could not be read: ${error.message}`);
  return (data as ResourceRow[] | null ?? []).map(fromRow);
}

export async function readLearningSearchLog(provider: string, now = new Date()): Promise<{ lastSearchedAt: Map<string, string>; searchesInLast24Hours: number }> {
  const { data, error } = await client()
    .from("learning_catalog_searches")
    .select("query_key, searched_at")
    .eq("provider", provider)
    .limit(5000);
  if (error) throw new Error(`Learning search log could not be read: ${error.message}`);
  const dayAgo = now.getTime() - 86_400_000;
  const lastSearchedAt = new Map<string, string>();
  let searchesInLast24Hours = 0;
  for (const row of (data ?? []) as Array<{ query_key: string; searched_at: string }>) {
    lastSearchedAt.set(row.query_key, row.searched_at);
    if (Date.parse(row.searched_at) > dayAgo) searchesInLast24Hours += 1;
  }
  return { lastSearchedAt, searchesInLast24Hours };
}

export async function recordLearningSearch(provider: string, queryKey: string, resultCount: number, now = new Date()): Promise<void> {
  const { error } = await client()
    .from("learning_catalog_searches")
    .upsert({ provider, query_key: queryKey, searched_at: now.toISOString(), result_count: resultCount }, { onConflict: "provider,query_key" });
  if (error) throw new Error(`Learning search could not be recorded: ${error.message}`);
}
