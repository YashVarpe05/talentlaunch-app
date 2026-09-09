"use client";

import { BriefcaseBusiness, ChevronDown, Hexagon, Target } from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import { formatFindingCount, getCategoryFindingCount } from "@/lib/resume-report-presentation";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/form";
import { ReportCheckCard } from "./report-check-card";
import { ReportScoreSidebar } from "./report-score-sidebar";
import { EvidenceQuestions } from "./evidence-questions";

function ReportTailoring({
  report,
  jobDescription,
  onJobDescriptionChange,
  onTailor,
  tailoring,
}: {
  report: ResumeReport;
  jobDescription: string;
  onJobDescriptionChange: (value: string) => void;
  onTailor: () => void | Promise<void>;
  tailoring: boolean;
}) {
  const target = report.targetRole?.trim();
  const jobScore = report.jobMatch?.score ?? report.jdMatchScore;
  const descriptionLength = jobDescription.trim().length;
  const canTailor = descriptionLength >= 20 && !tailoring;

  return (
    <section className="rounded-lg border border-ui bg-surface/40 p-4 sm:p-5" aria-labelledby="resume-tailoring-title">
      <div className="mb-4 flex items-center gap-2">
        <Target className="h-5 w-5 text-brand-light" aria-hidden="true" />
        <h2 id="resume-tailoring-title" className="text-base font-semibold uppercase tracking-wide text-foreground">Resume tailoring</h2>
      </div>
      <div className="rounded-lg border border-ui bg-surface p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-brand/25 bg-brand/10">
            <BriefcaseBusiness className="h-5 w-5 text-brand-light" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold text-foreground">
              {target ? `Tailor for ${target}` : "Tailor this report to a job description"}
            </p>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              {jobScore != null
                ? `Current Job Match: ${Math.round(jobScore)}%. Refresh the analysis when the job description changes.`
                : "Paste the role description to compare required skills, missing evidence, and role-specific keywords. Your Base Resume will not be changed."}
            </p>
          </div>
          {jobScore != null && (
            <span className="ml-auto shrink-0 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-sm font-bold tabular-nums text-brand-light">
              {Math.round(jobScore)}%
            </span>
          )}
        </div>

        <div className="mt-4">
          <Label htmlFor="report-job-description">Job description</Label>
          <Textarea
            id="report-job-description"
            value={jobDescription}
            onChange={(event) => onJobDescriptionChange(event.target.value)}
            maxLength={6_000}
            placeholder="Paste the job responsibilities and requirements here..."
            aria-describedby="report-job-description-help"
            className="min-h-32 resize-y"
          />
          <div id="report-job-description-help" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>Use at least 20 characters. Tailoring changes the comparison, not your Resume Quality score.</span>
            <span className="font-mono tabular-nums">{descriptionLength} characters</span>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={() => void onTailor()}
          pending={tailoring}
          pendingLabel="Analyzing job match..."
          disabled={!canTailor}
          className="mt-4 w-full sm:w-auto"
          data-testid="report-tailoring-analyze"
        >
          {jobScore != null ? "Refresh tailored insights" : "Get tailored insights"}
        </Button>
      </div>
    </section>
  );
}

export function EnhancvReport({
  report,
  onReview,
  jobDescription,
  onJobDescriptionChange,
  onTailor,
  tailoring,
}: {
  report: ResumeReport;
  onReview?: (check: CheckResult) => void;
  jobDescription: string;
  onJobDescriptionChange: (value: string) => void;
  onTailor: () => void | Promise<void>;
  tailoring: boolean;
}) {
  const categories = report.categories.filter((category) => category.checks.length > 0);

  return (
    <div className="text-foreground" data-testid="enhancv-report">
      <div className="mx-auto grid max-w-7xl gap-5 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
        <ReportScoreSidebar report={report} />

        <div className="min-w-0 space-y-8">
          {/* Above the findings: the score's largest single loss is almost
              always a metric the resume never carried, and a list of issues
              cannot recover one. Asking is the only route. */}
          {report.evidenceQuestions && report.evidenceQuestions.length > 0 && (
            <EvidenceQuestions questions={report.evidenceQuestions} />
          )}
          {categories.map((category) => (
            <details
              key={category.id}
              id={`report-category-${category.id}`}
              open
              data-report-category={category.id}
              data-finding-count={getCategoryFindingCount(category)}
              className="group/category scroll-mt-32 overflow-hidden rounded-lg border border-ui bg-surface/40"
            >
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 outline-none transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/65 [&::-webkit-details-marker]:hidden">
                <div className="flex min-w-0 items-center gap-2">
                  <Hexagon className="h-5 w-5 shrink-0 fill-brand text-brand-light" aria-hidden="true" />
                  <h2 className="truncate text-base font-semibold uppercase tracking-wide text-foreground">{category.name}</h2>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full border border-ui bg-surface px-3 py-1 text-xs font-medium text-muted">
                    {formatFindingCount(getCategoryFindingCount(category), "No issues found")}
                  </span>
                  <ChevronDown className="h-4 w-4 text-subtle transition-transform group-open/category:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </span>
              </summary>
              <div className="space-y-3 border-t border-ui p-3 sm:p-4">
                {category.checks.map((check) => (
                  <ReportCheckCard key={check.id} check={check} report={report} onReview={onReview} />
                ))}
              </div>
            </details>
          ))}
          <ReportTailoring
            report={report}
            jobDescription={jobDescription}
            onJobDescriptionChange={onJobDescriptionChange}
            onTailor={onTailor}
            tailoring={tailoring}
          />
        </div>
      </div>
    </div>
  );
}
