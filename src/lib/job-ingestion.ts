import "server-only";

import { createHash } from "node:crypto";

import { buildJobProfile } from "./job-profile";
import { adzunaConfigured, fetchJobSourcePostings, JobSourceFetchError } from "./job-sources/fetch";
import { isJobSourceKind, type JobSource, type NormalizedJobPosting } from "./job-sources/types";
import { getSupabaseAdmin } from "./supabase/admin";

const UPSERT_CHUNK = 200;
const SOURCE_CONCURRENCY = 4;
const CLOSED_RETENTION_DAYS = 90;
const EMPTY_BOARD_GUARD = 20;

export type JobPostingSeniority = "intern" | "entry" | "mid" | "senior" | "lead" | "manager";

export type JobIngestionSummary = {
  runId: string | null;
  sourcesAttempted: number;
  sourcesSucceeded: number;
  postingsUpserted: number;
  postingsClosed: number;
  postingsPurged: number;
  skippedForBudget: number;
  failures: Array<{ sourceId: string; company: string; error: string }>;
};

type SourceResult =
  | { ok: true; upserted: number; closed: number }
  | { ok: false; error: string };

export class JobFeedUnavailableError extends Error {
  constructor(message = "The job feed database is not configured.") {
    super(message);
    this.name = "JobFeedUnavailableError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new JobFeedUnavailableError();
  return supabase;
}

export function jobSourceFromRow(row: Record<string, unknown>): JobSource | null {
  if (!isJobSourceKind(row.kind)) return null;
  const status = String(row.last_status);
  return {
    id: String(row.id),
    kind: row.kind,
    boardToken: String(row.board_token),
    companyName: String(row.company_name),
    country: String(row.country ?? "IN"),
    enabled: row.enabled === true,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    lastStatus: status === "ok" || status === "empty" || status === "failed" ? status : "pending",
    lastError: row.last_error ? String(row.last_error) : null,
    lastJobCount: Number(row.last_job_count) || 0,
    consecutiveFailures: Number(row.consecutive_failures) || 0,
    addedBy: String(row.added_by ?? "seed"),
  };
}

// Seniority comes from the title only. Whole descriptions mention "lead" and "senior" in ordinary
// sentences ("you will lead...", "partner with senior engineers"), which would misclassify roles.
export function titleSeniority(title: string): JobPostingSeniority | null {
  if (/\b(intern|internship|trainee|apprentice)\b/i.test(title)) return "intern";
  if (/\b(manager|head of|director|vp|vice president|chief)\b/i.test(title)) return "manager";
  if (/\b(principal|staff|lead|architect|distinguished)\b/i.test(title)) return "lead";
  if (/\b(senior|sr\.?|expert|engineer iii|engineer 3)\b/i.test(title)) return "senior";
  if (/\b(junior|jr\.?|entry[\s-]level|graduate|fresher|new grad|associate)\b/i.test(title)) return "entry";
  return null;
}

// A board that suddenly returns nothing is more often a misconfigured or failing board than an
// employer closing every role at once, so a large drop to zero never closes existing postings.
export function shouldCloseMissingPostings(previousCount: number, fetchedCount: number): boolean {
  return fetchedCount > 0 || previousCount <= EMPTY_BOARD_GUARD;
}

export function orderSourcesForSync(sources: JobSource[]): JobSource[] {
  return [...sources].sort((left, right) => {
    const leftTime = left.lastSyncedAt ? Date.parse(left.lastSyncedAt) : 0;
    const rightTime = right.lastSyncedAt ? Date.parse(right.lastSyncedAt) : 0;
    return leftTime - rightTime || left.companyName.localeCompare(right.companyName);
  });
}

export function postingRow(source: JobSource, posting: NormalizedJobPosting, seenAt: string) {
  const profile = buildJobProfile({
    jobDescription: posting.description,
    source: { kind: "url", label: `${source.companyName} careers`, url: posting.applyUrl },
    hints: { company: posting.company, roleTitle: posting.title, location: posting.location, employmentType: posting.employmentType },
    generatedAt: seenAt,
  });
  const contentHash = createHash("sha256").update(JSON.stringify({
    title: posting.title,
    company: posting.company,
    location: posting.location,
    employmentType: posting.employmentType,
    description: posting.description,
    applyUrl: posting.applyUrl,
  })).digest("hex");
  const years = profile.requiredExperienceYears;
  return {
    source_id: source.id,
    external_id: posting.externalId,
    title: posting.title,
    company: posting.company,
    location: posting.location,
    country: posting.country,
    is_remote: posting.isRemote,
    employment_type: posting.employmentType,
    department: posting.department,
    apply_url: posting.applyUrl,
    description: posting.description,
    skills: profile.skills.map((skill) => skill.name).slice(0, 80),
    seniority: titleSeniority(posting.title),
    required_experience_years: typeof years === "number" && Number.isFinite(years) ? Math.max(0, Math.min(40, Math.round(years))) : null,
    posted_at: posting.postedAt,
    last_seen_at: seenAt,
    closed_at: null,
    content_hash: contentHash,
    updated_at: seenAt,
  };
}

export async function listJobSources(): Promise<JobSource[]> {
  const { data, error } = await client()
    .from("job_sources")
    .select("id, kind, board_token, company_name, country, enabled, last_synced_at, last_status, last_error, last_job_count, consecutive_failures, added_by")
    .order("company_name", { ascending: true });
  if (error) throw new JobFeedUnavailableError("Job sources could not be loaded. Apply the job feed migration.");
  return (data ?? []).map((row) => jobSourceFromRow(row as Record<string, unknown>)).filter((source): source is JobSource => source !== null);
}

export type JobIngestionRun = {
  id: string;
  trigger: "cron" | "admin";
  status: "running" | "completed" | "failed";
  sourcesAttempted: number;
  sourcesSucceeded: number;
  postingsUpserted: number;
  postingsClosed: number;
  startedAt: string;
  finishedAt: string | null;
};

export async function listJobIngestionRuns(limit = 10): Promise<JobIngestionRun[]> {
  const { data, error } = await client()
    .from("job_ingestion_runs")
    .select("id, trigger, status, sources_attempted, sources_succeeded, postings_upserted, postings_closed, started_at, finished_at")
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw new JobFeedUnavailableError("Job feed runs could not be loaded. Apply the job feed migration.");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    trigger: row.trigger === "admin" ? "admin" : "cron",
    status: row.status === "completed" || row.status === "failed" ? row.status : "running",
    sourcesAttempted: Number(row.sources_attempted) || 0,
    sourcesSucceeded: Number(row.sources_succeeded) || 0,
    postingsUpserted: Number(row.postings_upserted) || 0,
    postingsClosed: Number(row.postings_closed) || 0,
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
  }));
}

export async function countOpenJobPostings(): Promise<number> {
  const { count, error } = await client().from("job_postings").select("id", { count: "exact", head: true }).is("closed_at", null);
  if (error) throw new JobFeedUnavailableError("Job postings could not be counted.");
  return count ?? 0;
}

// New boards are accepted only after a live fetch proves they publish roles open to India. A board
// token is never stored on trust, whether an admin typed it or a scout proposed it.
export async function addVerifiedJobSource(input: { kind: JobSource["kind"]; boardToken: string; companyName: string; addedBy: string }): Promise<{ indiaRoles: number }> {
  const probe: JobSource = {
    id: "probe", kind: input.kind, boardToken: input.boardToken, companyName: input.companyName, country: "IN", enabled: true,
    lastSyncedAt: null, lastStatus: "pending", lastError: null, lastJobCount: 0, consecutiveFailures: 0, addedBy: input.addedBy,
  };
  const postings = await fetchJobSourcePostings(probe);
  if (!postings.length) throw new Error("That board has no open roles in India or remote roles open to India right now.");
  const { error } = await client().from("job_sources").insert({
    kind: input.kind, board_token: input.boardToken, company_name: input.companyName, added_by: input.addedBy,
  });
  if (error) throw new Error(error.code === "23505" ? "That board is already in the job feed." : "The job source could not be saved.");
  return { indiaRoles: postings.length };
}

export async function setJobSourceEnabled(sourceId: string, enabled: boolean): Promise<void> {
  const { error } = await client().from("job_sources").update({ enabled, updated_at: new Date().toISOString() }).eq("id", sourceId);
  if (error) throw new Error("The job source could not be updated.");
}

export async function syncJobSources(input: { trigger: "cron" | "admin"; budgetMs?: number; sourceIds?: string[] }): Promise<JobIngestionSummary> {
  const supabase = client();
  const deadline = Date.now() + (input.budgetMs ?? 240_000);
  const sources = orderSourcesForSync((await listJobSources()).filter((source) =>
    source.enabled
    && (!input.sourceIds || input.sourceIds.includes(source.id))
    && (source.kind !== "adzuna" || adzunaConfigured())));

  const { data: run } = await supabase.from("job_ingestion_runs").insert({ trigger: input.trigger }).select("id").single();
  const runId = run?.id ? String(run.id) : null;
  const summary: JobIngestionSummary = {
    runId, sourcesAttempted: 0, sourcesSucceeded: 0, postingsUpserted: 0, postingsClosed: 0, postingsPurged: 0, skippedForBudget: 0, failures: [],
  };

  const queue = [...sources];
  async function worker() {
    for (let source = queue.shift(); source; source = queue.shift()) {
      if (Date.now() > deadline) {
        summary.skippedForBudget += 1;
        continue;
      }
      summary.sourcesAttempted += 1;
      const result = await syncSource(source);
      if (result.ok) {
        summary.sourcesSucceeded += 1;
        summary.postingsUpserted += result.upserted;
        summary.postingsClosed += result.closed;
      } else {
        summary.failures.push({ sourceId: source.id, company: source.companyName, error: result.error });
      }
    }
  }
  await Promise.all(Array.from({ length: SOURCE_CONCURRENCY }, worker));
  summary.postingsPurged = await purgeClosedPostings().catch(() => 0);

  if (runId) {
    await supabase.from("job_ingestion_runs").update({
      status: summary.sourcesAttempted > 0 && summary.sourcesSucceeded === 0 ? "failed" : "completed",
      sources_attempted: summary.sourcesAttempted,
      sources_succeeded: summary.sourcesSucceeded,
      postings_upserted: summary.postingsUpserted,
      postings_closed: summary.postingsClosed,
      postings_purged: summary.postingsPurged,
      error: summary.failures.length ? `${summary.failures.length} source(s) failed.` : null,
      finished_at: new Date().toISOString(),
    }).eq("id", runId);
  }
  return summary;
}

async function syncSource(source: JobSource): Promise<SourceResult> {
  const supabase = client();
  const seenAt = new Date().toISOString();
  try {
    const postings = await fetchJobSourcePostings(source);
    const unique = new Map(postings.map((posting) => [posting.externalId, posting]));
    const rows = [...unique.values()].map((posting) => postingRow(source, posting, seenAt));
    for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
      const { error } = await supabase
        .from("job_postings")
        .upsert(rows.slice(index, index + UPSERT_CHUNK), { onConflict: "source_id,external_id" });
      if (error) throw new Error(`Postings could not be saved: ${error.message}`);
    }

    let closed = 0;
    const closeMissing = shouldCloseMissingPostings(source.lastJobCount, rows.length);
    if (closeMissing) {
      const { count, error } = await supabase
        .from("job_postings")
        .update({ closed_at: seenAt, updated_at: seenAt }, { count: "exact" })
        .eq("source_id", source.id)
        .is("closed_at", null)
        .lt("last_seen_at", seenAt);
      if (error) throw new Error(`Removed postings could not be closed: ${error.message}`);
      closed = count ?? 0;
    }

    await supabase.from("job_sources").update({
      last_synced_at: seenAt,
      last_status: rows.length === 0 ? "empty" : "ok",
      last_error: closeMissing ? null : "The board returned no open roles; existing postings were kept open.",
      last_job_count: closeMissing ? rows.length : source.lastJobCount,
      consecutive_failures: 0,
      updated_at: seenAt,
    }).eq("id", source.id);
    return { ok: true, upserted: rows.length, closed };
  } catch (error) {
    const message = (error instanceof JobSourceFetchError || error instanceof Error ? error.message : "The job source failed.").slice(0, 500);
    await supabase.from("job_sources").update({
      last_synced_at: seenAt,
      last_status: "failed",
      last_error: message,
      consecutive_failures: source.consecutiveFailures + 1,
      updated_at: seenAt,
    }).eq("id", source.id);
    return { ok: false, error: message };
  }
}

async function purgeClosedPostings(): Promise<number> {
  const cutoff = new Date(Date.now() - CLOSED_RETENTION_DAYS * 86_400_000).toISOString();
  const { count, error } = await client()
    .from("job_postings")
    .delete({ count: "exact" })
    .lt("closed_at", cutoff);
  if (error) throw error;
  return count ?? 0;
}
