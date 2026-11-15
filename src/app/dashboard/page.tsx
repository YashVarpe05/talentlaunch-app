import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarCheck2,
  CheckCircle2,
  CircleDashed,
  Code2,
  Contact,
  FileCheck2,
  Network,
  Target,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Alert, Progress } from "@/components/ui/feedback";
import { CareerPlan } from "@/components/dashboard/career-plan";
import { Page, PageHeader } from "@/components/ui/page";
import {
  buildCareerPriorities,
  getCareerLaunchState,
  type CareerLaunchState,
  type CareerPriority,
} from "@/lib/career-launch";
import { ensureAppUser } from "@/lib/users";
import { getSubscriptionPlan } from "@/lib/pricing";

export default async function DashboardOverview() {
  const [user, session] = await Promise.all([ensureAppUser(), auth()]);
  const plan = user?.current_plan ?? "free";
  const [configuredPlan, state] = await Promise.all([
    getSubscriptionPlan(plan),
    session.userId ? loadCareerLaunchState(session.userId) : Promise.resolve(emptyState()),
  ]);
  const firstName = user?.name?.split(" ")[0] ?? null;
  const planName = configuredPlan?.name ?? plan;

  if (!state) {
    return <OverviewUnavailable firstName={firstName} planName={planName} />;
  }

  const priorities = buildCareerPriorities(state);
  const primaryPriority = priorities[0] ?? null;
  const followUps = priorities.slice(1);
  const activeSources = [state.resume.ready, state.linkedin.ready, state.github.connected].filter(Boolean).length;
  const unavailableSources = [
    !state.resume.available,
    !state.linkedin.available,
    !state.github.available,
  ].filter(Boolean).length;
  const sourceProgressLabel = unavailableSources > 0
    ? `${activeSources} active, ${unavailableSources} temporarily unavailable`
    : `${activeSources} of 3 sources active`;
  const hasUnavailableSignals = unavailableSources > 0 || !state.resume.scoreAvailable;
  const evidenceCoverage = Math.round((activeSources / 3) * 100);
  const strongestSignal = getStrongestSignal(state);
  const progressItems = buildProgressItems(state);
  const evidenceSources: DashboardEvidenceSource[] = [
    {
      id: "resume",
      href: "/dashboard/checker",
      icon: FileCheck2,
      title: "Resume",
      status: !state.resume.available
        ? "Unavailable"
        : state.resume.ready
          ? `Base Resume v${state.resume.version ?? 1}`
          : "Foundation needed",
      tone: !state.resume.available ? "warning" : state.resume.ready ? "success" : "brand",
      value: sourceScoreValue(state.resume.score, state.resume.available && state.resume.scoreAvailable),
      scored: state.resume.available && state.resume.scoreAvailable && state.resume.score != null,
      detail: state.resume.updatedAt ? `Updated ${formatDate(state.resume.updatedAt)}` : "Primary career record",
      destination: "Open Resume",
    },
    {
      id: "linkedin",
      href: "/dashboard/linkedin",
      icon: Contact,
      title: "LinkedIn",
      status: !state.linkedin.available ? "Unavailable" : state.linkedin.ready ? "Analysis ready" : "Not analyzed",
      tone: !state.linkedin.available ? "warning" : state.linkedin.ready ? "success" : "brand",
      value: sourceScoreValue(state.linkedin.score, state.linkedin.available),
      scored: state.linkedin.available && state.linkedin.score != null,
      detail: state.linkedin.ready ? "Recruiter positioning ready" : "Professional story",
      destination: "Open LinkedIn",
    },
    {
      id: "github",
      href: "/dashboard/github",
      icon: Code2,
      title: "GitHub",
      status: !state.github.available ? "Unavailable" : state.github.connected ? "Evidence connected" : "Optional source",
      tone: !state.github.available ? "warning" : state.github.connected ? "success" : "neutral",
      value: sourceScoreValue(state.github.score, state.github.available),
      scored: state.github.available && state.github.score != null,
      detail: state.github.connected ? "Technical proof connected" : "Project evidence",
      destination: "Open GitHub",
    },
    {
      id: "applications",
      href: "/dashboard/applications",
      icon: BriefcaseBusiness,
      title: "Applications",
      status: "Workspace",
      tone: "neutral",
      value: "Role context",
      scored: false,
      detail: "Jobs, variants, and follow-ups",
      destination: "Open Applications",
    },
  ];

  // ui-stagger reveals each top-level section in sequence on load
  // (no-ops under prefers-reduced-motion — see globals.css).
  return (
    <Page className="ui-stagger pb-16">
      <PageHeader
        eyebrow="Your career, in one place"
        title="Career overview"
        description={firstName
          ? `${firstName}, keep one career mission in focus and move the evidence that matters now.`
          : "Keep one career mission in focus and move the evidence that matters now."}
        actions={
          <span className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-ui bg-surface-raised px-3 text-xs shadow-[inset_0_1px_0_rgb(255_255_255/0.035)]" aria-label={`Current plan: ${planName}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            <span className="text-muted">Current plan</span>
            <span className="font-medium text-brand-light">{planName}</span>
          </span>
        }
      />

      <section
        className="mt-8 overflow-hidden rounded-lg border border-ui bg-surface/35 shadow-card xl:grid xl:grid-cols-[minmax(340px,0.82fr)_minmax(0,1.18fr)]"
        aria-label="Career Mission and next action"
        data-testid="dashboard-mission-center"
      >
        <MissionSummary
          activeSources={activeSources}
          coverage={evidenceCoverage}
          sourceProgressLabel={sourceProgressLabel}
          strongestSignal={strongestSignal}
          primaryPriority={primaryPriority}
          hasUnavailableSignals={hasUnavailableSignals}
          coreProfileReady={state.resume.ready && state.linkedin.ready}
        />
        <NextAction
          priority={primaryPriority}
          hasUnavailableSignals={hasUnavailableSignals}
          currentScore={getPriorityScore(primaryPriority, state)}
        />
      </section>

      <section className="mt-10" aria-labelledby="evidence-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="evidence-title" className="text-lg font-semibold text-balance">Career evidence</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted text-pretty">
              Resume, LinkedIn, and GitHub build one connected profile. Applications add the role context.
            </p>
          </div>
          <span className="inline-flex min-h-8 w-fit items-center gap-2 rounded-md border border-ui bg-surface px-2.5 text-xs text-muted">
            <Network className="h-3.5 w-3.5 text-brand-light" aria-hidden="true" />
            One profile, four workspaces
          </span>
        </div>

        <div
          className="mt-5 overflow-hidden rounded-lg border border-ui bg-surface/25"
          data-testid="dashboard-evidence-ledger"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui bg-surface-raised/45 px-4 py-3 sm:px-5">
            <span className="text-xs font-medium text-foreground">Unified evidence coverage</span>
            <Progress value={activeSources} max={3} label={sourceProgressLabel} className="w-full sm:w-72" />
          </div>
          <div className="grid gap-px bg-ui md:grid-cols-2 xl:grid-cols-4">
            {evidenceSources.map((source) => <EvidenceSource key={source.id} source={source} />)}
          </div>
        </div>
      </section>

      <CareerPlan />
      <RecentProgress items={progressItems} />

      <section className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start" aria-labelledby="follow-up-title">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CircleDashed className="h-4 w-4 text-info" aria-hidden="true" />
            <h2 id="follow-up-title" className="text-lg font-semibold">After that</h2>
          </div>
          <p className="mt-1 text-sm text-muted">A short queue that refreshes as your saved evidence changes.</p>

          {followUps.length > 0 ? (
            <ol className="mt-4 divide-y divide-ui border-y border-ui">
              {followUps.map((item, index) => (
                <li key={item.id} className="grid gap-3 py-5 transition-colors duration-150 hover:bg-surface-elevated/35 motion-reduce:transition-none sm:grid-cols-[32px_minmax(0,1fr)_auto] sm:items-center sm:px-4">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs font-semibold tabular-nums text-brand-light" aria-hidden="true">
                    {String(index + 2).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="font-semibold text-balance">{item.title}</h3>
                      <span className={item.impact === "High" ? "text-xs font-medium text-warning-light" : "text-xs font-medium text-muted"}>
                        {item.impact} impact
                      </span>
                    </div>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-muted text-pretty">{item.why}</p>
                  </div>
                  <Link
                    href={item.href}
                    className={buttonStyles({ variant: "secondary", size: "sm", className: "group h-11 w-full sm:ml-3 sm:h-8 sm:w-fit" })}
                  >
                    {item.action}<ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4 flex items-start gap-3 border-y border-ui py-5" role="status">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
              <div>
                <h3 className="font-semibold">No additional actions queued</h3>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                  {primaryPriority
                    ? "Complete the priority above. New recommendations will appear when your saved evidence changes."
                    : "No urgent fixes are waiting. Keep your evidence current as your experience changes."}
                </p>
              </div>
            </div>
          )}
        </div>

        <GuidanceCard />
      </section>
    </Page>
  );
}

type StrongestSignal = { label: string; score: number } | null;

function MissionSummary({ activeSources, coverage, sourceProgressLabel, strongestSignal, primaryPriority, hasUnavailableSignals, coreProfileReady }: {
  activeSources: number;
  coverage: number;
  sourceProgressLabel: string;
  strongestSignal: StrongestSignal;
  primaryPriority: CareerPriority | null;
  hasUnavailableSignals: boolean;
  coreProfileReady: boolean;
}) {
  const status = hasUnavailableSignals
    ? "Some signals need a refresh"
    : coreProfileReady
      ? "Core profile active"
      : activeSources > 0
        ? "Profile in progress"
        : "Foundation not started";

  return (
    <section className="bg-surface/55 p-5 sm:p-6 lg:p-7" aria-labelledby="career-mission-title" data-testid="dashboard-career-health">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-brand-light" aria-hidden="true" />
          <h2 id="career-mission-title" className="text-sm font-semibold">Career Mission</h2>
        </div>
        <Link href="/dashboard/career" className="group inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-brand-light transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 motion-reduce:transition-none">
          Open Career Mission<ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-6 flex items-center gap-5">
        <CoverageDial value={coverage} />
        <div className="min-w-0">
          <p className="text-xl font-semibold leading-7 text-balance">{status}</p>
          <p className="mt-1 text-sm leading-6 text-muted">{sourceProgressLabel}</p>
          <p className="mt-2 max-w-sm text-xs leading-5 text-subtle">Your mission combines readiness, evidence gaps, and the next useful milestone.</p>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md bg-ui">
        <div className="bg-surface px-3 py-3">
          <dt className="text-[11px] text-subtle">Strongest signal</dt>
          <dd className="mt-1 text-sm font-medium text-foreground">
            {strongestSignal ? `${strongestSignal.label} - ${strongestSignal.score}/100` : "No score yet"}
          </dd>
        </div>
        <div className="bg-surface px-3 py-3">
          <dt className="text-[11px] text-subtle">Current focus</dt>
          <dd className="mt-1 text-sm font-medium text-foreground">{getPriorityArea(primaryPriority)}</dd>
        </div>
      </dl>
    </section>
  );
}

function CoverageDial({ value }: { value: number }) {
  return (
    <span
      className="relative grid h-24 w-24 shrink-0 place-items-center rounded-full shadow-[0_0_0_1px_rgb(255_255_255/0.05),0_6px_22px_-8px_rgb(91_155_230/0.55)]"
      // Brand → accent sweep across the filled arc (matches ScoreGauge), then
      // a flat track for the remainder.
      style={{
        background: `conic-gradient(var(--brand) 0%, var(--brand-accent) ${value}%, var(--surface-raised) ${value}%)`,
      }}
      role="img"
      aria-label={`Evidence coverage ${value}%`}
    >
      <span className="absolute inset-1.5 rounded-full bg-surface" aria-hidden="true" />
      <span className="relative flex flex-col items-center">
        <span className="text-2xl font-semibold tabular-nums leading-none text-foreground">{value}%</span>
        <span className="mt-1 text-[10px] uppercase tracking-wide text-subtle">coverage</span>
      </span>
    </span>
  );
}

function NextAction({ priority, hasUnavailableSignals, currentScore }: {
  priority: CareerPriority | null;
  hasUnavailableSignals: boolean;
  currentScore: number | null;
}) {
  const blocked = priority == null && hasUnavailableSignals;
  const complete = priority == null && !blocked;
  const Icon = blocked ? TriangleAlert : complete ? CheckCircle2 : Target;
  const title = blocked ? "Some evidence could not be refreshed" : priority?.title ?? "Your core evidence is ready";
  const why = blocked
    ? "Your saved data has not changed. Review the source status below and try again when the unavailable connection recovers."
    : priority?.why ?? "Resume, LinkedIn, and GitHub meet the current quality thresholds. Review your unified profile for new conflicts or evidence.";
  const href = blocked ? "/dashboard" : priority?.href ?? "/dashboard/career";
  const action = blocked ? "Retry dashboard" : priority?.action ?? "Review career profile";
  const tone = blocked
    ? "border-warning/30 bg-warning/10 text-warning-light"
    : complete
      ? "border-success/30 bg-success/10 text-success-light"
      : "border-brand/30 bg-brand/10 text-brand-light";

  return (
    <section
      className="relative overflow-hidden border-t border-ui bg-surface-elevated/75 p-5 sm:p-6 lg:p-7 xl:border-l xl:border-t-0"
      aria-labelledby="next-action-title"
      data-testid="dashboard-next-action"
    >
      <span className="absolute inset-y-0 left-0 w-px bg-brand/70 shadow-[0_0_12px_rgb(91_155_230/0.7)]" aria-hidden="true" />
      {/* Soft brand wash so the primary action reads as the lit focal point. */}
      <span
        className="pointer-events-none absolute -left-24 -top-24 h-56 w-56 rounded-full bg-brand/10 blur-3xl"
        aria-hidden="true"
      />
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`inline-flex h-10 w-10 items-center justify-center rounded-md border ${tone}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-mono text-[10px] font-medium uppercase text-brand-light">Next best action</p>
            <p className="mt-0.5 text-xs text-muted">One focused move, based on saved evidence</p>
          </div>
        </div>
        <span className={`inline-flex min-h-7 items-center whitespace-nowrap rounded-md border px-2 text-xs font-medium ${blocked || priority?.impact === "High" ? "border-warning/20 bg-warning/8 text-warning-light" : complete ? "border-success/20 bg-success/8 text-success-light" : "border-ui bg-surface-raised text-muted"}`}>
          {blocked ? "Refresh needed" : priority ? `${priority.impact} impact` : "On track"}
        </span>
      </div>

      <div className="mt-5 min-w-0">
        <h2 id="next-action-title" className="max-w-2xl text-2xl font-semibold leading-8 text-balance">{title}</h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted text-pretty">{why}</p>
      </div>

      <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <dl className="order-2 flex flex-wrap gap-x-8 gap-y-3 sm:order-1">
          {currentScore != null && (
            <div>
              <dt className="text-[11px] text-subtle">Current score</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">{currentScore}/100</dd>
            </div>
          )}
          <div>
            <dt className="text-[11px] text-subtle">Expected impact</dt>
            <dd className="mt-1 text-sm font-semibold text-foreground">{blocked ? "Restore signals" : priority?.impact ?? "Maintain quality"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-subtle">Focus</dt>
            <dd className="mt-1 text-sm font-semibold text-foreground">{getPriorityArea(priority)}</dd>
          </div>
        </dl>
        <Link href={href} prefetch={!blocked} className={buttonStyles({ variant: blocked ? "secondary" : "primary", size: "lg", className: "group order-1 w-full shrink-0 sm:order-2 sm:w-fit" })}>
          {action}<ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

type DashboardEvidenceSource = {
  id: "resume" | "linkedin" | "github" | "applications";
  href: string;
  icon: LucideIcon;
  title: string;
  status: string;
  tone: "success" | "warning" | "brand" | "neutral";
  value: string;
  /** True when `value` is a real score. Placeholders ("Not scored yet") are
   *  rendered quieter so actual data — not its absence — leads the eye. */
  scored: boolean;
  detail: string;
  destination: string;
};

function EvidenceSource({ source }: { source: DashboardEvidenceSource }) {
  const Icon = source.icon;
  const tone = source.tone === "success"
    ? "border-success/20 bg-success/8 text-success-light"
    : source.tone === "warning"
      ? "border-warning/20 bg-warning/8 text-warning-light"
      : source.tone === "brand"
        ? "border-brand/20 bg-brand/8 text-brand-light"
        : "border-ui bg-surface-raised text-muted";
  return (
    <Link
      href={source.href}
      className="group min-w-0 bg-surface/85 p-4 transition-[background-color,box-shadow] duration-150 hover:bg-surface-elevated hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.035)] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/45 motion-reduce:transition-none sm:p-5"
      aria-label={`${source.destination}. ${source.status}. ${source.value}.`}
    >
      <article className="flex h-full min-h-32 flex-col">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><Icon className="h-4.5 w-4.5" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">{source.title}</h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-subtle">{source.detail}</p>
          </div>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-subtle transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-light motion-reduce:transition-none" aria-hidden="true" />
        </div>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-5">
          {/* A real score is the loudest thing in the cell; an empty state must
              never out-shout the source label above it. */}
          <span
            className={source.scored
              ? "text-lg font-semibold tabular-nums text-foreground"
              : "text-sm font-normal tabular-nums text-subtle"}
          >
            {source.value}
          </span>
          <span className={`inline-flex min-h-7 items-center rounded-md border px-2 text-xs ${tone}`}>{source.status}</span>
        </div>
      </article>
    </Link>
  );
}

type DashboardProgressItem = {
  id: "resume" | "linkedin" | "github";
  title: string;
  detail: string;
  status: "complete" | "next" | "optional" | "warning";
  icon: LucideIcon;
};

function RecentProgress({ items }: { items: DashboardProgressItem[] }) {
  return (
    <section className="mt-10" aria-labelledby="recent-progress-title" data-testid="dashboard-recent-progress">
      <div>
        <h2 id="recent-progress-title" className="text-lg font-semibold">Mission progress</h2>
        <p className="mt-1 text-sm text-muted">A compact view of what is ready, what needs attention, and what remains optional.</p>
      </div>
      <div className="relative mt-5">
        <span className="absolute left-[16.666%] right-[16.666%] top-4 hidden h-px bg-ui md:block" aria-hidden="true" />
        <ol className="relative grid gap-5 md:grid-cols-3">
          {items.map((item) => {
            const Icon = item.icon;
            const tone = item.status === "complete"
              ? "border-success/25 bg-success/10 text-success-light"
              : item.status === "warning"
                ? "border-warning/25 bg-warning/10 text-warning-light"
                : item.status === "next"
                  ? "border-brand/25 bg-brand/10 text-brand-light"
                  : "border-ui bg-surface-raised text-muted";
            const statusLabel = item.status === "complete"
              ? "Complete"
              : item.status === "warning"
                ? "Unavailable"
                : item.status === "next"
                  ? "Next"
                  : "Optional";

            return (
              <li key={item.id} className="flex gap-3 md:block md:pr-5">
                <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${tone}`} aria-hidden="true">
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 md:mt-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-sm font-semibold">{item.title}</h3>
                    <span className="text-[11px] text-subtle">{statusLabel}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted">{item.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function GuidanceCard() {
  return (
    <aside className="h-fit border-y border-ui bg-surface/25 py-4 sm:px-5 xl:px-0" aria-labelledby="guidance-title" data-testid="dashboard-guidance">
      <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-6 xl:block xl:px-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light"><CalendarCheck2 className="h-4 w-4" aria-hidden="true" /></span>
            <h2 id="guidance-title" className="text-lg font-semibold text-balance">Need a human review?</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted text-pretty">
            Book a focused 1:1 for Resume, LinkedIn, GitHub, career direction, and a practical learning roadmap.
          </p>
        </div>
        {/* Price + CTA read as one block \u2014 no divider between them. */}
        <div className="mt-4 sm:mt-0 xl:mt-4">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums leading-none text-foreground">{"\u20b9"}500</span>
            <span className="text-xs text-muted">one-time</span>
          </div>
          <Link href="/dashboard/guidance" className={buttonStyles({ variant: "primary", className: "mt-3 min-h-11 w-full whitespace-nowrap" })}>
            Book Career Launch 1:1<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <p className="mt-3 border-t border-ui pt-3 text-xs leading-5 text-subtle xl:px-5">Focused guidance and an action plan. No placement guarantees.</p>
    </aside>
  );
}

function OverviewUnavailable({ firstName, planName }: { firstName: string | null; planName: string }) {
  return (
    <Page className="pb-12">
      <PageHeader
        title="Career overview"
        description={firstName
          ? `${firstName}, your career evidence and next recommended action will appear here.`
          : "Your career evidence and next recommended action will appear here."}
        actions={
          <span className="inline-flex min-h-9 items-center gap-2 rounded-md border border-brand/20 bg-brand/8 px-3 text-xs" aria-label={`Current plan: ${planName}`}>
            <span className="text-muted">Plan</span>
            <span className="font-medium text-brand-light">{planName}</span>
          </span>
        }
      />
      <Alert tone="warning" title="Career signals are temporarily unavailable" className="mt-8 max-w-3xl">
        <p>We could not load your saved Resume, LinkedIn, and GitHub status. Your data has not been changed.</p>
        <Link href="/dashboard" className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-4 w-fit" })}>
          Try again<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </Alert>
    </Page>
  );
}

async function loadCareerLaunchState(userId: string): Promise<CareerLaunchState | null> {
  try {
    return await getCareerLaunchState(userId);
  } catch (error) {
    console.error("[dashboard] career launch state unavailable:", error instanceof Error ? error.message : "Unknown error");
    return null;
  }
}

function sourceScoreValue(score: number | null, available: boolean): string {
  if (!available) return "Score unavailable";
  if (score == null) return "Not scored yet";
  const label = score >= 80 ? "Strong" : score >= 60 ? "Improving" : "Needs attention";
  return `${score}/100 ${label}`;
}

function getStrongestSignal(state: CareerLaunchState): StrongestSignal {
  const candidates = [
    state.resume.available && state.resume.scoreAvailable && state.resume.score != null
      ? { label: "Resume", score: state.resume.score }
      : null,
    state.linkedin.available && state.linkedin.score != null
      ? { label: "LinkedIn", score: state.linkedin.score }
      : null,
    state.github.available && state.github.score != null
      ? { label: "GitHub", score: state.github.score }
      : null,
  ].filter((item): item is Exclude<StrongestSignal, null> => item != null);

  return candidates.sort((a, b) => b.score - a.score)[0] ?? null;
}

function getPriorityScore(priority: CareerPriority | null, state: CareerLaunchState): number | null {
  if (!priority) return null;
  if (priority.id.startsWith("resume_")) return state.resume.score;
  if (priority.id.startsWith("linkedin_")) return state.linkedin.score;
  if (priority.id.startsWith("github_")) return state.github.score;
  return null;
}

function getPriorityArea(priority: CareerPriority | null): string {
  if (!priority) return "Profile review";
  if (priority.id.startsWith("resume_")) return "Resume readiness";
  if (priority.id.startsWith("linkedin_")) return "LinkedIn positioning";
  return "GitHub evidence";
}

function buildProgressItems(state: CareerLaunchState): DashboardProgressItem[] {
  return [
    !state.resume.available
      ? { id: "resume", title: "Resume status unavailable", detail: "Your saved Resume has not been changed.", status: "warning", icon: FileCheck2 }
      : state.resume.ready
        ? { id: "resume", title: "Base Resume ready", detail: state.resume.updatedAt ? `Updated ${formatDate(state.resume.updatedAt)}` : "Available for analysis and tailoring.", status: "complete", icon: FileCheck2 }
        : { id: "resume", title: "Create your Base Resume", detail: "Start the career profile used across TalentLaunch.", status: "next", icon: FileCheck2 },
    !state.linkedin.available
      ? { id: "linkedin", title: "LinkedIn status unavailable", detail: "Try the analysis again when the source recovers.", status: "warning", icon: Contact }
      : state.linkedin.ready
        ? { id: "linkedin", title: "LinkedIn analysis ready", detail: "Recruiter positioning is available for review.", status: "complete", icon: Contact }
        : { id: "linkedin", title: "Analyze LinkedIn", detail: "Check public positioning against your Resume.", status: "next", icon: Contact },
    !state.github.available
      ? { id: "github", title: "GitHub status unavailable", detail: "This optional source can be reviewed later.", status: "warning", icon: Code2 }
      : state.github.connected
        ? { id: "github", title: "GitHub evidence connected", detail: "Project proof is contributing to your profile.", status: "complete", icon: Code2 }
        : { id: "github", title: "GitHub remains optional", detail: "Connect it when technical proof supports your goals.", status: "optional", icon: Code2 },
  ];
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function emptyState(): CareerLaunchState {
  return {
    resume: { available: true, scoreAvailable: true, ready: false, version: null, score: null, reportId: null, updatedAt: null },
    linkedin: { available: true, ready: false, score: null },
    github: { available: true, connected: false, score: null },
  };
}
