"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, CircleMinus, FileSearch, GitPullRequest, RefreshCw, ShieldCheck } from "lucide-react";
import type { GithubResumeReviewState } from "@/lib/github-resume-review";
import type { AuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Button, buttonStyles } from "@/components/ui/button";
import { Alert, EmptyState, ProcessingState } from "@/components/ui/feedback";

type ApiEnvelope<T> = {
  data?: T;
  detail?: string;
  error?: string;
};

export function GithubResumeReview({ apiFetch }: { apiFetch: AuthenticatedFetch }) {
  const [state, setState] = useState<GithubResumeReviewState | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const requested = useRef(false);

  const loadReview = useCallback(async (refresh = false) => {
    try {
      const response = await apiFetch("/api/github/resume-review", refresh ? { method: "POST" } : undefined);
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<GithubResumeReviewState>;
      if (!response.ok || !payload.data) {
        setError(payload.detail ?? payload.error ?? "GitHub Resume evidence could not be loaded.");
        return;
      }
      setState(payload.data);
      setError("");
    } catch {
      setError("Network error while loading GitHub Resume evidence.");
    } finally {
      setRefreshing(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    void loadReview();
  }, [loadReview]);

  function refresh() {
    setRefreshing(true);
    void loadReview(true);
  }

  return (
    <section
      className="overflow-hidden rounded-lg border border-ui bg-surface"
      aria-labelledby="github-resume-review-title"
      data-testid="github-resume-review"
    >
      <header className="grid gap-4 border-b border-ui p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-brand/25 bg-brand/10 text-brand-light" aria-hidden="true">
            <GitPullRequest className="h-4 w-4" />
          </span>
          <div>
            <p className="font-mono text-[10px] font-medium uppercase text-brand-light">Evidence to Resume</p>
            <h2 id="github-resume-review-title" className="mt-1 text-lg font-semibold text-foreground">Turn repository evidence into recruiter-visible proof</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
              TalentLaunch matches public repositories to projects already in your Resume, then prepares a reviewable edit in the Builder.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" pending={refreshing} pendingLabel="Refreshing evidence" onClick={refresh}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh evidence
        </Button>
      </header>

      {error && (
        <Alert tone="warning" title="GitHub Resume evidence is unavailable" className="m-5 sm:m-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{error} Your Resume remains unchanged.</p>
            <Button variant="ghost" size="sm" onClick={() => void loadReview()}>Retry</Button>
          </div>
        </Alert>
      )}

      {!state && !error && (
        <ProcessingState
          title="Matching projects to public evidence"
          description="Checking which Resume projects have defensible repository proof."
          detail="No Resume content changes during this check."
          ariaLabel="Matching GitHub evidence to Resume projects"
          className="border-0"
        />
      )}

      {state && !state.sourceAvailable && (
        <EmptyState
          className="m-5 sm:m-6"
          icon={<FileSearch className="h-5 w-5" />}
          title="No matched repository evidence yet"
          description="Refresh public evidence to compare your current GitHub projects with the projects already in your Base Resume."
          action={<Button variant="primary" size="sm" pending={refreshing} pendingLabel="Refreshing evidence" onClick={refresh}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Refresh evidence</Button>}
        />
      )}

      {state?.sourceAvailable && state.opportunities.length === 0 && state.reviewed.length === 0 && (
        <EmptyState
          className="m-5 sm:m-6"
          icon={<CheckCircle2 className="h-5 w-5" />}
          title="No safe project edit is ready"
          description="GitHub evidence is connected, but TalentLaunch could not match it to an exact current Resume project line. Nothing was guessed or changed."
          action={<Link href="/dashboard/builder" className={buttonStyles({ variant: "secondary", size: "sm" })}>Open Resume Builder<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>}
        />
      )}

      {state && state.opportunities.length > 0 && (
        <div data-testid="github-resume-opportunities">
          <div className="flex flex-col gap-2 border-b border-ui bg-surface-raised/45 px-5 py-3 text-xs leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>{state.opportunities.length} grounded improvement{state.opportunities.length === 1 ? "" : "s"} ready for review</span>
            <span className="inline-flex items-center gap-1.5 text-success-light"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Base Resume protected</span>
          </div>
          <div className="divide-y divide-ui">
            {state.opportunities.map((opportunity) => (
              <article key={opportunity.recommendationId} className="p-5 sm:p-6" data-testid="github-resume-opportunity">
                <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(260px,0.45fr)] xl:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-foreground">{opportunity.projectName}</h3>
                      <span className="rounded-md border border-success/30 bg-success/8 px-2 py-1 text-[10px] font-medium text-success-light">{opportunity.confidence}% evidence confidence</span>
                      <span className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-[10px] text-muted">{opportunity.effort}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-6 text-foreground">{opportunity.what}</p>
                    <p className="mt-1 text-sm leading-6 text-muted">{opportunity.why}</p>

                    <div className="mt-4 border-l-2 border-brand/35 pl-3">
                      <p className="text-[10px] font-medium uppercase text-subtle">Current {opportunity.targetLabel}</p>
                      <p className="mt-1 text-xs leading-5 text-muted">{opportunity.currentContent}</p>
                    </div>
                  </div>

                  <aside className="border-l border-success/30 pl-4" aria-label={`Evidence for ${opportunity.projectName}`}>
                    <p className="text-[10px] font-medium uppercase text-success-light">Evidence found</p>
                    <ul className="mt-2 space-y-3">
                      {opportunity.evidence.map((evidence) => (
                        <li key={evidence} className="break-words text-xs leading-5 text-muted">
                          {evidence.split(" | ").map((detail) => <span key={detail} className="block">{detail}</span>)}
                        </li>
                      ))}
                    </ul>
                  </aside>
                </div>

                <div className="mt-5 flex flex-col gap-3 border-t border-ui pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="max-w-3xl text-xs leading-5 text-muted"><strong className="font-medium text-foreground">Expected impact:</strong> {opportunity.expectedImpact}</p>
                  <Link
                    href={{ pathname: "/dashboard/builder", query: { githubRecommendationId: opportunity.recommendationId } }}
                    className={buttonStyles({ variant: "primary", size: "sm", className: "shrink-0" })}
                    data-testid="github-resume-review-link"
                  >
                    Review in Builder
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {state && state.reviewed.length > 0 && (
        <div className="border-t border-ui" data-testid="github-resume-reviewed">
          <div className="flex flex-col gap-3 bg-surface-raised/45 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <p className="text-xs font-medium text-foreground">{state.opportunities.length === 0 ? "GitHub evidence review complete" : "Reviewed evidence"}</p>
              <p className="mt-0.5 text-[11px] text-muted">Saved decisions do not return unless the Base Resume or GitHub evidence changes.</p>
            </div>
            {state.opportunities.length > 0
              ? <span className="text-[11px] text-brand-light">{state.opportunities.length} next to review</span>
              : <Link href="/dashboard/builder" className={buttonStyles({ variant: "secondary", size: "sm" })}>Open working draft<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>}
          </div>
          <div className="divide-y divide-ui">
            {state.reviewed.map((item) => {
              const applied = item.decision.outcome === "accepted" || item.decision.outcome === "edited";
              const outcome = item.decision.outcome === "accepted"
                ? "Applied to draft"
                : item.decision.outcome === "edited"
                  ? "Edited and applied"
                  : item.decision.outcome === "rejected"
                    ? "Rejected"
                    : "Skipped";
              const OutcomeIcon = applied ? CheckCircle2 : CircleMinus;
              return (
                <div key={item.recommendationId} className="grid gap-3 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6" data-testid="github-resume-reviewed-item">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-foreground">{item.projectName}</p>
                      <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium ${applied ? "border-success/30 bg-success/8 text-success-light" : "border-ui bg-surface text-muted"}`}>
                        <OutcomeIcon className="h-3 w-3" aria-hidden="true" />{outcome}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">{item.what}</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-[10px] uppercase text-subtle">Measured outcome</p>
                    <p className="mt-0.5 text-xs font-medium text-foreground">{item.decision.resumeQualityScore == null ? "No Resume change" : `Resume Quality ${Math.round(item.decision.resumeQualityScore)}/100`}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <footer className="border-t border-ui bg-surface-raised/35 px-5 py-3 text-xs leading-5 text-muted sm:px-6">
        AI proposes. You decide. Accepted changes save to the working draft; creating a Base Resume version remains a separate action.
      </footer>
    </section>
  );
}
