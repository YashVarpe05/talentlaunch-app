"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  CircleX,
  Clock3,
  ExternalLink,
  FileText,
  GitBranch,
  Globe2,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  X,
} from "lucide-react";
import { ScoreGauge } from "@/components/score-gauge";
import { Alert, EmptyState, ProcessingState, Progress } from "@/components/ui/feedback";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import type {
  PortfolioIntelligenceState,
  StoredPortfolioRecommendation,
} from "@/lib/portfolio-intelligence-repository";
import type { PortfolioScore, PortfolioVerification } from "@/lib/portfolio-intelligence";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope = {
  data?: PortfolioIntelligenceState | null;
  detail?: string;
  error?: string;
};

type RecommendationFilter = "pending" | "approved" | "rejected" | "all";
type RecommendationDecision = "approved" | "rejected";

export function PortfolioWorkspace({
  initialState,
  initialUrl = "",
  unavailableReason = null,
}: {
  initialState: PortfolioIntelligenceState | null;
  initialUrl?: string;
  unavailableReason?: string | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [url, setUrl] = useState(initialState?.intelligence.url ?? initialUrl);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(unavailableReason);
  const [decisionNotice, setDecisionNotice] = useState("");
  const [recommendationFilter, setRecommendationFilter] = useState<RecommendationFilter>("pending");
  const mutationInFlight = useRef(false);

  async function analyze(force: boolean) {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    setBusy("analysis");
    setError(null);
    setDecisionNotice("");
    try {
      const response = await authenticatedFetch("/api/portfolio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, force }),
      });
      const payload = (await response.json()) as Envelope;
      if (!response.ok || !payload.data) {
        throw new Error(payload.detail ?? payload.error ?? "Portfolio analysis failed.");
      }
      setState(payload.data);
      setUrl(payload.data.intelligence.url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Portfolio analysis failed.");
    } finally {
      mutationInFlight.current = false;
      setBusy(null);
    }
  }

  async function decide(item: StoredPortfolioRecommendation, decision: RecommendationDecision) {
    if (mutationInFlight.current) return;
    mutationInFlight.current = true;
    setBusy(`${item.id}:${decision}`);
    setError(null);
    setDecisionNotice("");
    try {
      const response = await authenticatedFetch(`/api/portfolio/recommendations/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const payload = (await response.json()) as Envelope;
      if (!response.ok || !payload.data) {
        throw new Error(payload.detail ?? payload.error ?? "Recommendation could not be reviewed.");
      }
      setState(payload.data);
      setDecisionNotice(
        decision === "approved"
          ? `Approved: ${item.title}. Your website was not changed.`
          : `Rejected: ${item.title}. Your website was not changed.`,
      );
      window.requestAnimationFrame(() => {
        document.getElementById("portfolio-priority-improvement")?.focus();
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Recommendation could not be reviewed.");
    } finally {
      mutationInFlight.current = false;
      setBusy(null);
    }
  }

  if (!state) {
    return (
      <PortfolioIntake
        url={url}
        busy={busy === "analysis"}
        error={error}
        onUrlChange={setUrl}
        onAnalyze={() => void analyze(false)}
      />
    );
  }

  const intelligence = state.intelligence;
  const lighthouse = intelligence.lighthouse;
  const pendingRecommendations = state.recommendations
    .filter((item) => item.status === "pending")
    .sort((left, right) => priorityRank(right.priority) - priorityRank(left.priority));
  const priorityRecommendation = pendingRecommendations[0] ?? null;
  const visibleRecommendations = state.recommendations.filter(
    (item) => recommendationFilter === "all" || item.status === recommendationFilter,
  );
  const strongestProject = [...intelligence.verification.verifiedProjects].sort(
    (left, right) => right.sources.length - left.sources.length || right.confidence - left.confidence,
  )[0] ?? null;
  const previousAnalysis = state.history.find(
    (item) => item.id !== state.analysisId && item.url === intelligence.url,
  );
  const scoreDelta = previousAnalysis
    ? Math.round(intelligence.overallScore - previousAnalysis.score)
    : null;
  const mutationsLocked = busy !== null;

  return (
    <div className="space-y-8">
      <JourneySteps activeStep={3} />

      {error && <Alert tone="danger">{error}</Alert>}
      {decisionNotice && <Alert tone="success">{decisionNotice}</Alert>}

      <Card data-testid="portfolio-result-overview" as="section" className="overflow-hidden" aria-labelledby="portfolio-overview-heading">
        <div className="grid xl:grid-cols-[10rem_minmax(0,1fr)_20rem]">
          <div className="flex items-center justify-center border-b border-ui p-5 xl:border-b-0 xl:border-r">
            <ScoreGauge value={intelligence.overallScore} />
          </div>
          <div className="min-w-0 p-5 sm:p-6">
            <p className="text-xs font-medium text-brand-light">Portfolio evidence score</p>
            <h2 id="portfolio-overview-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              {portfolioHeadline(intelligence.overallScore)}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              {portfolioSummary(intelligence.overallScore, pendingRecommendations.length)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-md border border-info/25 bg-info/8 px-2 py-1 text-info-light">{intelligence.domain}</span>
              <span className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-muted">{intelligence.platform}</span>
              {intelligence.framework && <span className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-muted">{intelligence.framework}</span>}
            </div>
            <p className="mt-4 text-xs leading-5 text-muted">
              TalentLaunch diagnostic based on public evidence, not a hiring score or guarantee.
            </p>
            {scoreDelta !== null && (
              <p className={`mt-2 text-xs font-medium ${scoreDelta > 0 ? "text-success-light" : scoreDelta < 0 ? "text-warning-light" : "text-muted"}`}>
                {scoreDelta > 0 ? `Up ${scoreDelta} points` : scoreDelta < 0 ? `Down ${Math.abs(scoreDelta)} points` : "No score change"} since the previous analysis of this site.
              </p>
            )}
          </div>
          <div className="border-t border-ui bg-surface-raised p-5 xl:border-l xl:border-t-0 sm:p-6">
            <p className="text-xs text-muted">Strongest next move</p>
            <h3 className="mt-1 text-sm font-semibold leading-5 text-foreground">
              {priorityRecommendation?.title ?? "Review your verified portfolio proof"}
            </h3>
            <p className="mt-2 text-xs leading-5 text-muted">
              {priorityRecommendation?.why
                ?? (strongestProject
                  ? `${strongestProject.name} is your strongest cross-platform project signal.`
                  : "Confirm what the crawler found and where independent evidence is still missing.")}
            </p>
            <a
              href={priorityRecommendation ? "#portfolio-priority-improvement" : "#portfolio-evidence-map"}
              className={buttonStyles({ variant: "primary", className: "mt-4 w-full" })}
            >
              {priorityRecommendation ? "Review this improvement" : "Inspect evidence"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </Card>

      <section aria-labelledby="portfolio-understood-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="portfolio-understood-heading" className="text-lg font-semibold text-foreground">What TalentLaunch understood</h2>
            <p className="mt-1 text-sm leading-6 text-muted">Confirm the public site and evidence inventory before acting on its recommendations.</p>
          </div>
          <p className="font-mono text-xs text-muted">Analyzed {formatAnalysisDate(intelligence.generatedAt)}</p>
        </div>
        <Card className="mt-4 overflow-hidden">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
                  <Globe2 className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-muted">Imported website</p>
                  <p className="mt-1 break-all text-sm font-semibold text-foreground">{intelligence.domain}</p>
                  <p className="mt-1 text-sm text-muted">
                    {intelligence.platform}{intelligence.framework ? ` / ${intelligence.framework}` : ""} / {renderingLabel(intelligence.crawl.rendering)}
                  </p>
                </div>
              </div>
              <div className="mt-5 border-t border-ui pt-5">
                <p className="text-xs text-muted">Public evidence boundary</p>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
                  TalentLaunch inspected bounded public pages and compared detected claims with your Base Resume, GitHub, and LinkedIn evidence. Private pages and executable markup were not stored.
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-3 border-t border-ui bg-surface-raised lg:grid-cols-1 lg:border-l lg:border-t-0">
              <EvidenceCount label="Pages" value={intelligence.crawl.pages.length} detail="public pages" />
              <EvidenceCount label="Projects" value={intelligence.crawl.projects.length} detail="projects found" />
              <EvidenceCount label="Skills" value={intelligence.evidence.skills.length} detail="skills detected" />
            </dl>
          </div>
        </Card>
      </section>

      <section id="portfolio-priority-improvement" tabIndex={-1} className="scroll-mt-24 outline-none" aria-labelledby="portfolio-priority-heading">
        <div>
          <h2 id="portfolio-priority-heading" className="text-lg font-semibold text-foreground">Highest-impact improvement</h2>
          <p className="mt-1 text-sm leading-6 text-muted">TalentLaunch proposes the next move. Approval records your intent but never edits the website.</p>
        </div>
        <div className="mt-4" data-testid="portfolio-priority-improvement">
          {priorityRecommendation ? (
            <PriorityRecommendation
              item={priorityRecommendation}
              pendingDecision={pendingDecision(busy, priorityRecommendation.id)}
              disabled={mutationsLocked}
              onDecision={(item, decision) => void decide(item, decision)}
            />
          ) : (
            <EmptyState
              icon={<CircleCheck className="h-5 w-5" />}
              title="All recommendations reviewed"
              description="Your decisions are recorded. Refresh the analysis after changing your public portfolio to verify the result."
              action={
                <Button variant="secondary" pending={busy === "analysis"} pendingLabel="Refreshing analysis" disabled={mutationsLocked} onClick={() => void analyze(true)}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Verify changes
                </Button>
              }
            />
          )}
        </div>
      </section>

      <PortfolioEvidenceMap verification={intelligence.verification} />

      {lighthouse.status !== "available" && (
        <Alert tone="warning" title="Rendered performance evidence is limited">
          Static evidence checks are complete, but rendered performance, accessibility, SEO, and Core Web Vitals measurements are unavailable for this analysis.
        </Alert>
      )}
      {intelligence.crawl.rendering === "unavailable" && (
        <Alert tone="warning" title="Rendered website content was unavailable">
          The site returned a minimal JavaScript shell, so some public content could not be verified. TalentLaunch keeps those claims unavailable until rendered content can be inspected.
        </Alert>
      )}

      <section aria-labelledby="portfolio-details-heading">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="portfolio-details-heading" className="text-lg font-semibold text-foreground">Detailed portfolio analysis</h2>
            <p className="mt-1 text-sm leading-6 text-muted">Open only the evidence you need for deeper review.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={intelligence.url} target="_blank" rel="noreferrer" className={buttonStyles({ variant: "secondary" })}>
              Open site
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <Button variant="secondary" pending={busy === "analysis"} pendingLabel="Refreshing analysis" disabled={mutationsLocked} onClick={() => void analyze(true)}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh analysis
            </Button>
          </div>
        </div>

        <div className="mt-4 border-b border-ui">
          <Disclosure title="Score diagnostics" description="Review the evidence behind all portfolio quality dimensions.">
            <ScoreDiagnostics scores={intelligence.scores} />
          </Disclosure>

          <Disclosure title="All recommendations" description={`${state.recommendations.length} reviewable recommendations across the current analysis.`}>
            <div className="flex flex-wrap items-end justify-between gap-3 pb-3">
              <p className="max-w-2xl text-sm leading-6 text-muted">Approval records intent only. TalentLaunch never changes portfolio content automatically.</p>
              <div className="w-full sm:w-44">
                <Label htmlFor="portfolio-recommendation-filter">Recommendation status</Label>
                <Select
                  id="portfolio-recommendation-filter"
                  value={recommendationFilter}
                  onChange={(event) => setRecommendationFilter(event.target.value as RecommendationFilter)}
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="all">All</option>
                </Select>
              </div>
            </div>
            <div className="divide-y divide-ui border-y border-ui">
              {visibleRecommendations.map((item) => (
                <RecommendationRow
                  key={item.id}
                  item={item}
                  pendingDecision={pendingDecision(busy, item.id)}
                  disabled={mutationsLocked}
                  onDecision={(recommendation, decision) => void decide(recommendation, decision)}
                />
              ))}
              {!visibleRecommendations.length && (
                <EmptyState compact title="No recommendations in this view" description="Choose another status to inspect the remaining recommendation history." className="border-0" />
              )}
            </div>
          </Disclosure>

          <Disclosure title="Runtime, crawl, and history" description="Inspect performance measurements, crawled pages, and prior portfolio versions.">
            <RuntimeAndHistory state={state} />
          </Disclosure>

          <Disclosure title="Method and limits" description="Understand what the analysis can and cannot claim.">
            <div className="max-w-3xl space-y-4 text-sm leading-6 text-muted">
              <p>
                Content source: {intelligence.crawl.rendering === "rendered"
                  ? "JavaScript-rendered public HTML."
                  : intelligence.crawl.rendering === "unavailable"
                    ? "An incomplete server shell; rendered claims remain unavailable."
                    : "Server-returned public HTML."}
              </p>
              <ul className="list-disc space-y-2 pl-5">
                {intelligence.limitations.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          </Disclosure>
        </div>
      </section>
    </div>
  );
}

function PortfolioIntake({
  url,
  busy,
  error,
  onUrlChange,
  onAnalyze,
}: {
  url: string;
  busy: boolean;
  error: string | null;
  onUrlChange: (value: string) => void;
  onAnalyze: () => void;
}) {
  return (
    <form
      className="space-y-6"
      aria-busy={busy || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (!url.trim() || busy) return;
        onAnalyze();
      }}
    >
      <JourneySteps activeStep={busy ? 2 : 1} />

      {busy && (
        <ProcessingState
          title="Inspecting public portfolio evidence"
          description="TalentLaunch is crawling bounded public pages, identifying projects and skills, and comparing supported claims with your Resume, GitHub, and LinkedIn evidence."
          detail="Robots rules, redirect safety, page limits, and private-network protections remain active."
          ariaLabel="Analyzing public portfolio evidence"
        />
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      <Card as="section" className="overflow-hidden" aria-labelledby="portfolio-intake-heading">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="p-5 sm:p-6">
            <h2 id="portfolio-intake-heading" className="text-lg font-semibold text-foreground">Provide your public portfolio</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              Enter the website recruiters should inspect. TalentLaunch reads bounded public evidence and never edits the site.
            </p>

            <div className="mt-6">
              <Label htmlFor="portfolio-url">Portfolio URL</Label>
              <Input
                id="portfolio-url"
                type="url"
                inputMode="url"
                autoComplete="url"
                value={url}
                onChange={(event) => onUrlChange(event.target.value)}
                placeholder="https://yourname.dev"
                maxLength={2_048}
                disabled={busy}
                required
                aria-describedby="portfolio-url-help"
              />
              <p id="portfolio-url-help" className="mt-2 text-xs leading-5 text-muted">Use the public URL that best represents your current work.</p>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="mt-5 w-full sm:w-auto"
              pending={busy}
              pendingLabel="Analyzing portfolio evidence"
              disabled={!url.trim()}
            >
              <SearchCheck className="h-4 w-4" aria-hidden="true" />
              Analyze portfolio evidence
            </Button>

            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-ui pt-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />Public pages only</span>
              <span className="inline-flex items-center gap-1.5"><SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />Robots rules respected</span>
              <span className="inline-flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />No automatic edits</span>
            </div>
          </div>

          <aside className="border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0 sm:p-6" aria-labelledby="portfolio-comparison-heading">
            <h3 id="portfolio-comparison-heading" className="text-sm font-semibold text-foreground">What gets compared</h3>
            <div className="mt-4 divide-y divide-ui">
              <ComparisonSource icon={<Globe2 className="h-4 w-4" />} title="Public portfolio" description="Visible projects, content, navigation, metadata, and runtime signals." />
              <ComparisonSource icon={<FileText className="h-4 w-4" />} title="Base Resume" description="Canonical projects, skills, role history, and professional wording." />
              <ComparisonSource icon={<GitBranch className="h-4 w-4" />} title="Connected evidence" description="Stored GitHub and user-provided LinkedIn signals, when available." />
            </div>
            <div className="mt-5 border-t border-ui pt-4">
              <p className="text-xs font-medium text-foreground">You stay in control</p>
              <p className="mt-1 text-xs leading-5 text-muted">Recommendations are review-only. Approval records intent and never publishes a website change.</p>
            </div>
          </aside>
        </div>
      </Card>
    </form>
  );
}

function JourneySteps({ activeStep }: { activeStep: 1 | 2 | 3 }) {
  const steps = ["Provide site", "Review evidence", "Improve and verify"];
  return (
    <ol className="grid border-y border-ui sm:grid-cols-3" aria-label="Portfolio evidence journey">
      {steps.map((label, index) => {
        const step = (index + 1) as 1 | 2 | 3;
        const complete = activeStep > step;
        const current = activeStep === step;
        return (
          <li
            key={label}
            className="flex min-h-13 items-center gap-3 border-b border-ui px-4 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0"
            aria-current={current ? "step" : undefined}
          >
            <span
              className={
                complete
                  ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-success/30 bg-success/8 text-success-light"
                  : current
                    ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand/60 bg-brand/10 font-mono text-xs text-brand-light"
                    : "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised font-mono text-xs text-muted"
              }
              aria-hidden="true"
            >
              {complete ? <Check className="h-4 w-4" /> : step}
            </span>
            <span className={current || complete ? "text-xs font-medium text-foreground" : "text-xs text-muted"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ComparisonSource({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ui bg-surface text-muted" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-xs font-medium text-foreground">{title}</p>
        <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
      </div>
    </div>
  );
}

function EvidenceCount({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className="border-r border-ui p-4 last:border-r-0 lg:border-b lg:border-r-0 lg:last:border-b-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</dd>
      <dd className="mt-1 text-xs text-muted">{detail}</dd>
    </div>
  );
}

function PriorityRecommendation({
  item,
  pendingDecision,
  disabled,
  onDecision,
}: {
  item: StoredPortfolioRecommendation;
  pendingDecision: RecommendationDecision | null;
  disabled: boolean;
  onDecision: (item: StoredPortfolioRecommendation, decision: RecommendationDecision) => void;
}) {
  return (
    <Card as="article" className="overflow-hidden">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={item.priority} tone={priorityTone(item.priority)} />
          <span className="text-xs capitalize text-muted">{humanize(item.category)}</span>
        </div>
        <h3 className="mt-3 text-lg font-semibold text-foreground">{item.title}</h3>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{item.why}</p>

        <dl className="mt-5 grid gap-5 border-y border-ui py-5 md:grid-cols-3">
          <div>
            <dt className="text-xs font-medium text-muted">Evidence</dt>
            <dd className="mt-2 text-sm leading-6 text-foreground">{item.evidence.join("; ")}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">Expected impact</dt>
            <dd className="mt-2 text-sm leading-6 text-foreground">{item.expectedImpact}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">Effort</dt>
            <dd className="mt-2 flex items-center gap-2 text-sm text-foreground">
              <Clock3 className="h-4 w-4 text-muted" aria-hidden="true" />
              <span className="capitalize">{item.difficulty}</span>
              <span className="text-muted" aria-hidden="true">/</span>
              <span>{item.estimatedTime}</span>
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <RecommendationActions item={item} pendingDecision={pendingDecision} disabled={disabled} onDecision={onDecision} />
        </div>
      </div>
    </Card>
  );
}

function PortfolioEvidenceMap({ verification }: { verification: PortfolioVerification }) {
  const featuredProjects = verification.verifiedProjects.slice(0, 6);
  const remainingProjects = verification.verifiedProjects.slice(6);
  const featuredVerifiedSkills = verification.verifiedSkills.slice(0, 12);
  const remainingVerifiedSkills = verification.verifiedSkills.slice(12);
  const featuredPortfolioSkills = verification.portfolioOnlySkills.slice(0, 12);
  const remainingPortfolioSkills = verification.portfolioOnlySkills.slice(12);

  return (
    <section id="portfolio-evidence-map" className="scroll-mt-24" aria-labelledby="portfolio-evidence-heading">
      <div>
        <h2 id="portfolio-evidence-heading" className="text-lg font-semibold text-foreground">Verified project evidence</h2>
        <p className="mt-1 text-sm leading-6 text-muted">See which portfolio claims are supported by another connected career source.</p>
      </div>
      <Card className="mt-4 overflow-hidden">
        {verification.inconsistencies.length > 0 && (
          <div className="border-b border-warning/25 bg-warning/8 p-5 sm:p-6" aria-labelledby="portfolio-conflicts-heading">
            <div className="flex items-start gap-3">
              <CircleX className="mt-0.5 h-5 w-5 shrink-0 text-warning-light" aria-hidden="true" />
              <div className="min-w-0">
                <h3 id="portfolio-conflicts-heading" className="text-sm font-semibold text-foreground">Evidence conflicts to resolve first</h3>
                <p className="mt-1 text-sm leading-6 text-muted">These public claims are not yet supported by another connected career source.</p>
                <ul className="mt-3 space-y-2 text-sm leading-6 text-foreground">
                  {verification.inconsistencies.slice(0, 4).map((item) => <li key={`${item.field}:${item.summary}`}>• {item.summary}</li>)}
                </ul>
                {verification.inconsistencies.length > 4 && (
                  <details className="group mt-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-warning-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
                      Show {verification.inconsistencies.length - 4} more conflicts
                      <ChevronDown className="h-4 w-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                    </summary>
                    <ul className="space-y-2 pb-1 text-sm leading-6 text-foreground">
                      {verification.inconsistencies.slice(4).map((item) => <li key={`${item.field}:${item.summary}`}>• {item.summary}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="grid xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 p-5 sm:p-6">
            {verification.verifiedProjects.length ? (
              <div className="border-y border-ui">
                {featuredProjects.map((project) => <ProjectEvidenceRow key={project.name} project={project} />)}
                {remainingProjects.length > 0 && (
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium text-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
                      Show {remainingProjects.length} more verified projects
                      <ChevronDown className="h-4 w-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                    </summary>
                    <div className="border-t border-ui">
                      {remainingProjects.map((project) => <ProjectEvidenceRow key={project.name} project={project} />)}
                    </div>
                  </details>
                )}
              </div>
            ) : (
              <EmptyState compact icon={<GitBranch className="h-5 w-5" />} title="No structured projects detected" description="Add a clear projects path or project headings, then refresh the analysis." />
            )}
          </div>
          <aside className="border-t border-ui bg-surface-raised p-5 xl:border-l xl:border-t-0 sm:p-6" aria-label="Portfolio skill evidence">
            <div>
              <p className="text-xs font-medium text-foreground">Supported skills</p>
              <p className="mt-1 text-xs leading-5 text-muted">Also found in Resume, GitHub, or LinkedIn evidence.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {featuredVerifiedSkills.map((skill) => (
                  <span key={skill} className="rounded-md border border-success/25 bg-success/8 px-2 py-1 text-xs text-success-light">{skill}</span>
                ))}
                {!verification.verifiedSkills.length && <span className="text-xs text-muted">No supported skills yet.</span>}
              </div>
              <AdditionalSkills skills={remainingVerifiedSkills} tone="success" />
            </div>
            <div className="mt-5 border-t border-ui pt-5">
              <p className="text-xs font-medium text-foreground">Portfolio-only skills</p>
              <p className="mt-1 text-xs leading-5 text-muted">Visible on the site but not supported by another connected source.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {featuredPortfolioSkills.map((skill) => (
                  <span key={skill} className="rounded-md border border-warning/25 bg-warning/8 px-2 py-1 text-xs text-warning-light">{skill}</span>
                ))}
                {!verification.portfolioOnlySkills.length && <span className="text-xs text-muted">No unsupported skills detected.</span>}
              </div>
              <AdditionalSkills skills={remainingPortfolioSkills} tone="warning" />
            </div>
          </aside>
        </div>
      </Card>
    </section>
  );
}

function ProjectEvidenceRow({ project }: { project: PortfolioVerification["verifiedProjects"][number] }) {
  return (
    <article className="grid gap-3 border-b border-ui py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 break-words text-sm font-medium text-foreground">{project.name}</h3>
          {project.sources.length > 1 ? (
            <span className="inline-flex items-center gap-1 text-xs text-success-light"><CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />Cross-verified</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-warning-light"><CircleX className="h-3.5 w-3.5" aria-hidden="true" />Portfolio only</span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {project.sources.map((source) => (
            <span key={source} className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-xs capitalize text-muted">{source}</span>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between text-xs text-muted">
          <span>Evidence confidence</span>
          <span className="tabular-nums">{Math.round(project.confidence)}%</span>
        </div>
        <Progress value={project.confidence} ariaLabel={`${project.name} evidence confidence`} />
      </div>
    </article>
  );
}

function AdditionalSkills({ skills, tone }: { skills: string[]; tone: "success" | "warning" }) {
  if (!skills.length) return null;
  const tagClass = tone === "success"
    ? "border-success/25 bg-success/8 text-success-light"
    : "border-warning/25 bg-warning/8 text-warning-light";
  return (
    <details className="group mt-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-medium text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
        Show {skills.length} more
        <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="flex flex-wrap gap-1.5 pb-1">
        {skills.map((skill) => <span key={skill} className={`rounded-md border px-2 py-1 text-xs ${tagClass}`}>{skill}</span>)}
      </div>
    </details>
  );
}

function ScoreDiagnostics({ scores }: { scores: PortfolioScore[] }) {
  return (
    <div className="grid border-t border-ui md:grid-cols-2">
      {scores.map((item, index) => (
        <article key={item.id} className={`border-b border-ui py-4 md:px-5 ${index % 2 === 0 ? "md:border-r md:pl-0" : "md:pr-0"}`}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-medium text-foreground">{item.label}</h3>
            <span className={`text-lg font-semibold tabular-nums ${scoreTone(item.score)}`}>{Math.round(item.score)}</span>
          </div>
          <Progress value={item.score} ariaLabel={`${item.label} score`} className="mt-3" />
          <p className="mt-3 text-xs leading-5 text-muted">{item.why}</p>
          <p className="mt-2 text-xs leading-5 text-muted"><span className="font-medium">Evidence:</span> {item.evidence.slice(0, 2).join("; ")}</p>
          <p className="mt-2 text-xs leading-5 text-success-light"><span className="font-medium">Expected improvement:</span> {item.expectedImprovement}</p>
        </article>
      ))}
    </div>
  );
}

function RecommendationRow({
  item,
  pendingDecision,
  disabled,
  onDecision,
}: {
  item: StoredPortfolioRecommendation;
  pendingDecision: RecommendationDecision | null;
  disabled: boolean;
  onDecision: (item: StoredPortfolioRecommendation, decision: RecommendationDecision) => void;
}) {
  return (
    <article className="py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-medium text-foreground">{item.title}</h3>
            <StatusBadge label={item.priority} tone={priorityTone(item.priority)} />
            <span className="text-xs capitalize text-muted">{humanize(item.category)}</span>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{item.why}</p>
        </div>
        {item.status === "pending" ? (
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
            <RecommendationActions item={item} pendingDecision={pendingDecision} disabled={disabled} onDecision={onDecision} />
          </div>
        ) : (
          <StatusBadge label={item.status} tone={item.status === "approved" ? "success" : "muted"} />
        )}
      </div>
      <dl className="mt-4 grid gap-4 text-xs leading-5 sm:grid-cols-3">
        <div><dt className="font-medium text-muted">Evidence</dt><dd className="mt-1 text-muted">{item.evidence.join("; ")}</dd></div>
        <div><dt className="font-medium text-muted">Expected impact</dt><dd className="mt-1 text-muted">{item.expectedImpact}</dd></div>
        <div><dt className="font-medium text-muted">Effort</dt><dd className="mt-1 capitalize text-muted">{item.difficulty} / {item.estimatedTime}</dd></div>
      </dl>
    </article>
  );
}

function RecommendationActions({
  item,
  pendingDecision,
  disabled,
  onDecision,
}: {
  item: StoredPortfolioRecommendation;
  pendingDecision: RecommendationDecision | null;
  disabled: boolean;
  onDecision: (item: StoredPortfolioRecommendation, decision: RecommendationDecision) => void;
}) {
  return (
    <>
      <Button
        variant="secondary"
        pending={pendingDecision === "rejected"}
        pendingLabel="Saving decision"
        disabled={disabled}
        onClick={() => onDecision(item, "rejected")}
        aria-label={`Reject recommendation: ${item.title}`}
      >
        <X className="h-4 w-4" aria-hidden="true" />
        Reject
      </Button>
      <Button
        variant="primary"
        pending={pendingDecision === "approved"}
        pendingLabel="Saving decision"
        disabled={disabled}
        onClick={() => onDecision(item, "approved")}
        aria-label={`Approve recommendation: ${item.title}`}
      >
        <Check className="h-4 w-4" aria-hidden="true" />
        Approve plan
      </Button>
    </>
  );
}

function RuntimeAndHistory({ state }: { state: PortfolioIntelligenceState }) {
  const intelligence = state.intelligence;
  const lighthouse = intelligence.lighthouse;
  return (
    <div className="space-y-8">
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="portfolio-runtime-heading">
          <h3 id="portfolio-runtime-heading" className="text-sm font-semibold text-foreground">Runtime evidence</h3>
          <dl className="mt-3 divide-y divide-ui border-y border-ui">
            <RuntimeMetric label="Performance" value={formatScore(lighthouse.performance)} />
            <RuntimeMetric label="Accessibility" value={formatScore(lighthouse.accessibility)} />
            <RuntimeMetric label="Best practices" value={formatScore(lighthouse.bestPractices)} />
            <RuntimeMetric label="SEO" value={formatScore(lighthouse.seo)} />
            <RuntimeMetric label="Largest contentful paint" value={formatMilliseconds(lighthouse.metrics.largestContentfulPaintMs)} />
            <RuntimeMetric label="Cumulative layout shift" value={formatDecimal(lighthouse.metrics.cumulativeLayoutShift)} />
            <RuntimeMetric label="Core Web Vitals" value={humanize(lighthouse.coreWebVitals)} />
          </dl>
        </section>

        <section aria-labelledby="portfolio-opportunities-heading">
          <h3 id="portfolio-opportunities-heading" className="text-sm font-semibold text-foreground">Performance opportunities</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {lighthouse.opportunities.slice(0, 5).map((item) => (
              <article key={item.id} className="py-3">
                <p className="text-sm font-medium text-foreground">{item.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{item.description}</p>
              </article>
            ))}
            {!lighthouse.opportunities.length && <p className="py-5 text-sm text-muted">No PageSpeed opportunities are available for this analysis.</p>}
          </div>
        </section>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="portfolio-pages-heading">
          <h3 id="portfolio-pages-heading" className="text-sm font-semibold text-foreground">Crawled pages</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {intelligence.crawl.pages.map((page) => (
              <article key={page.url} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-ui px-2 py-1 text-xs capitalize text-muted">{humanize(page.type)}</span>
                    <p className="min-w-0 break-words text-sm font-medium text-foreground">{page.title ?? page.path}</p>
                  </div>
                  <p className="mt-1 break-all text-xs text-muted">{page.url}</p>
                </div>
                <p className="text-xs text-muted">{page.wordCount} words / {page.images} images / {page.responseMs} ms</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="portfolio-history-heading">
          <h3 id="portfolio-history-heading" className="text-sm font-semibold text-foreground">Analysis history</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {state.history.map((item) => (
              <article key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">v{item.versionNumber} / {safeHostname(item.url)}</p>
                  <p className="mt-1 font-mono text-xs text-muted">{formatAnalysisDate(item.generatedAt)}</p>
                </div>
                <span className="text-xl font-semibold tabular-nums text-foreground">{Math.round(item.score)}</span>
              </article>
            ))}
            {!state.history.length && <p className="py-5 text-sm text-muted">No prior analyses are available.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}

function RuntimeMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-3 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function Disclosure({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <details className="group border-t border-ui">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-medium text-foreground">{title}</span>
          <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="pb-6 pt-2">{children}</div>
    </details>
  );
}

function StatusBadge({ label, tone }: { label: string; tone: "danger" | "warning" | "info" | "success" | "muted" }) {
  const className = tone === "danger"
    ? "border-danger/30 bg-danger/8 text-danger-light"
    : tone === "warning"
      ? "border-warning/30 bg-warning/8 text-warning-light"
      : tone === "info"
        ? "border-info/30 bg-info/8 text-info-light"
        : tone === "success"
          ? "border-success/30 bg-success/8 text-success-light"
          : "border-ui bg-surface-raised text-muted";
  return <span className={`rounded-md border px-2 py-1 text-xs capitalize ${className}`}>{humanize(label)}</span>;
}

function portfolioHeadline(score: number): string {
  if (score >= 85) return "Strong public career evidence";
  if (score >= 70) return "Credible portfolio foundation";
  if (score >= 50) return "Developing recruiter readiness";
  return "Portfolio evidence needs attention";
}

function portfolioSummary(score: number, pending: number): string {
  if (!pending) return "The current analysis has no unresolved recommendations. Verify the evidence and refresh after your next website update.";
  if (score >= 85) return `${pending} focused ${pending === 1 ? "improvement remains" : "improvements remain"} before the portfolio is ready for another verification pass.`;
  if (score >= 70) return `The core site is credible. Review ${pending} evidence-backed ${pending === 1 ? "improvement" : "improvements"} to make the work easier for recruiters to verify.`;
  return `Important public evidence is missing or difficult to inspect. Start with the highest-impact recommendation below.`;
}

function renderingLabel(value: "static" | "rendered" | "unavailable"): string {
  if (value === "rendered") return "rendered public content";
  if (value === "static") return "server-returned public content";
  return "rendered content unavailable";
}

function priorityRank(priority: StoredPortfolioRecommendation["priority"]): number {
  if (priority === "critical") return 4;
  if (priority === "high") return 3;
  if (priority === "medium") return 2;
  return 1;
}

function priorityTone(priority: StoredPortfolioRecommendation["priority"]): "danger" | "warning" | "info" | "muted" {
  if (priority === "critical") return "danger";
  if (priority === "high") return "warning";
  if (priority === "medium") return "info";
  return "muted";
}

function pendingDecision(busy: string | null, recommendationId: string): RecommendationDecision | null {
  if (busy === `${recommendationId}:approved`) return "approved";
  if (busy === `${recommendationId}:rejected`) return "rejected";
  return null;
}

function scoreTone(score: number): string {
  if (score >= 75) return "text-success-light";
  if (score >= 50) return "text-warning-light";
  return "text-danger-light";
}

function formatAnalysisDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Saved analysis";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function formatScore(value: number | null): string {
  return value == null ? "Unavailable" : `${Math.round(value)}/100`;
}

function formatMilliseconds(value: number | null): string {
  return value == null ? "Unavailable" : `${Math.round(value)} ms`;
}

function formatDecimal(value: number | null): string {
  return value == null ? "Unavailable" : value.toFixed(3);
}

function humanize(value: string): string {
  return value.replaceAll("_", " ");
}

function safeHostname(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return value;
  }
}
