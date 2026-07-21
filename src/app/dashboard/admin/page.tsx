import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CircleAlert,
  CodeXml,
  CreditCard,
  Database,
  IndianRupee,
  LockKeyhole,
  Plug,
  ScrollText,
  Settings2,
  UserCheck,
  Users,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { buttonStyles } from "@/components/ui/button";
import { getCurrentAdmin } from "@/lib/admin";
import { getAdminOverview } from "@/lib/admin-users";
import { getProjectUnlockPricing, listIntegrationAdminViews } from "@/lib/admin-config";
import { AdminCharts } from "@/components/admin/admin-charts";
import {
  POSTGREST_NOTIFICATION_QUEUE_SQL,
  POSTGREST_SCHEMA_RELOAD_SQL,
  RESUME_CHECKER_MIGRATION_PATH,
} from "@/lib/checker-db-readiness";
import { getCheckerPersistenceStatus } from "@/lib/resume-checker-persistence";
import { getAdminResumeAnalytics, type AdminResumeAnalytics } from "@/lib/admin-resume-analytics";
import { getAdminCareerAnalytics, type AdminCareerAnalytics } from "@/lib/admin-career-analytics";
import { getAiUsageOverview, type AiUsageOverview } from "@/lib/admin-ai";
import { getAdminLinkedInAnalytics, type AdminLinkedInAnalytics } from "@/lib/admin-linkedin-analytics";
import { getAdminProfileSyncAnalytics, type AdminProfileSyncAnalytics } from "@/lib/admin-profile-sync-analytics";
import { getAdminPortfolioAnalytics, type AdminPortfolioAnalytics } from "@/lib/admin-portfolio-analytics";
import { getAdminApplicationAnalytics, type AdminApplicationAnalytics } from "@/lib/admin-application-analytics";

export default async function AdminOverviewPage() {
  const admin = await getCurrentAdmin();
  if (!admin) return null;

  const [overview, pricing, integrations, checkerPersistence, resumeAnalytics, careerAnalytics, linkedinAnalytics, portfolioAnalytics, profileSyncAnalytics, applicationAnalytics, aiUsage] = await Promise.all([
    getAdminOverview(),
    getProjectUnlockPricing(),
    listIntegrationAdminViews(),
    getCheckerPersistenceStatus(),
    getAdminResumeAnalytics(),
    getAdminCareerAnalytics(),
    getAdminLinkedInAnalytics(),
    getAdminPortfolioAnalytics(),
    getAdminProfileSyncAnalytics(),
    getAdminApplicationAnalytics(),
    getAiUsageOverview("24h"),
  ]);

  const configuredIntegrations = integrations.filter((item) =>
    Object.values(item.values).some((value) => value.configured),
  ).length;
  const aiTokens = aiUsage.metrics.tokensIn + aiUsage.metrics.tokensOut;
  const aiSuccessRate = aiUsage.metrics.attempts
    ? Math.round((aiUsage.metrics.successes / aiUsage.metrics.attempts) * 100)
    : 0;
  const attentionCount = Number(!checkerPersistence.available)
    + Number(!aiUsage.ready)
    + Number(integrations.length > 0 && configuredIntegrations < integrations.length);

  return (
    <div className="space-y-10 pb-8">
      <section aria-labelledby="operations-overview-title">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="operations-overview-title" className="text-lg font-semibold text-foreground">Operations overview</h2>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
              Account activity, settled revenue, AI usage, and readiness from the current production data sources.
            </p>
          </div>
          <StatusLabel
            tone={attentionCount > 0 ? "warning" : "success"}
            label={attentionCount > 0
              ? `${attentionCount} tracked ${attentionCount === 1 ? "system needs" : "systems need"} attention`
              : "Tracked systems ready"}
          />
        </div>
        <dl className="mt-5 grid gap-px overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <PrimaryMetric icon={<Users />} label="Total users" value={overview.users} detail={`${overview.admins} administrator accounts`} />
          <PrimaryMetric icon={<UserCheck />} label="Active users" value={overview.activeUsers} detail="Current active account status" />
          <PrimaryMetric icon={<IndianRupee />} label="Settled revenue" value={`Rs ${Math.round(overview.revenuePaise / 100).toLocaleString("en-IN")}`} detail="Successful payments only" />
          <PrimaryMetric icon={<CreditCard />} label="Successful payments" value={overview.successfulPayments} detail={`${overview.totalPayments} total payment records`} />
          <PrimaryMetric icon={<Bot />} label="AI requests (24h)" value={aiUsage.metrics.requests} detail={`${aiSuccessRate}% successful attempts`} />
          <PrimaryMetric icon={<Plug />} label="Integrations" value={`${configuredIntegrations}/${integrations.length}`} detail="Configured provider groups" />
        </dl>
      </section>

      <section aria-labelledby="supporting-metrics-title">
        <SectionHeading
          id="supporting-metrics-title"
          title="Operational activity"
          description="Supporting counts for billing, project delivery, and administrative oversight."
        />
        <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ui bg-ui lg:grid-cols-4">
          <CompactMetric label="Project unlocks" value={overview.projectUnlocks} />
          <CompactMetric label="Projects pushed" value={overview.generatedProjects} />
          <CompactMetric label="Payment records" value={overview.totalPayments} />
          <CompactMetric label="Pending payments" value={overview.pendingPayments} />
          <CompactMetric label="Failed payments" value={overview.failedPayments} tone={overview.failedPayments > 0 ? "danger" : "default"} />
          <CompactMetric label="ARPU" value={`Rs ${Math.round(overview.averageRevenuePerUserPaise / 100).toLocaleString("en-IN")}`} />
          <CompactMetric label="New paying users" value={overview.newPayingUsers} />
          <CompactMetric label="Audit events" value={overview.auditEvents} />
          <CompactMetric label="AI tokens (24h)" value={aiTokens.toLocaleString()} />
        </dl>
      </section>

      <section aria-labelledby="revenue-activity-title">
        <SectionHeading
          id="revenue-activity-title"
          title="Revenue and activity"
          description="Settled payment trends and the latest events recorded across TalentLaunch."
          actionHref="/dashboard/admin/payments"
          actionLabel="Open payments"
        />
        <div className="mt-5 grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,0.8fr)]">
          <div>
            <AdminCharts
              revenueByDay={overview.revenueByDay}
              revenueByWeek={overview.revenueByWeek}
              revenueByMonth={overview.revenueByMonth}
              revenueByYear={overview.revenueByYear}
              newPayingUsersByDay={overview.newPayingUsersByDay}
              signupTrend={overview.signupTrend}
              pushTrend={overview.pushTrend}
              revenueByPlan={overview.revenueByPlan}
              subscriptionCounts={overview.subscriptionCounts}
              showOperationalTrends={false}
            />
          </div>

          <Card className="flex h-[348px] flex-col p-5 sm:p-6">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-brand-light" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">Live telemetry</h3>
              </div>
              <p className="mt-1 text-xs leading-5 text-muted">Latest recorded events across users, payments, and projects.</p>
            </div>
            <div className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1 scrollbar-thin" aria-label="Recent platform events">
              {overview.recentEvents.map((evt) => (
                <article key={evt.id} className="flex flex-col gap-1 border-b border-ui pb-3 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${
                      evt.type === "payment"
                        ? evt.status === "successful" ? "border-success/25 bg-success/8 text-success-light" : "border-danger/25 bg-danger/8 text-danger-light"
                        : evt.type === "user"
                          ? "border-brand/25 bg-brand/8 text-brand-light"
                          : evt.type === "push"
                            ? "border-info/25 bg-info/8 text-info-light"
                            : evt.type === "unlock"
                              ? "border-warning/25 bg-warning/8 text-warning-light"
                              : "border-ui bg-surface-raised text-muted"
                    }`}>
                      {evt.type === "payment" ? `PAYMENT (${evt.status})` : evt.type}
                    </span>
                    <time dateTime={evt.createdAt} className="font-mono text-[10px] text-subtle">
                      {new Date(evt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </div>
                  <p className="text-xs leading-5 text-foreground">{evt.message}</p>
                  {evt.userEmail && (
                    <p className="truncate font-mono text-[10px] text-subtle">{evt.userEmail}</p>
                  )}
                </article>
              ))}
              {overview.recentEvents.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                  <ScrollText className="h-5 w-5 text-subtle" aria-hidden="true" />
                  <p className="mt-2 text-sm font-medium text-foreground">No recent events</p>
                  <p className="mt-1 text-xs text-muted">New user, payment, and project activity will appear here.</p>
                </div>
              )}
            </div>
          </Card>
        </div>
      </section>

      <section aria-labelledby="system-readiness-title">
        <SectionHeading
          id="system-readiness-title"
          title="System readiness"
          description="Configuration and persistence checks are shown as reported; unavailable sources are never represented as zero."
        />
        <Card className="mt-5 divide-y divide-ui overflow-hidden">
          <HealthRow
            icon={<Plug />}
            title="Provider integrations"
            detail={integrations.length > 0
              ? `${configuredIntegrations} of ${integrations.length} provider groups have at least one configured value.`
              : "No provider groups were returned by the configuration service."}
            status={integrations.length === 0 ? "No sources" : configuredIntegrations === integrations.length ? "Configured" : "Setup needed"}
            tone={integrations.length === 0 ? "neutral" : configuredIntegrations === integrations.length ? "success" : "warning"}
            href="/dashboard/admin/integrations"
          />
          <HealthRow
            icon={<Database />}
            title="Checker History"
            detail={checkerPersistence.available
              ? "Saved reports, reopened drafts, and exported report paths are available."
              : checkerPersistence.warning ?? "Saved reports are currently running in session-only mode."}
            status={checkerPersistence.available ? "Ready" : "Action needed"}
            tone={checkerPersistence.available ? "success" : "warning"}
            href="/dashboard/admin/integrations"
          />
          <HealthRow
            icon={<Bot />}
            title="AI telemetry"
            detail={aiUsage.ready
              ? `${aiUsage.metrics.requests.toLocaleString()} requests and ${aiTokens.toLocaleString()} tokens recorded in the last 24 hours.`
              : aiUsage.error ?? "AI telemetry is unavailable."}
            status={aiUsage.ready ? "Reporting" : "Unavailable"}
            tone={aiUsage.ready ? "success" : "danger"}
            href="/dashboard/admin/ai"
          />
          <HealthRow
            icon={<LockKeyhole />}
            title="Project unlock pricing"
            detail={`${pricing.currency === "INR" ? "Rs" : pricing.currency} ${Math.round(pricing.amount / 100).toLocaleString("en-IN")} is the current global target price.`}
            status="Active"
            tone="neutral"
            href="/dashboard/admin/pricing"
          />
          <HealthRow
            icon={<CodeXml />}
            title="Project library"
            detail="Upload templates, assign targets, and inspect the source files available to users."
            status="Manage"
            tone="neutral"
            href="/dashboard/admin/projects"
          />
        </Card>
        {!checkerPersistence.available && <CheckerHistoryPanel persistence={checkerPersistence} />}
      </section>

      <AnalyticsGroup
        title="Candidate outcomes"
        description="Product signals that show whether users are improving their career materials and application readiness."
      >
        <ResumeIntelligencePanel analytics={resumeAnalytics} />
        <CareerAnalyticsPanel analytics={careerAnalytics} />
        <ApplicationAnalyticsPanel analytics={applicationAnalytics} />
      </AnalyticsGroup>

      <AnalyticsGroup
        title="Profile evidence"
        description="Coverage and consistency across the profile sources that support a candidate's career claims."
      >
        <LinkedInAnalyticsPanel analytics={linkedinAnalytics} />
        <PortfolioAnalyticsPanel analytics={portfolioAnalytics} />
        <ProfileSyncAnalyticsPanel analytics={profileSyncAnalytics} />
      </AnalyticsGroup>

      <AnalyticsGroup
        title="Platform intelligence"
        description="Provider usage and cost signals for the AI systems supporting TalentLaunch workflows."
      >
        <AiUsageOverviewPanel usage={aiUsage} />
      </AnalyticsGroup>
    </div>
  );
}

type StatusTone = "success" | "warning" | "danger" | "neutral";

function StatusLabel({ tone, label }: { tone: StatusTone; label: string }) {
  const toneClasses = {
    success: "border-success/25 bg-success/8 text-success-light",
    warning: "border-warning/25 bg-warning/8 text-warning-light",
    danger: "border-danger/25 bg-danger/8 text-danger-light",
    neutral: "border-ui bg-surface-raised text-muted",
  }[tone];
  const Icon = tone === "success" ? CheckCircle2 : tone === "neutral" ? Settings2 : CircleAlert;

  return (
    <span className={`inline-flex min-h-9 items-center gap-2 rounded-md border px-3 text-xs font-medium ${toneClasses}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

function PrimaryMetric({ icon, label, value, detail }: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  detail: string;
}) {
  return (
    <div className="min-w-0 bg-surface px-4 py-4 sm:px-5 sm:py-5">
      <div className="flex items-center justify-between gap-3">
        <dt className="text-xs font-medium text-muted">{label}</dt>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
          {icon}
        </span>
      </div>
      <dd className="mt-3 min-w-0 text-2xl font-semibold tabular-nums text-foreground">{value}</dd>
      <p className="mt-1 text-xs leading-5 text-subtle">{detail}</p>
    </div>
  );
}

function CompactMetric({ label, value, tone = "default" }: {
  label: string;
  value: ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-1 text-lg font-semibold tabular-nums ${tone === "danger" ? "text-danger-light" : "text-foreground"}`}>
        {value}
      </dd>
    </div>
  );
}

function SectionHeading({ id, title, description, actionHref, actionLabel }: {
  id: string;
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 id={id} className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">{description}</p>
      </div>
      {actionHref && actionLabel && (
        <Link href={actionHref} className={buttonStyles({ variant: "secondary", size: "sm" })}>
          {actionLabel}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function HealthRow({ icon, title, detail, status, tone, href }: {
  icon: ReactNode;
  title: string;
  detail: string;
  status: string;
  tone: StatusTone;
  href: string;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-4 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center sm:px-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs leading-5 text-muted">{detail}</p>
      </div>
      <div className="col-start-2 sm:col-auto sm:justify-self-end">
        <StatusLabel tone={tone} label={status} />
      </div>
      <Link href={href} className={buttonStyles({ variant: "ghost", size: "sm", className: "col-start-2 w-fit sm:col-auto" })} aria-label={`Open ${title}`}>
        Open
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

function AnalyticsGroup({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const id = `${title.toLowerCase().replaceAll(" ", "-")}-title`;
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id} title={title} description={description} />
      <div className="mt-5 divide-y divide-ui border-y border-ui">{children}</div>
    </section>
  );
}

function AnalyticsPanelHeading({ title, description, href, actionLabel }: {
  title: string;
  description: string;
  href: string;
  actionLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">{description}</p>
      </div>
      <Link href={href} className={buttonStyles({ variant: "secondary", size: "sm" })}>
        {actionLabel}
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

function ResumeIntelligencePanel({ analytics }: { analytics: AdminResumeAnalytics }) {
  const maxIssue = Math.max(...analytics.commonIssues.map((item) => item.count), 1);
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="Resume intelligence" description="Checker quality, common issues, improvement, job match, and feature usage from saved reports." href="/dashboard/checker" actionLabel="Open checker" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the checker history migration to enable resume analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <ResumeMetric label="Reports" value={analytics.totalReports} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Average score" value={`${analytics.averageScore}%`} /><ResumeMetric label="Average JD match" value={analytics.averageJobMatch == null ? "-" : `${analytics.averageJobMatch}%`} /><ResumeMetric label="Average improvement" value={`${analytics.averageImprovement >= 0 ? "+" : ""}${analytics.averageImprovement} pts`} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-ui bg-surface p-5"><h4 className="text-sm font-medium text-foreground">Most common issues</h4><div className="mt-4 space-y-3">{analytics.commonIssues.map((item) => <div key={item.id}><div className="flex justify-between gap-3 text-xs"><span className="text-foreground">{item.label}</span><span className="text-subtle">{item.count}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-raised"><div className="h-full bg-danger-light" style={{ width: `${Math.max(4, item.count / maxIssue * 100)}%` }} /></div></div>)}{analytics.commonIssues.length === 0 && <p className="text-xs text-subtle">No saved issues yet.</p>}</div></div>
        <div className="rounded-lg border border-ui bg-surface p-5"><h4 className="text-sm font-medium text-foreground">Category averages</h4><div className="mt-4 grid gap-3 sm:grid-cols-2">{analytics.categoryAverages.map((item) => <div key={item.id} className="rounded-lg border border-ui bg-control p-3"><p className="text-xs text-muted">{item.label}</p><p className="mt-1 text-lg font-semibold text-foreground">{item.averageScore}%</p></div>)}{analytics.categoryAverages.length === 0 && <p className="text-xs text-subtle">No category data yet.</p>}</div></div>
      </div>
      <div className="mt-4 rounded-lg border border-ui bg-surface p-5"><div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium text-foreground">14-day score trend</h4><span className="text-xs text-subtle">Daily average from saved reports</span></div><div className="mt-4 grid h-32 grid-cols-14 items-end gap-1" aria-label="Resume score trend">{analytics.scoreTrend.map((point) => <div key={point.date} className="flex h-full min-w-0 items-end" title={`${point.date}: ${point.averageScore}% from ${point.reports} report(s)`}><div className={`w-full rounded-t-sm ${point.reports ? "bg-brand" : "bg-surface-raised"}`} style={{ height: `${point.reports ? Math.max(4, point.averageScore) : 2}%` }} /></div>)}</div></div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">{analytics.featureUsage.map((item) => <span key={item.id} className="rounded-lg border border-ui px-3 py-1.5">{item.label}: {item.count}</span>)}<span className="rounded-lg border border-ui px-3 py-1.5">Improved users: {analytics.improvedUsers}</span></div>
    </section>
  );
}

function ResumeMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-ui bg-surface p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function CareerAnalyticsPanel({ analytics }: { analytics: AdminCareerAnalytics }) {
  const maxGap = Math.max(...analytics.commonGaps.map((item) => item.count), 1);
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="Career intelligence" description="Role demand, evidence gaps, recommendations, and profile progress from saved snapshots." href="/dashboard/career" actionLabel="Open career dashboard" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the Career Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><ResumeMetric label="Snapshots" value={analytics.totalSnapshots} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Average career score" value={`${analytics.averageCareerScore}%`} /><ResumeMetric label="Average progress" value={`${analytics.averageProgress >= 0 ? "+" : ""}${analytics.averageProgress} pts`} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="rounded-lg border border-ui bg-surface p-5"><h4 className="text-sm font-medium text-foreground">Most common gaps</h4><div className="mt-4 space-y-3">{analytics.commonGaps.map((item) => <div key={item.id}><div className="flex justify-between gap-3 text-xs"><span className="text-foreground">{item.label}</span><span className="text-subtle">{item.count}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-raised"><div className="h-full bg-warning-light" style={{ width: `${Math.max(4, item.count / maxGap * 100)}%` }} /></div></div>)}{!analytics.commonGaps.length && <p className="text-xs text-subtle">No gap data yet.</p>}</div></div>
        <AnalyticsList title="Target roles" items={analytics.requestedRoles} />
        <AnalyticsList title="Recommended skills" items={analytics.recommendedSkills} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">{analytics.projectTrends.map((item) => <span key={item.id} className="rounded-lg border border-ui px-3 py-1.5">{item.label}: {item.count}</span>)}{!analytics.projectTrends.length && <span>No project recommendation trend yet.</span>}</div>
    </section>
  );
}

function LinkedInAnalyticsPanel({ analytics }: { analytics: AdminLinkedInAnalytics }) {
  const maxSeo = Math.max(1, ...analytics.seoTrend.map((point) => point.averageSeoScore));
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="LinkedIn intelligence" description="Connection, completeness, branding issues, and recruiter-search visibility from user-owned imports." href="/dashboard/linkedin" actionLabel="Open LinkedIn workspace" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the LinkedIn Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <ResumeMetric label="Profile audits" value={analytics.totalAudits} />
        <ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} />
        <ResumeMetric label="Connection rate" value={`${analytics.connectionRate}%`} />
        <ResumeMetric label="Avg. completion" value={`${analytics.averageCompletion}%`} />
        <ResumeMetric label="Avg. branding" value={`${analytics.averageBranding}%`} />
        <ResumeMetric label="Avg. SEO" value={`${analytics.averageSeo}%`} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <AnalyticsList title="Common missing sections" items={analytics.commonMissingSections} />
        <AnalyticsList title="Common branding issues" items={analytics.commonBrandingIssues} />
        <div className="rounded-lg border border-ui bg-surface p-5">
          <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium text-foreground">14-day SEO trend</h4><span className="text-xs text-subtle">Daily average</span></div>
          <div className="mt-4 flex h-24 items-end gap-1" aria-label="LinkedIn SEO score trend">
            {analytics.seoTrend.map((point) => <div key={point.date} className="flex h-full min-w-0 flex-1 items-end" title={`${point.date}: ${point.averageSeoScore}% from ${point.audits} audit(s)`}><div className={point.audits ? "w-full rounded-t-sm bg-brand" : "w-full rounded-t-sm bg-surface-raised"} style={{ height: `${point.audits ? Math.max(4, point.averageSeoScore / maxSeo * 100) : 2}%` }} /></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function ProfileSyncAnalyticsPanel({ analytics }: { analytics: AdminProfileSyncAnalytics }) {
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="Unified profile sync" description="Versioned cross-platform profiles, conflicts, and user approval outcomes." href="/dashboard/career" actionLabel="Open profile sync" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the AI Profile Sync migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><ResumeMetric label="Users synced" value={analytics.usersSynced} /><ResumeMetric label="Profile versions" value={analytics.profileVersions} /><ResumeMetric label="Avg. completeness" value={`${analytics.averageCompleteness}%`} /><ResumeMetric label="Verified claims" value={analytics.verifiedClaims} /><ResumeMetric label="Needs evidence" value={analytics.needsEvidenceClaims} /><ResumeMetric label="Evidence confidence" value={`${analytics.averageEvidenceConfidence}%`} /><ResumeMetric label="Open conflicts" value={analytics.openConflicts} /><ResumeMetric label="Pending" value={analytics.pendingSuggestions} /><ResumeMetric label="Approved" value={analytics.approvedSuggestions} /><ResumeMetric label="Rejected" value={analytics.rejectedSuggestions} /></div>
    </section>
  );
}

function PortfolioAnalyticsPanel({ analytics }: { analytics: AdminPortfolioAnalytics }) {
  const maxScore = Math.max(1, ...analytics.trend.map((point) => point.averageScore));
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="Portfolio intelligence" description="Public evidence coverage, health scores, accessibility, SEO, and common improvements." href="/dashboard/portfolio" actionLabel="Open portfolio intelligence" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the Portfolio Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-7"><ResumeMetric label="Analyses" value={analytics.totalAnalyses} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Completion rate" value={`${analytics.completionRate}%`} /><ResumeMetric label="Avg. health" value={`${analytics.averageScore}%`} /><ResumeMetric label="Avg. SEO" value={`${analytics.averageSeo}%`} /><ResumeMetric label="Avg. accessibility" value={`${analytics.averageAccessibility}%`} /><ResumeMetric label="Verified projects/user" value={analytics.averageVerifiedProjects} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3"><AnalyticsList title="Common portfolio issues" items={analytics.commonIssues} /><AnalyticsList title="Most recommended improvements" items={analytics.commonRecommendations} /><div className="rounded-lg border border-ui bg-surface p-5"><div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium text-foreground">14-day health trend</h4><span className="text-xs text-subtle">Daily average</span></div><div className="mt-4 flex h-24 items-end gap-1" aria-label="Portfolio health score trend">{analytics.trend.map((point) => <div key={point.date} className="flex h-full min-w-0 flex-1 items-end" title={`${point.date}: ${point.averageScore}% from ${point.analyses} analysis`}><div className={point.analyses ? "w-full rounded-t-sm bg-success-light" : "w-full rounded-t-sm bg-surface-raised"} style={{ height: `${point.analyses ? Math.max(4, point.averageScore / maxScore * 100) : 2}%` }} /></div>)}</div></div></div>
    </section>
  );
}

function ApplicationAnalyticsPanel({ analytics }: { analytics: AdminApplicationAnalytics }) {
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="Application intelligence" description="Live pipeline outcomes, role demand, and Resume match performance." href="/dashboard/applications" actionLabel="Open applications" />
      {!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the Application Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <ResumeMetric label="Applications" value={analytics.total} />
        <ResumeMetric label="Users tracking" value={analytics.users} />
        <ResumeMetric label="Interview rate" value={`${analytics.interviewRate}%`} />
        <ResumeMetric label="Offer rate" value={`${analytics.offerRate}%`} />
        <ResumeMetric label="Avg. match" value={`${analytics.averageMatchScore}%`} />
        <ResumeMetric label="Avg. Resume match" value={`${analytics.averageResumeScore}%`} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <AnalyticsList title="Most applied companies" items={analytics.topCompanies} />
        <AnalyticsList title="Most applied roles" items={analytics.topRoles} />
        <AnalyticsList title="Most used Resume variants" items={analytics.topVariants} />
      </div>
    </section>
  );
}

function AiUsageOverviewPanel({ usage }: { usage: AiUsageOverview }) {
  const tokens = usage.metrics.tokensIn + usage.metrics.tokensOut;
  const successRate = usage.metrics.attempts ? Math.round(usage.metrics.successes / usage.metrics.attempts * 100) : 0;
  const maxTokens = Math.max(1, ...usage.timeline.map((point) => point.tokensIn + point.tokensOut));
  return (
    <section className="py-7">
      <AnalyticsPanelHeading title="AI and API usage" description="Last 24 hours of provider requests, token consumption, cost, and TalentLaunch feature events." href="/dashboard/admin/ai" actionLabel="Open AI dashboard" />
      {!usage.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">{usage.error}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><ResumeMetric label="AI requests" value={usage.metrics.requests} /><ResumeMetric label="Active AI users" value={usage.metrics.activeUsers} /><ResumeMetric label="Total tokens" value={tokens.toLocaleString()} /><ResumeMetric label="Success rate" value={`${successRate}%`} /><ResumeMetric label="Product events" value={usage.metrics.productEvents} /><ResumeMetric label="Estimated cost" value={`$${usage.metrics.estimatedCost.toFixed(4)}`} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="border-y border-ui py-4"><div className="flex items-center justify-between"><h4 className="text-sm font-medium text-foreground">Token timeline</h4><span className="text-xs text-subtle">Input + output</span></div><div className="mt-4 flex h-28 items-end gap-1">{usage.timeline.map((point) => { const pointTokens = point.tokensIn + point.tokensOut; return <div key={point.bucket} className="flex h-full min-w-0 flex-1 items-end" title={`${new Date(point.bucket).toLocaleString()}: ${pointTokens} tokens`}><div className="w-full bg-brand" style={{ height: `${Math.max(pointTokens ? 4 : 1, pointTokens / maxTokens * 100)}%` }} /></div>; })}{!usage.timeline.length && <p className="m-auto text-xs text-subtle">No token activity.</p>}</div></div>
        <div className="border-y border-ui py-4"><h4 className="text-sm font-medium text-foreground">Highest token users</h4><div className="mt-3 divide-y divide-ui">{usage.users.slice(0, 5).map((user) => <div key={user.userId ?? "system"} className="flex items-center justify-between gap-3 py-2 text-xs"><div className="min-w-0"><p className="truncate">{user.userId ? <Link href={`/dashboard/admin/users/${encodeURIComponent(user.userId)}`} className="text-brand-light hover:underline">{user.email ?? user.name}</Link> : "System"}</p><p className="text-[10px] text-subtle">{user.requests} requests | {user.productEvents} events</p></div><span className="font-medium tabular-nums text-foreground">{user.totalTokens.toLocaleString()}</span></div>)}{!usage.users.length && <p className="py-5 text-xs text-subtle">No user usage yet.</p>}</div></div>
      </div>
    </section>
  );
}

function AnalyticsList({ title, items }: { title: string; items: AdminCareerAnalytics["requestedRoles"] }) {
  return <Card className="p-5"><h4 className="text-sm font-medium">{title}</h4><div className="mt-4 divide-y divide-ui">{items.map((item) => <div key={item.id} className="flex items-center justify-between py-2 text-xs"><span>{item.label}</span><span className="text-subtle">{item.count}</span></div>)}{!items.length && <p className="text-xs text-subtle">No data yet.</p>}</div></Card>;
}

function CheckerHistoryPanel({
  persistence,
}: {
  persistence: Awaited<ReturnType<typeof getCheckerPersistenceStatus>>;
}) {
  const issues = [
    ...persistence.missingTables.map((name) => `Missing table: ${name}`),
    ...persistence.inaccessibleTables.map((name) => `Check grants/RLS: ${name}`),
    ...persistence.missingBuckets.map((name) => `Missing bucket: ${name}`),
    ...persistence.inaccessibleBuckets.map((name) => `Check bucket access: ${name}`),
  ];

  return (
    <Card className="mt-3 border-warning/25 bg-warning/5 p-5">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-foreground">Checker setup details</h4>
        <StatusLabel tone="warning" label="Action needed" />
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">
        {persistence.warning ?? "Saved checker reports are running in session-only mode."}
      </p>
      <div className="mt-4 space-y-3 text-xs leading-5 text-muted">
        {issues.length > 0 && (
          <ul className="grid gap-1 sm:grid-cols-2">
            {issues.map((issue) => (
              <li key={issue} className="flex gap-2">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-light" aria-hidden="true" />
                {issue}
              </li>
            ))}
          </ul>
        )}
        {persistence.configured ? (
          <>
            <p>
              Run <code>{RESUME_CHECKER_MIGRATION_PATH}</code> in Supabase SQL editor.
            </p>
            {persistence.missingTables.length > 0 && (
              <p>
                If the SQL already ran, run <code>{POSTGREST_SCHEMA_RELOAD_SQL}</code> and then{" "}
                <code>{POSTGREST_NOTIFICATION_QUEUE_SQL}</code>.
              </p>
            )}
          </>
        ) : (
          <p>Set the Supabase bootstrap env first, then re-run the checker DB readiness probe.</p>
        )}
      </div>
    </Card>
  );
}
