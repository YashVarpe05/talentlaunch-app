"use client";

import { memo, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  Code2,
  FileSearch,
  GitCompare,
  GraduationCap,
  KeyRound,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import type { IntelligenceFactor, IntelligenceRecommendation, ResumeIntelligenceReport } from "@/lib/resume-intelligence-types";
import {
  compareResumeIntelligence,
  getResumeKeywordAnalysis,
} from "@/lib/resume-report-view-model";
import { ReportExplanation, ReportTooltip, type ReportExplanationProps } from "./report-explanation";

export type ResumeReportVersion = {
  id: string;
  label: string;
  score: number | null;
  updatedAt: string;
  report: ResumeReport;
};

type ReportTab = "overview" | "skills" | "experience" | "projects" | "education" | "keywords" | "timeline" | "roadmap" | "compare";

const TABS: Array<{ id: ReportTab; label: string; icon: ReactNode }> = [
  { id: "overview", label: "Dashboard", icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { id: "skills", label: "Skills", icon: <Code2 className="h-3.5 w-3.5" /> },
  { id: "experience", label: "Experience", icon: <BriefcaseBusiness className="h-3.5 w-3.5" /> },
  { id: "projects", label: "Projects", icon: <FileSearch className="h-3.5 w-3.5" /> },
  { id: "education", label: "Education", icon: <GraduationCap className="h-3.5 w-3.5" /> },
  { id: "keywords", label: "Keywords", icon: <KeyRound className="h-3.5 w-3.5" /> },
  { id: "timeline", label: "Timeline", icon: <Clock3 className="h-3.5 w-3.5" /> },
  { id: "roadmap", label: "Roadmap", icon: <ListChecks className="h-3.5 w-3.5" /> },
  { id: "compare", label: "Compare", icon: <GitCompare className="h-3.5 w-3.5" /> },
];

function roundedScore(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}

function scoreColor(value: number | null): string {
  if (value == null) return "text-foreground/45";
  if (value >= 80) return "text-emerald-300";
  if (value >= 55) return "text-amber-300";
  return "text-rose-300";
}

function scoreBarColor(value: number | null): string {
  if (value == null) return "bg-white/15";
  if (value >= 80) return "bg-emerald-400";
  if (value >= 55) return "bg-amber-400";
  return "bg-rose-400";
}

function healthLabel(score: number | null, issues: number): string {
  if (score == null) return "Review";
  if (score >= 85 && issues <= 3) return "Excellent";
  if (score >= 70) return "Healthy";
  if (score >= 55) return "Developing";
  return "At risk";
}

function dateLabel(value: string): string {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return "Saved version";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function MetricCard({ icon, label, value, detail, tone, onClick, explanation }: { icon: ReactNode; label: string; value: string; detail: string; tone: "emerald" | "sky" | "amber" | "rose"; onClick: () => void; explanation: ReportExplanationProps }) {
  const tones = {
    emerald: "border-emerald-400/20 bg-emerald-400/[0.055] text-emerald-200",
    sky: "border-sky-400/20 bg-sky-400/[0.055] text-sky-200",
    amber: "border-amber-400/20 bg-amber-400/[0.055] text-amber-200",
    rose: "border-rose-400/20 bg-rose-400/[0.055] text-rose-200",
  } as const;
  return (
    <article className={`report-card min-w-0 overflow-hidden rounded-lg border ${tones[tone]}`}>
      <button type="button" onClick={onClick} className="w-full p-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/70">
        <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider opacity-80">{icon}{label}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{value}</p>
        <p className="mt-1 text-xs leading-relaxed text-foreground/52">{detail}</p>
      </button>
      <ReportExplanation {...explanation} />
    </article>
  );
}

function ScoreBar({ label, score, detail, onClick }: { label: string; score: number | null; detail?: string; onClick?: () => void }) {
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper type={onClick ? "button" : undefined} onClick={onClick} className={`w-full border-b border-white/6 py-2.5 text-left outline-none last:border-0 ${onClick ? "transition-colors hover:bg-white/[0.025] focus-visible:bg-white/[0.04]" : ""}`}>
      <div className="flex min-w-0 items-center justify-between gap-3 text-xs">
        <span className="min-w-0 truncate font-medium text-foreground/72" title={label}>{label}</span>
        <span className={`shrink-0 font-semibold tabular-nums ${scoreColor(score)}`}>{score == null ? "N/A" : score}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${label} score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={score ?? undefined} aria-valuetext={score == null ? "Score unavailable" : `${score} out of 100`}>
        <span className={`report-progress block h-full rounded-full ${scoreBarColor(score)}`} style={{ width: `${score == null ? 0 : Math.max(2, Math.min(100, score))}%` }} />
      </div>
      {detail && <p className="mt-1 text-[10px] text-foreground/35">{detail}</p>}
    </Wrapper>
  );
}

function EmptyAnalysis({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center rounded-lg border border-dashed border-white/12 px-5 py-8 text-center">
      <Activity className="h-5 w-5 text-foreground/30" />
      <p className="mt-3 text-sm font-medium text-foreground/72">{title}</p>
      <p className="mt-1 max-w-lg text-xs leading-relaxed text-foreground/42">{detail}</p>
    </div>
  );
}

function FactorRows({ factors, empty }: { factors: IntelligenceFactor[]; empty: string }) {
  if (!factors.length) return <EmptyAnalysis title="No scored evidence" detail={empty} />;
  return (
    <div className="divide-y divide-white/6">
      {factors.map((factor) => {
        const score = roundedScore(factor.score);
        return (
          <article key={factor.factorId} className="report-card my-2 overflow-hidden rounded-lg border border-white/8 bg-white/[0.018] first:mt-0 last:mb-0">
            <div className="grid gap-2 p-3 md:grid-cols-[minmax(0,1fr)_92px] md:items-start">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-foreground/82">{factor.title}</p>
                  <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-foreground/38">{factor.applicability.replaceAll("_", " ")}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-foreground/48">{factor.definition}</p>
                {factor.action && <p className="mt-1.5 text-xs leading-relaxed text-sky-100/70">Next: {factor.action}</p>}
              </div>
              <div className="text-left md:text-right">
                <p className={`text-lg font-semibold tabular-nums ${scoreColor(score)}`}>{score == null ? "N/A" : score}</p>
                <p className="text-[10px] text-foreground/35">{Math.round(factor.confidence * 100)}% confidence</p>
              </div>
            </div>
            <ReportExplanation
              what={factor.definition}
              why={`This factor measures ${factor.title.toLocaleLowerCase()} using the normalized resume evidence available to the ${factor.ownerEngineId.replaceAll("_", " ")} engine.`}
              how={factor.action ?? "Keep the supporting evidence clear, specific, and easy for a recruiter or ATS parser to verify."}
              expectedImprovement={score == null ? "Adding the missing evidence enables a reliable score." : score >= 80 ? "Maintaining this evidence protects the current result." : "Completing the recommended action should improve this factor on the next analysis."}
              evidence={factor.evidenceRefs.map((item) => item.quote).filter(Boolean).slice(0, 2).join(" | ") || factor.missingEvidence.join("; ") || "No direct evidence was captured for this factor."}
              scoreImpact={score == null ? `Score withheld; ${factor.maxPoints} factor points are available.` : `${factor.earnedPoints ?? 0} of ${factor.maxPoints} factor points earned; factor score ${score}/100.`}
            />
          </article>
        );
      })}
    </div>
  );
}

function categoryTab(categoryId: string): ReportTab {
  if (categoryId === "skill_evidence") return "skills";
  if (categoryId === "impact_evidence" || categoryId === "career_narrative") return "experience";
  if (categoryId === "project_quality") return "projects";
  if (categoryId === "job_match_keywords") return "keywords";
  return "roadmap";
}

function OverviewPanel({ intelligence, report, onOpenTab }: { intelligence: ResumeIntelligenceReport; report: ResumeReport; onOpenTab: (tab: ReportTab) => void }) {
  const overall = roundedScore(intelligence.overallScore.value);
  const ats = roundedScore(intelligence.categoryScores.find((item) => item.categoryId === "ats_interoperability")?.score);
  const keywords = roundedScore(intelligence.keywordScore?.score);
  const issues = report.summary.failedChecks + report.summary.warningChecks;
  return (
    <div className="space-y-4" data-testid="report-overview-panel">
      <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard onClick={() => onOpenTab("roadmap")} icon={<Target className="h-4 w-4" />} label="Overall score" value={overall == null ? "Withheld" : `${overall}/100`} detail={`${Math.round(intelligence.overallScore.confidence * 100)}% confidence, ${Math.round(intelligence.overallScore.coverage * 100)}% evidence coverage`} tone="emerald" explanation={{ what: "A weighted summary of the active resume-quality categories.", why: "It gives you one consistent baseline for prioritizing the most valuable changes.", how: "Open the roadmap and resolve high-priority recommendations before smaller polish items.", expectedImprovement: `${report.summary.estimatedImpactPoints || 0} estimated points are available across current recommendations.`, evidence: `${Math.round(intelligence.overallScore.coverage * 100)}% of expected evidence was available to the scoring engines.`, scoreImpact: "This is the final weighted score; category weights remain fixed when evidence is missing." }} />
        <MetricCard onClick={() => onOpenTab("roadmap")} icon={<ShieldCheck className="h-4 w-4" />} label="ATS score" value={ats == null ? "N/A" : `${ats}/100`} detail="Extraction, reading order, structure, contact, and file integrity" tone="sky" explanation={{ what: "An estimate of how reliably common applicant tracking systems can read this resume.", why: "Parsing failures can hide otherwise strong experience from recruiters.", how: "Use standard headings, readable text, consistent dates, and simple document structure.", expectedImprovement: ats == null ? "Add enough structured content to enable scoring." : ats >= 80 ? "Maintain the current parser-safe structure." : "Resolve ATS and section-structure issues, then re-analyze.", evidence: "Based on parser output, section hierarchy, contact extraction, reading order, and file checks.", scoreImpact: "Contributes through the ATS interoperability category in Resume Quality." }} />
        <MetricCard onClick={() => onOpenTab("roadmap")} icon={<Activity className="h-4 w-4" />} label="Resume health" value={healthLabel(overall, issues)} detail={`${issues} open issue${issues === 1 ? "" : "s"} across the complete report`} tone={issues > 6 ? "rose" : issues > 2 ? "amber" : "emerald"} explanation={{ what: "A plain-language status derived from your score and open issue count.", why: "It separates a technically high score from a report that still contains important risks.", how: "Clear failed checks first, then warnings, then optional informational improvements.", expectedImprovement: issues ? `Resolving ${issues} open issue${issues === 1 ? "" : "s"} should move the report toward Healthy or Excellent.` : "No issue-driven improvement is currently required.", evidence: `${report.summary.failedChecks} failed and ${report.summary.warningChecks} warning checks are currently open.`, scoreImpact: "Health is descriptive; the underlying category checks determine the score." }} />
        <MetricCard onClick={() => onOpenTab("keywords")} icon={<KeyRound className="h-4 w-4" />} label={report.jdMatchScore == null ? "Keyword analysis" : "JD match"} value={`${roundedScore(report.jdMatchScore ?? keywords) ?? "N/A"}${report.jdMatchScore == null && keywords == null ? "" : "%"}`} detail={report.jdMatchScore == null ? "Role-language coverage is scored separately from Resume Quality" : "Evidence matched against the selected job description"} tone="amber" explanation={{ what: report.jdMatchScore == null ? "Coverage of role-relevant language found in the resume." : "Evidence-backed alignment with the selected job description.", why: "Relevant terms help recruiters and search systems find truthful role fit faster.", how: "Add only skills and language you can support with experience or project evidence.", expectedImprovement: "Improves role match and keyword coverage without changing unsupported facts.", evidence: "Required, matched, evidenced, and missing terms are shown in the Keywords view.", scoreImpact: report.jdMatchScore == null ? "Tracked separately unless a target job activates role matching." : "Affects JD match; it does not alter the fixed Resume Quality score." }} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4" aria-labelledby="category-scores-title">
          <div className="flex items-center justify-between gap-3">
            <div><h4 id="category-scores-title" className="flex items-center gap-2 text-sm font-semibold text-white">Category score chart <ReportTooltip label="Each category has a fixed weight. Missing evidence lowers confidence or withholds a score instead of silently changing the scoring formula." /></h4><p className="mt-1 text-xs text-foreground/38">Fixed weights stay unchanged when evidence is missing.</p></div>
            <BarChart3 className="h-4 w-4 text-brand-light" />
          </div>
          <div className="mt-3">
            {intelligence.categoryScores.map((category) => <ScoreBar key={category.categoryId} label={category.name} score={roundedScore(category.score)} detail={`${category.weight}% weight - ${Math.round(category.confidence * 100)}% confidence`} onClick={() => onOpenTab(categoryTab(category.categoryId))} />)}
          </div>
        </section>
        <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4" aria-labelledby="section-scores-title">
          <div className="flex items-center justify-between gap-3">
            <div><h4 id="section-scores-title" className="text-sm font-semibold text-white">Section scores</h4><p className="mt-1 text-xs text-foreground/38">Quality and issue density by parsed resume section.</p></div>
            <ListChecks className="h-4 w-4 text-sky-300" />
          </div>
          <div className="mt-3">
            {intelligence.sectionScores.length ? intelligence.sectionScores.slice(0, 10).map((section) => <ScoreBar key={section.sectionId} label={section.heading || section.sectionType} score={roundedScore(section.score)} detail={`${section.itemCount} items - ${section.issueCount} issues - ${Math.round(section.confidence * 100)}% confidence`} />) : <EmptyAnalysis title="No section scores yet" detail="The parser did not recover enough section structure for a reliable section-level score." />}
          </div>
        </section>
      </div>
      <p className="rounded-lg border border-sky-400/15 bg-sky-400/[0.045] px-3 py-2 text-[11px] leading-relaxed text-sky-100/60">
        ATS compatibility is an estimate based on known parsing and formatting practices. No score can guarantee an outcome in a specific employer system.
      </p>
    </div>
  );
}

function SkillsPanel({ intelligence, report }: { intelligence: ResumeIntelligenceReport; report: ResumeReport }) {
  const skills = report.resumeSnapshot?.skills ?? [];
  const missingEvidence = skills.filter((skill) => skill.evidenceCount === 0);
  const factors = intelligence.factors.filter((factor) => factor.categoryId === "skill_evidence");
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4">
        <h4 className="text-sm font-semibold text-white">Detected skills</h4>
        <p className="mt-1 text-xs text-foreground/40">Skills come from the normalized Resume JSON, not keyword guesses.</p>
        {skills.length ? <div className="mt-3 flex flex-wrap gap-2">{skills.map((skill) => <span key={skill.id} className={`rounded border px-2 py-1 text-xs ${skill.evidenceCount ? "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-100" : "border-amber-400/20 bg-amber-400/[0.06] text-amber-100"}`} title={`${skill.category}; ${skill.evidenceCount} evidence references`}>{skill.name}</span>)}</div> : <EmptyAnalysis title="No structured skills detected" detail="Add a clear Skills section and connect important skills to experience or project evidence." />}
        <div className="mt-4 border-t border-white/8 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/80">Missing evidence</p>
          <p className="mt-1 text-xs leading-relaxed text-foreground/45">{missingEvidence.length ? missingEvidence.map((skill) => skill.name).join(", ") : "Every detected skill has at least one linked evidence reference."}</p>
        </div>
      </section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Skill evidence analysis</h4><div className="mt-2"><FactorRows factors={factors} empty="No skill factors were available for this report." /></div></section>
    </div>
  );
}

function ExperiencePanel({ intelligence, report }: { intelligence: ResumeIntelligenceReport; report: ResumeReport }) {
  const entries = report.resumeSnapshot?.experience ?? [];
  const factors = intelligence.factors.filter((factor) => factor.categoryId === "impact_evidence" || factor.categoryId === "career_narrative");
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Experience coverage</h4><div className="mt-3 divide-y divide-white/6">{entries.length ? entries.map((entry) => <div key={entry.id} className="py-3 first:pt-0"><div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="truncate text-sm font-medium text-foreground/82">{entry.role}</p><p className="text-xs text-foreground/45">{[entry.organization, entry.location].filter(Boolean).join(" - ") || "Organization not detected"}</p></div><span className="shrink-0 text-xs text-foreground/40">{entry.period || "Date not detected"}</span></div><p className="mt-1.5 text-[11px] text-foreground/38">{entry.bulletCount} evidence bullets{entry.skills.length ? ` - ${entry.skills.slice(0, 5).join(", ")}` : ""}</p></div>) : <EmptyAnalysis title="No experience entries detected" detail="Use a standard Experience heading and consistent role, organization, date, and bullet structure." />}</div></section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Impact and career analysis</h4><div className="mt-2"><FactorRows factors={factors} empty="No experience or career factors were available." /></div></section>
    </div>
  );
}

function ProjectsPanel({ intelligence, report }: { intelligence: ResumeIntelligenceReport; report: ResumeReport }) {
  const projects = report.resumeSnapshot?.projects ?? [];
  const factors = intelligence.factors.filter((factor) => factor.categoryId === "project_quality");
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Project inventory</h4><div className="mt-3 divide-y divide-white/6">{projects.length ? projects.map((project) => <div key={project.id} className="py-3 first:pt-0"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium text-foreground/82">{project.name}</p><p className="mt-1 text-xs text-foreground/42">{project.technologies.length ? project.technologies.slice(0, 7).join(", ") : "Technologies not linked"}</p></div><span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${project.hasEvidenceLink ? "border-emerald-400/20 text-emerald-200" : "border-amber-400/20 text-amber-200"}`}>{project.hasEvidenceLink ? "Linked" : "No link"}</span></div><p className="mt-1.5 text-[11px] text-foreground/38">{project.bulletCount} evidence bullets{project.period ? ` - ${project.period}` : ""}</p></div>) : <EmptyAnalysis title="No projects detected" detail="Add at least one project with a clear problem, ownership, implementation depth, and outcome." />}</div></section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Project quality analysis</h4><div className="mt-2"><FactorRows factors={factors} empty="No project quality factors were available." /></div></section>
    </div>
  );
}

function EducationPanel({ intelligence, report }: { intelligence: ResumeIntelligenceReport; report: ResumeReport }) {
  const entries = report.resumeSnapshot?.education ?? [];
  const factors = intelligence.factors.filter((factor) =>
    factor.factorId === "section.entry_hierarchy" || factor.factorId === "section.date_consistency",
  );
  const sectionScores = intelligence.sectionScores.filter((section) => section.sectionType === "education");

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4">
        <h4 className="text-sm font-semibold text-white">Education review</h4>
        <div className="mt-3 divide-y divide-white/6">
          {entries.length ? entries.map((entry) => (
            <div key={entry.id} className="py-3 first:pt-0">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground/82">{entry.credential || "Education credential"}{entry.fieldOfStudy ? ` in ${entry.fieldOfStudy}` : ""}</p>
                  <p className="text-xs text-foreground/45">{[entry.institution, entry.location].filter(Boolean).join(" - ") || "Institution not detected"}</p>
                </div>
                <span className="shrink-0 text-xs text-foreground/40">{entry.period || "Date not detected"}</span>
              </div>
              <p className="mt-1.5 text-[11px] text-foreground/38">
                {[entry.grade && `Grade ${entry.grade}`, entry.honors.length && `${entry.honors.length} honors`, entry.coursework.length && `${entry.coursework.length} coursework items`, entry.bulletCount && `${entry.bulletCount} bullets`].filter(Boolean).join(" - ") || "No additional education evidence detected"}
              </p>
            </div>
          )) : <EmptyAnalysis title="No education entries detected" detail="Add a standard Education heading with credential, institution, and a clear graduation date." />}
        </div>
      </section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4">
        <h4 className="text-sm font-semibold text-white">Education structure</h4>
        <div className="mt-2">
          {sectionScores.map((section) => <ScoreBar key={section.sectionId} label={section.heading || "Education"} score={roundedScore(section.score)} detail={`${section.itemCount} items - ${section.issueCount} issues - ${Math.round(section.confidence * 100)}% confidence`} />)}
          <FactorRows factors={factors} empty="No education structure factors were available." />
        </div>
      </section>
    </div>
  );
}

function KeywordsPanel({ intelligence }: { intelligence: ResumeIntelligenceReport }) {
  const analysis = getResumeKeywordAnalysis(intelligence);
  const factors = intelligence.factors.filter((factor) => factor.categoryId === "job_match_keywords");
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4">
        <h4 className="text-sm font-semibold text-white">Keyword coverage</h4>
        <p className="mt-1 text-xs text-foreground/40">Keywords never change the fixed Resume Quality score.</p>
        <div className="mt-4 space-y-4">
          <KeywordGroup label="Matched" terms={analysis.matched} tone="emerald" empty="No role terms matched yet." />
          <KeywordGroup label="Evidence-backed" terms={analysis.evidenced} tone="sky" empty="Matched terms are not yet connected to experience or projects." />
          <KeywordGroup label="Missing skills or terms" terms={analysis.missing} tone="amber" empty="No truthful target terms are currently missing." />
        </div>
      </section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Role-language analysis</h4><div className="mt-2"><FactorRows factors={factors} empty="Add a target role or job description to activate keyword analysis." /></div></section>
    </div>
  );
}

function KeywordGroup({ label, terms, tone, empty }: { label: string; terms: string[]; tone: "emerald" | "sky" | "amber"; empty: string }) {
  const classes = { emerald: "border-emerald-400/20 text-emerald-100", sky: "border-sky-400/20 text-sky-100", amber: "border-amber-400/20 text-amber-100" } as const;
  return <div><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">{label}</p>{terms.length ? <div className="mt-2 flex flex-wrap gap-1.5">{terms.map((term) => <span key={term} className={`rounded border px-2 py-1 text-xs ${classes[tone]}`}>{term}</span>)}</div> : <p className="mt-1.5 text-xs text-foreground/38">{empty}</p>}</div>;
}

function TimelinePanel({ report, intelligence }: { report: ResumeReport; intelligence: ResumeIntelligenceReport }) {
  const timeline = report.resumeSnapshot?.timeline ?? [];
  const factor = intelligence.factors.find((item) => item.factorId === "career.timeline_clarity");
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4">
        <h4 className="text-sm font-semibold text-white">Resume timeline</h4>
        <p className="mt-1 text-xs text-foreground/40">Dates and labels are read from the normalized Resume JSON.</p>
        {timeline.length ? <ol className="mt-4 border-l border-white/12 pl-4">{timeline.map((item) => <li key={item.id} className="relative pb-5 last:pb-0"><span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-[#0f1720] bg-sky-400" /><div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-sm font-medium text-foreground/82">{item.label}</p><p className="text-[10px] uppercase tracking-wider text-foreground/38">{item.type}</p></div><span className="text-xs text-foreground/45">{item.start || "Unknown"} - {item.isCurrent ? "Present" : item.end || "Unknown"}</span></div><p className="mt-1 text-[10px] text-foreground/32">{Math.round(item.confidence * 100)}% parse confidence</p></li>)}</ol> : <div className="mt-4"><EmptyAnalysis title="No reliable timeline detected" detail="Add consistent year or month-year ranges to experience, education, projects, and certifications." /></div>}
      </section>
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><h4 className="text-sm font-semibold text-white">Timeline health</h4>{factor ? <div className="mt-3"><ScoreBar label={factor.title} score={roundedScore(factor.score)} detail={`${Math.round(factor.confidence * 100)}% confidence`} />{factor.action && <p className="mt-3 text-xs leading-relaxed text-sky-100/70">{factor.action}</p>}</div> : <EmptyAnalysis title="Timeline score unavailable" detail="The analysis did not have enough dated evidence to score chronology." />}</section>
    </div>
  );
}

function RoadmapPanel({ intelligence, report, onImprove }: { intelligence: ResumeIntelligenceReport; report: ResumeReport; onImprove?: (recommendation: IntelligenceRecommendation) => void }) {
  const aiSuggestions = report.categories.flatMap((category) => category.checks).filter((check) => check.engine === "llm" && check.status !== "pass").slice(0, 6);
  const strengths = intelligence.findings.filter((finding) => finding.type === "strength").slice(0, 5);
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
      <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4" data-testid="checker-recommendation-roadmap">
        <div className="flex items-center justify-between gap-3"><div><h4 className="text-sm font-semibold text-white">Improvement roadmap</h4><p className="mt-1 text-xs text-foreground/40">Prioritized by expected value, effort, and evidence confidence.</p></div><ListChecks className="h-4 w-4 text-emerald-300" /></div>
        {intelligence.recommendations.length ? (
          <ol className="mt-3 divide-y divide-white/6">
            {intelligence.recommendations.slice(0, 10).map((item, index) => (
              <li key={item.recommendationId} className="grid gap-2 py-3 md:grid-cols-[28px_minmax(0,1fr)_auto]">
                <span className="flex h-6 w-6 items-center justify-center rounded bg-white/[0.06] text-xs font-semibold text-foreground/60">{index + 1}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground/82">{item.title}</p>
                    <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-foreground/38">{item.severity}</span>
                    <span className="rounded border border-white/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-foreground/38">{item.effort.replaceAll("_", " ")}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-foreground/58">{item.action}</p>
                  <p className="mt-1 text-xs leading-relaxed text-sky-100/65">Why it matters: {item.expectedUserValue}</p>
                  {item.evidenceTarget?.quote && <p className="mt-1 truncate text-[10px] text-foreground/34" title={item.evidenceTarget.quote}>Evidence: {item.evidenceTarget.quote}</p>}
                  <p className="mt-1 text-[10px] text-foreground/34">Done when: {item.resolutionTest}</p>
                </div>
                <div className="text-left md:text-right"><p className="text-xs font-semibold text-emerald-300">+{item.expectedMechanicalDelta.min}-{item.expectedMechanicalDelta.max}</p><p className="mt-1 text-[10px] text-foreground/35">{Math.round(item.confidence * 100)}% confidence</p>{onImprove && <button type="button" data-testid={`improve-recommendation-${index}`} onClick={() => onImprove(item)} className="mt-2 inline-flex items-center gap-1 rounded-md border border-brand/25 bg-brand/10 px-2 py-1 text-[10px] font-medium text-brand-light hover:bg-brand/15"><Sparkles className="h-3 w-3" />Improve</button>}</div>
              </li>
            ))}
          </ol>
        ) : <EmptyAnalysis title="No roadmap items" detail="The current report did not produce any open recommendations." />}
      </section>
      <div className="space-y-4">
        <section className="min-w-0 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.035] p-4">
          <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-300" /><h4 className="text-sm font-semibold text-white">Resume strengths</h4></div>
          {strengths.length ? <div className="mt-3 divide-y divide-white/6">{strengths.map((item) => <div key={item.findingId} className="py-2.5 first:pt-0"><p className="text-sm font-medium text-foreground/80">{item.title}</p><p className="mt-1 text-xs leading-relaxed text-foreground/48">{item.observation}</p></div>)}</div> : <p className="mt-3 text-xs text-foreground/45">Improve the highest-priority evidence issues to establish measurable strengths.</p>}
        </section>
        <section className="min-w-0 rounded-lg border border-white/10 bg-black/10 p-4"><div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand-light" /><h4 className="text-sm font-semibold text-white">AI suggestions</h4></div><p className="mt-1 text-xs text-foreground/40">AI-assisted credibility checks are advisory and remain tied to visible evidence.</p>{aiSuggestions.length ? <div className="mt-3 divide-y divide-white/6">{aiSuggestions.map((item) => <AiSuggestion key={`${item.id}-${item.title}`} check={item} />)}</div> : <div className="mt-4"><EmptyAnalysis title="No open AI suggestions" detail="Rule-based recommendations are still available in the roadmap." /></div>}</section>
      </div>
    </div>
  );
}

function AiSuggestion({ check }: { check: CheckResult }) {
  return <div className="py-3 first:pt-0"><div className="flex items-center gap-2"><span className="rounded border border-brand/25 bg-brand/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-brand-light">AI</span><p className="text-sm font-medium text-foreground/80">{check.title}</p></div><p className="mt-1 text-xs leading-relaxed text-foreground/48">{check.summary}</p>{check.fix && <p className="mt-1.5 text-xs leading-relaxed text-sky-100/70">Suggestion: {check.fix}</p>}</div>;
}

function ComparisonPanel({ intelligence, versions }: { intelligence: ResumeIntelligenceReport; versions: ResumeReportVersion[] }) {
  const candidates = useMemo(() => versions.filter((item) => item.report.intelligence && item.report.intelligence.analysisId !== intelligence.analysisId), [intelligence.analysisId, versions]);
  const [selectedId, setSelectedId] = useState("");
  const selected = candidates.find((item) => item.id === selectedId) ?? candidates[0] ?? null;
  const comparison = selected?.report.intelligence ? compareResumeIntelligence(intelligence, selected.report.intelligence) : null;
  if (!comparison || !selected) return <EmptyAnalysis title="No earlier version to compare" detail="Update the Base Resume or reopen and re-analyze a saved draft. The next report will show score deltas without overwriting this version." />;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-white/10 bg-black/10 p-4 md:flex-row md:items-end md:justify-between"><label className="min-w-0"><span className="block text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Compare current report with</span><select value={selected.id} onChange={(event) => setSelectedId(event.target.value)} className="mt-2 h-10 w-full max-w-md rounded-lg border border-white/12 bg-[#0b1219] px-3 text-sm text-foreground/78 outline-none focus:border-brand/55">{candidates.map((item) => <option key={item.id} value={item.id}>{item.label} - {dateLabel(item.updatedAt)}</option>)}</select></label><div className="text-left md:text-right"><p className={`text-3xl font-semibold tabular-nums ${comparison.overallDelta == null ? "text-foreground/45" : comparison.overallDelta >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{comparison.overallDelta == null ? "N/A" : `${comparison.overallDelta >= 0 ? "+" : ""}${comparison.overallDelta}`}</p><p className="text-xs text-foreground/40">overall score change</p></div></div>
      <section className="overflow-hidden rounded-lg border border-white/10 bg-black/10"><div className="grid grid-cols-[minmax(0,1fr)_60px_60px_58px] gap-2 border-b border-white/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-foreground/38"><span>Category</span><span className="text-right">Before</span><span className="text-right">Now</span><span className="text-right">Delta</span></div>{comparison.categories.map((row) => <div key={row.categoryId} className="grid grid-cols-[minmax(0,1fr)_60px_60px_58px] gap-2 border-b border-white/6 px-3 py-2.5 text-xs last:border-0"><span className="min-w-0 truncate text-foreground/70" title={row.name}>{row.name}</span><span className="text-right tabular-nums text-foreground/45">{row.previous ?? "N/A"}</span><span className={`text-right font-medium tabular-nums ${scoreColor(row.current)}`}>{row.current ?? "N/A"}</span><span className={`text-right font-semibold tabular-nums ${row.delta == null ? "text-foreground/35" : row.delta >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{row.delta == null ? "-" : `${row.delta >= 0 ? "+" : ""}${row.delta}`}</span></div>)}</section>
    </div>
  );
}

export const ResumeIntelligenceDashboard = memo(function ResumeIntelligenceDashboard({ report, versions, onImproveRecommendation }: { report: ResumeReport; versions: ResumeReportVersion[]; onImproveRecommendation?: (recommendation: IntelligenceRecommendation) => void }) {
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const intelligence = report.intelligence;
  if (!intelligence) {
    return <section role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/[0.055] p-4"><p className="text-sm font-medium text-amber-100">Resume intelligence is unavailable for this older report.</p><p className="mt-1 text-xs text-amber-100/65">Re-analyze the draft to generate section, skill, project, keyword, and confidence scores.</p></section>;
  }

  const activeIndex = TABS.findIndex((tab) => tab.id === activeTab);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: ReportTab) {
    const current = TABS.findIndex((item) => item.id === tab);
    const keyOffset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : keyOffset ? (current + keyOffset + TABS.length) % TABS.length : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex].id;
    setActiveTab(nextTab);
    window.requestAnimationFrame(() => document.getElementById(`report-tab-${nextTab}`)?.focus());
  }

  return (
    <section id="report-overview" data-testid="resume-report-dashboard" className="min-w-0 scroll-mt-20 overflow-hidden rounded-2xl border border-white/10 bg-[#0f1720]/95 shadow-[0_20px_70px_rgba(0,0,0,0.2)]">
      <div className="flex flex-col gap-3 border-b border-white/10 px-3 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0"><p className="flex items-center gap-2 text-sm font-semibold text-white"><Activity className="h-4 w-4 text-emerald-300" />Resume report dashboard <ReportTooltip label="Use the tabs to move between score evidence, parsed resume sections, keywords, the improvement roadmap, and saved-version comparison." /></p><p className="mt-1 truncate text-xs text-foreground/38">ID {intelligence.analysisId.slice(0, 12)} - generated {dateLabel(intelligence.methodology.generatedAt)} - view {activeIndex + 1} of {TABS.length}</p></div>
        <div role="tablist" aria-label="Resume report views" aria-orientation="horizontal" className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-white/10 bg-black/15 p-1 [scrollbar-width:thin]">
          {TABS.map((tab) => <button id={`report-tab-${tab.id}`} key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} aria-controls="resume-report-tabpanel" tabIndex={activeTab === tab.id ? 0 : -1} data-testid={`report-tab-${tab.id}`} onClick={() => setActiveTab(tab.id)} onKeyDown={(event) => handleTabKeyDown(event, tab.id)} className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/70 ${activeTab === tab.id ? "bg-brand text-white shadow-sm" : "text-foreground/48 hover:bg-white/[0.05] hover:text-foreground/78"}`}>{tab.icon}{tab.label}</button>)}
        </div>
      </div>
      <div key={activeTab} id="resume-report-tabpanel" role="tabpanel" aria-labelledby={`report-tab-${activeTab}`} tabIndex={0} className="report-section-enter min-w-0 p-3 outline-none sm:p-4" data-testid="checker-recommendations">
        {activeTab === "overview" && <OverviewPanel intelligence={intelligence} report={report} onOpenTab={setActiveTab} />}
        {activeTab === "skills" && <SkillsPanel intelligence={intelligence} report={report} />}
        {activeTab === "experience" && <ExperiencePanel intelligence={intelligence} report={report} />}
        {activeTab === "projects" && <ProjectsPanel intelligence={intelligence} report={report} />}
        {activeTab === "education" && <EducationPanel intelligence={intelligence} report={report} />}
        {activeTab === "keywords" && <KeywordsPanel intelligence={intelligence} />}
        {activeTab === "timeline" && <TimelinePanel report={report} intelligence={intelligence} />}
        {activeTab === "roadmap" && <RoadmapPanel intelligence={intelligence} report={report} onImprove={onImproveRecommendation} />}
        {activeTab === "compare" && <ComparisonPanel intelligence={intelligence} versions={versions} />}
      </div>
    </section>
  );
});
