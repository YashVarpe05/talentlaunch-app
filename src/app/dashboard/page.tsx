import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  CircleDashed,
  Code2,
  Contact,
  FileCheck2,
  Target,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Progress } from "@/components/ui/feedback";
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

  return (
    <Page className="pb-12">
      <PageHeader
        title={`Welcome${firstName ? `, ${firstName}` : ""}.`}
        description="Your strongest evidence and the single action most likely to improve recruiter confidence."
        actions={
          <span className="inline-flex min-h-9 items-center gap-2 rounded-md border border-brand/20 bg-brand/8 px-3 text-xs" aria-label={`Current plan: ${planName}`}>
            <span className="text-muted">Plan</span>
            <span className="font-medium text-brand-light">{planName}</span>
          </span>
        }
      />

      <NextAction priority={primaryPriority} hasUnavailableSignals={hasUnavailableSignals} />

      <section className="mt-10" aria-labelledby="evidence-title">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(240px,300px)] md:items-end">
          <div>
            <h2 id="evidence-title" className="text-xl font-semibold text-balance">Career evidence</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted text-pretty">
              Resume and LinkedIn establish your story. GitHub is optional technical proof, not a requirement.
            </p>
          </div>
          <Progress value={activeSources} max={3} label={sourceProgressLabel} className="w-full" />
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <ProfileSignal
            href="/dashboard/checker"
            icon={FileCheck2}
            title="Resume"
            available={state.resume.available}
            scoreAvailable={state.resume.scoreAvailable}
            ready={state.resume.ready}
            readyText={`Base Resume v${state.resume.version ?? 1}`}
            pendingText="Foundation needed"
            description={state.resume.ready
              ? "Canonical source for reports, tailoring, applications, and career guidance."
              : "Upload once to create the source used by every Resume workflow."}
            score={state.resume.score}
            detail={state.resume.updatedAt ? `Updated ${formatDate(state.resume.updatedAt)}` : null}
            destination="Open Resume"
          />
          <ProfileSignal
            href="/dashboard/linkedin"
            icon={Contact}
            title="LinkedIn"
            available={state.linkedin.available}
            scoreAvailable={state.linkedin.available}
            ready={state.linkedin.ready}
            readyText="Analysis ready"
            pendingText="Not analyzed"
            description="Positioning, recruiter search keywords, completeness, and consistency with your Resume."
            score={state.linkedin.score}
            destination="Open LinkedIn"
          />
          <ProfileSignal
            href="/dashboard/github"
            icon={Code2}
            title="GitHub"
            available={state.github.available}
            scoreAvailable={state.github.available}
            ready={state.github.connected}
            readyText="Evidence connected"
            pendingText="Optional source"
            description="Inspectable projects, documentation quality, technical depth, and proof behind skills."
            score={state.github.score}
            destination="Open GitHub"
          />
        </div>
      </section>

      <section className="mt-10 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start" aria-labelledby="follow-up-title">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CircleDashed className="h-4 w-4 text-info" aria-hidden="true" />
            <h2 id="follow-up-title" className="text-lg font-semibold">After that</h2>
          </div>
          <p className="mt-1 text-sm text-muted">A short queue that refreshes as your saved evidence changes.</p>

          {followUps.length > 0 ? (
            <ol className="mt-4 divide-y divide-ui overflow-hidden rounded-lg border border-ui bg-surface/40">
              {followUps.map((item, index) => (
                <li key={item.id} className="grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-surface-elevated/55 motion-reduce:transition-none sm:grid-cols-[32px_minmax(0,1fr)_auto] sm:items-center sm:px-5 sm:py-5">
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
            <div className="mt-4 flex items-start gap-3 rounded-lg border border-ui bg-surface/40 p-5" role="status">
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

function NextAction({ priority, hasUnavailableSignals }: { priority: CareerPriority | null; hasUnavailableSignals: boolean }) {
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
    <section className="mt-8 grid gap-5 overflow-hidden rounded-lg border border-brand/20 bg-surface-elevated px-5 py-5 shadow-[inset_0_1px_0_rgb(255_255_255_/_0.03)] sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center" aria-labelledby="next-action-title">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`inline-flex h-7 w-7 items-center justify-center rounded-md border ${tone}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="font-mono text-[10px] font-medium uppercase text-brand-light">Next best action</p>
          <span className={`rounded-md border px-2 py-1 text-xs font-medium ${blocked || priority?.impact === "High" ? "border-warning/20 bg-warning/8 text-warning-light" : complete ? "border-success/20 bg-success/8 text-success-light" : "border-ui bg-surface-raised text-muted"}`}>
            {blocked ? "Refresh needed" : priority ? `${priority.impact} impact` : "On track"}
          </span>
        </div>
        <h2 id="next-action-title" className="mt-4 text-xl font-semibold text-balance sm:text-[22px]">{title}</h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted text-pretty">{why}</p>
      </div>
      <Link href={href} prefetch={!blocked} className={buttonStyles({ variant: blocked ? "secondary" : "primary", size: "lg", className: "group w-full sm:w-fit" })}>
        {action}<ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
      </Link>
    </section>
  );
}

function ProfileSignal({ href, icon: Icon, title, available, scoreAvailable, ready, readyText, pendingText, description, score, detail, destination }: {
  href: string;
  icon: LucideIcon;
  title: string;
  available: boolean;
  scoreAvailable: boolean;
  ready: boolean;
  readyText: string;
  pendingText: string;
  description: string;
  score: number | null;
  detail?: string | null;
  destination: string;
}) {
  const StatusIcon = !available ? TriangleAlert : ready ? CheckCircle2 : CircleDashed;
  const scoreStatus = describeScore(score);
  const statusText = !available ? "Temporarily unavailable" : ready ? readyText : pendingText;
  return (
    <Link href={href} className="group min-w-0 rounded-lg border border-ui bg-surface p-4 transition-[border-color,background-color,transform] duration-150 hover:-translate-y-0.5 hover:border-ui-strong hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/45 motion-reduce:transform-none motion-reduce:transition-none sm:p-5" aria-label={`${destination}. ${statusText}.`}>
      <article className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-4 md:flex-col md:gap-3 xl:flex-row xl:gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><Icon className="h-4.5 w-4.5" /></span>
            <h3 className="font-semibold">{title}</h3>
          </div>
          <span className={`inline-flex min-h-7 items-center gap-1.5 rounded-md border px-2 text-xs md:w-fit ${!available ? "border-warning/20 bg-warning/8 text-warning-light" : ready ? "border-success/20 bg-success/8 text-success-light" : "border-ui bg-surface-raised text-muted"}`}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {statusText}
          </span>
        </div>
        <p className="mt-4 text-sm leading-6 text-muted text-pretty md:min-h-[72px] xl:min-h-12">{description}</p>
        <div className="mt-auto flex min-h-14 flex-wrap items-end justify-between gap-3 border-t border-ui pt-4 text-xs text-muted">
          <div>
            <span className="block text-[11px] text-subtle">Profile score</span>
          {!available
            ? <span className="mt-1 block font-medium text-warning-light">Source status unavailable</span>
            : !scoreAvailable
              ? <span className="mt-1 block font-medium text-muted">Score temporarily unavailable</span>
              : score != null
                ? <span className="mt-1 block"><strong className={`text-lg font-semibold tabular-nums ${scoreStatus.className}`}>{score}</strong><span className="text-subtle">/100</span> <span className="ml-1">{scoreStatus.label}</span></span>
                : <span className="mt-1 block font-medium text-muted">Not scored yet</span>}
            {detail && <span className="mt-1 block text-subtle">{detail}</span>}
          </div>
          <span className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand-light transition-colors group-hover:text-foreground">
            {destination}<ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
          </span>
        </div>
      </article>
    </Link>
  );
}

function GuidanceCard() {
  return (
    <Card as="aside" className="h-fit p-5 sm:p-6" aria-labelledby="guidance-title">
      <div className="sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-6 xl:block">
        <div>
          <span className="flex h-10 w-10 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light"><CalendarCheck2 className="h-5 w-5" aria-hidden="true" /></span>
          <h2 id="guidance-title" className="mt-4 text-lg font-semibold text-balance">Need a human review?</h2>
          <p className="mt-2 text-sm leading-6 text-muted text-pretty">
            Book a focused 1:1 for Resume, LinkedIn, GitHub, career direction, and a practical learning roadmap.
          </p>
        </div>
        <div className="mt-5 sm:mt-0 xl:mt-5">
          <div className="flex items-end gap-2 border-t border-ui pt-5 sm:border-t-0 sm:pt-0 xl:border-t xl:pt-5">
            <span className="text-2xl font-semibold tabular-nums">{"\u20b9"}500</span>
            <span className="pb-1 text-xs text-muted">one-time</span>
          </div>
          <Link href="/dashboard/guidance" className={buttonStyles({ className: "mt-4 min-h-11 w-full whitespace-nowrap" })}>
            Book Career Launch 1:1<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <p className="mt-4 border-t border-ui pt-4 text-xs leading-5 text-subtle">Focused guidance and an action plan. No placement guarantees.</p>
    </Card>
  );
}

function OverviewUnavailable({ firstName, planName }: { firstName: string | null; planName: string }) {
  return (
    <Page className="pb-12">
      <PageHeader
        title={`Welcome${firstName ? `, ${firstName}` : ""}.`}
        description="Your career evidence and next recommended action will appear here."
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

function describeScore(score: number | null): { label: string; className: string } {
  if (score == null) return { label: "Not scored", className: "text-muted" };
  if (score >= 80) return { label: "Strong", className: "text-success-light" };
  if (score >= 60) return { label: "Improving", className: "text-warning-light" };
  return { label: "Needs attention", className: "text-danger-light" };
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
