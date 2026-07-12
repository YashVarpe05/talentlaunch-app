"use client";

import { useState } from "react";
import { Check, CircleCheck, CircleMinus, CircleX, GitCompareArrows, RefreshCw, SearchCheck, ShieldCheck, X } from "lucide-react";
import { Alert, Progress } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import type { ProfileSyncState } from "@/lib/profile-sync-repository";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope = { data?: ProfileSyncState; detail?: string; error?: string };

export function ProfileSyncPanel({ initialState, unavailableReason }: { initialState: ProfileSyncState | null; unavailableReason?: string | null }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(unavailableReason ?? null);
  const [evidenceFilter, setEvidenceFilter] = useState<"all" | "verified" | "supported" | "needs_evidence" | "conflict">("all");

  async function request(url: string, init: RequestInit) {
    setBusy(url);
    setError(null);
    try {
      const response = await authenticatedFetch(url, init);
      const payload = await response.json() as Envelope;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Profile Sync request failed.");
      setState(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Profile Sync request failed.");
    } finally {
      setBusy(null);
    }
  }

  const pending = state?.suggestions.filter((suggestion) => suggestion.status === "pending") ?? [];
  const evidenceClaims = state?.profile.evidenceGraph?.claims.filter((claim) => evidenceFilter === "all" || claim.status === evidenceFilter) ?? [];
  return (
    <section className="border-y border-white/10 py-6" aria-labelledby="profile-sync-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-md border border-emerald-400/20 bg-emerald-400/10"><GitCompareArrows className="h-4 w-4 text-emerald-300" /></div>
          <div><h2 id="profile-sync-heading" className="font-semibold">Unified profile sync</h2><p className="mt-1 max-w-2xl text-sm leading-6 text-foreground/50">Compare your Resume, GitHub, LinkedIn, projects, and applications. Nothing is changed without your approval.</p></div>
        </div>
        <Button variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => request("/api/v1/profile-sync", { method: "POST" })}><RefreshCw className={`h-4 w-4 ${busy === "/api/v1/profile-sync" ? "animate-spin" : ""}`} />Refresh sources</Button>
      </div>
      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
      {state && <>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <Metric label="Completeness" value={`${state.profile.completeness.score}%`} progress={state.profile.completeness.score} />
          <Metric label="Verified skills" value={state.profile.verification.verifiedSkills} />
          <Metric label="Verified roles" value={state.profile.verification.verifiedExperiences} />
          <Metric label="Verified projects" value={state.profile.verification.verifiedProjects} />
          <Metric label="Conflicts" value={state.profile.conflicts.length} tone={state.profile.conflicts.length ? "warning" : "good"} />
          <Metric label="Needs review" value={pending.length} tone={pending.length ? "warning" : "good"} />
        </div>
        <div className="mt-6 border-y border-white/10 py-5" data-testid="career-evidence-engine">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3"><SearchCheck className="mt-0.5 h-5 w-5 text-sky-300" /><div><h3 className="font-semibold">AI Evidence Engine</h3><p className="mt-1 max-w-2xl text-xs leading-5 text-foreground/45">Every Resume claim is checked against independent, user-owned evidence. Confidence never increases from an unscanned link.</p></div></div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter evidence claims">
              {(["all", "verified", "supported", "needs_evidence", "conflict"] as const).map((filter) => <button type="button" key={filter} onClick={() => setEvidenceFilter(filter)} aria-pressed={evidenceFilter === filter} className={`min-h-8 rounded-md border px-2.5 text-[10px] font-medium ${evidenceFilter === filter ? "border-brand bg-brand/10 text-brand-light" : "border-white/10 text-foreground/45"}`}>{filter.replaceAll("_", " ")}</button>)}
            </div>
          </div>
          {state.profile.evidenceGraph && <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="Claims checked" value={state.profile.evidenceGraph.summary.totalClaims} />
            <Metric label="Verified" value={state.profile.evidenceGraph.summary.verifiedClaims} tone="good" />
            <Metric label="Supported" value={state.profile.evidenceGraph.summary.supportedClaims} />
            <Metric label="Needs evidence" value={state.profile.evidenceGraph.summary.needsEvidenceClaims} tone={state.profile.evidenceGraph.summary.needsEvidenceClaims ? "warning" : "good"} />
            <Metric label="Avg. confidence" value={`${state.profile.evidenceGraph.summary.averageConfidence}%`} progress={state.profile.evidenceGraph.summary.averageConfidence} />
          </div>}
          <div className="mt-4 divide-y divide-white/10 border-y border-white/10">
            {evidenceClaims.slice(0, 20).map((claim) => <details key={claim.id} className="group py-3" data-testid="career-evidence-claim">
              <summary className="flex cursor-pointer list-none items-center gap-3"><EvidenceStatusIcon status={claim.status} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-medium">{claim.claim}</span><span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase text-foreground/40">{claim.kind}</span></div><p className="mt-1 line-clamp-1 text-xs text-foreground/40">{claim.explanation}</p></div><span className="shrink-0 text-sm font-semibold tabular-nums">{claim.confidence}%</span></summary>
              <div className="mt-3 grid gap-2 pl-7 sm:grid-cols-2 xl:grid-cols-3">{claim.sources.map((source) => <div key={source.source} className="min-w-0 border-l border-white/10 pl-3"><div className="flex items-center gap-1.5 text-xs"><SourceStatusIcon status={source.status} /><span className="font-medium">{sourceLabel(source.source)}</span>{source.count > 0 && <span className="text-foreground/35">{source.count}</span>}</div><p className="mt-1 text-[10px] leading-4 text-foreground/40">{source.summary}</p>{source.evidence.length > 0 && <p className="mt-1 truncate text-[10px] text-foreground/30" title={source.evidence.join("; ")}>{source.evidence.join("; ")}</p>}</div>)}</div>
              {claim.nextAction && <p className="mt-3 border-l-2 border-amber-300/40 pl-3 text-xs leading-5 text-amber-100/75">Next evidence: {claim.nextAction}</p>}
            </details>)}
            {!evidenceClaims.length && <p className="py-5 text-sm text-foreground/40">No evidence claims match this filter.</p>}
          </div>
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.6fr)]">
          <div>
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium">Approval queue</h3><span className="text-xs text-foreground/35">Profile v{state.versionNumber}</span></div>
            <div className="mt-3 divide-y divide-white/10 border-y border-white/10">
              {pending.slice(0, 10).map((suggestion) => {
                const url = `/api/v1/profile-sync/suggestions/${suggestion.id}`;
                return <article key={suggestion.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium">{suggestion.whatChanged}</p><p className="mt-1 text-[11px] uppercase text-foreground/35">{suggestion.operation} in {suggestion.targetSource.replaceAll("_", " ")} | {Math.round(suggestion.confidence * 100)}% confidence</p></div><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={Boolean(busy)} onClick={() => request(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: "rejected" }) })}><X className="h-3.5 w-3.5" />Reject</Button><Button size="sm" variant="primary" disabled={Boolean(busy)} onClick={() => request(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: "approved" }) })}><Check className="h-3.5 w-3.5" />Approve</Button></div></div>
                  <dl className="mt-3 grid gap-2 text-xs leading-5 sm:grid-cols-2"><div><dt className="text-foreground/35">Why</dt><dd className="text-foreground/60">{suggestion.why}</dd></div><div><dt className="text-foreground/35">Expected improvement</dt><dd className="text-foreground/60">{suggestion.expectedImprovement}</dd></div></dl>
                  <p className="mt-2 text-xs text-foreground/45">Evidence: {suggestion.evidence.map((item) => `${item.source}: ${item.value}`).join("; ")}</p>
                </article>;
              })}
              {!pending.length && <div className="flex items-center gap-2 py-6 text-sm text-emerald-200"><ShieldCheck className="h-4 w-4" />All current merge suggestions have been reviewed.</div>}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-medium">Sync timeline</h3>
            <ol className="mt-3 border-l border-white/10 pl-4">
              {state.timeline.slice(0, 8).map((item) => <li key={item.id} className="relative pb-4 text-xs last:pb-0"><span className="absolute -left-[19px] top-1 h-2 w-2 rounded-full bg-sky-400" /><p className="font-medium text-foreground/70">{item.action.replace(".", " ")}</p><p className="mt-1 text-foreground/35">{new Date(item.createdAt).toLocaleString()}</p></li>)}
              {!state.timeline.length && <li className="text-xs text-foreground/40">No sync events yet.</li>}
            </ol>
            <details className="mt-5 text-xs text-foreground/45"><summary className="cursor-pointer">Version history</summary><div className="mt-2 divide-y divide-white/10">{state.versions.map((version) => <div key={version.id} className="flex justify-between gap-3 py-2"><span>v{version.versionNumber} | {version.completenessScore}% complete</span><span>{new Date(version.generatedAt).toLocaleDateString()}</span></div>)}</div></details>
          </div>
        </div>
      </>}
      {!state && !error && <p className="mt-5 text-sm text-foreground/45">Generate a Base Resume to create your unified profile.</p>}
    </section>
  );
}

function Metric({ label, value, progress, tone }: { label: string; value: string | number; progress?: number; tone?: "warning" | "good" }) {
  return <div className="rounded-md border border-white/10 p-3"><p className="text-[11px] text-foreground/40">{label}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${tone === "warning" ? "text-amber-200" : tone === "good" ? "text-emerald-300" : ""}`}>{value}</p>{progress != null && <Progress className="mt-2" value={progress} />}</div>;
}

function EvidenceStatusIcon({ status }: { status: "verified" | "supported" | "needs_evidence" | "conflict" }) {
  if (status === "verified") return <CircleCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-label="Verified" />;
  if (status === "supported") return <CircleCheck className="h-4 w-4 shrink-0 text-sky-300" aria-label="Supported" />;
  return <CircleX className={`h-4 w-4 shrink-0 ${status === "conflict" ? "text-rose-300" : "text-amber-300"}`} aria-label={status === "conflict" ? "Conflict" : "Needs evidence"} />;
}

function SourceStatusIcon({ status }: { status: "found" | "not_found" | "not_connected" | "unavailable" }) {
  if (status === "found") return <CircleCheck className="h-3.5 w-3.5 text-emerald-300" aria-label="Evidence found" />;
  if (status === "not_found") return <CircleX className="h-3.5 w-3.5 text-rose-300" aria-label="Evidence not found" />;
  return <CircleMinus className="h-3.5 w-3.5 text-foreground/30" aria-label={status === "not_connected" ? "Not connected" : "Unavailable"} />;
}

function sourceLabel(source: string): string {
  if (source === "project_library") return "Projects";
  return source[0].toUpperCase() + source.slice(1);
}
