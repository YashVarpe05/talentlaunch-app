"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Code2,
  ExternalLink,
  GitBranch,
  Globe2,
  GraduationCap,
  Minus,
  RefreshCw,
  Route,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type {
  CareerIntelligenceReport,
  CareerMetric,
  CareerRecommendation,
  CareerSkill,
} from "@/lib/career-intelligence";
import { CAREER_TARGET_ROLES } from "@/lib/career-roles";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import { Alert, EmptyState, Progress } from "@/components/ui/feedback";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { ProfileSyncPanel } from "./profile-sync-panel";
import type { ProfileSyncState } from "@/lib/profile-sync-repository";

type ApiResponse = {
  data?: { report?: CareerIntelligenceReport; persisted?: boolean };
  detail?: string;
  error?: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  programming_languages: "Languages",
  frameworks: "Frameworks",
  libraries: "Libraries",
  databases: "Databases",
  cloud: "Cloud",
  devops: "DevOps",
  ai: "AI",
  machine_learning: "Machine Learning",
  data_science: "Data Science",
  blockchain: "Blockchain",
  testing: "Testing",
  ui_ux: "UI/UX",
  mobile: "Mobile",
  backend: "Backend",
  frontend: "Frontend",
  security: "Security",
  soft_skills: "Soft Skills",
  leadership: "Leadership",
  communication: "Communication",
};

function scoreTone(score: number): string {
  return score >= 75 ? "text-success-light" : score >= 50 ? "text-warning-light" : "text-danger-light";
}

function scoreStatus(metric: CareerMetric): string {
  if (metric.status === "strong") return "Strong";
  if (metric.status === "developing") return "Developing";
  return "Needs attention";
}

export function CareerDashboard({
  initialReport,
  initialPersisted,
  initialProfileSync,
  profileSyncError,
}: {
  initialReport: CareerIntelligenceReport;
  initialPersisted: boolean;
  initialProfileSync: ProfileSyncState | null;
  profileSyncError?: string | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [report, setReport] = useState(initialReport);
  const [selectedRole, setSelectedRole] = useState(
    CAREER_TARGET_ROLES.includes(report.targetRole as (typeof CAREER_TARGET_ROLES)[number])
      ? report.targetRole
      : "Custom Role",
  );
  const [customRole, setCustomRole] = useState(selectedRole === "Custom Role" ? report.targetRole : "");
  const [skillCategory, setSkillCategory] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [persisted, setPersisted] = useState(initialPersisted);

  const categories = useMemo(() => [...new Set(report.skills.map((skill) => skill.category))], [report.skills]);
  const visibleSkills = useMemo(
    () => report.skills.filter((skill) => skillCategory === "all" || skill.category === skillCategory).slice(0, 24),
    [report.skills, skillCategory],
  );
  const primaryRecommendation = report.recommendations[0] ?? null;
  const remainingRecommendations = report.recommendations.slice(1, 8);
  const completedMilestones = report.roadmap.filter((step) => step.status === "complete").length;

  async function refresh() {
    const targetRole = selectedRole === "Custom Role" ? customRole.trim() : selectedRole;
    if (targetRole.length < 2) {
      setError("Enter a target role.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await authenticatedFetch("/api/v1/career-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRole }),
      });
      const payload = await response.json() as ApiResponse;
      if (!response.ok || !payload.data?.report) {
        throw new Error(payload.detail ?? payload.error ?? "Career profile refresh failed.");
      }
      setReport(payload.data.report);
      setPersisted(Boolean(payload.data.persisted));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Career profile refresh failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-10" data-testid="career-intelligence-dashboard">
      <Card
        as="section"
        className="overflow-hidden border-brand/20 bg-surface-elevated"
        aria-labelledby="career-overview-heading"
        data-testid="career-overview"
      >
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[168px_minmax(0,1fr)] xl:grid-cols-[168px_minmax(0,1fr)_320px] xl:items-center">
          <CareerScore score={report.profile.careerScore} confidence={report.profile.careerConfidence} />

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-info/25 bg-info/10 px-2 py-1 text-xs font-medium text-info-light">
                {report.profile.stageLabel}
              </span>
              <span className="text-xs text-subtle">{report.profile.stageConfidence}% stage confidence</span>
            </div>
            <h2 id="career-overview-heading" className="mt-3 text-xl font-semibold text-balance sm:text-2xl">
              {report.profile.currentPosition}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted text-pretty">
              Evidence-based readiness for {report.targetRole}. Scores reflect what Talent Launch can verify across your current Resume and connected profile data.
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-ui pt-4 text-xs sm:flex sm:flex-wrap sm:gap-x-6">
              <EvidenceSummary label="Resume" value={report.evidenceSummary.resume ? "Current" : "Missing"} />
              <EvidenceSummary label="GitHub" value={report.evidenceSummary.github ? "Scanned" : "Not scanned"} />
              <EvidenceSummary label="Projects" value={String(report.evidenceSummary.projects)} />
              <EvidenceSummary label="Applications" value={String(report.evidenceSummary.applications)} />
            </dl>
          </div>

          <div className="space-y-3 border-t border-ui pt-5 lg:col-span-2 xl:col-span-1 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
            <div>
              <Label htmlFor="career-target-role">Target role</Label>
              <p className="mt-1 text-xs leading-5 text-subtle">Refresh the same evidence against a different role baseline.</p>
            </div>
            <Select
              id="career-target-role"
              value={selectedRole}
              onChange={(event) => setSelectedRole(event.target.value)}
              className="h-10"
            >
              {CAREER_TARGET_ROLES.map((role) => <option key={role}>{role}</option>)}
              <option>Custom Role</option>
            </Select>
            {selectedRole === "Custom Role" && (
              <Input
                value={customRole}
                onChange={(event) => setCustomRole(event.target.value)}
                maxLength={80}
                placeholder="e.g. Robotics Engineer"
                className="h-10"
              />
            )}
            <Button variant="primary" onClick={refresh} pending={busy} pendingLabel="Refreshing profile" className="h-11 w-full sm:h-10">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh profile
            </Button>
            <p className="text-xs leading-5 text-subtle" role="status">
              {persisted ? "Saved as an evidence snapshot" : "Snapshot saving is unavailable until the database is ready"}
            </p>
          </div>
        </div>
        {error && <Alert tone="danger" className="m-5 mt-0 sm:m-6 sm:mt-0">{error}</Alert>}
      </Card>

      <NextAction item={primaryRecommendation} />

      <section aria-labelledby="readiness-heading" data-testid="career-readiness-signals">
        <SectionHeader
          id="readiness-heading"
          title="Readiness signals"
          description="A role-specific view of Resume quality, technical proof, recruiter clarity, and ATS interoperability."
          aside={`Updated ${formatDateTime(report.generatedAt)}`}
        />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {report.metrics.map((item) => <ReadinessMetric key={item.id} item={item} />)}
        </div>
      </section>

      <ProfileSyncPanel
        initialState={initialProfileSync}
        unavailableReason={profileSyncError}
      />

      {report.portfolio && <PortfolioHealth portfolio={report.portfolio} />}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.7fr)]" aria-label="Career evidence coverage">
        <Card as="section" className="min-w-0 p-5 sm:p-6" aria-labelledby="skill-evidence-heading">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="skill-evidence-heading" className="text-lg font-semibold">Skill evidence</h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">Confidence grows when a skill appears in applied evidence, not only a list.</p>
            </div>
            <Select
              aria-label="Filter skill category"
              value={skillCategory}
              onChange={(event) => setSkillCategory(event.target.value)}
              className="w-full text-xs sm:w-auto sm:min-w-44"
            >
              <option value="all">All categories</option>
              {categories.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item] ?? item}</option>)}
            </Select>
          </div>
          {visibleSkills.length > 0 ? (
            <div className="mt-6 grid gap-x-6 gap-y-5 md:grid-cols-2">
              {visibleSkills.map((skill) => <SkillRow key={skill.id} skill={skill} />)}
            </div>
          ) : (
            <EmptyState
              compact
              className="mt-5"
              icon={<Code2 className="h-5 w-5" />}
              title="No skills in this category"
              description="Choose another category to inspect the available evidence."
            />
          )}
        </Card>

        <Card as="section" className="p-5 sm:p-6" aria-labelledby="career-completeness-heading">
          <h2 id="career-completeness-heading" className="text-lg font-semibold">Profile completeness</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Coverage across the sources that support your career story.</p>
          <div className="mt-6 space-y-5">
            {report.completeness.map((item) => (
              <div key={item.id}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium">{item.label}</span>
                  <span className={`tabular-nums ${scoreTone(item.score)}`}>{item.score}%</span>
                </div>
                <Progress className="mt-2" value={item.score} ariaLabel={`${item.label} completeness ${item.score}%`} />
                {item.missing && <p className="mt-1.5 text-xs leading-5 text-subtle">{item.missing}</p>}
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="grid gap-8 xl:grid-cols-2" aria-label="Career findings">
        <div>
          <SectionHeader
            id="priority-gaps-heading"
            title="Priority skill gaps"
            description="Highest-impact gaps against the selected role baseline."
            icon={<CircleAlert className="h-4 w-4 text-warning" />}
          />
          {report.gaps.length > 0 ? (
            <div className="mt-4 divide-y divide-ui border-y border-ui">
              {report.gaps.slice(0, 8).map((gap) => (
                <article key={gap.id} className="py-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{gap.skill}</h3>
                    <span className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-xs text-muted">{gap.kind.replaceAll("_", " ")}</span>
                    <span className="ml-auto text-xs font-medium text-warning-light">Potential +{gap.readinessImpact}</span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted">{gap.whyItMatters}</p>
                  <p className="mt-2 text-xs leading-5 text-subtle"><span className="font-medium text-foreground">Next:</span> {gap.learningPath}</p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              className="mt-4"
              icon={<CheckCircle2 className="h-5 w-5 text-success" />}
              title="Core role evidence is covered"
              description="No priority role-baseline gaps were detected in the current profile."
            />
          )}
        </div>

        <div>
          <SectionHeader
            id="evidence-insights-heading"
            title="Evidence insights"
            description="Grounded observations from your Resume and connected sources."
            icon={<Sparkles className="h-4 w-4 text-info" />}
          />
          {report.insights.length > 0 ? (
            <div className="mt-4 overflow-hidden rounded-lg border border-ui bg-surface/45">
              {report.insights.map((insight) => (
                <article key={insight.id} className="flex gap-3 border-b border-ui p-4 last:border-b-0 sm:p-5">
                  <InsightIcon tone={insight.tone} />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold leading-6">{insight.text}</h3>
                    <p className="mt-1 text-xs leading-5 text-subtle">Evidence: {insight.evidence.join("; ")}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              className="mt-4"
              icon={<Sparkles className="h-5 w-5" />}
              title="More evidence will unlock insights"
              description="Connect or refresh profile sources to create grounded comparisons."
            />
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(320px,0.75fr)_minmax(0,1.25fr)]" aria-label="Career roadmap and recommendations">
        <Card as="section" className="p-5 sm:p-6" aria-labelledby="career-roadmap-heading">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-brand/20 bg-brand/10 text-brand-light" aria-hidden="true">
              <Route className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="career-roadmap-heading" className="text-lg font-semibold">Career roadmap</h2>
              <p className="mt-1 text-sm leading-6 text-muted">{completedMilestones} of {report.roadmap.length} milestones complete</p>
            </div>
          </div>
          <Progress
            className="mt-5"
            value={completedMilestones}
            max={Math.max(report.roadmap.length, 1)}
            ariaLabel={`${completedMilestones} of ${report.roadmap.length} career milestones complete`}
          />
          <ol className="mt-6 border-l border-ui pl-5">
            {report.roadmap.map((step) => (
              <li key={step.id} className="relative pb-6 last:pb-0">
                <span className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-surface ${roadmapDot(step.status)}`} aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold">{step.label}</h3>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${roadmapStatusTone(step.status)}`}>{roadmapStatusLabel(step.status)}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-muted">{step.action}</p>
                {step.href && (
                  <Link href={step.href} className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8">
                    Open milestone <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </Card>

        <Card as="section" className="p-5 sm:p-6" aria-labelledby="recommended-work-heading">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-success/20 bg-success/10 text-success-light" aria-hidden="true">
              <BookOpen className="h-4 w-4" />
            </span>
            <div>
              <h2 id="recommended-work-heading" className="text-lg font-semibold">More recommended work</h2>
              <p className="mt-1 text-sm leading-6 text-muted">Supporting actions, ordered by the current evidence impact.</p>
            </div>
          </div>
          {remainingRecommendations.length > 0 ? (
            <div className="mt-5 divide-y divide-ui border-y border-ui">
              {remainingRecommendations.map((item) => <RecommendationRow key={item.id} item={item} />)}
            </div>
          ) : (
            <EmptyState
              compact
              className="mt-5"
              icon={<CheckCircle2 className="h-5 w-5 text-success" />}
              title="No additional work is queued"
              description={primaryRecommendation ? "Complete the priority action above. New recommendations appear as your evidence changes." : "Your current evidence has no unresolved recommendations."}
            />
          )}
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]" aria-label="Career progress and timeline">
        <Card as="section" className="p-5 sm:p-6" aria-labelledby="career-progress-heading">
          <h2 id="career-progress-heading" className="text-lg font-semibold">Progress</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Change from immutable profile snapshots.</p>
          <div className="mt-5 grid grid-cols-2 divide-x divide-ui">
            <ProgressDelta label="7 days" value={report.progress.weeklyDelta} />
            <ProgressDelta label="30 days" value={report.progress.monthlyDelta} />
          </div>
          <p className="mt-4 text-xs leading-5 text-subtle">A dash means there is not enough snapshot history yet.</p>
        </Card>

        <section className="min-w-0" aria-labelledby="career-timeline-heading">
          <SectionHeader
            id="career-timeline-heading"
            title="Career timeline"
            description="A chronological view of the experience and platform evidence in your profile."
            icon={<Clock3 className="h-4 w-4 text-brand-light" />}
          />
          {report.timeline.length > 0 ? (
            <ol className="mt-5 border-l border-ui pl-5" data-testid="career-timeline">
              {report.timeline.slice(0, 12).map((item) => (
                <li key={`${item.type}-${item.id}`} className="relative pb-5 last:pb-0">
                  <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-background" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h3 className="text-sm font-semibold">{item.title}</h3>
                    <span className="text-xs text-subtle">{formatTimelineDate(item.occurredAt)}</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-brand-light">{item.type.replaceAll("_", " ")}</p>
                  {item.subtitle && <p className="mt-1 max-w-3xl text-xs leading-5 text-muted">{item.subtitle}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              compact
              className="mt-5"
              icon={<Clock3 className="h-5 w-5" />}
              title="No timeline events yet"
              description="Resume versions and application activity will appear here as your profile develops."
            />
          )}
        </section>
      </section>

      <details className="rounded-lg border border-ui bg-surface/35 px-4 py-3 text-xs text-muted">
        <summary className="min-h-11 cursor-pointer select-none py-2 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8 sm:py-1">Method and limits</summary>
        <ul className="mt-3 space-y-2 border-t border-ui pt-3 leading-5">
          {report.limitations.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </details>
    </div>
  );
}

function CareerScore({ score, confidence }: { score: number; confidence: number }) {
  return (
    <div className="flex items-center gap-4 lg:flex-col lg:justify-center lg:text-center" role="img" aria-label={`Career health ${score} out of 100, ${confidence}% confidence`}>
      <div className="relative grid h-28 w-28 shrink-0 place-items-center">
        <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="9" className="text-success/15" />
          <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${score} 100`} className="text-success" />
        </svg>
        <div className="relative">
          <span className="block text-3xl font-semibold tabular-nums">{score}</span>
          <span className="block text-xs text-subtle">of 100</span>
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold">Career health</p>
        <p className="mt-1 text-xs text-subtle">{confidence}% confidence</p>
      </div>
    </div>
  );
}

function EvidenceSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-subtle">{label}</dt>
      <dd className="mt-0.5 truncate font-medium text-foreground">{value}</dd>
    </div>
  );
}

function NextAction({ item }: { item: CareerRecommendation | null }) {
  if (!item) {
    return (
      <EmptyState
        icon={<CheckCircle2 className="h-5 w-5 text-success" />}
        title="Your current evidence is on track"
        description="No unresolved recommendation is waiting. Refresh the profile when your Resume or connected evidence changes."
      />
    );
  }

  const content = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-brand/20 bg-brand/10 text-brand-light" aria-hidden="true">
            <Target className="h-4 w-4" />
          </span>
          <p className="font-mono text-xs font-medium text-brand-light">Next best action</p>
          <span className="rounded-md border border-warning/20 bg-warning/10 px-2 py-1 text-xs font-medium text-warning-light">Potential +{item.impact}</span>
        </div>
        <h2 id="next-action-heading" className="mt-4 text-xl font-semibold text-balance sm:text-[22px]">{item.title}</h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted text-pretty">{item.why}</p>
        <p className="mt-3 text-xs leading-5 text-subtle"><span className="font-medium text-foreground">Recommended work:</span> {item.action}</p>
      </div>
      <div className="flex w-full flex-col gap-3 sm:w-auto sm:min-w-44 sm:items-end">
        <span className="inline-flex items-center gap-1.5 text-xs text-subtle"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{item.effort}</span>
        {item.href && <RecommendationAction item={item} label={item.href.startsWith("http") ? "Open resource" : "Open next step"} />}
      </div>
    </>
  );

  return (
    <Card as="section" className="flex flex-col gap-5 border-brand/20 bg-brand/5 p-5 sm:flex-row sm:items-center sm:p-6" aria-labelledby="next-action-heading" data-testid="career-next-action">
      {content}
    </Card>
  );
}

function ReadinessMetric({ item }: { item: CareerMetric }) {
  return (
    <Card as="article" className="min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-muted">{item.label}</h3>
          <p className={`mt-2 text-2xl font-semibold tabular-nums ${scoreTone(item.score)}`}>{item.score}</p>
        </div>
        <span className={`rounded-md px-2 py-1 text-xs font-medium ${item.status === "strong" ? "bg-success/10 text-success-light" : item.status === "developing" ? "bg-warning/10 text-warning-light" : "bg-danger/10 text-danger-light"}`}>
          {scoreStatus(item)}
        </span>
      </div>
      <Progress className="mt-3" value={item.score} ariaLabel={`${item.label} ${item.score} out of 100`} />
      <p className="mt-3 text-xs leading-5 text-subtle">{item.explanation}</p>
    </Card>
  );
}

function PortfolioHealth({ portfolio }: { portfolio: NonNullable<CareerIntelligenceReport["portfolio"]> }) {
  return (
    <section className="border-y border-ui py-6" aria-labelledby="portfolio-health-heading">
      <SectionHeader
        id="portfolio-health-heading"
        title="Portfolio health"
        description="Public project evidence, recruiter experience, accessibility, SEO, and performance."
        icon={<Globe2 className="h-4 w-4 text-info" />}
        aside={(
          <Link href="/dashboard/portfolio" className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8">
            Open Portfolio Intelligence <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      />
      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
        <PortfolioMetric label="Overall" value={portfolio.overallScore} />
        <PortfolioMetric label="Performance" value={portfolio.performance} />
        <PortfolioMetric label="Accessibility" value={portfolio.accessibility} />
        <PortfolioMetric label="SEO" value={portfolio.seo} />
        <PortfolioMetric label="Project quality" value={portfolio.projectQuality} />
        <PortfolioMetric label="Verified projects" value={portfolio.verifiedProjects} plain />
      </div>
      {portfolio.priorityIssues.length > 0 && (
        <p className="mt-5 text-xs leading-5 text-muted"><span className="font-medium text-warning-light">Priority:</span> {portfolio.priorityIssues.slice(0, 3).join("; ")}</p>
      )}
    </section>
  );
}

function SectionHeader({ id, title, description, aside, icon }: {
  id: string;
  title: string;
  description?: string;
  aside?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && <span aria-hidden="true">{icon}</span>}
          <h2 id={id} className="text-lg font-semibold text-balance">{title}</h2>
        </div>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-muted text-pretty">{description}</p>}
      </div>
      {aside && <div className="text-xs text-subtle">{aside}</div>}
    </div>
  );
}

function SkillRow({ skill }: { skill: CareerSkill }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span className="truncate text-sm font-semibold">{skill.name}</span>
        <span className="rounded-md border border-ui bg-surface-raised px-2 py-0.5 text-xs text-subtle">{skill.maturity}</span>
        <span className={`ml-auto text-sm font-medium tabular-nums ${scoreTone(skill.evidenceScore)}`}>{skill.evidenceScore}</span>
      </div>
      <Progress className="mt-2" value={skill.evidenceScore} ariaLabel={`${skill.name} evidence ${skill.evidenceScore} out of 100`} />
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-subtle">
        <span>{CATEGORY_LABELS[skill.category] ?? skill.category}</span>
        {skill.experienceCount > 0 && <span>{skill.experienceCount} experience {skill.experienceCount === 1 ? "entry" : "entries"}</span>}
        {skill.projectCount > 0 && <span>{skill.projectCount} {skill.projectCount === 1 ? "project" : "projects"}</span>}
        {skill.githubEvidence && <span>GitHub</span>}
        {skill.portfolioEvidence && <span>Portfolio</span>}
        <span>{skill.trend}</span>
      </div>
    </div>
  );
}

function InsightIcon({ tone }: { tone: CareerIntelligenceReport["insights"][number]["tone"] }) {
  const className = tone === "strength"
    ? "border-success/20 bg-success/10 text-success-light"
    : tone === "risk"
      ? "border-danger/20 bg-danger/10 text-danger-light"
      : "border-warning/20 bg-warning/10 text-warning-light";
  return (
    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${className}`} aria-hidden="true">
      {tone === "strength" ? <CheckCircle2 className="h-4 w-4" /> : tone === "risk" ? <CircleAlert className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
    </span>
  );
}

function RecommendationRow({ item }: { item: CareerRecommendation }) {
  return (
    <article className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start">
      <RecommendationIcon kind={item.kind} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{item.title}</h3>
          <span className="text-xs font-medium text-warning-light">Potential +{item.impact}</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-muted">{item.why}</p>
        <p className="mt-2 text-xs text-subtle">{item.effort}</p>
      </div>
      {item.href && <RecommendationAction item={item} label="Open" compact />}
    </article>
  );
}

function RecommendationAction({ item, label, compact = false }: { item: CareerRecommendation; label: string; compact?: boolean }) {
  if (!item.href) return null;
  const className = buttonStyles({
    variant: compact ? "ghost" : "primary",
    size: compact ? "sm" : "md",
    className: compact ? "h-11 w-full sm:h-8 sm:w-auto" : "h-11 w-full sm:h-9 sm:w-auto",
  });
  const content = <>{label}{item.href.startsWith("http") ? <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}</>;
  return item.href.startsWith("http")
    ? <a className={className} href={item.href} target="_blank" rel="noreferrer">{content}</a>
    : <Link className={className} href={item.href}>{content}</Link>;
}

function RecommendationIcon({ kind }: { kind: CareerRecommendation["kind"] }) {
  const className = "h-4 w-4";
  const icon = kind === "project"
    ? <Code2 className={className} />
    : kind === "learning" || kind === "certification"
      ? <GraduationCap className={className} />
      : kind === "interview"
        ? <BriefcaseBusiness className={className} />
        : kind === "github"
          ? <GitBranch className={className} />
          : kind === "portfolio"
            ? <Globe2 className={className} />
            : <Sparkles className={className} />;
  return <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true">{icon}</span>;
}

function PortfolioMetric({ label, value, plain = false }: { label: string; value: number; plain?: boolean }) {
  return (
    <div className="border-l border-ui pl-3">
      <p className="text-xs text-subtle">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${plain ? "text-foreground" : scoreTone(value)}`}>{value}{plain ? "" : "%"}</p>
    </div>
  );
}

function ProgressDelta({ label, value }: { label: string; value: number | null }) {
  const tone = value == null ? "text-muted" : value > 0 ? "text-success-light" : value < 0 ? "text-danger-light" : "text-foreground";
  const Icon = value == null || value === 0 ? Minus : value > 0 ? TrendingUp : TrendingDown;
  return (
    <div className="px-3 first:pl-0 last:pr-0">
      <p className="text-xs text-subtle">{label}</p>
      <p className={`mt-1 flex items-center gap-1 text-xl font-semibold tabular-nums ${tone}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        {value == null ? "-" : `${value > 0 ? "+" : ""}${value}`}
      </p>
    </div>
  );
}

function roadmapDot(status: CareerIntelligenceReport["roadmap"][number]["status"]): string {
  if (status === "complete") return "bg-success";
  if (status === "current") return "bg-info";
  if (status === "next") return "bg-warning";
  return "bg-subtle";
}

function roadmapStatusTone(status: CareerIntelligenceReport["roadmap"][number]["status"]): string {
  if (status === "complete") return "bg-success/10 text-success-light";
  if (status === "current") return "bg-info/10 text-info-light";
  if (status === "next") return "bg-warning/10 text-warning-light";
  return "bg-surface-raised text-subtle";
}

function roadmapStatusLabel(status: CareerIntelligenceReport["roadmap"][number]["status"]): string {
  if (status === "complete") return "Complete";
  if (status === "current") return "In progress";
  if (status === "next") return "Up next";
  return "Later";
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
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

function formatTimelineDate(value: string | null): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}
