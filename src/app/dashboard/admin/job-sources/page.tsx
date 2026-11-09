import { getCurrentAdmin } from "@/lib/admin";
import { adzunaConfigured } from "@/lib/job-sources/fetch";
import { countOpenJobPostings, listJobIngestionRuns, listJobSources } from "@/lib/job-ingestion";
import { JOB_SOURCE_LABELS } from "@/lib/job-sources/types";
import { Alert } from "@/components/ui/feedback";
import { Table, TableCell, TableHead, TableShell } from "@/components/ui/table";
import { addJobSourceAction, syncJobSourcesAction, toggleJobSourceAction } from "./actions";

export const maxDuration = 60;

function when(value: string | null): string {
  return value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "Never";
}

export default async function AdminJobSourcesPage({ searchParams }: { searchParams: Promise<{ updated?: string; error?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const params = await searchParams;
  const loaded = await Promise.all([listJobSources(), listJobIngestionRuns(5), countOpenJobPostings()])
    .then(([sources, runs, openRoles]) => ({ sources, runs, openRoles, error: null }))
    .catch((error: unknown) => ({ sources: [], runs: [], openRoles: 0, error: error instanceof Error ? error.message : "The job feed is unavailable." }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Job sources</h2>
          <p className="mt-1 max-w-2xl text-sm text-subtle">
            Public employer boards feed the student Jobs page. A daily cron syncs them; roles that disappear from a board are closed,
            and boards are only added after a live check finds roles open to India.
          </p>
        </div>
        <form action={syncJobSourcesAction}>
          <button className="rounded-md border border-ui bg-surface-raised px-3 py-2 text-sm font-medium hover:bg-surface-hover">Sync now</button>
        </form>
      </div>

      {params.error && <Alert tone="danger">{params.error}</Alert>}
      {params.updated && <Alert tone="success">{params.updated}</Alert>}
      {loaded.error && <Alert tone="warning" title="Job feed unavailable">{loaded.error}</Alert>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-ui bg-surface p-4"><p className="text-xs text-muted">Open roles</p><p className="mt-2 text-2xl font-semibold tabular-nums">{loaded.openRoles}</p></div>
        <div className="rounded-lg border border-ui bg-surface p-4"><p className="text-xs text-muted">Enabled sources</p><p className="mt-2 text-2xl font-semibold tabular-nums">{loaded.sources.filter((source) => source.enabled).length}</p></div>
        <div className="rounded-lg border border-ui bg-surface p-4"><p className="text-xs text-muted">Last sync</p><p className="mt-2 text-sm font-medium">{when(loaded.runs[0]?.startedAt ?? null)}</p></div>
      </div>

      <section className="rounded-lg border border-ui bg-surface p-5">
        <h3 className="font-medium">Add a board</h3>
        <p className="mt-1 text-xs text-subtle">
          The token is the company segment of its board URL, for example boards.greenhouse.io/<strong>groww</strong>, jobs.lever.co/<strong>fampay</strong> or jobs.ashbyhq.com/<strong>sarvam</strong>.
        </p>
        <form action={addJobSourceAction} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
          <label className="text-xs font-medium text-muted">Platform
            <select name="kind" className="mt-1 block w-full rounded-md border border-ui bg-surface-raised px-3 py-2 text-sm text-foreground">
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
              <option value="ashby">Ashby</option>
            </select>
          </label>
          <label className="text-xs font-medium text-muted">Board token
            <input name="boardToken" required maxLength={120} pattern="[A-Za-z0-9._-]+" className="mt-1 block w-full rounded-md border border-ui bg-surface-raised px-3 py-2 text-sm text-foreground" />
          </label>
          <label className="text-xs font-medium text-muted">Company name
            <input name="companyName" required maxLength={160} className="mt-1 block w-full rounded-md border border-ui bg-surface-raised px-3 py-2 text-sm text-foreground" />
          </label>
          <button className="rounded-md bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand/90">Verify and add</button>
        </form>
        <p className="mt-3 text-xs text-subtle">
          Adzuna: {adzunaConfigured() ? "licensed and enabled." : "off. It needs a commercial licence plus ADZUNA_APP_ID, ADZUNA_APP_KEY and ADZUNA_LICENSED=true."}
        </p>
      </section>

      <TableShell>
        <Table>
          <thead>
            <tr><TableHead>Company</TableHead><TableHead>Platform</TableHead><TableHead>Status</TableHead><TableHead>Roles</TableHead><TableHead>Last synced</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></tr>
          </thead>
          <tbody>
            {loaded.sources.map((source) => (
              <tr key={source.id}>
                <TableCell><span className="font-medium">{source.companyName}</span><span className="block font-mono text-[11px] text-subtle">{source.boardToken}</span></TableCell>
                <TableCell>{JOB_SOURCE_LABELS[source.kind]}</TableCell>
                <TableCell>
                  <span className={source.lastStatus === "failed" ? "text-danger-light" : source.lastStatus === "empty" ? "text-warning-light" : "text-muted"}>
                    {source.enabled ? source.lastStatus : "paused"}
                  </span>
                  {source.lastError && <span className="block max-w-xs text-[11px] text-subtle">{source.lastError}</span>}
                  {source.consecutiveFailures > 1 && <span className="block text-[11px] text-danger-light">{source.consecutiveFailures} failures in a row</span>}
                </TableCell>
                <TableCell className="tabular-nums">{source.lastJobCount}</TableCell>
                <TableCell>{when(source.lastSyncedAt)}</TableCell>
                <TableCell>
                  <form action={toggleJobSourceAction}>
                    <input type="hidden" name="sourceId" value={source.id} />
                    <input type="hidden" name="enabled" value={String(!source.enabled)} />
                    <button className="rounded-md border border-ui px-2.5 py-1 text-xs text-muted hover:bg-surface-hover">{source.enabled ? "Pause" : "Enable"}</button>
                  </form>
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableShell>
    </div>
  );
}
