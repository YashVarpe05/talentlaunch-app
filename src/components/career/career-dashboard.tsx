"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CheckCircle2,
  CircleAlert,
  Code2,
  ExternalLink,
  GitBranch,
  GraduationCap,
  RefreshCw,
  Route,
  Sparkles,
} from "lucide-react";
import type { CareerIntelligenceReport, CareerRecommendation, CareerSkill } from "@/lib/career-intelligence";
import { CAREER_TARGET_ROLES } from "@/lib/career-roles";

type ApiResponse = { data?: { report?: CareerIntelligenceReport; persisted?: boolean }; detail?: string; error?: string };

const CATEGORY_LABELS: Record<string, string> = {
  programming_languages: "Languages", frameworks: "Frameworks", libraries: "Libraries", databases: "Databases",
  cloud: "Cloud", devops: "DevOps", ai: "AI", machine_learning: "Machine Learning", data_science: "Data Science",
  blockchain: "Blockchain", testing: "Testing", ui_ux: "UI/UX", mobile: "Mobile", backend: "Backend",
  frontend: "Frontend", security: "Security", soft_skills: "Soft Skills", leadership: "Leadership", communication: "Communication",
};

function scoreTone(score: number): string {
  return score >= 75 ? "text-emerald-300" : score >= 50 ? "text-amber-200" : "text-rose-300";
}

function barTone(score: number): string {
  return score >= 75 ? "bg-emerald-400" : score >= 50 ? "bg-amber-300" : "bg-rose-400";
}

export function CareerDashboard({ initialReport, initialPersisted }: { initialReport: CareerIntelligenceReport; initialPersisted: boolean }) {
  const [report, setReport] = useState(initialReport);
  const [selectedRole, setSelectedRole] = useState(CAREER_TARGET_ROLES.includes(report.targetRole as (typeof CAREER_TARGET_ROLES)[number]) ? report.targetRole : "Custom Role");
  const [customRole, setCustomRole] = useState(selectedRole === "Custom Role" ? report.targetRole : "");
  const [skillCategory, setSkillCategory] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [persisted, setPersisted] = useState(initialPersisted);

  const categories = useMemo(() => [...new Set(report.skills.map((skill) => skill.category))], [report.skills]);
  const visibleSkills = useMemo(() => report.skills.filter((skill) => skillCategory === "all" || skill.category === skillCategory).slice(0, 24), [report.skills, skillCategory]);

  async function refresh() {
    const targetRole = selectedRole === "Custom Role" ? customRole.trim() : selectedRole;
    if (targetRole.length < 2) {
      setError("Enter a target role.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/career-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetRole }),
      });
      const payload = await response.json() as ApiResponse;
      if (!response.ok || !payload.data?.report) throw new Error(payload.detail ?? payload.error ?? "Career profile refresh failed.");
      setReport(payload.data.report);
      setPersisted(Boolean(payload.data.persisted));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Career profile refresh failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <section className="border-y border-white/10 bg-white/[0.02] px-4 py-6 sm:px-6">
        <div className="grid gap-6 xl:grid-cols-[220px_minmax(0,1fr)_340px] xl:items-center">
          <div className="flex items-center gap-4 xl:block">
            <div className="relative grid h-28 w-28 shrink-0 place-items-center xl:mx-auto">
              <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="10" className="text-emerald-400/15" />
                <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" pathLength="100" strokeDasharray={`${report.profile.careerScore} 100`} className="text-emerald-400" />
              </svg>
              <span className="relative text-3xl font-semibold tabular-nums">{report.profile.careerScore}</span>
            </div>
            <div className="xl:mt-3 xl:text-center">
              <p className="text-sm font-medium">Career health</p>
              <p className="mt-1 text-xs text-foreground/45">{report.profile.careerConfidence}% confidence</p>
            </div>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-sky-400/20 bg-sky-400/10 px-2 py-1 text-xs font-medium text-sky-200">{report.profile.stageLabel}</span>
              <span className="text-xs text-foreground/45">{report.profile.stageConfidence}% stage confidence</span>
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight">{report.profile.currentPosition}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/55">Evidence-based readiness for {report.targetRole}. Scores reflect what Talent Launch can verify across the current resume and connected profile data.</p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-foreground/50">
              <span>Resume v{report.evidenceSummary.resume ? "current" : "missing"}</span>
              <span>GitHub {report.evidenceSummary.github ? "scanned" : "not scanned"}</span>
              <span>{report.evidenceSummary.projects} projects</span>
              <span>{report.evidenceSummary.applications} applications</span>
            </div>
          </div>
          <div className="space-y-3 border-t border-white/10 pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
            <label className="block text-xs font-medium text-foreground/60" htmlFor="career-target-role">Target role</label>
            <select id="career-target-role" value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)} className="h-10 w-full rounded-md border border-white/10 bg-background px-3 text-sm outline-none focus:border-brand/60">
              {CAREER_TARGET_ROLES.map((role) => <option key={role}>{role}</option>)}
              <option>Custom Role</option>
            </select>
            {selectedRole === "Custom Role" && <input value={customRole} onChange={(event) => setCustomRole(event.target.value)} maxLength={80} placeholder="e.g. Robotics Engineer" className="h-10 w-full rounded-md border border-white/10 bg-background px-3 text-sm outline-none focus:border-brand/60" />}
            <button type="button" onClick={refresh} disabled={busy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-brand px-4 text-sm font-medium text-white disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
              {busy ? "Refreshing" : "Refresh profile"}
            </button>
            <p className="text-[11px] text-foreground/35">{persisted ? "Saved as an evidence snapshot" : "Migration required to save snapshots"}</p>
          </div>
        </div>
        {error && <p role="alert" className="mt-4 rounded-md border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
      </section>

      <section aria-labelledby="readiness-heading">
        <div className="mb-3 flex items-center justify-between"><h2 id="readiness-heading" className="text-sm font-semibold uppercase text-foreground/60">Readiness signals</h2><span className="text-xs text-foreground/35">Updated {new Date(report.generatedAt).toLocaleString()}</span></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {report.metrics.map((item) => <div key={item.id} className="min-w-0 rounded-md border border-white/10 bg-white/[0.02] p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs text-foreground/50">{item.label}</p><span className={`text-lg font-semibold tabular-nums ${scoreTone(item.score)}`}>{item.score}</span></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full ${barTone(item.score)}`} style={{ width: `${item.score}%` }} /></div><p className="mt-3 line-clamp-3 text-[11px] leading-4 text-foreground/40">{item.explanation}</p></div>)}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.8fr)]">
        <div className="min-w-0 border-y border-white/10 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Skill evidence graph</h2><p className="mt-1 text-xs text-foreground/45">Confidence grows when a skill appears in applied evidence, not only a list.</p></div><select aria-label="Filter skill category" value={skillCategory} onChange={(event) => setSkillCategory(event.target.value)} className="h-9 rounded-md border border-white/10 bg-background px-3 text-xs"><option value="all">All categories</option>{categories.map((item) => <option key={item} value={item}>{CATEGORY_LABELS[item] ?? item}</option>)}</select></div>
          <div className="mt-5 grid gap-x-5 gap-y-3 md:grid-cols-2">
            {visibleSkills.map((skill) => <SkillRow key={skill.id} skill={skill} />)}
            {!visibleSkills.length && <p className="text-sm text-foreground/45">No skills are available in this category.</p>}
          </div>
        </div>
        <div className="border-y border-white/10 py-5">
          <h2 className="font-semibold">Career completeness</h2>
          <div className="mt-4 space-y-3">
            {report.completeness.map((item) => <div key={item.id}><div className="flex items-center justify-between text-xs"><span className="text-foreground/60">{item.label}</span><span className={scoreTone(item.score)}>{item.score}%</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full ${barTone(item.score)}`} style={{ width: `${item.score}%` }} /></div>{item.missing && <p className="mt-1 text-[10px] leading-4 text-foreground/35">{item.missing}</p>}</div>)}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <div>
          <div className="flex items-center gap-2"><CircleAlert className="h-4 w-4 text-amber-300" /><h2 className="font-semibold">Priority skill gaps</h2></div>
          <div className="mt-4 divide-y divide-white/10 border-y border-white/10">
            {report.gaps.slice(0, 8).map((gap) => <div key={gap.id} className="py-4"><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{gap.skill}</p><span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] uppercase text-foreground/45">{gap.kind}</span><span className="ml-auto text-xs text-amber-200">+{gap.readinessImpact} potential</span></div><p className="mt-2 text-sm leading-5 text-foreground/55">{gap.whyItMatters}</p><p className="mt-2 text-xs text-foreground/40">Next: {gap.learningPath}</p></div>)}
            {!report.gaps.length && <div className="flex items-center gap-2 py-6 text-sm text-emerald-200"><CheckCircle2 className="h-4 w-4" />No priority role-baseline gaps detected.</div>}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-sky-300" /><h2 className="font-semibold">Evidence insights</h2></div>
          <div className="mt-4 space-y-3">
            {report.insights.map((insight) => <div key={insight.id} className="rounded-md border border-white/10 bg-white/[0.02] p-4"><p className="text-sm font-medium">{insight.text}</p><p className="mt-2 text-xs leading-5 text-foreground/45">Evidence: {insight.evidence.join("; ")}</p></div>)}
            {!report.insights.length && <p className="border-y border-white/10 py-6 text-sm text-foreground/45">Add more profile evidence to generate grounded insights.</p>}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(320px,0.7fr)_minmax(0,1.3fr)]">
        <div>
          <div className="flex items-center gap-2"><Route className="h-4 w-4 text-brand-light" /><h2 className="font-semibold">Career roadmap</h2></div>
          <ol className="mt-4 border-l border-white/10 pl-5">
            {report.roadmap.map((step) => <li key={step.id} className="relative pb-5 last:pb-0"><span className={`absolute -left-[25px] top-0 h-2.5 w-2.5 rounded-full ${step.status === "complete" ? "bg-emerald-400" : step.status === "current" ? "bg-sky-400" : step.status === "next" ? "bg-amber-300" : "bg-white/20"}`} /><div className="flex items-center gap-2"><p className="text-sm font-medium">{step.label}</p><span className="text-[10px] uppercase text-foreground/35">{step.status}</span></div><p className="mt-1 text-xs leading-5 text-foreground/45">{step.action}</p>{step.href && <Link href={step.href} className="mt-1 inline-flex items-center gap-1 text-xs text-brand-light">Open <ArrowRight className="h-3 w-3" /></Link>}</li>)}
          </ol>
        </div>
        <div>
          <div className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-emerald-300" /><h2 className="font-semibold">Recommended next work</h2></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {report.recommendations.slice(0, 8).map((item) => <RecommendationRow key={item.id} item={item} />)}
          </div>
        </div>
      </section>

      <section className="grid gap-6 border-t border-white/10 pt-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div>
          <h2 className="font-semibold">Progress</h2>
          <div className="mt-4 grid grid-cols-2 gap-3"><ProgressDelta label="7 days" value={report.progress.weeklyDelta} /><ProgressDelta label="30 days" value={report.progress.monthlyDelta} /></div>
          <p className="mt-4 text-xs leading-5 text-foreground/40">Progress compares immutable profile snapshots. A dash means there is not enough history yet.</p>
        </div>
        <div>
          <h2 className="font-semibold">Career timeline</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {report.timeline.slice(0, 12).map((item) => <div key={`${item.type}-${item.id}`} className="rounded-md border border-white/10 px-3 py-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] uppercase text-foreground/35">{item.type.replaceAll("_", " ")}</span><span className="text-[10px] text-foreground/30">{item.occurredAt ?? "Date unavailable"}</span></div><p className="mt-1 text-sm font-medium">{item.title}</p>{item.subtitle && <p className="mt-1 line-clamp-2 text-xs text-foreground/45">{item.subtitle}</p>}</div>)}
          </div>
        </div>
      </section>

      <details className="border-t border-white/10 pt-4 text-xs text-foreground/40"><summary className="cursor-pointer select-none">Method limits</summary><ul className="mt-3 space-y-1">{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul></details>
    </div>
  );
}

function SkillRow({ skill }: { skill: CareerSkill }) {
  return <div className="min-w-0"><div className="flex items-center gap-2"><span className="truncate text-sm font-medium">{skill.name}</span><span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase text-foreground/40">{skill.maturity}</span><span className={`ml-auto text-xs tabular-nums ${scoreTone(skill.evidenceScore)}`}>{skill.evidenceScore}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full ${barTone(skill.evidenceScore)}`} style={{ width: `${skill.evidenceScore}%` }} /></div><div className="mt-1.5 flex flex-wrap gap-2 text-[10px] text-foreground/35"><span>{CATEGORY_LABELS[skill.category]}</span>{skill.experienceCount > 0 && <span>{skill.experienceCount} exp</span>}{skill.projectCount > 0 && <span>{skill.projectCount} projects</span>}{skill.githubEvidence && <span>GitHub</span>}<span>{skill.trend}</span></div></div>;
}

function RecommendationRow({ item }: { item: CareerRecommendation }) {
  const content = <><div className="flex items-start gap-3"><RecommendationIcon kind={item.kind} /><div className="min-w-0"><div className="flex items-center gap-2"><p className="text-sm font-medium">{item.title}</p>{item.href?.startsWith("http") && <ExternalLink className="h-3 w-3 text-foreground/30" />}</div><p className="mt-1 text-xs leading-5 text-foreground/45">{item.why}</p><div className="mt-2 flex gap-3 text-[10px] text-foreground/35"><span>{item.effort}</span><span>Impact +{item.impact}</span></div></div></div></>;
  const className = "block rounded-md border border-white/10 bg-white/[0.02] p-4 transition-colors hover:border-brand/30";
  return item.href ? item.href.startsWith("http") ? <a className={className} href={item.href} target="_blank" rel="noreferrer">{content}</a> : <Link className={className} href={item.href}>{content}</Link> : <div className={className}>{content}</div>;
}

function RecommendationIcon({ kind }: { kind: CareerRecommendation["kind"] }) {
  const className = "mt-0.5 h-4 w-4 shrink-0 text-brand-light";
  if (kind === "project") return <Code2 className={className} />;
  if (kind === "learning" || kind === "certification") return <GraduationCap className={className} />;
  if (kind === "interview") return <BriefcaseBusiness className={className} />;
  if (kind === "github") return <GitBranch className={className} />;
  return <Sparkles className={className} />;
}

function ProgressDelta({ label, value }: { label: string; value: number | null }) {
  const tone = value == null ? "text-foreground/40" : value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-foreground/60";
  return <div className="rounded-md border border-white/10 p-3"><p className="text-[10px] text-foreground/40">{label}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value == null ? "-" : `${value > 0 ? "+" : ""}${value}`}</p></div>;
}
