"use client";

import { useState } from "react";
import {
  Check,
  CircleCheck,
  CircleMinus,
  CircleX,
  GitCompareArrows,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import { Alert, EmptyState, Progress } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ProfileSyncState } from "@/lib/profile-sync-repository";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope = { data?: ProfileSyncState; detail?: string; error?: string };
type EvidenceFilter = "all" | "verified" | "supported" | "needs_evidence" | "conflict";
type EvidenceClaim = NonNullable<ProfileSyncState["profile"]["evidenceGraph"]>["claims"][number];
type SyncSuggestion = ProfileSyncState["suggestions"][number];

const EVIDENCE_FILTERS: EvidenceFilter[] = ["all", "verified", "supported", "needs_evidence", "conflict"];

export function ProfileSyncPanel({ initialState, unavailableReason }: { initialState: ProfileSyncState | null; unavailableReason?: string | null }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(unavailableReason ?? null);
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>("all");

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
  const visibleEvidenceClaims = evidenceClaims.slice(0, 6);
  const additionalEvidenceClaims = evidenceClaims.slice(6, 20);
  const visibleSuggestions = pending.slice(0, 4);
  const additionalSuggestions = pending.slice(4, 10);
  const refreshUrl = "/api/v1/profile-sync";

  return (
    <section className="space-y-6 border-y border-ui py-7" aria-labelledby="profile-sync-heading" data-testid="profile-sync-panel">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-success/20 bg-success/10 text-success-light" aria-hidden="true">
            <GitCompareArrows className="h-4 w-4" />
          </span>
          <div>
            <h2 id="profile-sync-heading" className="text-lg font-semibold">Unified profile sync</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
              Compare your Resume, GitHub, LinkedIn, projects, and applications. Nothing changes without your approval.
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="h-10 w-full sm:h-8 sm:w-auto"
          pending={busy === refreshUrl}
          pendingLabel="Refreshing sources"
          disabled={Boolean(busy)}
          onClick={() => request(refreshUrl, { method: "POST" })}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh sources
        </Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      {state ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6" aria-label="Unified profile metrics">
            <Metric label="Completeness" value={`${state.profile.completeness.score}%`} progress={state.profile.completeness.score} />
            <Metric label="Verified skills" value={state.profile.verification.verifiedSkills} />
            <Metric label="Verified roles" value={state.profile.verification.verifiedExperiences} />
            <Metric label="Verified projects" value={state.profile.verification.verifiedProjects} />
            <Metric label="Conflicts" value={state.profile.conflicts.length} tone={state.profile.conflicts.length ? "warning" : "good"} />
            <Metric label="Needs review" value={pending.length} tone={pending.length ? "warning" : "good"} />
          </div>

          <section className="border-y border-ui py-6" data-testid="career-evidence-engine" aria-labelledby="evidence-engine-heading">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-info/20 bg-info/10 text-info-light" aria-hidden="true">
                  <SearchCheck className="h-4 w-4" />
                </span>
                <div>
                  <h3 id="evidence-engine-heading" className="font-semibold">AI Evidence Engine</h3>
                  <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
                    Every Resume claim is checked against independent, user-owned evidence. Confidence never increases from an unscanned link.
                  </p>
                </div>
              </div>
              <div className="flex w-full gap-1 overflow-x-auto pb-1 sm:w-auto" role="group" aria-label="Filter evidence claims">
                {EVIDENCE_FILTERS.map((filter) => (
                  <button
                    type="button"
                    key={filter}
                    onClick={() => setEvidenceFilter(filter)}
                    aria-pressed={evidenceFilter === filter}
                    className={`min-h-10 shrink-0 rounded-md border px-3 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none sm:min-h-8 ${evidenceFilter === filter ? "border-brand/45 bg-brand/10 text-brand-light" : "border-ui bg-surface text-muted hover:border-ui-strong hover:text-foreground"}`}
                  >
                    {filterLabel(filter)}
                  </button>
                ))}
              </div>
            </div>

            {state.profile.evidenceGraph && (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                <Metric label="Claims checked" value={state.profile.evidenceGraph.summary.totalClaims} />
                <Metric label="Verified" value={state.profile.evidenceGraph.summary.verifiedClaims} tone="good" />
                <Metric label="Supported" value={state.profile.evidenceGraph.summary.supportedClaims} />
                <Metric label="Needs evidence" value={state.profile.evidenceGraph.summary.needsEvidenceClaims} tone={state.profile.evidenceGraph.summary.needsEvidenceClaims ? "warning" : "good"} />
                <Metric label="Avg. confidence" value={`${state.profile.evidenceGraph.summary.averageConfidence}%`} progress={state.profile.evidenceGraph.summary.averageConfidence} />
              </div>
            )}

            {evidenceClaims.length > 0 ? (
              <div className="mt-5 divide-y divide-ui border-y border-ui">
                {visibleEvidenceClaims.map((claim) => <EvidenceClaimRow key={claim.id} claim={claim} />)}
                {additionalEvidenceClaims.length > 0 && (
                  <details className="group py-3">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md text-xs font-medium text-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">
                      Show {additionalEvidenceClaims.length} more evidence claims
                      <span className="text-subtle group-open:hidden">Expand</span>
                      <span className="hidden text-subtle group-open:inline">Collapse</span>
                    </summary>
                    <div className="divide-y divide-ui border-t border-ui">
                      {additionalEvidenceClaims.map((claim) => <EvidenceClaimRow key={claim.id} claim={claim} />)}
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <EmptyState
                compact
                className="mt-5"
                icon={<SearchCheck className="h-5 w-5" />}
                title={evidenceFilter === "all" ? "No evidence claims yet" : `No ${filterLabel(evidenceFilter).toLowerCase()} claims`}
                description={evidenceFilter === "all" ? "Refresh connected sources to build the evidence comparison." : "Choose another filter to inspect the available claims."}
              />
            )}
          </section>

          <div className="grid gap-7 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
            <section aria-labelledby="approval-queue-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 id="approval-queue-heading" className="font-semibold">Approval queue</h3>
                  <p className="mt-1 text-sm leading-6 text-muted">Review every proposed merge before it can change the unified profile.</p>
                </div>
                <span className="text-xs text-subtle">Profile v{state.versionNumber}</span>
              </div>
              {pending.length > 0 ? (
                <div className="mt-4 divide-y divide-ui border-y border-ui">
                  {visibleSuggestions.map((suggestion) => (
                    <ReviewSuggestion
                      key={suggestion.id}
                      suggestion={suggestion}
                      busy={Boolean(busy)}
                      onDecision={(decision) => request(`/api/v1/profile-sync/suggestions/${suggestion.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) })}
                    />
                  ))}
                  {additionalSuggestions.length > 0 && (
                    <details className="group py-3">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md text-xs font-medium text-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">
                        Show {additionalSuggestions.length} more suggestions
                        <span className="text-subtle group-open:hidden">Expand</span>
                        <span className="hidden text-subtle group-open:inline">Collapse</span>
                      </summary>
                      <div className="divide-y divide-ui border-t border-ui">
                        {additionalSuggestions.map((suggestion) => (
                          <ReviewSuggestion
                            key={suggestion.id}
                            suggestion={suggestion}
                            busy={Boolean(busy)}
                            onDecision={(decision) => request(`/api/v1/profile-sync/suggestions/${suggestion.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) })}
                          />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              ) : (
                <EmptyState
                  compact
                  className="mt-4"
                  icon={<ShieldCheck className="h-5 w-5 text-success" />}
                  title="All merge suggestions reviewed"
                  description="New suggestions appear only when refreshed evidence creates a profile difference."
                />
              )}
            </section>

            <Card as="section" className="p-5 sm:p-6" aria-labelledby="sync-timeline-heading">
              <h3 id="sync-timeline-heading" className="font-semibold">Sync timeline</h3>
              <p className="mt-1 text-sm leading-6 text-muted">Recent profile comparisons and decisions.</p>
              {state.timeline.length > 0 ? (
                <ol className="mt-5 border-l border-ui pl-4">
                  {state.timeline.slice(0, 8).map((item) => (
                    <li key={item.id} className="relative pb-5 text-xs last:pb-0">
                      <span className="absolute -left-[20px] top-1 h-2.5 w-2.5 rounded-full bg-info ring-4 ring-surface" aria-hidden="true" />
                      <p className="font-medium leading-5 text-foreground">{item.action.replace(".", " ")}</p>
                      <p className="mt-1 text-subtle">{formatDateTime(item.createdAt)}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  compact
                  className="mt-5"
                  icon={<GitCompareArrows className="h-5 w-5" />}
                  title="No sync events yet"
                  description="Refresh sources to record the first comparison."
                />
              )}
              <details className="mt-5 border-t border-ui pt-4 text-xs text-muted">
                <summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8 sm:py-1">Version history</summary>
                <div className="mt-2 divide-y divide-ui">
                  {state.versions.map((version) => (
                    <div key={version.id} className="flex justify-between gap-3 py-2">
                      <span>v{version.versionNumber} | {version.completenessScore}% complete</span>
                      <span className="text-subtle">{formatDate(version.generatedAt)}</span>
                    </div>
                  ))}
                </div>
              </details>
            </Card>
          </div>
        </>
      ) : !error ? (
        <EmptyState
          icon={<GitCompareArrows className="h-5 w-5" />}
          title="Build your unified profile"
          description="Generate a Base Resume first, then refresh sources to compare profile evidence."
        />
      ) : null}
    </section>
  );
}

function EvidenceClaimRow({ claim }: { claim: EvidenceClaim }) {
  return (
    <details className="group py-4" data-testid="career-evidence-claim">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">
        <EvidenceStatusIcon status={claim.status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{claim.claim}</span>
            <span className="rounded-md border border-ui bg-surface-raised px-2 py-0.5 text-xs text-subtle">{claim.kind}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{claim.explanation}</p>
        </div>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{claim.confidence}%</span>
      </summary>
      <div className="mt-4 grid gap-4 pl-7 sm:grid-cols-2 xl:grid-cols-3">
        {claim.sources.map((source) => (
          <div key={source.source} className="min-w-0 border-l border-ui pl-3">
            <div className="flex items-center gap-1.5 text-xs">
              <SourceStatusIcon status={source.status} />
              <span className="font-medium">{sourceLabel(source.source)}</span>
              {source.count > 0 && <span className="text-subtle">{source.count}</span>}
            </div>
            <p className="mt-1 text-xs leading-5 text-muted">{source.summary}</p>
            {source.evidence.length > 0 && <p className="mt-1 truncate text-xs text-subtle" title={source.evidence.join("; ")}>{source.evidence.join("; ")}</p>}
          </div>
        ))}
      </div>
      {claim.nextAction && (
        <p className="mt-4 rounded-md border border-warning/20 bg-warning/8 px-3 py-2 text-xs leading-5 text-warning-light">
          <span className="font-medium">Next evidence:</span> {claim.nextAction}
        </p>
      )}
    </details>
  );
}

function ReviewSuggestion({ suggestion, busy, onDecision }: {
  suggestion: SyncSuggestion;
  busy: boolean;
  onDecision: (decision: "approved" | "rejected") => void;
}) {
  return (
    <article className="py-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold">{suggestion.whatChanged}</h4>
          <p className="mt-1 text-xs text-subtle">{suggestion.operation} in {suggestion.targetSource.replaceAll("_", " ")} | {Math.round(suggestion.confidence * 100)}% confidence</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button size="sm" variant="secondary" className="h-11 sm:h-8" disabled={busy} onClick={() => onDecision("rejected")}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />Reject
          </Button>
          <Button size="sm" variant="primary" className="h-11 sm:h-8" disabled={busy} onClick={() => onDecision("approved")}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />Approve
          </Button>
        </div>
      </div>
      <dl className="mt-4 grid gap-4 text-xs leading-5 sm:grid-cols-2">
        <div><dt className="font-medium text-subtle">Why</dt><dd className="mt-1 text-muted">{suggestion.why}</dd></div>
        <div><dt className="font-medium text-subtle">Expected improvement</dt><dd className="mt-1 text-muted">{suggestion.expectedImprovement}</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-muted"><span className="font-medium text-foreground">Evidence:</span> {suggestion.evidence.map((item) => `${item.source}: ${item.value}`).join("; ")}</p>
    </article>
  );
}

function Metric({ label, value, progress, tone }: { label: string; value: string | number; progress?: number; tone?: "warning" | "good" }) {
  const valueTone = tone === "warning" ? "text-warning-light" : tone === "good" ? "text-success-light" : "text-foreground";
  return (
    <Card className="min-w-0 p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={`mt-2 text-xl font-semibold tabular-nums ${valueTone}`}>{value}</p>
      {progress != null && <Progress className="mt-2" value={progress} ariaLabel={`${label} ${progress}%`} />}
    </Card>
  );
}

function EvidenceStatusIcon({ status }: { status: "verified" | "supported" | "needs_evidence" | "conflict" }) {
  if (status === "verified") return <CircleCheck className="h-4 w-4 shrink-0 text-success" aria-label="Verified" />;
  if (status === "supported") return <CircleCheck className="h-4 w-4 shrink-0 text-info" aria-label="Supported" />;
  return <CircleX className={`h-4 w-4 shrink-0 ${status === "conflict" ? "text-danger" : "text-warning"}`} aria-label={status === "conflict" ? "Conflict" : "Needs evidence"} />;
}

function SourceStatusIcon({ status }: { status: "found" | "not_found" | "not_connected" | "unavailable" }) {
  if (status === "found") return <CircleCheck className="h-3.5 w-3.5 text-success" aria-label="Evidence found" />;
  if (status === "not_found") return <CircleX className="h-3.5 w-3.5 text-danger" aria-label="Evidence not found" />;
  return <CircleMinus className="h-3.5 w-3.5 text-subtle" aria-label={status === "not_connected" ? "Not connected" : "Unavailable"} />;
}

function sourceLabel(source: string): string {
  if (source === "project_library") return "Projects";
  return source[0].toUpperCase() + source.slice(1);
}

function filterLabel(filter: EvidenceFilter): string {
  if (filter === "needs_evidence") return "Needs evidence";
  return filter[0].toUpperCase() + filter.slice(1);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}
