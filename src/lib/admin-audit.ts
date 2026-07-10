import "server-only";

import { headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { isMissingSchemaError } from "./supabase-errors";
import { getSupabaseAdmin } from "./supabase/admin";

export type AuditSeverity = "info" | "warning" | "critical";
export type AuditMethod = "manual" | "api" | "automation" | "scheduled_job" | "webhook" | "system";

export type AuditLogRow = {
  id: string;
  adminUserId: string | null;
  adminEmail: string | null;
  affectedUserId: string | null;
  affectedUserEmail: string | null;
  action: string;
  module: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  previousValue: unknown;
  newValue: unknown;
  ipAddress: string | null;
  browser: string | null;
  device: string | null;
  sessionId: string | null;
  requestId: string | null;
  success: boolean;
  severity: AuditSeverity;
  method: AuditMethod;
  feature: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AuditFilters = {
  q?: string;
  admin?: string;
  user?: string;
  module?: string;
  action?: string;
  success?: string;
  severity?: string;
  feature?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
};

export type AuditListResult = {
  rows: AuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

export type AuditRetentionSettings = {
  retentionDays: number;
  archiveEnabled: boolean;
  updatedAt: string | null;
};

export async function captureAuditRequestContext(): Promise<{
  ipAddress: string | null;
  userAgent: string | null;
  browser: string | null;
  device: string | null;
  sessionId: string | null;
  requestId: string | null;
}> {
  try {
    const [requestHeaders, authState] = await Promise.all([headers(), auth()]);
    const userAgent = requestHeaders.get("user-agent");
    const ipAddress = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim()
      || requestHeaders.get("x-real-ip")
      || null;
    return {
      ipAddress,
      userAgent,
      browser: browserFromUserAgent(userAgent),
      device: deviceFromUserAgent(userAgent),
      sessionId: authState.sessionId ?? requestHeaders.get("x-clerk-session-id"),
      requestId: requestHeaders.get("x-request-id") || requestHeaders.get("cf-ray") || crypto.randomUUID(),
    };
  } catch {
    return { ipAddress: null, userAgent: null, browser: null, device: null, sessionId: null, requestId: null };
  }
}

export function auditColumnsFromMetadata(
  adminUserId: string | null,
  targetType: string,
  targetId: string | null,
  metadata: Record<string, unknown>,
) {
  const changes = record(metadata.changes);
  const previous = metadata.previous ?? valuesFromChanges(changes, "previous");
  const next = metadata.next ?? valuesFromChanges(changes, "next");
  const severity = isSeverity(metadata.severity)
    ? metadata.severity
    : String(metadata.success) === "false" || /failed|deleted|revoked|banned|refund/i.test(String(metadata.action ?? ""))
      ? "warning"
      : "info";
  const method = isMethod(metadata.method) ? metadata.method : adminUserId ? "manual" : "system";
  return {
    affectedUserId: targetType === "user"
      ? targetId
      : typeof metadata.affectedUserId === "string"
        ? metadata.affectedUserId
        : null,
    module: typeof metadata.module === "string" ? metadata.module : targetType,
    reason: typeof metadata.reason === "string" ? metadata.reason.slice(0, 1000) : null,
    previousValue: previous === undefined || emptyRecord(previous) ? null : previous,
    newValue: next === undefined || emptyRecord(next) ? null : next,
    success: metadata.success !== false,
    severity,
    method,
    feature: typeof metadata.feature === "string" ? metadata.feature.slice(0, 120) : null,
  };
}

export async function listAdminAuditLogsAdvanced(
  filters: AuditFilters = {},
  exportAll = false,
): Promise<AuditListResult> {
  const supabase = getSupabaseAdmin();
  const pageSize = exportAll ? 5000 : clamp(filters.pageSize, 25, 100);
  const page = exportAll ? 1 : Math.max(1, Math.trunc(filters.page ?? 1));
  if (!supabase) return { rows: [], total: 0, page, pageSize, pageCount: 1 };

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  let query = supabase
    .from("admin_audit_logs")
    .select("id, admin_user_id, affected_user_id, action, module, target_type, target_id, reason, previous_value, new_value, ip_address, browser, device, session_id, request_id, success, severity, method, feature, metadata, created_at", { count: "exact" });
  const q = safeSearch(filters.q);
  if (q) query = query.or(`action.ilike.%${q}%,module.ilike.%${q}%,target_id.ilike.%${q}%,reason.ilike.%${q}%`);
  if (validId(filters.admin)) query = query.eq("admin_user_id", filters.admin!);
  if (validId(filters.user)) query = query.eq("affected_user_id", filters.user!);
  if (safeToken(filters.module)) query = query.eq("module", filters.module!);
  if (safeToken(filters.action)) query = query.eq("action", filters.action!);
  if (filters.success === "true" || filters.success === "false") query = query.eq("success", filters.success === "true");
  if (isSeverity(filters.severity)) query = query.eq("severity", filters.severity);
  if (safeToken(filters.feature)) query = query.eq("feature", filters.feature!);
  if (validDate(filters.dateFrom)) query = query.gte("created_at", new Date(filters.dateFrom!).toISOString());
  if (validDate(filters.dateTo)) {
    const end = new Date(filters.dateTo!);
    end.setUTCHours(23, 59, 59, 999);
    query = query.lte("created_at", end.toISOString());
  }
  const result = await query.order("created_at", { ascending: false }).range(from, to);
  if (result.error && isMissingSchemaError(result.error)) return listLegacyAuditLogs(filters, page, pageSize);
  if (result.error) {
    console.error("[admin-audit] list failed:", result.error.message);
    return { rows: [], total: 0, page, pageSize, pageCount: 1 };
  }
  const sourceRows = (result.data ?? []) as Record<string, unknown>[];
  const users = await auditUserMap(sourceRows);
  const rows = sourceRows.map((row) => normalizeAuditRow(row, users));
  const total = result.count ?? rows.length;
  return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getAuditRetentionSettings(): Promise<AuditRetentionSettings> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { retentionDays: 365, archiveEnabled: true, updatedAt: null };
  const { data } = await supabase.from("admin_audit_settings").select("retention_days, archive_enabled, updated_at").eq("id", "default").maybeSingle();
  return {
    retentionDays: Number(data?.retention_days ?? 365),
    archiveEnabled: data?.archive_enabled !== false,
    updatedAt: data?.updated_at ? String(data.updated_at) : null,
  };
}

export async function saveAuditRetentionSettings(
  adminUserId: string,
  retentionDays: number,
  archiveEnabled: boolean,
): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isInteger(retentionDays) || retentionDays < 30 || retentionDays > 3650) {
    return { ok: false, error: "Retention must be between 30 and 3650 days." };
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { error } = await supabase.from("admin_audit_settings").upsert({
    id: "default",
    retention_days: retentionDays,
    archive_enabled: archiveEnabled,
    updated_by: adminUserId,
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  return error ? { ok: false, error: "Could not save retention settings." } : { ok: true };
}

export async function archiveExpiredAuditLogs(adminUserId: string): Promise<{ ok: boolean; archived: number; error?: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, archived: 0, error: "Supabase is not configured." };
  const settings = await getAuditRetentionSettings();
  if (!settings.archiveEnabled) return { ok: false, archived: 0, error: "Audit archiving is disabled." };
  const cutoff = new Date(Date.now() - settings.retentionDays * 86_400_000).toISOString();
  const { data, error } = await supabase.from("admin_audit_logs").select("*").lt("created_at", cutoff).order("created_at").limit(1000);
  if (error || !data) return { ok: false, archived: 0, error: "Could not load expired audit logs." };
  if (data.length === 0) return { ok: true, archived: 0 };
  const archiveRows = data.map((row) => ({
    original_log_id: row.id,
    payload: redactSensitive(row) as Record<string, unknown>,
    original_created_at: row.created_at,
    archived_by: adminUserId,
  }));
  const { error: archiveError } = await supabase.from("admin_audit_archives").upsert(archiveRows, { onConflict: "original_log_id" });
  if (archiveError) return { ok: false, archived: 0, error: "Could not archive expired audit logs." };
  const { error: deleteError } = await supabase.from("admin_audit_logs").delete().in("id", data.map((row) => row.id));
  return deleteError
    ? { ok: false, archived: 0, error: "Logs were archived but could not be removed from the active ledger." }
    : { ok: true, archived: data.length };
}

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
    key,
    /secret|password|token|authorization|signature|api[_-]?key|private[_-]?key/i.test(key)
      ? "[REDACTED]"
      : redactSensitive(entry),
  ]));
}

async function listLegacyAuditLogs(filters: AuditFilters, page: number, pageSize: number): Promise<AuditListResult> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { rows: [], total: 0, page, pageSize, pageCount: 1 };
  const { data, error } = await supabase.from("admin_audit_logs").select("id, admin_user_id, action, target_type, target_id, metadata, created_at").order("created_at", { ascending: false }).limit(500);
  if (error || !data) return { rows: [], total: 0, page, pageSize, pageCount: 1 };
  const users = await auditUserMap(data as Record<string, unknown>[]);
  const q = (filters.q ?? "").toLowerCase();
  const allRows = (data as Record<string, unknown>[]).map((row) => normalizeAuditRow(row, users)).filter((row) => !q || JSON.stringify(row).toLowerCase().includes(q));
  const from = (page - 1) * pageSize;
  return { rows: allRows.slice(from, from + pageSize), total: allRows.length, page, pageSize, pageCount: Math.max(1, Math.ceil(allRows.length / pageSize)) };
}

async function auditUserMap(rows: Record<string, unknown>[]): Promise<Map<string, { email: string | null }>> {
  const ids = [...new Set(rows.flatMap((row) => [row.admin_user_id, row.affected_user_id]).filter(Boolean).map(String))];
  const supabase = getSupabaseAdmin();
  if (!supabase || ids.length === 0) return new Map();
  const { data } = await supabase.from("app_users").select("id, email").in("id", ids);
  return new Map((data ?? []).map((user) => [String(user.id), { email: user.email ? String(user.email) : null }]));
}

function normalizeAuditRow(row: Record<string, unknown>, users: Map<string, { email: string | null }>): AuditLogRow {
  const metadata = record(redactSensitive(record(row.metadata)));
  const adminUserId = row.admin_user_id ? String(row.admin_user_id) : null;
  const affectedUserId = row.affected_user_id ? String(row.affected_user_id) : row.target_type === "user" && row.target_id ? String(row.target_id) : null;
  return {
    id: String(row.id),
    adminUserId,
    adminEmail: adminUserId ? users.get(adminUserId)?.email ?? null : null,
    affectedUserId,
    affectedUserEmail: affectedUserId ? users.get(affectedUserId)?.email ?? null : null,
    action: String(row.action ?? "unknown"),
    module: String(row.module ?? row.target_type ?? "system"),
    targetType: String(row.target_type ?? "system"),
    targetId: row.target_id ? String(row.target_id) : null,
    reason: row.reason ? String(row.reason) : typeof metadata.reason === "string" ? metadata.reason : null,
    previousValue: redactSensitive(row.previous_value ?? metadata.previous ?? null),
    newValue: redactSensitive(row.new_value ?? metadata.next ?? null),
    ipAddress: row.ip_address ? String(row.ip_address) : null,
    browser: row.browser ? String(row.browser) : null,
    device: row.device ? String(row.device) : null,
    sessionId: row.session_id ? String(row.session_id) : null,
    requestId: row.request_id ? String(row.request_id) : null,
    success: row.success !== false,
    severity: isSeverity(row.severity) ? row.severity : "info",
    method: isMethod(row.method) ? row.method : adminUserId ? "manual" : "system",
    feature: row.feature ? String(row.feature) : null,
    metadata,
    createdAt: String(row.created_at ?? new Date(0).toISOString()),
  };
}

function browserFromUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;
  if (/Edg\//.test(userAgent)) return "Edge";
  if (/Chrome\//.test(userAgent)) return "Chrome";
  if (/Firefox\//.test(userAgent)) return "Firefox";
  if (/Safari\//.test(userAgent)) return "Safari";
  return "Other";
}

function deviceFromUserAgent(userAgent: string | null): string | null {
  if (!userAgent) return null;
  if (/bot|crawler|spider/i.test(userAgent)) return "Bot";
  if (/tablet|ipad/i.test(userAgent)) return "Tablet";
  if (/mobile|iphone|android/i.test(userAgent)) return "Mobile";
  return "Desktop";
}

function valuesFromChanges(changes: Record<string, unknown>, side: "previous" | "next") {
  return Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, record(value)[side]]).filter(([, value]) => value !== undefined));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function emptyRecord(value: unknown): boolean {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value as object).length === 0 : false;
}

function isSeverity(value: unknown): value is AuditSeverity {
  return value === "info" || value === "warning" || value === "critical";
}

function isMethod(value: unknown): value is AuditMethod {
  return value === "manual" || value === "api" || value === "automation" || value === "scheduled_job" || value === "webhook" || value === "system";
}

function safeSearch(value: unknown): string | null {
  const text = String(value ?? "").replace(/[,()%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return text || null;
}

function safeToken(value: unknown): boolean {
  return typeof value === "string" && /^[a-z0-9_.:-]{1,120}$/i.test(value);
}

function validId(value: unknown): boolean {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{3,160}$/.test(value);
}

function validDate(value: unknown): boolean {
  return typeof value === "string" && value.length <= 30 && !Number.isNaN(Date.parse(value));
}

function clamp(value: unknown, fallback: number, max: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 1 ? Math.min(Math.trunc(number), max) : fallback;
}
