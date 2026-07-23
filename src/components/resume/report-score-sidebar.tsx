import { CheckCircle2, ChevronDown, TriangleAlert, XCircle } from "lucide-react";
import type { CategoryReport, CheckResult, ResumeReport } from "@/lib/resume-checker";
import { cn } from "@/lib/cn";

function isIssue(check: CheckResult): boolean {
  return check.status === "fail" || check.status === "warning";
}

function CheckIcon({ status }: { status: CheckResult["status"] }) {
  if (status === "fail") return <XCircle className="h-3.5 w-3.5 shrink-0 text-danger-light" aria-hidden="true" />;
  if (status === "warning") return <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning-light" aria-hidden="true" />;
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-light" aria-hidden="true" />;
}

function scoreTone(category: CategoryReport): string {
  if (category.issues === 0) return "bg-success/15 text-success-light";
  if (category.score >= 70) return "bg-warning/15 text-warning-light";
  return "bg-danger/15 text-danger-light";
}

export function ReportScoreSidebar({ report }: { report: ResumeReport }) {
  const categories = report.categories.filter((category) => category.checks.length > 0);
  const issueCount = report.summary.failedChecks + report.summary.warningChecks;

  return (
    <aside className="self-start lg:sticky lg:top-28" aria-label="Report score and checks" data-testid="report-score-sidebar">
      <div className="overflow-hidden rounded-2xl border border-ui bg-surface shadow-sm">
        <div className="px-5 pb-4 pt-5 text-center">
          <p className="text-base font-semibold text-foreground">Your Score</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-brand-light">
            {report.overallScore}<span className="text-base font-semibold text-brand-light">/100</span>
          </p>
          <p className="mt-1 text-xs text-subtle">
            {issueCount === 0 ? "No issues found" : `${issueCount} issue${issueCount === 1 ? "" : "s"}`}
          </p>
        </div>

        <div className="border-t border-ui px-3 py-3">
          {categories.map((category, index) => (
            <details key={category.id} open={index === 0} className="group border-b border-ui last:border-b-0">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-xs font-semibold uppercase tracking-wide text-muted outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/65 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 truncate">{category.name}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums", scoreTone(category))}>
                  {category.score}%
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
              <ul className="pb-2">
                {category.checks.map((check) => (
                  <li key={check.id}>
                    <a
                      href={`#report-check-${check.id}`}
                      className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs text-muted outline-none hover:bg-surface-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/65"
                    >
                      <CheckIcon status={check.status} />
                      <span className="min-w-0 flex-1 truncate">{check.title}</span>
                      {isIssue(check) && (
                        <span className="rounded-full bg-surface-elevated px-1.5 py-0.5 text-[10px] text-subtle">
                          {check.evidence?.length || check.items?.length || 1}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </aside>
  );
}
