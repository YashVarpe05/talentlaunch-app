import Link from "next/link";
import { Card, StatCard } from "@/components/ui/card";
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

  return (
    <div className="space-y-6">
      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <MetricCard
          label="Total Users"
          value={overview.users}
          icon={
            <svg className="h-5 w-5 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
            </svg>
          }
          glowColor="rgba(56, 189, 248, 0.1)"
        />
        <MetricCard
          label="Active Users"
          value={overview.activeUsers}
          icon={
            <svg className="h-5 w-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          }
          glowColor="rgba(16, 185, 129, 0.1)"
        />
        <MetricCard
          label="Admins"
          value={overview.admins}
          icon={
            <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          }
          glowColor="rgba(99, 102, 241, 0.1)"
        />
        <MetricCard
          label="Unlocks"
          value={overview.projectUnlocks}
          icon={
            <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          }
          glowColor="rgba(245, 158, 11, 0.1)"
        />
        <MetricCard
          label="Projects Pushed"
          value={overview.generatedProjects}
          icon={
            <svg className="h-5 w-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
            </svg>
          }
          glowColor="rgba(192, 132, 252, 0.1)"
        />
        <MetricCard
          label="Successful Payments"
          value={overview.successfulPayments}
          icon={
            <svg className="h-5 w-5 text-pink-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          }
          glowColor="rgba(244, 63, 94, 0.1)"
        />
        <MetricCard
          label="Total Payments"
          value={overview.totalPayments}
          icon={
            <svg className="h-5 w-5 text-pink-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
            </svg>
          }
          glowColor="rgba(244, 63, 94, 0.1)"
        />
        <MetricCard
          label="Pending Payments"
          value={overview.pendingPayments}
          icon={
            <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
          glowColor="rgba(245, 158, 11, 0.1)"
        />
        <MetricCard
          label="Failed Payments"
          value={overview.failedPayments}
          icon={
            <svg className="h-5 w-5 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008M4.5 19.5h15L12 4.5l-7.5 15z" />
            </svg>
          }
          glowColor="rgba(251, 113, 133, 0.1)"
        />
        <MetricCard
          label="Total Revenue"
          value={`Rs ${Math.round(overview.revenuePaise / 100).toLocaleString("en-IN")}`}
          icon={
            <svg className="h-5 w-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M12 16v1M3 12a9 9 0 1118 0 9 9 0 01-18 0z" />
            </svg>
          }
          glowColor="rgba(16, 185, 129, 0.1)"
        />
        <MetricCard
          label="ARPU"
          value={`Rs ${Math.round(overview.averageRevenuePerUserPaise / 100).toLocaleString("en-IN")}`}
          icon={
            <svg className="h-5 w-5 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
            </svg>
          }
          glowColor="rgba(56, 189, 248, 0.1)"
        />
        <MetricCard
          label="New Paying Users"
          value={overview.newPayingUsers}
          icon={
            <svg className="h-5 w-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M18 7v4m0 0v4m0-4h4m-4 0h-4M6 20a6 6 0 1112 0H6z" />
            </svg>
          }
          glowColor="rgba(99, 102, 241, 0.1)"
        />
        <MetricCard
          label="Audit Events"
          value={overview.auditEvents}
          icon={
            <svg className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          }
          glowColor="rgba(156, 163, 175, 0.1)"
        />
      </div>

      <ResumeIntelligencePanel analytics={resumeAnalytics} />
      <CareerAnalyticsPanel analytics={careerAnalytics} />
      <LinkedInAnalyticsPanel analytics={linkedinAnalytics} />
      <PortfolioAnalyticsPanel analytics={portfolioAnalytics} />
      <ProfileSyncAnalyticsPanel analytics={profileSyncAnalytics} />
      <ApplicationAnalyticsPanel analytics={applicationAnalytics} />
      <AiUsageOverviewPanel usage={aiUsage} />

      {/* Analytics Trend & Live Telemetry Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Cols: Custom SVG Charts */}
        <div className="lg:col-span-2">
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
          />
        </div>

        {/* Right 1 Col: Live Activity Feed */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 shadow-xl flex flex-col h-[348px]">
          <div>
            <h3 className="text-sm font-semibold text-foreground/80">Live Telemetry</h3>
            <p className="mt-0.5 text-xs text-foreground/45">Real-time log of events across the network.</p>
          </div>
          <div className="mt-4 flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
            {overview.recentEvents.map((evt) => (
              <div key={evt.id} className="flex flex-col gap-1 border-b border-white/5 pb-2.5 last:border-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase ${
                    evt.type === "payment"
                      ? evt.status === "successful" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                      : evt.type === "user"
                        ? "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                        : evt.type === "push"
                          ? "bg-purple-500/10 text-purple-400 border border-purple-500/20"
                          : evt.type === "unlock"
                            ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                            : "bg-white/5 text-foreground/50 border border-white/10"
                  }`}>
                    {evt.type === "payment" ? `PAYMENT (${evt.status})` : evt.type}
                  </span>
                  <span className="font-mono text-[9px] text-foreground/35">
                    {new Date(evt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-foreground/75 leading-tight">{evt.message}</p>
                {evt.userEmail && (
                  <p className="text-[10px] text-foreground/35 font-mono truncate">{evt.userEmail}</p>
                )}
              </div>
            ))}
            {overview.recentEvents.length === 0 && (
              <div className="flex h-full items-center justify-center text-xs text-foreground/35">
                No recent activity logged.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Control Panels */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <PanelCard
          title="Project Unlock Pricing"
          href="/dashboard/admin/pricing"
          badge={<span className="rounded bg-brand/10 border border-brand/20 px-2 py-0.5 text-[10px] font-semibold text-brand-light">ACTIVE</span>}
        >
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight">
              {pricing.currency === "INR" ? "₹" : pricing.currency} {Math.round(pricing.amount / 100).toLocaleString("en-IN")}
            </span>
          </div>
          <p className="mt-2 text-xs text-foreground/45 leading-relaxed">
            Global target price for custom sandbox repo pushes. Configure base amount or currency overrides.
          </p>
        </PanelCard>

        <PanelCard
          title="System Integrations"
          href="/dashboard/admin/integrations"
          badge={
            <div className="flex items-center gap-1.5">
              <span className={`inline-block h-2 w-2 rounded-full ${configuredIntegrations === integrations.length ? "bg-emerald-400 animate-pulse" : "bg-amber-400 animate-pulse"}`} />
              <span className="text-[10px] font-semibold text-foreground/60">{configuredIntegrations}/{integrations.length} OK</span>
            </div>
          }
        >
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight">{configuredIntegrations}</span>
            <span className="text-sm text-foreground/45">configured</span>
          </div>
          <p className="mt-2 text-xs text-foreground/45 leading-relaxed">
            Telemetry adapters for LLMs (Anthropic, Gemini), Razorpay payments, and Clerk authentication credentials.
          </p>
        </PanelCard>

        <PanelCard
          title="Project Library"
          href="/dashboard/admin/projects"
          badge={<span className="rounded bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 text-[10px] font-semibold text-purple-300">SANDBOX</span>}
        >
          <div className="flex items-center gap-1.5 mt-1 text-sm text-foreground/60">
            <span>Upload templates, assign custom targets, and monitor source files.</span>
          </div>
          <span className="mt-4 inline-block text-xs font-semibold text-brand-light group-hover:underline">
            Manage templates →
          </span>
        </PanelCard>

        <CheckerHistoryPanel persistence={checkerPersistence} />
      </div>
    </div>
  );
}

function ResumeIntelligencePanel({ analytics }: { analytics: AdminResumeAnalytics }) {
  const maxIssue = Math.max(...analytics.commonIssues.map((item) => item.count), 1);
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">Resume intelligence</h3><p className="mt-1 text-sm text-foreground/45">Checker quality, common issues, improvement, job match, and feature usage from saved reports.</p></div><Link href="/dashboard/checker" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5">Open checker</Link></div>
      {!analytics.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">Apply the checker history migration to enable resume analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <ResumeMetric label="Reports" value={analytics.totalReports} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Average score" value={`${analytics.averageScore}%`} /><ResumeMetric label="Average JD match" value={analytics.averageJobMatch == null ? "-" : `${analytics.averageJobMatch}%`} /><ResumeMetric label="Average improvement" value={`${analytics.averageImprovement >= 0 ? "+" : ""}${analytics.averageImprovement} pts`} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5"><h4 className="text-sm font-medium">Most common issues</h4><div className="mt-4 space-y-3">{analytics.commonIssues.map((item) => <div key={item.id}><div className="flex justify-between text-xs"><span>{item.label}</span><span className="text-foreground/40">{item.count}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-rose-400" style={{ width: `${Math.max(4, item.count / maxIssue * 100)}%` }} /></div></div>)}{analytics.commonIssues.length === 0 && <p className="text-xs text-foreground/40">No saved issues yet.</p>}</div></div>
        <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5"><h4 className="text-sm font-medium">Category averages</h4><div className="mt-4 grid gap-3 sm:grid-cols-2">{analytics.categoryAverages.map((item) => <div key={item.id} className="border-l-2 border-sky-400/40 pl-3"><p className="text-xs text-foreground/50">{item.label}</p><p className="mt-1 text-lg font-semibold">{item.averageScore}%</p></div>)}{analytics.categoryAverages.length === 0 && <p className="text-xs text-foreground/40">No category data yet.</p>}</div></div>
      </div>
      <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.02] p-5"><div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium">14-day score trend</h4><span className="text-xs text-foreground/40">Daily average from saved reports</span></div><div className="mt-4 grid h-32 grid-cols-14 items-end gap-1" aria-label="Resume score trend">{analytics.scoreTrend.map((point) => <div key={point.date} className="flex h-full min-w-0 items-end" title={`${point.date}: ${point.averageScore}% from ${point.reports} report(s)`}><div className={`w-full rounded-t-sm ${point.reports ? "bg-sky-400" : "bg-white/8"}`} style={{ height: `${point.reports ? Math.max(4, point.averageScore) : 2}%` }} /></div>)}</div></div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-foreground/50">{analytics.featureUsage.map((item) => <span key={item.id} className="rounded-lg border border-white/10 px-3 py-1.5">{item.label}: {item.count}</span>)}<span className="rounded-lg border border-white/10 px-3 py-1.5">Improved users: {analytics.improvedUsers}</span></div>
    </section>
  );
}

function ResumeMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg border border-white/10 bg-white/[0.02] p-4"><p className="text-xs text-foreground/40">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></div>;
}

function CareerAnalyticsPanel({ analytics }: { analytics: AdminCareerAnalytics }) {
  const maxGap = Math.max(...analytics.commonGaps.map((item) => item.count), 1);
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">Career intelligence</h3><p className="mt-1 text-sm text-foreground/45">Role demand, evidence gaps, recommendations, and profile progress from saved snapshots.</p></div><Link href="/dashboard/career" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5">Open career dashboard</Link></div>
      {!analytics.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">Apply the Career Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><ResumeMetric label="Snapshots" value={analytics.totalSnapshots} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Average career score" value={`${analytics.averageCareerScore}%`} /><ResumeMetric label="Average progress" value={`${analytics.averageProgress >= 0 ? "+" : ""}${analytics.averageProgress} pts`} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5"><h4 className="text-sm font-medium">Most common gaps</h4><div className="mt-4 space-y-3">{analytics.commonGaps.map((item) => <div key={item.id}><div className="flex justify-between text-xs"><span>{item.label}</span><span className="text-foreground/40">{item.count}</span></div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-amber-300" style={{ width: `${Math.max(4, item.count / maxGap * 100)}%` }} /></div></div>)}{!analytics.commonGaps.length && <p className="text-xs text-foreground/40">No gap data yet.</p>}</div></div>
        <AnalyticsList title="Target roles" items={analytics.requestedRoles} />
        <AnalyticsList title="Recommended skills" items={analytics.recommendedSkills} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-foreground/50">{analytics.projectTrends.map((item) => <span key={item.id} className="rounded-lg border border-white/10 px-3 py-1.5">{item.label}: {item.count}</span>)}{!analytics.projectTrends.length && <span>No project recommendation trend yet.</span>}</div>
    </section>
  );
}

function LinkedInAnalyticsPanel({ analytics }: { analytics: AdminLinkedInAnalytics }) {
  const maxSeo = Math.max(1, ...analytics.seoTrend.map((point) => point.averageSeoScore));
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">LinkedIn intelligence</h3>
          <p className="mt-1 text-sm text-foreground/45">Connection, completeness, branding issues, and recruiter-search visibility from user-owned imports.</p>
        </div>
        <Link href="/dashboard/linkedin" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5">Open LinkedIn workspace</Link>
      </div>
      {!analytics.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">Apply the LinkedIn Intelligence migration to enable these analytics.</p>}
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
        <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5">
          <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium">14-day SEO trend</h4><span className="text-xs text-foreground/40">Daily average</span></div>
          <div className="mt-4 flex h-24 items-end gap-1" aria-label="LinkedIn SEO score trend">
            {analytics.seoTrend.map((point) => <div key={point.date} className="flex h-full min-w-0 flex-1 items-end" title={`${point.date}: ${point.averageSeoScore}% from ${point.audits} audit(s)`}><div className={point.audits ? "w-full rounded-t-sm bg-sky-400" : "w-full rounded-t-sm bg-white/8"} style={{ height: `${point.audits ? Math.max(4, point.averageSeoScore / maxSeo * 100) : 2}%` }} /></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function ProfileSyncAnalyticsPanel({ analytics }: { analytics: AdminProfileSyncAnalytics }) {
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">Unified profile sync</h3><p className="mt-1 text-sm text-foreground/45">Versioned cross-platform profiles, conflicts, and user approval outcomes.</p></div><Link href="/dashboard/career" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5">Open profile sync</Link></div>
      {!analytics.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">Apply the AI Profile Sync migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><ResumeMetric label="Users synced" value={analytics.usersSynced} /><ResumeMetric label="Profile versions" value={analytics.profileVersions} /><ResumeMetric label="Avg. completeness" value={`${analytics.averageCompleteness}%`} /><ResumeMetric label="Verified claims" value={analytics.verifiedClaims} /><ResumeMetric label="Needs evidence" value={analytics.needsEvidenceClaims} /><ResumeMetric label="Evidence confidence" value={`${analytics.averageEvidenceConfidence}%`} /><ResumeMetric label="Open conflicts" value={analytics.openConflicts} /><ResumeMetric label="Pending" value={analytics.pendingSuggestions} /><ResumeMetric label="Approved" value={analytics.approvedSuggestions} /><ResumeMetric label="Rejected" value={analytics.rejectedSuggestions} /></div>
    </section>
  );
}

function PortfolioAnalyticsPanel({ analytics }: { analytics: AdminPortfolioAnalytics }) {
  const maxScore = Math.max(1, ...analytics.trend.map((point) => point.averageScore));
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">Portfolio intelligence</h3><p className="mt-1 text-sm text-foreground/45">Public evidence coverage, health scores, accessibility, SEO, and common improvements.</p></div><Link href="/dashboard/portfolio" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5">Open Portfolio Intelligence</Link></div>
      {!analytics.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">Apply the Portfolio Intelligence migration to enable these analytics.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-7"><ResumeMetric label="Analyses" value={analytics.totalAnalyses} /><ResumeMetric label="Users analyzed" value={analytics.usersAnalyzed} /><ResumeMetric label="Completion rate" value={`${analytics.completionRate}%`} /><ResumeMetric label="Avg. health" value={`${analytics.averageScore}%`} /><ResumeMetric label="Avg. SEO" value={`${analytics.averageSeo}%`} /><ResumeMetric label="Avg. accessibility" value={`${analytics.averageAccessibility}%`} /><ResumeMetric label="Verified projects/user" value={analytics.averageVerifiedProjects} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-3"><AnalyticsList title="Common portfolio issues" items={analytics.commonIssues} /><AnalyticsList title="Most recommended improvements" items={analytics.commonRecommendations} /><div className="rounded-lg border border-white/10 bg-white/[0.02] p-5"><div className="flex items-center justify-between gap-3"><h4 className="text-sm font-medium">14-day health trend</h4><span className="text-xs text-foreground/40">Daily average</span></div><div className="mt-4 flex h-24 items-end gap-1" aria-label="Portfolio health score trend">{analytics.trend.map((point) => <div key={point.date} className="flex h-full min-w-0 flex-1 items-end" title={`${point.date}: ${point.averageScore}% from ${point.analyses} analysis`}> <div className={point.analyses ? "w-full rounded-t-sm bg-emerald-400" : "w-full rounded-t-sm bg-white/8"} style={{ height: `${point.analyses ? Math.max(4, point.averageScore / maxScore * 100) : 2}%` }} /></div>)}</div></div></div>
    </section>
  );
}

function ApplicationAnalyticsPanel({ analytics }: { analytics: AdminApplicationAnalytics }) {
  return <section className="border-t border-ui pt-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">Application intelligence</h3><p className="mt-1 text-sm text-muted">Live pipeline outcomes, role demand, and Resume match performance.</p></div><Link href="/dashboard/applications" className={buttonStyles({ size: "sm" })}>Open applications</Link></div>{!analytics.ready && <p className="mt-4 rounded-lg border border-warning/25 bg-warning/8 p-3 text-sm text-warning-light">Apply the Application Intelligence migration to enable these analytics.</p>}<div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><ResumeMetric label="Applications" value={analytics.total} /><ResumeMetric label="Users tracking" value={analytics.users} /><ResumeMetric label="Interview rate" value={`${analytics.interviewRate}%`} /><ResumeMetric label="Offer rate" value={`${analytics.offerRate}%`} /><ResumeMetric label="Avg. match" value={`${analytics.averageMatchScore}%`} /><ResumeMetric label="Avg. Resume match" value={`${analytics.averageResumeScore}%`} /></div><div className="mt-4 grid gap-4 xl:grid-cols-3"><AnalyticsList title="Most applied companies" items={analytics.topCompanies} /><AnalyticsList title="Most applied roles" items={analytics.topRoles} /><AnalyticsList title="Most used Resume variants" items={analytics.topVariants} /></div></section>;
}

function AiUsageOverviewPanel({ usage }: { usage: AiUsageOverview }) {
  const tokens = usage.metrics.tokensIn + usage.metrics.tokensOut;
  const successRate = usage.metrics.attempts ? Math.round(usage.metrics.successes / usage.metrics.attempts * 100) : 0;
  const maxTokens = Math.max(1, ...usage.timeline.map((point) => point.tokensIn + point.tokensOut));
  return (
    <section className="border-t border-white/10 pt-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold">AI and API usage</h3><p className="mt-1 text-sm text-muted">Last 24 hours of provider requests, token consumption, cost, and Talent Launch feature events.</p></div><Link href="/dashboard/admin/ai" className={buttonStyles({ size: "sm" })}>Open AI dashboard</Link></div>
      {!usage.ready && <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-sm text-amber-200">{usage.error}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><ResumeMetric label="AI requests" value={usage.metrics.requests} /><ResumeMetric label="Active AI users" value={usage.metrics.activeUsers} /><ResumeMetric label="Total tokens" value={tokens.toLocaleString()} /><ResumeMetric label="Success rate" value={`${successRate}%`} /><ResumeMetric label="Product events" value={usage.metrics.productEvents} /><ResumeMetric label="Estimated cost" value={`$${usage.metrics.estimatedCost.toFixed(4)}`} /></div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="border-y border-white/10 py-4"><div className="flex items-center justify-between"><h4 className="text-sm font-medium">Token timeline</h4><span className="text-xs text-foreground/40">Input + output</span></div><div className="mt-4 flex h-28 items-end gap-1">{usage.timeline.map((point) => { const pointTokens = point.tokensIn + point.tokensOut; return <div key={point.bucket} className="flex h-full min-w-0 flex-1 items-end" title={`${new Date(point.bucket).toLocaleString()}: ${pointTokens} tokens`}><div className="w-full bg-sky-400" style={{ height: `${Math.max(pointTokens ? 4 : 1, pointTokens / maxTokens * 100)}%` }} /></div>; })}{!usage.timeline.length && <p className="m-auto text-xs text-foreground/40">No token activity.</p>}</div></div>
        <div className="border-y border-white/10 py-4"><h4 className="text-sm font-medium">Highest token users</h4><div className="mt-3 divide-y divide-white/10">{usage.users.slice(0, 5).map((user) => <div key={user.userId ?? "system"} className="flex items-center justify-between gap-3 py-2 text-xs"><div className="min-w-0"><p className="truncate">{user.userId ? <Link href={`/dashboard/admin/users/${encodeURIComponent(user.userId)}`} className="text-sky-300 hover:underline">{user.email ?? user.name}</Link> : "System"}</p><p className="text-[10px] text-foreground/35">{user.requests} requests | {user.productEvents} events</p></div><span className="font-medium tabular-nums">{user.totalTokens.toLocaleString()}</span></div>)}{!usage.users.length && <p className="py-5 text-xs text-foreground/40">No user usage yet.</p>}</div></div>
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
    <Card className="p-6">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-foreground/80">Checker History</h4>
        <span
          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
            persistence.available
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/20 bg-amber-500/10 text-amber-200"
          }`}
        >
          {persistence.available ? "READY" : "ACTION NEEDED"}
        </span>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-foreground/55">
        {persistence.available
          ? "Saved checker reports, reopened drafts, and exported report PDF paths are ready."
          : (persistence.warning ?? "Saved checker reports are running in session-only mode.")}
      </p>
      {!persistence.available && (
        <div className="mt-4 space-y-3 text-xs text-foreground/50">
          {issues.length > 0 && (
            <ul className="space-y-1">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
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
            <p>
              Set the Supabase bootstrap env first, then re-run the checker DB readiness probe.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  glowColor: string;
}) {
  return <StatCard label={label} value={value} icon={icon} />;
}

function PanelCard({
  title,
  href,
  badge,
  children,
}: {
  title: string;
  href: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col justify-between overflow-hidden rounded-lg border border-ui bg-surface p-6 shadow-card transition-colors hover:border-brand/40 hover:bg-surface-raised"
    >
      <div>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-foreground/80">{title}</h4>
          {badge}
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </Link>
  );
}
