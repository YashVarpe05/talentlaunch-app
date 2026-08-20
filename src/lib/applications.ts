import "server-only";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { randomUUID } from "crypto";
import { getSupabaseAdmin } from "./supabase/admin";
import type { ApplicationKit, InterviewPrep } from "./ai";
import { isMissingSchemaError } from "./supabase-errors";
import {
  normalizeApplicationResumeArtifact,
  resumeArtifactEventKey,
  resumeArtifactEventSummary,
  type ApplicationResumeArtifactSnapshot,
} from "./application-resume-artifacts";
import {
  calculateApplicationAnalytics,
  DEFAULT_APPLICATION_STAGES,
  type ApplicationAnalytics,
  type ApplicationFollowUpSuggestion,
  type ApplicationIntelligence,
  type ApplicationPriority,
  type ApplicationStage,
  type ApplicationStageCategory,
} from "./application-intelligence";

// ─────────────────────────────────────────────────────────────────────
// Application tracker store (Phase 7).
//
// Supabase-backed. Until Supabase is configured, an in-memory store
// keeps the whole flow demoable in dev (rows vanish on server restart —
// the UI shows a dev-mode banner in that case).
// ─────────────────────────────────────────────────────────────────────

const APPLICATION_STATUSES = [
  "saved",
  "applied",
  "interviewing",
  "offer",
  "rejected",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export function isApplicationStatus(v: unknown): v is ApplicationStatus {
  return typeof v === "string" && (APPLICATION_STATUSES as readonly string[]).includes(v);
}

export type Application = {
  id: string;
  company: string;
  role_title: string;
  jd_text: string;
  status: ApplicationStatus;
  notes: string | null;
  kit: ApplicationKit | null;
  interview_prep: InterviewPrep | null; // Phase 8
  department: string | null;
  location: string | null;
  employment_type: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "hour" | "month" | "year" | null;
  recruiter_name: string | null;
  recruiter_email: string | null;
  recruiter_phone: string | null;
  recruiter_url: string | null;
  resume_version_id: string | null;
  resume_variant_id: string | null;
  portfolio_analysis_id: string | null;
  github_snapshot: Record<string, unknown> | null;
  linkedin_snapshot: Record<string, unknown> | null;
  application_date: string | null;
  application_source: string | null;
  stage_key: string;
  priority: ApplicationPriority;
  deadline: string | null;
  offer_expires_at: string | null;
  metadata: Record<string, unknown>;
  tailoring_report: Record<string, unknown> | null;
  intelligence: ApplicationIntelligence | null;
  intelligence_version: number | null;
  match_score: number | null;
  ats_score: number | null;
  created_at: string;
  updated_at: string;
};

export type ApplicationJobDescription = Pick<Application, "id" | "company" | "role_title" | "jd_text" | "updated_at">;

export type ApplicationEvent = { id: string; applicationId: string; type: string; title: string; summary: string | null; occurredAt: string; metadata: Record<string, unknown> };
export type ApplicationFollowUp = { id: string; applicationId: string; kind: ApplicationFollowUpSuggestion["kind"]; title: string; reason: string; dueAt: string; status: "pending" | "completed" | "dismissed" };
export type ApplicationAttachment = { id: string; applicationId: string; originalName: string; mimeType: string; byteSize: number; createdAt: string };
export type ApplicationCompany = { id: string; key: string; name: string; industry: string | null; size: string | null; websiteUrl: string | null; recruiterNotes: string | null; updatedAt: string };

const APPLICATION_SELECT = "id, company, role_title, jd_text, status, notes, kit, interview_prep, department, location, employment_type, salary_min, salary_max, salary_currency, salary_period, recruiter_name, recruiter_email, recruiter_phone, recruiter_url, resume_version_id, resume_variant_id, portfolio_analysis_id, github_snapshot, linkedin_snapshot, application_date, application_source, stage_key, priority, deadline, offer_expires_at, metadata, tailoring_report, intelligence, intelligence_version, match_score, ats_score, created_at, updated_at";
const LEGACY_APPLICATION_SELECT = "id, company, role_title, jd_text, status, notes, kit, interview_prep, resume_variant_id, tailoring_report, created_at, updated_at";

function emptyApplicationFields(): Omit<Application, "id" | "company" | "role_title" | "jd_text" | "status" | "notes" | "kit" | "interview_prep" | "created_at" | "updated_at"> {
  return { department: null, location: null, employment_type: null, salary_min: null, salary_max: null, salary_currency: null, salary_period: null, recruiter_name: null, recruiter_email: null, recruiter_phone: null, recruiter_url: null, resume_version_id: null, resume_variant_id: null, portfolio_analysis_id: null, github_snapshot: null, linkedin_snapshot: null, application_date: null, application_source: null, stage_key: "wishlist", priority: "normal", deadline: null, offer_expires_at: null, metadata: {}, tailoring_report: null, intelligence: null, intelligence_version: null, match_score: null, ats_score: null };
}

function applicationFromRow(row: Record<string, unknown>): Application {
  const status = isApplicationStatus(row.status) ? row.status : "saved";
  return { ...emptyApplicationFields(), ...row, id: String(row.id), company: String(row.company), role_title: String(row.role_title), jd_text: String(row.jd_text), status, notes: row.notes ? String(row.notes) : null, kit: (row.kit as ApplicationKit | null) ?? null, interview_prep: (row.interview_prep as InterviewPrep | null) ?? null, stage_key: typeof row.stage_key === "string" ? row.stage_key : status === "saved" ? "wishlist" : status === "interviewing" ? "technical_interview" : status, priority: ["low", "normal", "high", "urgent"].includes(String(row.priority)) ? row.priority as ApplicationPriority : "normal", metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : {}, intelligence: row.intelligence && typeof row.intelligence === "object" && !Array.isArray(row.intelligence) ? row.intelligence as ApplicationIntelligence : null, created_at: String(row.created_at), updated_at: String(row.updated_at) } as Application;
}

// ── In-memory dev fallback ──────────────────────────────────────────
const applicationStoreGlobal = globalThis as typeof globalThis & {
  __talentLaunchApplicationDevStore?: Map<string, Application[]>;
};
const devStore = applicationStoreGlobal.__talentLaunchApplicationDevStore ??= new Map<string, Application[]>();

function devRows(userId: string): Application[] {
  if (!devStore.has(userId)) devStore.set(userId, []);
  return devStore.get(userId)!;
}

function devStoreAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || isLocalPlaywrightRuntime();
}

export const usingDevApplicationStore = () => !getSupabaseAdmin() && devStoreAllowed();

// ── CRUD ────────────────────────────────────────────────────────────

export async function listApplications(userId: string): Promise<Application[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStoreAllowed() ? [...devRows(userId)] : [];
  let { data, error } = await supabase
    .from("applications")
    .select(APPLICATION_SELECT)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error && isMissingSchemaError(error)) { const legacy = await supabase.from("applications").select(LEGACY_APPLICATION_SELECT).eq("user_id", userId).order("created_at", { ascending: false }); data = legacy.data as unknown as typeof data; error = legacy.error; }
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(applicationFromRow);
}

export async function listApplicationJobDescriptions(
  userId: string,
  options: { throwOnError?: boolean } = {},
): Promise<ApplicationJobDescription[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStoreAllowed() ? devRows(userId).map(({ id, company, role_title, jd_text, updated_at }) => ({ id, company, role_title, jd_text, updated_at })) : [];
  let { data, error } = await supabase
    .from("applications")
    .select("id, company, role_title, jd_text, updated_at")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(20);
  if (error && isMissingSchemaError(error)) {
    const legacy = await supabase.from("applications").select("id, company, role_title, jd_text, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(20);
    data = legacy.data;
    error = legacy.error;
  }
  if (error || !data) {
    if (error && options.throwOnError) throw error;
    return [];
  }
  return data.map((row) => ({ id: String(row.id), company: String(row.company), role_title: String(row.role_title), jd_text: String(row.jd_text), updated_at: String(row.updated_at) }));
}

export async function listApplicationsPage(
  userId: string,
  options: { limit: number; offset: number },
): Promise<{ items: Application[]; hasMore: boolean }> {
  const take = Math.max(1, Math.min(options.limit, 100));
  const start = Math.max(0, options.offset);
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    const rows = devStoreAllowed() ? devRows(userId).slice(start, start + take + 1) : [];
    return { items: rows.slice(0, take), hasMore: rows.length > take };
  }
  let { data, error } = await supabase
    .from("applications")
    .select(APPLICATION_SELECT)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .range(start, start + take);
  if (error && isMissingSchemaError(error)) { const legacy = await supabase.from("applications").select(LEGACY_APPLICATION_SELECT).eq("user_id", userId).order("created_at", { ascending: false }).range(start, start + take); data = legacy.data as unknown as typeof data; error = legacy.error; }
  if (error || !data) return { items: [], hasMore: false };
  return { items: (data as Record<string, unknown>[]).slice(0, take).map(applicationFromRow), hasMore: data.length > take };
}

export async function getApplication(userId: string, id: string): Promise<Application | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStoreAllowed() ? devRows(userId).find((a) => a.id === id) ?? null : null;
  let { data, error } = await supabase
    .from("applications")
    .select(APPLICATION_SELECT)
    .eq("user_id", userId)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error && isMissingSchemaError(error)) ({ data, error } = await supabase.from("applications").select(LEGACY_APPLICATION_SELECT).eq("user_id", userId).eq("id", id).maybeSingle());
  return error || !data ? null : applicationFromRow(data as Record<string, unknown>);
}

export async function createApplication(
  userId: string,
  input: { company: string; roleTitle: string; jdText: string; department?: string | null; location?: string | null; employmentType?: string | null; applicationSource?: string | null; priority?: ApplicationPriority; deadline?: string | null; applicationDate?: string | null; metadata?: Record<string, unknown> },
): Promise<Application | null> {
  const now = new Date().toISOString();
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    if (!devStoreAllowed()) return null;
    const row: Application = {
      id: randomUUID(),
      company: input.company,
      role_title: input.roleTitle,
      jd_text: input.jdText,
      status: "saved",
      notes: null,
      kit: null,
      interview_prep: null,
      ...emptyApplicationFields(),
      department: input.department ?? null,
      location: input.location ?? null,
      employment_type: input.employmentType ?? null,
      application_source: input.applicationSource ?? null,
      metadata: input.metadata ?? {},
      priority: input.priority ?? "normal",
      deadline: input.deadline ?? null,
      application_date: input.applicationDate ?? null,
      created_at: now,
      updated_at: now,
    };
    const rows = devRows(userId);
    rows.unshift(row);
    return row;
  }
  let { data, error } = await supabase
    .from("applications")
    .insert({
      user_id: userId,
      company: input.company,
      role_title: input.roleTitle,
      jd_text: input.jdText,
      department: input.department ?? null,
      location: input.location ?? null,
      employment_type: input.employmentType ?? null,
      application_source: input.applicationSource ?? null,
      metadata: input.metadata ?? {},
      priority: input.priority ?? "normal",
      deadline: input.deadline ?? null,
      application_date: input.applicationDate ?? null,
    })
    .select(APPLICATION_SELECT)
    .single();
  if (error && isMissingSchemaError(error)) ({ data, error } = await supabase.from("applications").insert({ user_id: userId, company: input.company, role_title: input.roleTitle, jd_text: input.jdText }).select(LEGACY_APPLICATION_SELECT).single());
  if (error || !data) return null;
  await Promise.all([
    supabase.from("application_events").insert({ user_id: userId, application_id: data.id, event_type: "created", title: "Application created", summary: `${input.roleTitle} at ${input.company}`, metadata: {} }),
    upsertCompany(userId, input.company),
  ]);
  return applicationFromRow(data as Record<string, unknown>);
}

export async function updateApplication(
  userId: string,
  id: string,
  patch: Partial<Pick<Application, "company" | "role_title" | "jd_text" | "status" | "stage_key" | "notes" | "kit" | "interview_prep" | "department" | "location" | "employment_type" | "salary_min" | "salary_max" | "salary_currency" | "salary_period" | "recruiter_name" | "recruiter_email" | "recruiter_phone" | "recruiter_url" | "resume_version_id" | "resume_variant_id" | "portfolio_analysis_id" | "github_snapshot" | "linkedin_snapshot" | "application_date" | "application_source" | "priority" | "deadline" | "offer_expires_at" | "metadata" | "tailoring_report" | "intelligence" | "intelligence_version" | "match_score" | "ats_score">>,
): Promise<Application | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    if (!devStoreAllowed()) return null;
    const rows = devRows(userId);
    const row = rows.find((a) => a.id === id);
    if (!row) return null;
    Object.assign(row, patch, { updated_at: new Date().toISOString() });
    return row;
  }
  let { data, error } = await supabase
    .from("applications")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .is("deleted_at", null)
    .select(APPLICATION_SELECT)
    .single();
  if (error && isMissingSchemaError(error)) {
    const legacyPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => ["status", "notes", "kit", "interview_prep", "resume_variant_id", "tailoring_report"].includes(key)));
    if (!Object.keys(legacyPatch).length) return getApplication(userId, id);
    ({ data, error } = await supabase.from("applications").update({ ...legacyPatch, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("id", id).select(LEGACY_APPLICATION_SELECT).single());
  }
  if (error || !data) return null;
  return applicationFromRow(data as Record<string, unknown>);
}

export async function deleteApplication(userId: string, id: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    if (!devStoreAllowed()) return false;
    const rows = devRows(userId);
    const idx = rows.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    rows.splice(idx, 1);
    return true;
  }
  let { data, error } = await supabase
    .from("applications")
    .update({ deleted_at: new Date().toISOString(), stage_key: "archived", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error && isMissingSchemaError(error)) {
    const legacy = await supabase.from("applications").delete().eq("user_id", userId).eq("id", id).select("id").maybeSingle();
    data = legacy.data; error = legacy.error;
  }
  return !error && Boolean(data);
}

export async function listApplicationStages(userId: string): Promise<ApplicationStage[]> {
  const supabase = getSupabaseAdmin();
  const defaults = DEFAULT_APPLICATION_STAGES.map((stage) => ({ ...stage, id: null, custom: false } satisfies ApplicationStage));
  if (!supabase) return defaults;
  let result = await supabase.from("application_stages").select("id, stage_key, label, position, category, is_custom").eq("user_id", userId).order("position");
  if (result.error && isMissingSchemaError(result.error)) return defaults;
  if (result.error) return defaults;
  if (!result.data?.length) {
    const rows = DEFAULT_APPLICATION_STAGES.map((stage) => ({ user_id: userId, stage_key: stage.key, label: stage.label, position: stage.position, category: stage.category, is_custom: false }));
    await supabase.from("application_stages").upsert(rows, { onConflict: "user_id,stage_key" });
    result = await supabase.from("application_stages").select("id, stage_key, label, position, category, is_custom").eq("user_id", userId).order("position");
  }
  return (result.data ?? []).map((row) => ({ id: String(row.id), key: String(row.stage_key), label: String(row.label), position: Number(row.position), category: row.category as ApplicationStageCategory, custom: Boolean(row.is_custom) }));
}

export async function createApplicationStage(userId: string, input: { label: string; category: ApplicationStageCategory; position?: number | null }): Promise<ApplicationStage | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const label = input.label.replace(/\s+/g, " ").trim();
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "stage";
  const key = `custom_${base}_${randomUUID().slice(0, 6)}`;
  const stages = await listApplicationStages(userId);
  if (stages.length >= 30) return null;
  const position = input.position ?? Math.max(0, ...stages.map((stage) => stage.position)) + 10;
  const { data, error } = await supabase.from("application_stages").insert({ user_id: userId, stage_key: key, label, category: input.category, position, is_custom: true }).select("id, stage_key, label, position, category, is_custom").single();
  if (error || !data) return null;
  return { id: String(data.id), key: String(data.stage_key), label: String(data.label), position: Number(data.position), category: data.category as ApplicationStageCategory, custom: Boolean(data.is_custom) };
}

export function legacyStatusForStage(stage: ApplicationStage): ApplicationStatus {
  if (stage.category === "lost") return "rejected";
  if (stage.category === "won") return "offer";
  if (["assessment", "recruiter_call", "technical_interview", "manager_interview", "hr_interview"].includes(stage.key)) return "interviewing";
  if (["applied", "application_viewed"].includes(stage.key)) return "applied";
  return "saved";
}

export async function moveApplicationToStage(userId: string, applicationId: string, stageKey: string): Promise<Application | null> {
  const stage = (await listApplicationStages(userId)).find((item) => item.key === stageKey);
  if (!stage) return null;
  const current = await getApplication(userId, applicationId);
  if (!current) return null;
  const application = await updateApplication(userId, applicationId, { stage_key: stage.key, status: legacyStatusForStage(stage), application_date: stage.key === "applied" && !current.application_date ? new Date().toISOString().slice(0, 10) : current.application_date });
  if (application && current.stage_key !== stage.key) await recordApplicationEvent(userId, applicationId, { type: "stage_changed", title: `Moved to ${stage.label}`, summary: `${current.stage_key || current.status} -> ${stage.key}`, metadata: { from: current.stage_key, to: stage.key } });
  return application;
}

export async function recordApplicationEvent(userId: string, applicationId: string, input: { type: string; title: string; summary?: string | null; occurredAt?: string | null; metadata?: Record<string, unknown>; idempotencyKey?: string | null }): Promise<ApplicationEvent | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const owned = await getApplication(userId, applicationId);
  if (!owned) return null;
  const { data, error } = await supabase.from("application_events").insert({ user_id: userId, application_id: applicationId, event_type: input.type, title: input.title, summary: input.summary ?? null, occurred_at: input.occurredAt ?? new Date().toISOString(), metadata: input.metadata ?? {}, idempotency_key: input.idempotencyKey ?? null }).select("id, application_id, event_type, title, summary, occurred_at, metadata").single();
  if (error?.code === "23505" && input.idempotencyKey) {
    const existing = await supabase.from("application_events")
      .select("id, application_id, event_type, title, summary, occurred_at, metadata")
      .eq("user_id", userId)
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    return existing.data ? eventFromRow(existing.data) : null;
  }
  if (error || !data) return null;
  return eventFromRow(data);
}

export async function recordApplicationResumeExport(userId: string, snapshot: ApplicationResumeArtifactSnapshot): Promise<ApplicationEvent | null> {
  const artifact = normalizeApplicationResumeArtifact(snapshot);
  if (!artifact) return null;
  return recordApplicationEvent(userId, artifact.applicationId, {
    type: "resume_exported",
    title: "Certified Resume exported",
    summary: resumeArtifactEventSummary(artifact),
    occurredAt: artifact.exportedAt,
    metadata: artifact,
    idempotencyKey: resumeArtifactEventKey("exported", artifact),
  });
}

export async function confirmApplicationResumeSubmission(userId: string, applicationId: string, exportEventId: string): Promise<ApplicationEvent | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !await getApplication(userId, applicationId)) return null;
  const exported = await supabase.from("application_events")
    .select("id, application_id, event_type, metadata")
    .eq("id", exportEventId)
    .eq("user_id", userId)
    .eq("application_id", applicationId)
    .eq("event_type", "resume_exported")
    .maybeSingle();
  const artifact = normalizeApplicationResumeArtifact(exported.data?.metadata);
  if (exported.error || !exported.data || !artifact || artifact.applicationId !== applicationId) return null;
  const submittedAt = new Date().toISOString();
  return recordApplicationEvent(userId, applicationId, {
    type: "resume_submitted",
    title: "Resume submission confirmed",
    summary: resumeArtifactEventSummary(artifact),
    occurredAt: submittedAt,
    metadata: { ...artifact, exportEventId, submittedAt, confirmation: "user" },
    idempotencyKey: resumeArtifactEventKey("submitted", artifact, exportEventId),
  });
}

export async function listApplicationEvents(userId: string, applicationId?: string | null, limit = 100): Promise<ApplicationEvent[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  let query = supabase.from("application_events").select("id, application_id, event_type, title, summary, occurred_at, metadata").eq("user_id", userId);
  if (applicationId) query = query.eq("application_id", applicationId);
  const { data, error } = await query.order("occurred_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 250));
  if (error) return [];
  return (data ?? []).map(eventFromRow);
}

export async function syncApplicationFollowUps(userId: string, applicationId: string, suggestions: ApplicationFollowUpSuggestion[]): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !suggestions.length) return;
  const rows = suggestions.map((item) => ({ user_id: userId, application_id: applicationId, source_key: item.key, kind: item.kind, title: item.title, reason: item.reason, due_at: item.dueAt, updated_at: new Date().toISOString() }));
  await supabase.from("application_follow_ups").upsert(rows, { onConflict: "application_id,source_key", ignoreDuplicates: true });
}

export async function listApplicationFollowUps(userId: string, status: ApplicationFollowUp["status"] | "all" = "pending"): Promise<ApplicationFollowUp[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  let query = supabase.from("application_follow_ups").select("id, application_id, kind, title, reason, due_at, status").eq("user_id", userId);
  if (status !== "all") query = query.eq("status", status);
  const { data, error } = await query.order("due_at").limit(200);
  if (error) return [];
  return (data ?? []).map((row) => ({ id: String(row.id), applicationId: String(row.application_id), kind: row.kind as ApplicationFollowUp["kind"], title: String(row.title), reason: String(row.reason), dueAt: String(row.due_at), status: row.status as ApplicationFollowUp["status"] }));
}

export async function updateApplicationFollowUp(userId: string, followUpId: string, status: Exclude<ApplicationFollowUp["status"], "pending">): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { data, error } = await supabase.from("application_follow_ups").update({ status, completed_at: status === "completed" ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", followUpId).eq("user_id", userId).select("id").maybeSingle();
  return !error && Boolean(data);
}

export async function saveApplicationIntelligence(userId: string, intelligence: ApplicationIntelligence): Promise<{ id: string; versionNumber: number; created: boolean } | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const resumeScore = intelligence.scores.find((item) => item.id === "resume_match")?.score ?? intelligence.overallScore;
  const atsScore = intelligence.jobMatch.score;
  const { data, error } = await supabase.rpc("save_application_intelligence", { p_user_id: userId, p_application_id: intelligence.applicationId, p_source_fingerprint: intelligence.sourceFingerprint, p_schema_version: intelligence.schemaVersion, p_engine_version: intelligence.engineVersion, p_intelligence_json: intelligence, p_overall_score: intelligence.overallScore, p_resume_score: resumeScore, p_confidence_score: intelligence.confidence, p_ats_score: atsScore, p_generated_at: intelligence.generatedAt });
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.snapshot_id) return null;
  await syncApplicationFollowUps(userId, intelligence.applicationId, intelligence.followUps);
  return { id: String(row.snapshot_id), versionNumber: Number(row.version_number), created: Boolean(row.was_created) };
}

export async function getApplicationWorkspace(userId: string): Promise<{ applications: Application[]; stages: ApplicationStage[]; followUps: ApplicationFollowUp[]; companies: ApplicationCompany[]; analytics: ApplicationAnalytics }> {
  const [applications, stages, followUps, companies] = await Promise.all([listApplications(userId), listApplicationStages(userId), listApplicationFollowUps(userId), listApplicationCompanies(userId)]);
  const due = followUps.filter((item) => Date.parse(item.dueAt) <= Date.now()).length;
  return { applications, stages, followUps, companies, analytics: calculateApplicationAnalytics(applications, due) };
}

export async function deliverApplicationFollowUpNotifications(limit = 100): Promise<number> {
  const supabase = getSupabaseAdmin(); if (!supabase) return 0;
  const { data, error } = await supabase.rpc("deliver_application_follow_up_notifications", { p_limit: Math.min(Math.max(Math.trunc(limit), 1), 500) });
  return error ? 0 : Number(data ?? 0);
}

export async function listApplicationAttachments(userId: string, applicationId: string): Promise<ApplicationAttachment[]> {
  const supabase = getSupabaseAdmin(); if (!supabase) return [];
  const { data, error } = await supabase.from("application_attachments").select("id, application_id, original_name, mime_type, byte_size, created_at").eq("user_id", userId).eq("application_id", applicationId).order("created_at", { ascending: false }).limit(50);
  if (error) return [];
  return (data ?? []).map((row) => ({ id: String(row.id), applicationId: String(row.application_id), originalName: String(row.original_name), mimeType: String(row.mime_type), byteSize: Number(row.byte_size), createdAt: String(row.created_at) }));
}

export async function saveApplicationAttachment(userId: string, applicationId: string, input: { objectPath: string; originalName: string; mimeType: string; byteSize: number; sha256: string }): Promise<ApplicationAttachment | null> {
  const supabase = getSupabaseAdmin(); if (!supabase || !await getApplication(userId, applicationId)) return null;
  const { data, error } = await supabase.from("application_attachments").insert({ user_id: userId, application_id: applicationId, object_path: input.objectPath, original_name: input.originalName, mime_type: input.mimeType, byte_size: input.byteSize, sha256: input.sha256 }).select("id, application_id, original_name, mime_type, byte_size, created_at").single();
  if (error || !data) return null;
  await recordApplicationEvent(userId, applicationId, { type: "document_requested", title: "Application document added", summary: input.originalName, metadata: { attachmentId: data.id } });
  return { id: String(data.id), applicationId: String(data.application_id), originalName: String(data.original_name), mimeType: String(data.mime_type), byteSize: Number(data.byte_size), createdAt: String(data.created_at) };
}

export async function getApplicationAttachment(userId: string, applicationId: string, attachmentId: string): Promise<(ApplicationAttachment & { objectPath: string }) | null> {
  const supabase = getSupabaseAdmin(); if (!supabase) return null;
  const { data, error } = await supabase.from("application_attachments").select("id, application_id, object_path, original_name, mime_type, byte_size, created_at").eq("id", attachmentId).eq("application_id", applicationId).eq("user_id", userId).maybeSingle();
  return error || !data ? null : { id: String(data.id), applicationId: String(data.application_id), objectPath: String(data.object_path), originalName: String(data.original_name), mimeType: String(data.mime_type), byteSize: Number(data.byte_size), createdAt: String(data.created_at) };
}

export async function deleteApplicationAttachment(userId: string, applicationId: string, attachmentId: string): Promise<string | null> {
  const supabase = getSupabaseAdmin(); if (!supabase) return null;
  const owned = await getApplicationAttachment(userId, applicationId, attachmentId); if (!owned) return null;
  const { error } = await supabase.from("application_attachments").delete().eq("id", attachmentId).eq("user_id", userId);
  return error ? null : owned.objectPath;
}

async function upsertCompany(userId: string, company: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const companyKey = company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
  if (!companyKey) return;
  await supabase.from("application_companies").upsert({ user_id: userId, company_key: companyKey, name: company, updated_at: new Date().toISOString() }, { onConflict: "user_id,company_key" });
}

export async function listApplicationCompanies(userId: string): Promise<ApplicationCompany[]> {
  const supabase = getSupabaseAdmin(); if (!supabase) return [];
  const { data, error } = await supabase.from("application_companies").select("id, company_key, name, industry, company_size, website_url, recruiter_notes, updated_at").eq("user_id", userId).order("updated_at", { ascending: false }).limit(500);
  if (error) return [];
  return (data ?? []).map((row) => ({ id: String(row.id), key: String(row.company_key), name: String(row.name), industry: row.industry ? String(row.industry) : null, size: row.company_size ? String(row.company_size) : null, websiteUrl: row.website_url ? String(row.website_url) : null, recruiterNotes: row.recruiter_notes ? String(row.recruiter_notes) : null, updatedAt: String(row.updated_at) }));
}

export async function updateApplicationCompany(userId: string, companyId: string, patch: { industry?: string | null; size?: string | null; websiteUrl?: string | null; recruiterNotes?: string | null }): Promise<ApplicationCompany | null> {
  const supabase = getSupabaseAdmin(); if (!supabase) return null;
  const { data, error } = await supabase.from("application_companies").update({ industry: patch.industry, company_size: patch.size, website_url: patch.websiteUrl, recruiter_notes: patch.recruiterNotes, updated_at: new Date().toISOString() }).eq("id", companyId).eq("user_id", userId).select("id, company_key, name, industry, company_size, website_url, recruiter_notes, updated_at").maybeSingle();
  return error || !data ? null : { id: String(data.id), key: String(data.company_key), name: String(data.name), industry: data.industry ? String(data.industry) : null, size: data.company_size ? String(data.company_size) : null, websiteUrl: data.website_url ? String(data.website_url) : null, recruiterNotes: data.recruiter_notes ? String(data.recruiter_notes) : null, updatedAt: String(data.updated_at) };
}

function eventFromRow(row: Record<string, unknown>): ApplicationEvent { return { id: String(row.id), applicationId: String(row.application_id), type: String(row.event_type), title: String(row.title), summary: row.summary ? String(row.summary) : null, occurredAt: String(row.occurred_at), metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata as Record<string, unknown> : {} }; }
