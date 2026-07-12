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
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Page, PageHeader } from "@/components/ui/page";
import { buildCareerPriorities, getCareerLaunchState, type CareerLaunchState } from "@/lib/career-launch";
import { ensureAppUser } from "@/lib/users";
import { getSubscriptionPlan } from "@/lib/pricing";

export default async function DashboardOverview() {
  const [user, session] = await Promise.all([ensureAppUser(), auth()]);
  const plan = user?.current_plan ?? "free";
  const [configuredPlan, state] = await Promise.all([
    getSubscriptionPlan(plan),
    session.userId ? getCareerLaunchState(session.userId) : Promise.resolve(emptyState()),
  ]);
  const priorities = buildCareerPriorities(state);
  const readySignals = [state.resume.ready, state.linkedin.ready, state.github.connected].filter(Boolean).length;

  return (
    <Page>
      <PageHeader
        title={`Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}.`}
        description="Build credible career evidence, then spend time on the improvement with the highest hiring impact."
        actions={
          <span className="rounded-full border border-ui bg-surface-raised px-3 py-1.5 text-xs text-muted">
            Plan: <span className="font-medium text-brand-light">{configuredPlan?.name ?? plan}</span>
          </span>
        }
      />

      <section className="mt-8 border-y border-ui py-6" aria-labelledby="profile-title">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <h2 id="profile-title" className="text-xl font-semibold text-balance">Your career profile</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              Resume and LinkedIn tell your story. GitHub supplies technical proof recruiters can inspect.
            </p>
          </div>
          <ProfileCompletion ready={readySignals} />
        </div>

        <div className="mt-6 grid border-t border-ui lg:grid-cols-3 lg:divide-x lg:divide-ui">
          <ProfileSignal
            href="/dashboard/checker"
            icon={FileCheck2}
            title="Resume"
            ready={state.resume.ready}
            readyText={`Base Resume v${state.resume.version ?? 1}`}
            pendingText="Foundation needed"
            description={state.resume.ready
              ? "The canonical source for reports, tailoring, applications, and career guidance."
              : "Upload once to create the source used by every Resume workflow."}
            score={state.resume.score}
            detail={state.resume.updatedAt ? `Updated ${formatDate(state.resume.updatedAt)}` : null}
            action={state.resume.ready ? (state.resume.score == null ? "Analyze Resume" : "Open Resume Report") : "Upload Resume"}
          />
          <ProfileSignal
            href="/dashboard/linkedin"
            icon={Contact}
            title="LinkedIn"
            ready={state.linkedin.ready}
            readyText="Analysis ready"
            pendingText="Not analyzed"
            description="Check positioning, search keywords, profile completeness, and consistency with your Resume."
            score={state.linkedin.score}
            action={state.linkedin.ready ? "Open LinkedIn Report" : "Analyze LinkedIn"}
          />
          <ProfileSignal
            href="/dashboard/github"
            icon={Code2}
            title="GitHub"
            ready={state.github.connected}
            readyText="Evidence connected"
            pendingText="Optional evidence"
            description="Verify projects, technical depth, documentation quality, and the skills behind your claims."
            score={state.github.score}
            action={state.github.connected ? "Open GitHub Report" : "Review GitHub"}
          />
        </div>
      </section>

      <section className="mt-10 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]" aria-labelledby="priorities-title">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-info" aria-hidden="true" />
            <h2 id="priorities-title" className="text-lg font-semibold">Where to focus next</h2>
          </div>
          <p className="mt-1 text-sm text-muted">Ordered from your saved evidence and current scores.</p>

          {priorities.length > 0 ? (
            <ol className="mt-4 divide-y divide-ui border-y border-ui">
              {priorities.map((item, index) => (
                <li key={item.id} className="grid gap-4 py-5 sm:grid-cols-[32px_minmax(0,1fr)_auto] sm:items-center">
                  <span className="text-sm font-semibold tabular-nums text-brand-light" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="font-semibold text-balance">{item.title}</h3>
                      <span className={item.impact === "High" ? "text-xs font-medium text-warning-light" : "text-xs font-medium text-muted"}>
                        {item.impact} impact
                      </span>
                    </div>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">{item.why}</p>
                  </div>
                  <Link
                    href={item.href}
                    className={buttonStyles({ variant: index === 0 ? "primary" : "secondary", size: "sm", className: "h-11 w-fit sm:ml-3 sm:h-8" })}
                  >
                    {item.action}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4 flex items-start gap-3 border-y border-ui py-6">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
              <div>
                <h3 className="font-semibold">Your core profile is in good shape</h3>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                  Keep your Resume, LinkedIn, and GitHub evidence current as your experience changes.
                </p>
              </div>
            </div>
          )}
        </div>

        <Card as="aside" className="h-fit p-6" aria-labelledby="guidance-title">
          <CalendarCheck2 className="h-6 w-6 text-brand-light" aria-hidden="true" />
          <h2 id="guidance-title" className="mt-5 text-lg font-semibold text-balance">Need a human review?</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            Book a focused 1:1 for Resume, LinkedIn, GitHub, career direction, and a practical learning roadmap.
          </p>
          <div className="mt-5 flex items-end gap-2 border-t border-ui pt-5">
            <span className="text-2xl font-semibold tabular-nums">{"\u20b9"}500</span>
            <span className="pb-1 text-xs text-muted">one-time</span>
          </div>
          <Link href="/dashboard/guidance" className={buttonStyles({ className: "mt-5 min-h-11 w-full" })}>
            Book Career Launch 1:1<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <p className="mt-3 text-xs leading-5 text-subtle">Focused guidance and an action plan. No placement guarantees.</p>
        </Card>
      </section>
    </Page>
  );
}

function ProfileCompletion({ ready }: { ready: number }) {
  const percent = Math.round((ready / 3) * 100);
  return (
    <div className="w-full max-w-64" aria-label={`${ready} of 3 career profile signals ready`}>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="font-medium text-foreground">{ready}/3 signals ready</span>
        <span className="tabular-nums text-muted">{percent}%</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-valuenow={ready} aria-valuemin={0} aria-valuemax={3}>
        <div className="h-full rounded-full bg-info transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function ProfileSignal({ href, icon: Icon, title, ready, readyText, pendingText, description, score, detail, action }: {
  href: string;
  icon: LucideIcon;
  title: string;
  ready: boolean;
  readyText: string;
  pendingText: string;
  description: string;
  score: number | null;
  detail?: string | null;
  action: string;
}) {
  const StatusIcon = ready ? CheckCircle2 : CircleDashed;
  return (
    <article className="min-w-0 py-5 lg:px-6 lg:first:pl-0 lg:last:pr-0">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Icon className="h-5 w-5 text-brand-light" aria-hidden="true" />
          <h3 className="font-semibold">{title}</h3>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs ${ready ? "text-success-light" : "text-muted"}`}>
          <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {ready ? readyText : pendingText}
        </span>
      </div>
      <p className="mt-3 min-h-12 text-sm leading-6 text-muted">{description}</p>
      <div className="mt-3 flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle">
        {score != null && <span><strong className="font-semibold text-foreground">{score}/100</strong> latest score</span>}
        {detail && <span>{detail}</span>}
        {score == null && !detail && <span>{ready ? "Ready for the next review" : "No saved evidence yet"}</span>}
      </div>
      <Link href={href} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand-light transition-colors hover:text-foreground">
        {action}<ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  );
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function emptyState(): CareerLaunchState {
  return {
    resume: { ready: false, version: null, score: null, reportId: null, updatedAt: null },
    linkedin: { ready: false, score: null },
    github: { connected: false, score: null },
  };
}
