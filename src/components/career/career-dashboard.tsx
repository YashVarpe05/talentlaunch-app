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
  Contact,
  ExternalLink,
  FileText,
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
import { LearningProgressPanel, saveLearningRecord } from "./learning-progress-panel";
import type { ProfileSyncState } from "@/lib/profile-sync-repository";
import type { CareerLearningRecord } from "@/lib/career-memory";
import type { LearningPick, SkillLearningRecommendation } from "@/lib/learning-recommendations";

const PICK_LABELS: Record<LearningPick["slot"], string> = {
  course: "Course",
  video: "Video",
  certification: "Certification",
  docs: "Docs",
};

function learningMap(recommendations: SkillLearningRecommendation[]): Map<string, SkillLearningRecommendation> {
  return new Map(recommendations.map((item) => [item.skill.toLowerCase(), item]));
}

function pickActivity(pick: LearningPick): string {
  return `${PICK_LABELS[pick.slot]}: ${pick.resource.title}`.slice(0, 200);
}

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
  initialLearningRecommendations = [],
  initialLearning = [],
}: {
  initialReport: CareerIntelligenceReport;
  initialPersisted: boolean;
  initialProfileSync: ProfileSyncState | null;
  profileSyncError?: string | null;
  initialLearningRecommendations?: SkillLearningRecommendation[];
  initialLearning?: CareerLearningRecord[];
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
  const [learningBySkill, setLearningBySkill] = useState(() => learningMap(initialLearningRecommendations));
  const [learning, setLearning] = useState(initialLearning);
  const [planBusy, setPlanBusy] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const plannedActivities = useMemo(() => new Set(learning.map((item) => `${item.skill.toLowerCase()}|${item.activity}`)), [learning]);

  const categories = useMemo(() => [...new Set(report.skills.map((skill) => skill.category))], [report.skills]);
  const visibleSkills = useMemo(
    () => report.skills.filter((skill) => skillCategory === "all" || skill.category === skillCategory).slice(0, 24),
    [report.skills, skillCategory],
  );
  const primaryRecommendation = report.recommendations[0] ?? null;
  const remainingRecommendations = report.recommendations.slice(1, 8);
  const completedMilestones = report.roadmap.filter((step) => step.status === "complete").length;
  const activeMilestone = report.roadmap.find((step) => step.status === "current")
    ?? report.roadmap.find((step) => step.status === "next")
    ?? report.roadmap[0]
    ?? null;
  const applicationReadinessMetrics = report.metrics.filter((item) => ["resume_health", "recruiter_readiness", "ats_readiness"].includes(item.id));
  const roleReadinessMetrics = report.metrics.filter((item) => ["technical_depth", "industry_readiness"].includes(item.id));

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
      void loadLearning(payload.data.report.gaps.slice(0, 8).map((gap) => gap.skill));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Career profile refresh failed.");
    } finally {
      setBusy(false);
    }
  }

  async function loadLearning(skills: string[]) {
    const missing = skills.filter((skill) => !learningBySkill.has(skill.toLowerCase()));
    if (!missing.length) return;
    const params = new URLSearchParams();
    for (const skill of missing) params.append("skill", skill);
    try {
      const response = await authenticatedFetch(`/api/v1/learning-recommendations?${params.toString()}`);
      const payload = await response.json() as { data?: { recommendations?: SkillLearningRecommendation[] } };
      const loaded = payload.data?.recommendations;
      if (!response.ok || !loaded) return;
      setLearningBySkill((current) => new Map([...current, ...learningMap(loaded)]));
    } catch {
      // The gap keeps its generic learning path text, so a failed lookup degrades quietly.
    }
  }

  async function addToPlan(skill: string, pick: LearningPick) {
    const key = `${skill}:${pick.resource.provider}:${pick.resource.externalId}`;
    setPlanBusy(key);
    setPlanError(null);
    try {
      const record = await saveLearningRecord(authenticatedFetch, { skill, activity: pickActivity(pick), status: "planned", progress: 0 });
      setLearning((current) => [record, ...current]);
    } catch (cause) {
      setPlanError(cause instanceof Error ? cause.message : "Learning record could not be saved.");
    } finally {
      setPlanBusy(null);
    }
  }

  return (
    <div data-testid="career-intelligence-dashboard">
      <Card
        as="section"
        className="overflow-hidden border-brand/30 bg-surface-elevated"
        aria-labelledby="career-overview-heading"
        data-testid="career-overview"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Target className="h-3.5 w-3.5 text-brand-light" aria-hidden="true" />
            <span>Mission command</span>
          </div>
          <span className="text-xs text-subtle">Updated {formatDateTime(report.generatedAt)}</span>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
          <div className="min-w-0 p-5 sm:p-7 lg:col-start-1 lg:row-start-1 lg:px-8 lg:pb-6 lg:pt-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-info/25 bg-info/10 px-2 py-1 text-xs font-medium text-info-light">{report.profile.stageLabel}</span>
              <span className="text-xs text-subtle">{report.profile.stageConfidence}% stage confidence</span>
            </div>
            <h2 id="career-overview-heading" className="mt-4 max-w-3xl text-2xl font-semibold leading-8 text-balance sm:text-[30px] sm:leading-9">
              {report.targetRole}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted text-pretty">
              From <span className="font-medium text-foreground">{report.profile.currentPosition}</span> to a role-ready evidence profile. Every signal below comes from your Resume and connected sources.
            </p>
          </div>

          <div className="border-t border-ui bg-background/20 p-5 sm:p-7 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-t-0 lg:p-8">
            <NextAction item={primaryRecommendation} />
          </div>

          <div className="min-w-0 border-t border-ui p-5 sm:p-7 lg:col-start-1 lg:row-start-2 lg:px-8 lg:pb-8 lg:pt-6">
            <div className="grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              <CareerScore score={report.profile.careerScore} confidence={report.profile.careerConfidence} />
              <div className="border-t border-ui pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                <div className="flex items-start gap-2.5">
                  <Route className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-subtle">Current milestone</p>
                    <p className="mt-1 text-sm font-medium text-foreground">{activeMilestone?.label ?? "Review current evidence"}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">{activeMilestone?.action ?? "Refresh the mission when your evidence changes."}</p>
                  </div>
                </div>
                <Progress
                  className="mt-4"
                  value={completedMilestones}
                  max={Math.max(report.roadmap.length, 1)}
                  ariaLabel={`${completedMilestones} of ${report.roadmap.length} career milestones complete`}
                />
                <p className="mt-2 text-xs tabular-nums text-subtle">{completedMilestones} of {report.roadmap.length} milestones complete</p>
              </div>
            </div>

            <details className="mt-7 border-t border-ui pt-4">
              <summary className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-sm font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none">
                <RefreshCw className="h-4 w-4 text-brand-light" aria-hidden="true" />
                Change mission target
              </summary>
              <div className="grid gap-3 pb-1 pt-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div>
                  <Label htmlFor="career-target-role">Mission target</Label>
                  <Select
                    id="career-target-role"
                    value={selectedRole}
                    onChange={(event) => setSelectedRole(event.target.value)}
                    className="mt-1.5 h-10"
                  >
                    {CAREER_TARGET_ROLES.map((role) => <option key={role}>{role}</option>)}
                    <option>Custom Role</option>
                  </Select>
                </div>
                {selectedRole === "Custom Role" && (
                  <Input
                    aria-label="Custom mission target"
                    value={customRole}
                    onChange={(event) => setCustomRole(event.target.value)}
                    maxLength={80}
                    placeholder="e.g. Robotics Engineer"
                    className="h-10"
                  />
                )}
                <Button variant="secondary" onClick={refresh} pending={busy} pendingLabel="Refreshing profile" className="h-11 sm:h-10">
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Refresh profile
                </Button>
              </div>
              <p className="mt-2 text-xs leading-5 text-subtle" role="status">
                {persisted ? "Saved as an evidence snapshot" : "Snapshot saving is unavailable until the database is ready"}
              </p>
              {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
            </details>
          </div>
        </div>

        <dl className="grid gap-px border-t border-ui bg-ui sm:grid-cols-2 xl:grid-cols-4">
          <EvidenceLedgerItem icon={<FileText className="h-4 w-4" />} label="Resume" value={report.evidenceSummary.resume ? "Current" : "Missing"} score={report.completeness.find((item) => item.id === "resume")?.score} />
          <EvidenceLedgerItem icon={<Contact className="h-4 w-4" />} label="LinkedIn" value={report.evidenceSummary.linkedin ? "Connected" : "Not connected"} score={report.completeness.find((item) => item.id === "linkedin")?.score} />
          <EvidenceLedgerItem icon={<GitBranch className="h-4 w-4" />} label="GitHub" value={report.evidenceSummary.github ? "Scanned" : "Not scanned"} score={report.completeness.find((item) => item.id === "github")?.score} />
          <EvidenceLedgerItem icon={<BriefcaseBusiness className="h-4 w-4" />} label="Applications" value={`${report.evidenceSummary.applications} tracked`} score={report.completeness.find((item) => item.id === "applications")?.score} />
        </dl>
      </Card>

      <MissionDock
        targetRole={report.targetRole}
        score={report.profile.careerScore}
        milestone={activeMilestone?.label ?? "Review current evidence"}
        item={primaryRecommendation}
      />

      <div className="mt-14 space-y-14 sm:mt-16 sm:space-y-16">
      <section className="border-y border-ui py-8 sm:py-10" aria-labelledby="readiness-heading" data-testid="career-readiness-signals">
        <SectionHeader
          id="readiness-heading"
          title="Mission readiness"
          description="Five supporting signals explain the overall career health shown above."
          aside="Measured from current evidence"
        />
        <div className="mt-7 grid gap-10 lg:grid-cols-2 lg:gap-14">
          <ReadinessGroup title="Application readiness" description="How clearly your current profile can move through recruiter and ATS review." items={applicationReadinessMetrics} />
          <ReadinessGroup title="Role readiness" description={`How strongly your evidence supports the ${report.targetRole} baseline.`} items={roleReadinessMetrics} />
        </div>
      </section>

      <section aria-labelledby="mission-plan-heading" data-testid="career-mission-plan">
        <SectionHeader
          id="mission-plan-heading"
          title="Mission plan"
          description="Follow the milestone sequence, then use supporting work only when it helps the current mission."
          aside={`${completedMilestones} of ${report.roadmap.length} milestones complete`}
        />
        <div className="mt-7 grid gap-12 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)] xl:gap-16">
          <section aria-labelledby="career-roadmap-heading">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand/10 text-brand-light" aria-hidden="true"><Route className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <h3 id="career-roadmap-heading" className="text-base font-semibold">Milestone timeline</h3>
                <p className="mt-1 text-sm leading-6 text-muted">Your current stage, the work ahead, and the job-ready outcome.</p>
              </div>
            </div>
            <Progress className="mt-5" value={completedMilestones} max={Math.max(report.roadmap.length, 1)} ariaLabel={`${completedMilestones} of ${report.roadmap.length} career milestones complete`} />
            <ol className="mt-6 border-l border-ui pl-5" data-testid="career-mission-roadmap">
              {report.roadmap.map((step) => (
                <li key={step.id} className="relative pb-6 last:pb-0">
                  <span className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-background ${roadmapDot(step.status)}`} aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold">{step.label}</h4>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${roadmapStatusTone(step.status)}`}>{roadmapStatusLabel(step.status)}</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted">{step.action}</p>
                  {step.href && (
                    <Link href={step.href} className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-brand-light transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none sm:min-h-8">
                      Open milestone <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="recommended-work-heading">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-success/10 text-success-light" aria-hidden="true"><BookOpen className="h-4 w-4" /></span>
              <div>
                <h3 id="recommended-work-heading" className="text-base font-semibold">Supporting work</h3>
                <p className="mt-1 text-sm leading-6 text-muted">Compact recommendations ordered by their expected mission impact.</p>
              </div>
            </div>
            {remainingRecommendations.length > 0 ? (
              <div className="mt-5 divide-y divide-ui border-y border-ui">
                {remainingRecommendations.map((item) => <RecommendationRow key={item.id} item={item} />)}
              </div>
            ) : (
              <EmptyState compact className="mt-5" icon={<CheckCircle2 className="h-5 w-5 text-success" />} title="No additional work is queued" description={primaryRecommendation ? "Complete the priority action above. New recommendations appear as your evidence changes." : "Your current evidence has no unresolved recommendations."} />
            )}
          </section>
        </div>
      </section>

      <ProfileSyncPanel initialState={initialProfileSync} unavailableReason={profileSyncError} />

      {report.portfolio && <PortfolioHealth portfolio={report.portfolio} />}

      <section aria-labelledby="career-evidence-coverage-heading">
        <SectionHeader id="career-evidence-coverage-heading" title="Evidence coverage" description="Inspect the proof behind your skills and the completeness of each career source." />
        <div className="mt-7 grid gap-12 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] xl:gap-16">
          <section className="min-w-0" aria-labelledby="skill-evidence-heading">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h3 id="skill-evidence-heading" className="text-base font-semibold">Skill evidence</h3>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">Confidence grows when a skill appears in applied evidence, not only a list.</p>
              </div>
              <Select aria-label="Filter skill category" value={skillCategory} onChange={(event) => setSkillCategory(event.target.value)} className="w-full text-xs sm:w-auto sm:min-w-44">
                <option value="all">All categories</option>
                {categories.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item] ?? item}</option>)}
              </Select>
            </div>
            {visibleSkills.length > 0 ? (
              <div className="mt-6 grid gap-x-8 gap-y-6 md:grid-cols-2">{visibleSkills.map((skill) => <SkillRow key={skill.id} skill={skill} />)}</div>
            ) : (
              <EmptyState compact className="mt-5" icon={<Code2 className="h-5 w-5" />} title="No skills in this category" description="Choose another category to inspect the available evidence." />
            )}
          </section>

          <section aria-labelledby="career-completeness-heading">
            <h3 id="career-completeness-heading" className="text-base font-semibold">Evidence ledger</h3>
            <p className="mt-1 text-sm leading-6 text-muted">Coverage across every source that supports your career story.</p>
            <div className="mt-5 divide-y divide-ui border-y border-ui">
              {report.completeness.map((item) => (
                <div key={item.id} className="py-4">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium">{item.label}</span>
                    <span className={`tabular-nums ${scoreTone(item.score)}`}>{item.score}%</span>
                  </div>
                  <Progress className="mt-2" value={item.score} ariaLabel={`${item.label} completeness ${item.score}%`} />
                  {item.missing && <p className="mt-1.5 text-xs leading-5 text-subtle">{item.missing}</p>}
                </div>
              ))}
            </div>
          </section>
        </div>
      </section>

      <section aria-labelledby="career-findings-heading">
        <SectionHeader id="career-findings-heading" title="What the evidence says" description="Role gaps and grounded observations, separated from the actions above." />
        <div className="mt-7 grid gap-12 xl:grid-cols-2 xl:gap-16">
          <div>
            <SectionHeader id="priority-gaps-heading" title="Priority skill gaps" description="Highest-impact gaps against the selected role baseline." icon={<CircleAlert className="h-4 w-4 text-warning" />} level={3} />
            {planError && <Alert tone="danger" className="mt-4">{planError}</Alert>}
            {report.gaps.length > 0 ? (
              <div className="mt-4 divide-y divide-ui border-y border-ui">
                {report.gaps.slice(0, 8).map((gap) => (
                  <article key={gap.id} className="py-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{gap.skill}</h3>
                      <span className="rounded-md bg-surface-raised px-2 py-1 text-xs text-muted">{gap.kind.replaceAll("_", " ")}</span>
                      <span className="ml-auto text-xs font-medium text-warning-light">Potential +{gap.readinessImpact}</span>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-muted">{gap.whyItMatters}</p>
                    <GapLearning
                      skill={gap.skill}
                      fallback={gap.learningPath}
                      recommendation={learningBySkill.get(gap.skill.toLowerCase()) ?? null}
                      planned={(pick) => plannedActivities.has(`${gap.skill.toLowerCase()}|${pickActivity(pick)}`)}
                      busyKey={planBusy}
                      onAdd={(pick) => addToPlan(gap.skill, pick)}
                    />
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState compact className="mt-4" icon={<CheckCircle2 className="h-5 w-5 text-success" />} title="Core role evidence is covered" description="No priority role-baseline gaps were detected in the current profile." />
            )}
          </div>

          <div>
            <SectionHeader id="evidence-insights-heading" title="Evidence insights" description="Grounded observations from your Resume and connected sources." icon={<Sparkles className="h-4 w-4 text-info" />} level={3} />
            {report.insights.length > 0 ? (
              <div className="mt-4 divide-y divide-ui border-y border-ui">
                {report.insights.map((insight) => (
                  <article key={insight.id} className="flex gap-3 py-5">
                    <InsightIcon tone={insight.tone} />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold leading-6">{insight.text}</h3>
                      <p className="mt-1 text-xs leading-5 text-subtle">Evidence: {insight.evidence.join("; ")}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState compact className="mt-4" icon={<Sparkles className="h-5 w-5" />} title="More evidence will unlock insights" description="Connect or refresh profile sources to create grounded comparisons." />
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="career-learning-progress-heading" className="border-y border-ui py-6">
        <LearningProgressPanel
          headingId="career-learning-progress-heading"
          records={learning}
          onSaved={(record) => setLearning((current) => current.some((item) => item.id === record.id) ? current.map((item) => item.id === record.id ? record : item) : [record, ...current])}
        />
      </section>

      <section aria-labelledby="career-activity-heading" data-testid="career-mission-activity">
        <SectionHeader id="career-activity-heading" title="Momentum and activity" description="Recent movement in your score and the evidence events behind your profile." />
        <div className="mt-7 grid gap-12 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16">
          <section className="border-y border-ui py-5" aria-labelledby="career-progress-heading">
            <h3 id="career-progress-heading" className="text-base font-semibold">Progress</h3>
            <p className="mt-1 text-sm leading-6 text-muted">Change from immutable profile snapshots.</p>
            <div className="mt-5 grid grid-cols-2 divide-x divide-ui" data-testid="career-mission-progress">
              <ProgressDelta label="7 days" value={report.progress.weeklyDelta} />
              <ProgressDelta label="30 days" value={report.progress.monthlyDelta} />
            </div>
            <p className="mt-4 text-xs leading-5 text-subtle">A dash means there is not enough snapshot history yet.</p>
          </section>

          <section className="min-w-0" aria-labelledby="career-timeline-heading">
            <SectionHeader id="career-timeline-heading" title="Career timeline" description="Experience and platform evidence, newest first." icon={<Clock3 className="h-4 w-4 text-brand-light" />} level={3} />
            {report.timeline.length > 0 ? (
              <ol className="mt-5 divide-y divide-ui border-y border-ui" data-testid="career-timeline">
                {report.timeline.slice(0, 12).map((item) => (
                  <li key={`${item.type}-${item.id}`} className="grid gap-3 py-4 sm:grid-cols-[88px_28px_minmax(0,1fr)] sm:items-start">
                    <time className="text-xs tabular-nums text-subtle" dateTime={item.occurredAt ?? undefined}>{formatTimelineDate(item.occurredAt)}</time>
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand/10 text-brand-light" aria-hidden="true"><Clock3 className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold">{item.title}</h4>
                        <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-muted">{item.type.replaceAll("_", " ")}</span>
                      </div>
                      {item.subtitle && <p className="mt-1 max-w-3xl text-xs leading-5 text-muted">{item.subtitle}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState compact className="mt-5" icon={<Clock3 className="h-5 w-5" />} title="No timeline events yet" description="Resume versions and application activity will appear here as your profile develops." />
            )}
          </section>
        </div>
      </section>

      <details className="rounded-lg border border-ui bg-surface/35 px-4 py-3 text-xs text-muted">
        <summary className="min-h-11 cursor-pointer select-none py-2 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8 sm:py-1">How this mission is measured</summary>
        <ul className="mt-3 space-y-2 border-t border-ui pt-3 leading-5">{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
      </details>
      </div>
    </div>
  );
}

function CareerScore({ score, confidence }: { score: number; confidence: number }) {
  const ringTone = score >= 75 ? "text-success" : score >= 50 ? "text-warning" : "text-danger";
  return (
    <div className="flex items-center gap-4" role="img" aria-label={`Career health ${score} out of 100, ${confidence}% confidence`}>
      <div className="relative grid h-28 w-28 shrink-0 place-items-center">
        <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="9" className="text-surface-raised" />
          <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray={`${score} 100`} className={ringTone} />
        </svg>
        <div className="relative">
          <span className={`block text-3xl font-semibold tabular-nums ${scoreTone(score)}`}>{score}</span>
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

function EvidenceLedgerItem({ icon, label, value, score }: { icon: ReactNode; label: string; value: string; score?: number }) {
  return (
    <div className="min-w-0 bg-surface-elevated px-5 py-4 sm:px-6">
      <div className="flex items-center gap-2 text-subtle">
        <span className="text-brand-light" aria-hidden="true">{icon}</span>
        <dt className="text-xs">{label}</dt>
        {score != null && <span className={`ml-auto text-xs tabular-nums ${scoreTone(score)}`}>{score}%</span>}
      </div>
      <dd className="mt-2 truncate text-sm font-medium text-foreground">{value}</dd>
      {score != null && <Progress className="mt-2" value={score} ariaLabel={`${label} evidence coverage ${score}%`} />}
    </div>
  );
}

function NextAction({ item }: { item: CareerRecommendation | null }) {
  if (!item) {
    return (
      <section className="flex h-full flex-col justify-center" aria-labelledby="next-action-heading" data-testid="career-next-action">
        <span className="flex h-10 w-10 items-center justify-center rounded-md bg-success/10 text-success-light" aria-hidden="true"><CheckCircle2 className="h-5 w-5" /></span>
        <h3 id="next-action-heading" className="mt-4 text-lg font-semibold">Your current evidence is on track</h3>
        <p className="mt-2 text-sm leading-6 text-muted">No unresolved recommendation is waiting. Refresh the profile when your Resume or connected evidence changes.</p>
      </section>
    );
  }

  return (
    <section className="flex h-full flex-col" aria-labelledby="next-action-heading" data-testid="career-next-action">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand/10 text-brand-light" aria-hidden="true"><Target className="h-4 w-4" /></span>
        <p className="text-xs font-medium text-brand-light">Today&apos;s mission</p>
      </div>
      <h3 id="next-action-heading" className="mt-5 text-xl font-semibold leading-7 text-balance">{item.title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted text-pretty">{item.why}</p>
      {item.href && <div className="mt-5"><RecommendationAction item={item} label={item.href.startsWith("http") ? "Start mission" : "Continue mission"} /></div>}
      <p className="mt-4 text-xs leading-5 text-subtle"><span className="font-medium text-foreground">Do next:</span> {item.action}</p>
      <dl className="mt-5 grid grid-cols-2 gap-4 border-y border-ui py-4 text-xs">
        <div>
          <dt className="text-subtle">Estimated impact</dt>
          <dd className="mt-1 font-medium text-warning-light">+{item.impact} readiness</dd>
        </div>
        <div>
          <dt className="text-subtle">Estimated effort</dt>
          <dd className="mt-1 flex items-center gap-1.5 font-medium text-foreground"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{item.effort}</dd>
        </div>
      </dl>
    </section>
  );
}

function MissionDock({ targetRole, score, milestone, item }: { targetRole: string; score: number; milestone: string; item: CareerRecommendation | null }) {
  return (
    <div className="sticky top-16 z-20 -mx-2 mt-4 border-y border-ui bg-background/95 px-2 py-2" data-testid="career-mission-dock" aria-label="Mission progress">
      <div className="flex min-h-11 items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand/10 text-brand-light" aria-hidden="true"><Target className="h-4 w-4" /></span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{targetRole}</p>
          <p className="truncate text-xs text-subtle sm:hidden">{milestone}</p>
        </div>
        <span className={`ml-auto shrink-0 text-sm font-semibold tabular-nums ${scoreTone(score)}`}>{score}/100</span>
        <span className="hidden min-w-0 truncate border-l border-ui pl-3 text-xs text-muted sm:block">Next: {milestone}</span>
        {item?.href && <RecommendationAction item={item} label="Continue" compact />}
      </div>
    </div>
  );
}

function ReadinessGroup({ title, description, items }: { title: string; description: string; items: CareerMetric[] }) {
  return (
    <section aria-label={title}>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
      <div className="mt-4 divide-y divide-ui border-y border-ui">
        {items.map((item) => <ReadinessMetric key={item.id} item={item} />)}
      </div>
    </section>
  );
}

function ReadinessMetric({ item }: { item: CareerMetric }) {
  return (
    <article className="min-w-0 py-4">
      <div className="flex items-center gap-3">
        <h4 className="min-w-0 flex-1 text-sm font-medium text-foreground">{item.label}</h4>
        <span className={`text-xs font-medium ${item.status === "strong" ? "text-success-light" : item.status === "developing" ? "text-warning-light" : "text-danger-light"}`}>{scoreStatus(item)}</span>
        <span className={`w-8 text-right text-sm font-semibold tabular-nums ${scoreTone(item.score)}`}>{item.score}</span>
      </div>
      <Progress className="mt-2.5" value={item.score} ariaLabel={`${item.label} ${item.score} out of 100`} />
      <p className="mt-2 text-xs leading-5 text-subtle">{item.explanation}</p>
    </article>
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

function GapLearning({ skill, fallback, recommendation, planned, busyKey, onAdd }: {
  skill: string;
  fallback: string;
  recommendation: SkillLearningRecommendation | null;
  planned: (pick: LearningPick) => boolean;
  busyKey: string | null;
  onAdd: (pick: LearningPick) => void;
}) {
  if (!recommendation?.picks.length) {
    return <p className="mt-2 text-xs leading-5 text-subtle"><span className="font-medium text-foreground">Next:</span> {fallback}</p>;
  }
  return (
    <div className="mt-3" data-testid="gap-learning">
      {recommendation.demandReason && <p className="text-xs font-medium text-foreground">{recommendation.demandReason}</p>}
      <ul className="mt-2 space-y-3">
        {recommendation.picks.map((pick) => {
          const key = `${skill}:${pick.resource.provider}:${pick.resource.externalId}`;
          const added = planned(pick);
          return (
            <li key={key} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-md bg-surface-raised px-2 py-0.5 text-xs text-muted">{PICK_LABELS[pick.slot]}</span>
                  <a href={pick.resource.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 font-medium text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">
                    <span className="truncate">{pick.resource.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </p>
                <p className="mt-1 text-xs leading-5 text-subtle">{pick.reason}</p>
              </div>
              {pick.slot !== "docs" && (
                <Button size="sm" variant="secondary" disabled={added || busyKey !== null} onClick={() => onAdd(pick)} aria-label={`Add ${pick.resource.title} to my learning plan`}>
                  {added ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : null}
                  {added ? "In your plan" : busyKey === key ? "Adding…" : "Add to my learning plan"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SectionHeader({ id, title, description, aside, icon, level = 2 }: {
  id: string;
  title: string;
  description?: string;
  aside?: ReactNode;
  icon?: ReactNode;
  level?: 2 | 3;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {icon && <span aria-hidden="true">{icon}</span>}
          <Heading id={id} className={`${level === 3 ? "text-base" : "text-lg"} font-semibold text-balance`}>{title}</Heading>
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
    <article className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <RecommendationIcon kind={item.kind} />
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-semibold">{item.title}</h4>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <div className="flex gap-1"><dt className="text-subtle">Priority</dt><dd className="font-medium text-foreground">{recommendationPriority(item.priority)}</dd></div>
            <div className="flex gap-1"><dt className="text-subtle">Impact</dt><dd className="font-medium text-warning-light">+{item.impact}</dd></div>
            <div className="flex gap-1"><dt className="text-subtle">Time</dt><dd className="font-medium text-foreground">{item.effort}</dd></div>
          </dl>
        </div>
        {item.href && <RecommendationAction item={item} label="Open" compact />}
      </div>
      <details className="mt-2 sm:ml-11">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-8">Why this matters</summary>
        <p className="mt-1 text-xs leading-5 text-muted">{item.why}</p>
        <p className="mt-2 text-xs leading-5 text-subtle"><span className="font-medium text-foreground">Suggested action:</span> {item.action}</p>
      </details>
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

function recommendationPriority(priority: number): string {
  if (priority >= 75) return "High";
  if (priority >= 50) return "Medium";
  return "Low";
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
