import { CheckCircle2, ChevronDown, TriangleAlert, XCircle } from "lucide-react";
import type { CategoryReport, CheckResult, ResumeReport } from "@/lib/resume-checker";
import { cn } from "@/lib/cn";
import {
  formatFindingCount,
  getCategoryFindingCount,
  getCheckFindingCount,
  getReportFindingCount,
} from "@/lib/resume-report-presentation";

function isIssue(check: CheckResult): boolean {
  return getCheckFindingCount(check) > 0;
}

function CheckIcon({ status }: { status: CheckResult["status"] }) {
  if (status === "fail") return <XCircle className="h-3.5 w-3.5 shrink-0 text-danger-light" aria-hidden="true" />;
  if (status === "warning") return <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-warning-light" aria-hidden="true" />;
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-light" aria-hidden="true" />;
}

function scoreTone(category: CategoryReport): string {
  if (getCategoryFindingCount(category) === 0) return "bg-success/15 text-success-light";
  if (category.score >= 70) return "bg-warning/15 text-warning-light";
  return "bg-danger/15 text-danger-light";
}

/**
 * The categories listed further down this sidebar come from the rule checker,
 * which no longer produces the number at the top — applyResumeIntelligence
 * replaces the overall score with the intelligence engine's. Four of the eight
 * scoring categories (55% of the weight, including Impact and Evidence at 20%)
 * had no checker counterpart and so appeared nowhere on this surface, even
 * though the Builder renders all eight. A user could clear every visible issue
 * and watch the score refuse to move.
 *
 * This block shows what the score is actually made of. It reads the report's
 * own intelligence payload — no recomputation, no second source of truth.
 */
function ScoreComposition({ report }: { report: ResumeReport }) {
  const categories = report.intelligence?.categoryScores;
  if (!categories?.length) return null;

  return (
    <section className="border-t border-ui px-4 py-3 lg:px-5" aria-label="What makes up this score">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-subtle">What makes up this score</h3>
      <ul className="mt-2.5 space-y-2">
        {categories.map((category) => {
          const scored = category.score != null;
          return (
            <li key={category.categoryId}>
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className="min-w-0 truncate text-muted" title={category.name}>
                  {category.name}
                </span>
                <span className="shrink-0 tabular-nums text-subtle">
                  <span className={scored ? "font-semibold text-foreground" : "text-subtle"}>
                    {scored ? Math.round(category.score!) : "N/A"}
                  </span>
                  <span className="ml-1.5 text-[10px]">{category.weight}%</span>
                </span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded bg-control">
                <span
                  className="block h-full w-full origin-left rounded bg-brand transition-transform duration-300 motion-reduce:transition-none"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(100, category.score ?? 0)) / 100})` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2.5 text-[10px] leading-4 text-subtle">
        Weights are fixed and never renormalized. Checks below help you find issues; only these
        categories move the score.
      </p>
    </section>
  );
}

function revealReportTarget(targetId: string) {
  const target = document.getElementById(targetId);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  const category = target.closest<HTMLDetailsElement>("details[data-report-category]");
  if (category) category.open = true;
}

export function ReportScoreSidebar({ report }: { report: ResumeReport }) {
  const categories = report.categories.filter((category) => category.checks.length > 0);
  const issueCount = getReportFindingCount(report);

  return (
    <aside
      className="self-start lg:sticky lg:top-28"
      aria-label="Report score and checks"
      data-testid="report-score-sidebar"
      data-finding-count={issueCount}
    >
      <div className="overflow-hidden rounded-lg border border-ui bg-surface shadow-sm">
        <div className="flex items-center justify-between gap-4 px-4 py-4 text-left lg:block lg:px-5 lg:pb-4 lg:pt-5 lg:text-center">
          <div>
            <p className="text-sm font-semibold text-foreground lg:text-base">Your Score</p>
            <p className="mt-1 text-xs text-muted">{formatFindingCount(issueCount, "No issues found")}</p>
          </div>
          <p className="text-3xl font-bold tabular-nums text-brand-light">
            {report.overallScore}<span className="text-base font-semibold text-brand-light">/100</span>
          </p>
        </div>

        <ScoreComposition report={report} />

        <nav className="flex gap-2 overflow-x-auto border-t border-ui px-3 py-3 lg:hidden" aria-label="Report categories">
          {categories.map((category) => {
            const findings = getCategoryFindingCount(category);
            return (
              <a
                key={category.id}
                href={`#report-category-${category.id}`}
                onClick={() => revealReportTarget(`report-category-${category.id}`)}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-ui bg-surface-raised px-3 text-xs font-medium text-muted outline-none hover:border-ui-strong hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/65"
              >
                <span>{category.name}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums", scoreTone(category))}>
                  {findings > 0
                    ? `${findings} issue${findings === 1 ? "" : "s"}`
                    : category.contributesToScore ? `${category.score}%` : "checks only"}
                </span>
              </a>
            );
          })}
        </nav>

        <div className="hidden border-t border-ui px-3 py-3 lg:block">
          {categories.map((category, index) => (
            <details key={category.id} open={index === 0} className="group border-b border-ui last:border-b-0">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-xs font-semibold uppercase tracking-wide text-muted outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-brand/65 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 truncate" title={category.name}>{category.name}</span>
                {getCategoryFindingCount(category) > 0 && (
                  <span className="rounded-full bg-surface-elevated px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted" aria-label={formatFindingCount(getCategoryFindingCount(category))}>
                    {getCategoryFindingCount(category)}
                  </span>
                )}
                {/* A category the overall score cannot see must not advertise a
                    percentage: clearing its issues will not move the number, and
                    a number next to it says otherwise. Its checks still matter,
                    so it stays in the list, labelled for what it is. */}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                    category.contributesToScore ? scoreTone(category) : "bg-surface-elevated text-subtle",
                  )}
                  title={category.contributesToScore ? undefined : "Diagnostic checks — these do not affect the overall score."}
                >
                  {category.contributesToScore ? `${category.score}%` : "checks only"}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
              <ul className="pb-2">
                {category.checks.map((check) => (
                  <li key={check.id}>
                    <a
                      href={`#report-check-${check.id}`}
                      onClick={() => revealReportTarget(`report-check-${check.id}`)}
                      className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs text-muted outline-none hover:bg-surface-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/65"
                    >
                      <CheckIcon status={check.status} />
                      <span className="min-w-0 flex-1 truncate" title={check.title}>{check.title}</span>
                      {isIssue(check) && (
                        <span className="rounded-full bg-surface-elevated px-1.5 py-0.5 text-[10px] text-muted" aria-label={formatFindingCount(getCheckFindingCount(check))}>
                          {getCheckFindingCount(check)}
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
