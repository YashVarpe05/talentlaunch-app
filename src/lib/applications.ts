import "server-only";
import { isLocalPlaywrightRuntime } from "./runtime-mode";
import { randomUUID } from "crypto";
import { getSupabaseAdmin } from "./supabase/admin";
import type { ApplicationKit, InterviewPrep } from "./ai";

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
  created_at: string;
  updated_at: string;
};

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
  const { data, error } = await supabase
    .from("applications")
    .select("id, company, role_title, jd_text, status, notes, kit, interview_prep, created_at, updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data as Application[];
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
  const { data, error } = await supabase
    .from("applications")
    .select("id, company, role_title, jd_text, status, notes, kit, interview_prep, created_at, updated_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(start, start + take);
  if (error || !data) return { items: [], hasMore: false };
  return { items: (data as Application[]).slice(0, take), hasMore: data.length > take };
}

export async function getApplication(userId: string, id: string): Promise<Application | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return devStoreAllowed() ? devRows(userId).find((a) => a.id === id) ?? null : null;
  const { data } = await supabase
    .from("applications")
    .select("id, company, role_title, jd_text, status, notes, kit, interview_prep, created_at, updated_at")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  return (data as Application) ?? null;
}

export async function createApplication(
  userId: string,
  input: { company: string; roleTitle: string; jdText: string },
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
      created_at: now,
      updated_at: now,
    };
    const rows = devRows(userId);
    rows.unshift(row);
    return row;
  }
  const { data, error } = await supabase
    .from("applications")
    .insert({
      user_id: userId,
      company: input.company,
      role_title: input.roleTitle,
      jd_text: input.jdText,
    })
    .select("id, company, role_title, jd_text, status, notes, kit, interview_prep, created_at, updated_at")
    .single();
  if (error || !data) return null;
  return data as Application;
}

export async function updateApplication(
  userId: string,
  id: string,
  patch: Partial<Pick<Application, "status" | "notes" | "kit" | "interview_prep">>,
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
  const { data, error } = await supabase
    .from("applications")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id)
    .select("id, company, role_title, jd_text, status, notes, kit, interview_prep, created_at, updated_at")
    .single();
  if (error || !data) return null;
  return data as Application;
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
  const { error } = await supabase
    .from("applications")
    .delete()
    .eq("user_id", userId)
    .eq("id", id);
  return !error;
}
