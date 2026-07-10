import Link from "next/link";
import { type ReactNode } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { ConfirmSubmitButton } from "@/components/admin/confirm-submit-button";
import { getCurrentAdmin } from "@/lib/admin";
import { getAiAdminDashboard } from "@/lib/admin-ai";
import { getAuditRetentionSettings, listAdminAuditLogsAdvanced, type AuditFilters, type AuditLogRow } from "@/lib/admin-audit";
import { archiveAuditLogsAction, saveAuditRetentionAction } from "./actions";

type AuditSearchParams = {
  q?: string; admin?: string; user?: string; module?: string; action?: string; success?: string;
  severity?: string; feature?: string; dateFrom?: string; dateTo?: string; page?: string; pageSize?: string;
  updated?: string; error?: string;
};

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<AuditSearchParams> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const params = await searchParams;
  const filters: AuditFilters = {
    q: params.q, admin: params.admin, user: params.user, module: params.module, action: params.action,
    success: params.success, severity: params.severity, feature: params.feature, dateFrom: params.dateFrom,
    dateTo: params.dateTo, page: Number(params.page ?? 1), pageSize: Number(params.pageSize ?? 25),
  };
  const [logs, retention, ai] = await Promise.all([
    listAdminAuditLogsAdvanced(filters),
    getAuditRetentionSettings(),
    getAiAdminDashboard(),
  ]);
  const message = params.error ?? params.updated;
  const failures = logs.rows.filter((row) => !row.success).length;
  const critical = logs.rows.filter((row) => row.severity === "critical").length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h2 className="text-xl font-semibold">Audit Logs</h2><p className="mt-1 text-sm text-foreground/50">Administrative, security, payment, AI, and system activity with request context.</p></div>
        <Link href="/dashboard/admin" className="rounded-lg border border-white/10 px-4 py-2 text-sm text-foreground/60 hover:bg-white/5">Back to overview</Link>
      </div>

      {message && <p className={`mt-4 rounded-lg border px-4 py-2 text-sm ${params.error ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-300"}`}>{message}</p>}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Matching events" value={logs.total.toLocaleString("en-IN")} />
        <Metric label="Failures on page" value={failures.toLocaleString("en-IN")} />
        <Metric label="Critical on page" value={critical.toLocaleString("en-IN")} />
        <Metric label="AI requests" value={ai.metrics.requests.toLocaleString("en-IN")} />
      </div>

      <form className="mt-5 grid gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-4 md:grid-cols-4 xl:grid-cols-6">
        <input className="field md:col-span-2" name="q" defaultValue={params.q ?? ""} placeholder="Search action, module, target, reason" />
        <input className="field" name="admin" defaultValue={params.admin ?? ""} placeholder="Administrator user ID" />
        <input className="field" name="user" defaultValue={params.user ?? ""} placeholder="Affected user ID" />
        <input className="field" name="module" defaultValue={params.module ?? ""} placeholder="Module" />
        <input className="field" name="action" defaultValue={params.action ?? ""} placeholder="Exact action" />
        <select className="field" name="success" defaultValue={params.success ?? "all"}><option value="all">All outcomes</option><option value="true">Success</option><option value="false">Failure</option></select>
        <select className="field" name="severity" defaultValue={params.severity ?? "all"}><option value="all">All severities</option><option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option></select>
        <input className="field" name="feature" defaultValue={params.feature ?? ""} placeholder="Feature" />
        <label className="text-xs text-foreground/45">From<input className="field mt-1" name="dateFrom" type="date" defaultValue={params.dateFrom ?? ""} /></label>
        <label className="text-xs text-foreground/45">To<input className="field mt-1" name="dateTo" type="date" defaultValue={params.dateTo ?? ""} /></label>
        <select className="field" name="pageSize" defaultValue={String(logs.pageSize)}><option value="25">25 per page</option><option value="50">50 per page</option><option value="100">100 per page</option></select>
        <button className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black">Apply filters</button>
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-foreground/45">Showing {logs.rows.length} of {logs.total.toLocaleString("en-IN")} matching events.</p>
        <div className="flex flex-wrap gap-2">
          {(["csv", "xls", "json", "pdf"] as const).map((format) => <a key={format} href={buildExportHref(params, format)} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-foreground/60 hover:bg-white/5"><Download className="size-3" />{format.toUpperCase()}</a>)}
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-lg border border-white/10">
        {logs.rows.map((log) => <AuditEvent key={log.id} log={log} />)}
        {logs.rows.length === 0 && <p className="p-8 text-center text-sm text-foreground/45">No audit events match the filters.</p>}
      </div>
      <div className="mt-4 flex justify-end text-xs text-foreground/45"><Pagination params={params} page={logs.page} pageCount={logs.pageCount} /></div>

      <section className="mt-8 border-t border-white/10 pt-6">
        <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-300" /><h2 className="text-lg font-semibold">Retention and archive</h2></div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_auto]">
          <form action={saveAuditRetentionAction} className="grid gap-3 rounded-lg border border-white/10 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-foreground/45">Retention days<input className="field mt-1" name="retentionDays" type="number" min="30" max="3650" defaultValue={retention.retentionDays} /></label>
            <label className="text-xs text-foreground/45">Archiving<select className="field mt-1" name="archiveEnabled" defaultValue={String(retention.archiveEnabled)}><option value="true">Enabled</option><option value="false">Disabled</option></select></label>
            <input className="field self-end" name="reason" placeholder="Change reason" maxLength={500} required />
            <button className="self-end rounded-lg border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Save retention</button>
          </form>
          <form action={archiveAuditLogsAction} className="rounded-lg border border-white/10 p-4"><p className="text-xs text-foreground/45">Archives up to 1,000 expired events.</p><ConfirmSubmitButton message="Archive audit events older than the configured retention period?" className="mt-3 rounded-lg border border-white/10 px-4 py-2 text-sm hover:bg-white/5">Run archive</ConfirmSubmitButton></form>
        </div>
      </section>

      <section className="mt-8 border-t border-white/10 pt-6">
        <h2 className="text-lg font-semibold">AI activity</h2><p className="mt-1 text-sm text-foreground/45">Recent provider requests, latency, token usage, retries, and fallback behavior.</p>
        {!ai.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">{ai.error ?? "Apply the AI orchestration migration to load AI request activity."}</p>}
        <div className="mt-4 overflow-x-auto rounded-lg border border-white/10"><table className="w-full min-w-[980px] text-left text-xs"><thead className="bg-white/[0.03] text-foreground/40"><tr><th className="px-3 py-2">Time</th><th>Feature</th><th>User</th><th>Provider / Model</th><th>Status</th><th>Latency</th><th>Tokens</th><th>Attempt</th><th>Fallback</th></tr></thead><tbody>{ai.recentRequests.map((row) => <tr key={row.id} className="border-t border-white/10"><td className="px-3 py-2">{new Date(row.createdAt).toLocaleString()}</td><td>{row.feature}</td><td className="font-mono">{row.userId ?? "system"}</td><td>{row.providerSlug} / {row.modelName}</td><td>{row.status}</td><td>{row.latencyMs == null ? "-" : `${row.latencyMs} ms`}</td><td>{(row.tokensIn ?? 0) + (row.tokensOut ?? 0)}</td><td>{row.attemptNumber} / {row.retryCount} retry</td><td>{row.fallbackFrom ?? "-"}</td></tr>)}</tbody></table>{ai.recentRequests.length === 0 && <p className="p-6 text-center text-xs text-foreground/40">No AI requests found.</p>}</div>
      </section>
    </div>
  );
}

function AuditEvent({ log }: { log: AuditLogRow }) {
  const outcome = log.success ? "Success" : "Failure";
  const tone = !log.success ? "text-rose-300" : log.severity === "critical" ? "text-orange-200" : log.severity === "warning" ? "text-amber-200" : "text-emerald-300";
  return <article className="border-b border-white/10 p-4 last:border-b-0"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{log.action}</p><span className={`text-xs ${tone}`}>{outcome} / {log.severity}</span></div><p className="mt-1 text-xs text-foreground/45">{log.module}{log.feature ? ` / ${log.feature}` : ""} / {log.targetType}{log.targetId ? `:${log.targetId}` : ""}</p></div><time className="text-xs text-foreground/40">{new Date(log.createdAt).toLocaleString()}</time></div><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Fact label="Who" value={log.adminEmail ?? log.adminUserId ?? "System"} /><Fact label="Affected user" value={log.affectedUserEmail ?? log.affectedUserId ?? "None"} /><Fact label="Why" value={log.reason ?? "No reason supplied"} /><Fact label="Where" value={[log.ipAddress, log.browser, log.device].filter(Boolean).join(" / ") || "Server context"} /><Fact label="How" value={[log.method, log.requestId ? `request ${log.requestId}` : null].filter(Boolean).join(" / ")} /><Fact label="Session" value={log.sessionId ?? "Not available"} /></div>{(log.previousValue != null || log.newValue != null) && <div className="mt-4 grid gap-3 lg:grid-cols-2"><JsonValue label="Previous value" value={log.previousValue} /><JsonValue label="New value" value={log.newValue} /></div>}<details className="mt-3"><summary className="cursor-pointer text-xs text-foreground/45">Event metadata</summary><pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-foreground/45">{JSON.stringify(log.metadata, null, 2)}</pre></details></article>;
}

function Fact({ label, value }: { label: string; value: string }) { return <div className="min-w-0"><p className="text-[11px] uppercase tracking-wide text-foreground/35">{label}</p><p className="break-words text-xs text-foreground/60">{value}</p></div>; }
function JsonValue({ label, value }: { label: string; value: unknown }) { return <div><p className="text-[11px] uppercase tracking-wide text-foreground/35">{label}</p><pre className="mt-1 max-h-48 overflow-auto rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-foreground/50">{JSON.stringify(value, null, 2)}</pre></div>; }
function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4"><p className="text-xs text-foreground/45">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>; }

function Pagination({ params, page, pageCount }: { params: AuditSearchParams; page: number; pageCount: number }) { if (pageCount <= 1) return null; return <div className="flex items-center gap-2"><PageLink params={params} page={Math.max(1, page - 1)} disabled={page <= 1}>Previous</PageLink><span>Page {page} of {pageCount}</span><PageLink params={params} page={Math.min(pageCount, page + 1)} disabled={page >= pageCount}>Next</PageLink></div>; }
function PageLink({ params, page, disabled, children }: { params: AuditSearchParams; page: number; disabled: boolean; children: ReactNode }) { if (disabled) return <span className="rounded-lg border border-white/10 px-3 py-1 text-foreground/25">{children}</span>; return <Link href={buildPageHref(params, page)} className="rounded-lg border border-white/10 px-3 py-1 text-foreground/60 hover:bg-white/5">{children}</Link>; }
function buildPageHref(params: AuditSearchParams, page: number): string { const query = filterQuery(params); query.set("page", String(page)); return `/dashboard/admin/audit?${query.toString()}`; }
function buildExportHref(params: AuditSearchParams, format: string): string { const query = filterQuery(params); query.set("format", format); return `/api/admin/audit/export?${query.toString()}`; }
function filterQuery(params: AuditSearchParams): URLSearchParams { const query = new URLSearchParams(); for (const key of ["q", "admin", "user", "module", "action", "success", "severity", "feature", "dateFrom", "dateTo"] as const) { const value = params[key]; if (value && value !== "all") query.set(key, value); } return query; }
