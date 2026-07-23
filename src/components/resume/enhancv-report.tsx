"use client";

import { BriefcaseBusiness, ChevronRight, Hexagon, Target } from "lucide-react";
import type { CategoryReport, ResumeReport } from "@/lib/resume-checker";
import { ReportCheckCard } from "./report-check-card";
import { ReportScoreSidebar } from "./report-score-sidebar";

function issueLabel(category: CategoryReport): string {
  return category.issues === 0 ? "0 issues found" : `${category.issues} issue${category.issues === 1 ? "" : "s"} found`;
}

function ReportTailoring({ report, onReview }: { report: ResumeReport; onReview?: () => void }) {
  const target = report.targetRole?.trim();
  const jobScore = report.jobMatch?.score ?? report.jdMatchScore;
  return (
    <section className="rounded-2xl border border-ui bg-surface/40 p-4 sm:p-5" aria-labelledby="resume-tailoring-title">
      <div className="mb-4 flex items-center gap-2">
        <Target className="h-5 w-5 text-brand-light" aria-hidden="true" />
        <h2 id="resume-tailoring-title" className="text-base font-semibold uppercase tracking-wide text-foreground">Resume tailoring</h2>
      </div>
      <div className="rounded-lg border border-ui bg-surface p-5 text-center">
        <BriefcaseBusiness className="mx-auto h-8 w-8 text-brand-light" aria-hidden="true" />
        <p className="mt-3 text-base font-semibold text-foreground">
          {target ? `Tailored for ${target}` : "Tailor this report to a job description"}
        </p>
        <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-muted">
          {jobScore != null
            ? `Your current job-match score is ${Math.round(jobScore)}%. Review missing evidence and keywords before applying.`
            : "Add a target job in the editor to compare required skills, missing evidence, and role-specific keywords without changing the resume automatically."}
        </p>
        {onReview && (
          <button
            type="button"
            onClick={onReview}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-white outline-none transition-colors hover:bg-brand-strong focus-visible:ring-2 focus-visible:ring-brand/65 focus-visible:ring-offset-2"
          >
            {jobScore != null ? "Review tailored insights" : "Add a target job"}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}

export function EnhancvReport({ report, onReview }: { report: ResumeReport; onReview?: () => void }) {
  const categories = report.categories.filter((category) => category.checks.length > 0);

  return (
    <div className="rounded-2xl text-foreground" data-testid="enhancv-report">
      <div className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <ReportScoreSidebar report={report} />

        <div className="min-w-0 space-y-8">
          {categories.map((category) => (
            <section key={category.id} className="rounded-2xl border border-ui bg-surface/40 p-3 sm:p-4" aria-labelledby={`report-category-${category.id}`}>
              <div className="mb-4 flex items-center justify-between gap-3 px-1">
                <div className="flex min-w-0 items-center gap-2">
                  <Hexagon className="h-5 w-5 shrink-0 fill-brand text-brand-light" aria-hidden="true" />
                  <h2 id={`report-category-${category.id}`} className="truncate text-base font-semibold uppercase tracking-wide text-foreground">{category.name}</h2>
                </div>
                <span className="shrink-0 rounded-full border border-ui bg-surface px-3 py-1 text-xs font-medium text-muted">{issueLabel(category)}</span>
              </div>
              <div className="space-y-3">
                {category.checks.map((check) => (
                  <ReportCheckCard key={check.id} check={check} report={report} onReview={onReview} />
                ))}
              </div>
            </section>
          ))}
          <ReportTailoring report={report} onReview={onReview} />
        </div>
      </div>
    </div>
  );
}
