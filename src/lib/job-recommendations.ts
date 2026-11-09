import "server-only";

import { matchResumeDeterministic } from "./ai";
import { createApplication, getApplication, type Application } from "./applications";
import type { JobPostingSeniority } from "./job-ingestion";
import { JobFeedUnavailableError } from "./job-ingestion";
import type { JobSourceKind } from "./job-sources/types";
import { safePostgrestSearchTerm } from "./postgrest-search";
import type { CanonicalResumeDocument } from "./resume-foundation";
import { resumeDocumentToText } from "./resume-foundation";
import { buildJobMatchIntelligence } from "./resume-job-intelligence";
import { getBaseResumeResource, getResumeVersion } from "./resume-repository";
import { findKnownResumeSkills } from "./resume-skill-taxonomy";
import { builderJobFitLabel, describeBuilderJobFit } from "./role-discovery-contract";
import { getSupabaseAdmin } from "./supabase/admin";

export const JOB_RECOMMENDATION_ENGINE_VERSION = "jobs-1.0";

const CANDIDATE_LIMIT = 150;
const TOP_UP_LIMIT = 60;
const RESULT_LIMIT = 30;
const MAX_POSTING_AGE_DAYS = 45;
const PREVIEW_CHARS = 420;
const SKILL_LIST_LIMIT = 8;

const POSTING_SELECT = "id, title, company, location, country, is_remote, employment_type, department, apply_url, description, skills, seniority, required_experience_years, posted_at, first_seen_at, job_sources!inner(kind)";

export type JobFeedPosting = {
  id: string;
  title: string;
  company: string;
  location: string | null;
  isRemote: boolean;
  employmentType: string | null;
  department: string | null;
  applyUrl: string;
  postedAt: string | null;
  seniority: JobPostingSeniority | null;
  requiredExperienceYears: number | null;
  skills: string[];
  sourceKind: JobSourceKind;
  descriptionPreview: string;
};

export type JobFeedPostingDetail = JobFeedPosting & { description: string };

export type JobFit = {
  fitScore: number;
  rankScore: number;
  fitLabel: "Strong fit" | "Possible fit" | "Stretch target";
  whyFit: string;
  matchedSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  reasons: string[];
};

export type JobRecommendation = JobFeedPosting & JobFit;

export type JobRecommendationsResult = {
  state: "ready" | "no_resume" | "empty_feed";
  items: JobRecommendation[];
  resumeVersionId: string | null;
  feedDay: string;
  engineVersion: string;
  generatedAt: string;
};

type RankInput = JobFeedPostingDetail;
type StoredFit = JobFit & { postingId: string };

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new JobFeedUnavailableError();
  return supabase;
}

function feedDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function postingFromRow(row: Record<string, unknown>): JobFeedPostingDetail {
  const source = Array.isArray(row.job_sources) ? row.job_sources[0] : row.job_sources;
  const description = String(row.description ?? "");
  return {
    id: String(row.id),
    title: String(row.title),
    company: String(row.company),
    location: row.location ? String(row.location) : null,
    isRemote: row.is_remote === true,
    employmentType: row.employment_type ? String(row.employment_type) : null,
    department: row.department ? String(row.department) : null,
    applyUrl: String(row.apply_url),
    postedAt: row.posted_at ? String(row.posted_at) : row.first_seen_at ? String(row.first_seen_at) : null,
    seniority: (row.seniority as JobPostingSeniority | null) ?? null,
    requiredExperienceYears: typeof row.required_experience_years === "number" ? row.required_experience_years : null,
    skills: Array.isArray(row.skills) ? row.skills.map(String) : [],
    sourceKind: String((source as Record<string, unknown> | undefined)?.kind ?? "greenhouse") as JobSourceKind,
    descriptionPreview: description.length > PREVIEW_CHARS ? `${description.slice(0, PREVIEW_CHARS).trimEnd()}...` : description,
    description,
  };
}

function summary(posting: JobFeedPostingDetail): JobFeedPosting {
  const copy: Partial<JobFeedPostingDetail> = { ...posting };
  delete copy.description;
  return copy as JobFeedPosting;
}

function roleTokens(targetRole: string | null): string[] {
  return (targetRole ?? "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((token) => token.length > 2 && !["and", "the", "for"].includes(token));
}

// Ranking is deterministic and explainable. The fit score is the existing Job Match methodology;
// the rank adds recency, the member's stated target role, and an early-career adjustment because
// TalentLaunch serves students: a strong skills match on a staff-level role is still a poor bet.
export function rankJobPostings(
  document: CanonicalResumeDocument,
  postings: RankInput[],
  options: { targetRole?: string | null; now?: Date; limit?: number } = {},
): JobRecommendation[] {
  const now = options.now ?? new Date();
  const resumeText = resumeDocumentToText(document);
  const targetTokens = roleTokens(options.targetRole ?? null);
  return postings.map((posting) => {
    const match = matchResumeDeterministic({ resumeText, jdText: posting.description });
    const fit = buildJobMatchIntelligence({ document, jobDescription: posting.description, targetRole: posting.title, match });
    const reasons: string[] = [];
    let rank = fit.score;

    const ageDays = posting.postedAt ? (now.getTime() - Date.parse(posting.postedAt)) / 86_400_000 : null;
    if (ageDays !== null && ageDays <= 7) { rank += 6; reasons.push("Posted in the last week"); }
    else if (ageDays !== null && ageDays <= 14) rank += 4;
    else if (ageDays !== null && ageDays <= 30) rank += 2;

    const title = posting.title.toLowerCase();
    if (targetTokens.length && targetTokens.every((token) => title.includes(token))) {
      rank += 8;
      reasons.push("Matches your target role");
    }

    const earlyCareer = (fit.resumeTimelineYears ?? 0) < 3;
    if (earlyCareer) {
      if (posting.seniority === "intern" || posting.seniority === "entry") { rank += 6; reasons.push("Open to early-career candidates"); }
      if (posting.seniority === "senior") rank -= 8;
      if (posting.seniority === "lead" || posting.seniority === "manager") rank -= 14;
      if ((posting.requiredExperienceYears ?? 0) >= 5) { rank -= 10; reasons.push(`Asks for ${posting.requiredExperienceYears}+ years of experience`); }
      else if ((posting.requiredExperienceYears ?? 0) >= 3) rank -= 4;
    }
    if (posting.isRemote) reasons.push("Remote-friendly");

    return {
      ...summary(posting),
      fitScore: fit.score,
      rankScore: Math.round(rank),
      fitLabel: builderJobFitLabel(fit.score),
      whyFit: describeBuilderJobFit(fit),
      matchedSkills: fit.matchedSkills.slice(0, SKILL_LIST_LIMIT),
      missingRequiredSkills: fit.missingRequiredSkills.slice(0, SKILL_LIST_LIMIT),
      missingPreferredSkills: fit.missingPreferredSkills.slice(0, SKILL_LIST_LIMIT),
      reasons: reasons.slice(0, 4),
    };
  })
    .sort((left, right) => right.rankScore - left.rankScore || right.fitScore - left.fitScore || left.title.localeCompare(right.title))
    .slice(0, options.limit ?? RESULT_LIMIT);
}

export async function getJobRecommendations(userId: string, options: { force?: boolean; now?: Date } = {}): Promise<JobRecommendationsResult> {
  const now = options.now ?? new Date();
  const day = feedDay(now);
  const base = await getBaseResumeResource(userId);
  const version = base?.currentVersionId ? await getResumeVersion(userId, base.currentVersionId) : null;
  const empty = (state: JobRecommendationsResult["state"]): JobRecommendationsResult => ({
    state, items: [], resumeVersionId: version?.id ?? null, feedDay: day, engineVersion: JOB_RECOMMENDATION_ENGINE_VERSION, generatedAt: now.toISOString(),
  });
  if (!version) return empty("no_resume");

  const supabase = client();
  const dismissed = await dismissedPostingIds(userId);
  if (!options.force) {
    const { data: snapshot } = await supabase
      .from("job_recommendation_snapshots")
      .select("resume_version_id, feed_day, engine_version, items, created_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (snapshot && snapshot.resume_version_id === version.id && snapshot.feed_day === day && snapshot.engine_version === JOB_RECOMMENDATION_ENGINE_VERSION) {
      const stored = (Array.isArray(snapshot.items) ? snapshot.items : []) as StoredFit[];
      const postings = await openPostingsById(stored.map((item) => item.postingId).filter((id) => !dismissed.has(id)));
      const items = stored.flatMap((fit) => {
        const posting = postings.get(fit.postingId);
        if (!posting) return [];
        const rest: Partial<StoredFit> = { ...fit };
        delete rest.postingId;
        return [{ ...summary(posting), ...(rest as JobFit) }];
      });
      return { state: items.length ? "ready" : "empty_feed", items, resumeVersionId: version.id, feedDay: day, engineVersion: JOB_RECOMMENDATION_ENGINE_VERSION, generatedAt: String(snapshot.created_at) };
    }
  }

  const candidates = await recommendationCandidates(version.documentText, dismissed, now);
  if (!candidates.length) return empty("empty_feed");
  const items = rankJobPostings(version.document, candidates, { targetRole: version.document.basics.headline ?? null, now });
  const stored: StoredFit[] = items.map((item) => ({
    postingId: item.id, fitScore: item.fitScore, rankScore: item.rankScore, fitLabel: item.fitLabel, whyFit: item.whyFit,
    matchedSkills: item.matchedSkills, missingRequiredSkills: item.missingRequiredSkills, missingPreferredSkills: item.missingPreferredSkills, reasons: item.reasons,
  }));
  await supabase.from("job_recommendation_snapshots").upsert({
    user_id: userId, resume_version_id: version.id, feed_day: day, engine_version: JOB_RECOMMENDATION_ENGINE_VERSION, items: stored, created_at: now.toISOString(),
  }, { onConflict: "user_id" });
  return { state: "ready", items, resumeVersionId: version.id, feedDay: day, engineVersion: JOB_RECOMMENDATION_ENGINE_VERSION, generatedAt: now.toISOString() };
}

// Skill overlap with the Resume narrows the feed before the comparatively expensive match runs.
// Sparse resumes still get recent roles so the page never looks broken for a first-year student.
async function recommendationCandidates(resumeText: string, dismissed: Set<string>, now: Date): Promise<RankInput[]> {
  const supabase = client();
  const since = new Date(now.getTime() - MAX_POSTING_AGE_DAYS * 86_400_000).toISOString();
  const resumeSkills = findKnownResumeSkills(resumeText).slice(0, 60);
  const found = new Map<string, RankInput>();
  if (resumeSkills.length) {
    const { data, error } = await supabase.from("job_postings").select(POSTING_SELECT)
      .is("closed_at", null).gte("last_seen_at", since).overlaps("skills", resumeSkills)
      .order("posted_at", { ascending: false, nullsFirst: false }).limit(CANDIDATE_LIMIT);
    if (error) throw new JobFeedUnavailableError("The job feed could not be loaded. Apply the job feed migration.");
    for (const row of data ?? []) found.set(String(row.id), postingFromRow(row as Record<string, unknown>));
  }
  if (found.size < RESULT_LIMIT) {
    const { data } = await supabase.from("job_postings").select(POSTING_SELECT)
      .is("closed_at", null).gte("last_seen_at", since)
      .order("posted_at", { ascending: false, nullsFirst: false }).limit(TOP_UP_LIMIT);
    for (const row of data ?? []) if (!found.has(String(row.id))) found.set(String(row.id), postingFromRow(row as Record<string, unknown>));
  }
  return [...found.values()].filter((posting) => !dismissed.has(posting.id));
}

async function openPostingsById(ids: string[]): Promise<Map<string, JobFeedPostingDetail>> {
  if (!ids.length) return new Map();
  const { data, error } = await client().from("job_postings").select(POSTING_SELECT).in("id", ids.slice(0, 50)).is("closed_at", null);
  if (error) throw new JobFeedUnavailableError("The job feed could not be loaded.");
  return new Map((data ?? []).map((row) => [String(row.id), postingFromRow(row as Record<string, unknown>)]));
}

async function dismissedPostingIds(userId: string): Promise<Set<string>> {
  const { data } = await client().from("job_posting_interactions").select("posting_id").eq("user_id", userId).eq("action", "dismissed").limit(500);
  return new Set((data ?? []).map((row) => String(row.posting_id)));
}

export type JobFeedQuery = {
  search?: string | null;
  location?: string | null;
  remoteOnly?: boolean;
  earlyCareerOnly?: boolean;
  postedWithinDays?: number | null;
  limit: number;
  offset: number;
};

export async function listJobPostings(query: JobFeedQuery): Promise<{ items: JobFeedPosting[]; hasMore: boolean }> {
  let request = client().from("job_postings").select(POSTING_SELECT).is("closed_at", null);
  const search = safePostgrestSearchTerm(query.search, 100);
  if (search) request = request.textSearch("search_vector", search, { type: "websearch", config: "simple" });
  const location = safePostgrestSearchTerm(query.location, 60);
  if (location) request = request.ilike("location", `%${location}%`);
  if (query.remoteOnly) request = request.eq("is_remote", true);
  if (query.earlyCareerOnly) request = request.in("seniority", ["intern", "entry"]);
  if (query.postedWithinDays) request = request.gte("posted_at", new Date(Date.now() - query.postedWithinDays * 86_400_000).toISOString());
  const { data, error } = await request
    .order("posted_at", { ascending: false, nullsFirst: false })
    .range(query.offset, query.offset + query.limit);
  if (error) throw new JobFeedUnavailableError("The job feed could not be loaded. Apply the job feed migration.");
  const rows = (data ?? []).map((row) => summary(postingFromRow(row as Record<string, unknown>)));
  return { items: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
}

export async function getJobPosting(id: string): Promise<JobFeedPostingDetail | null> {
  const { data, error } = await client().from("job_postings").select(POSTING_SELECT).eq("id", id).maybeSingle();
  if (error) throw new JobFeedUnavailableError("The job posting could not be loaded.");
  return data ? postingFromRow(data as Record<string, unknown>) : null;
}

export async function recordJobInteraction(userId: string, postingId: string, action: "dismissed" | "apply_clicked"): Promise<void> {
  const { error } = await client().from("job_posting_interactions").upsert(
    { user_id: userId, posting_id: postingId, action },
    { onConflict: "user_id,posting_id,action", ignoreDuplicates: true },
  );
  if (error) throw new JobFeedUnavailableError("The job action could not be saved.");
}

export class JobSaveInProgressError extends Error {
  constructor() {
    super("This job is already being saved to your tracker.");
    this.name = "JobSaveInProgressError";
  }
}

// Saving claims the (user, posting, "saved") row first so a double click cannot create two
// tracker entries. The application keeps the employer link as its source; the member confirms the
// Job Profile later through the normal Applications review.
export async function saveJobPostingToTracker(userId: string, posting: JobFeedPostingDetail): Promise<{ application: Application; created: boolean }> {
  const supabase = client();
  const { data: claimed, error: claimError } = await supabase.from("job_posting_interactions").upsert(
    { user_id: userId, posting_id: posting.id, action: "saved" },
    { onConflict: "user_id,posting_id,action", ignoreDuplicates: true },
  ).select("application_id");
  if (claimError) throw new JobFeedUnavailableError("The job could not be saved.");

  if (!claimed?.length) {
    const { data: existing } = await supabase.from("job_posting_interactions")
      .select("application_id, created_at").eq("user_id", userId).eq("posting_id", posting.id).eq("action", "saved").maybeSingle();
    const applicationId = existing?.application_id ? String(existing.application_id) : null;
    const application = applicationId ? await getApplication(userId, applicationId) : null;
    if (application) return { application, created: false };
    const claimAgeMs = existing?.created_at ? Date.now() - Date.parse(String(existing.created_at)) : Number.POSITIVE_INFINITY;
    if (claimAgeMs < 120_000) throw new JobSaveInProgressError();
  }

  const application = await createApplication(userId, {
    company: posting.company,
    roleTitle: posting.title,
    jdText: posting.description,
    department: posting.department,
    location: posting.location,
    employmentType: posting.employmentType,
    applicationSource: posting.applyUrl,
    metadata: { jobFeed: { postingId: posting.id, sourceKind: posting.sourceKind, savedAt: new Date().toISOString() } },
  });
  if (!application) {
    await supabase.from("job_posting_interactions").delete().eq("user_id", userId).eq("posting_id", posting.id).eq("action", "saved");
    throw new JobFeedUnavailableError("The job could not be added to your tracker.");
  }
  await supabase.from("job_posting_interactions")
    .update({ application_id: application.id, created_at: new Date().toISOString() })
    .eq("user_id", userId).eq("posting_id", posting.id).eq("action", "saved");
  return { application, created: true };
}
