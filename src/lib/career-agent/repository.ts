import "server-only";

import { getSupabaseAdmin } from "../supabase/admin";
import type { AgentStep, CareerAgentRun, CareerAgentRunStatus, CareerAgentTrigger, CareerPlan } from "./types";
import { CAREER_AGENT_ENGINE_VERSION } from "./types";

const COLUMNS = "id, trigger, status, input_fingerprint, steps, plan, created_at, updated_at, completed_at";
const RUNS_KEPT_PER_USER = 10;
const LEASE_MS = 60_000;

export class CareerAgentUnavailableError extends Error {
  constructor(message = "Career agent storage is not configured. Apply the career agent migration.") {
    super(message);
    this.name = "CareerAgentUnavailableError";
  }
}

function client() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new CareerAgentUnavailableError();
  return supabase;
}

export function runFromRow(row: Record<string, unknown>): CareerAgentRun {
  return {
    id: String(row.id),
    trigger: row.trigger as CareerAgentTrigger,
    status: row.status as CareerAgentRunStatus,
    inputFingerprint: String(row.input_fingerprint),
    steps: Array.isArray(row.steps) ? row.steps as AgentStep[] : [],
    plan: row.plan && typeof row.plan === "object" ? row.plan as CareerPlan : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export async function getLatestCareerAgentRun(userId: string): Promise<CareerAgentRun | null> {
  const { data, error } = await client().from("career_agent_runs").select(COLUMNS).eq("user_id", userId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new CareerAgentUnavailableError();
  return data ? runFromRow(data as Record<string, unknown>) : null;
}

/**
 * One run per (student, input fingerprint). Re-triggering with unchanged inputs returns the existing
 * run; `force` resets it so a manual refresh recomputes.
 */
export async function createOrGetCareerAgentRun(userId: string, trigger: CareerAgentTrigger, fingerprint: string, force: boolean): Promise<CareerAgentRun> {
  const supabase = client();
  const inserted = await supabase.from("career_agent_runs")
    .insert({ user_id: userId, trigger, input_fingerprint: fingerprint, engine_version: CAREER_AGENT_ENGINE_VERSION })
    .select(COLUMNS).single();
  if (!inserted.error && inserted.data) {
    await pruneOldRuns(userId);
    return runFromRow(inserted.data as Record<string, unknown>);
  }
  if (inserted.error?.code !== "23505") throw new CareerAgentUnavailableError();
  const existing = await supabase.from("career_agent_runs").select(COLUMNS).eq("user_id", userId).eq("input_fingerprint", fingerprint).single();
  if (existing.error || !existing.data) throw new CareerAgentUnavailableError();
  if (!force) return runFromRow(existing.data as Record<string, unknown>);
  const reset = await supabase.from("career_agent_runs")
    .update({ status: "running", steps: [], plan: null, attempts: 0, error: null, lease_until: null, completed_at: null, trigger, updated_at: new Date().toISOString() })
    .eq("id", existing.data.id).select(COLUMNS).single();
  if (reset.error || !reset.data) throw new CareerAgentUnavailableError();
  return runFromRow(reset.data as Record<string, unknown>);
}

/** Takes the run's lease so two requests never advance it at once. Returns false when someone else holds it. */
export async function claimCareerAgentLease(runId: string): Promise<boolean> {
  const now = new Date();
  const { data } = await client().from("career_agent_runs")
    .update({ lease_until: new Date(now.getTime() + LEASE_MS).toISOString() })
    .eq("id", runId)
    .or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
    .select("id");
  return Boolean(data?.length);
}

export async function saveCareerAgentProgress(runId: string, progress: { steps: AgentStep[]; status: CareerAgentRunStatus; plan?: CareerPlan | null; error?: string | null; releaseLease?: boolean }): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await client().from("career_agent_runs").update({
    steps: progress.steps,
    status: progress.status,
    ...(progress.plan !== undefined ? { plan: progress.plan } : {}),
    error: progress.error ?? null,
    updated_at: now,
    ...(progress.status === "running" ? {} : { completed_at: now }),
    ...(progress.releaseLease ? { lease_until: null } : {}),
  }).eq("id", runId);
  if (error) throw new CareerAgentUnavailableError();
}

async function pruneOldRuns(userId: string): Promise<void> {
  const supabase = client();
  const { data } = await supabase.from("career_agent_runs").select("id").eq("user_id", userId).order("updated_at", { ascending: false }).range(RUNS_KEPT_PER_USER, RUNS_KEPT_PER_USER + 50);
  const stale = (data ?? []).map((row) => String(row.id));
  if (stale.length) await supabase.from("career_agent_runs").delete().in("id", stale);
}
