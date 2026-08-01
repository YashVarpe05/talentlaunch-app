import type { CategoryReport, CheckResult, ResumeReport } from "./resume-checker";

function isFindingStatus(status: CheckResult["status"] | undefined): boolean {
  return status === "fail" || status === "warning";
}

export function getCheckFindingCount(check: CheckResult): number {
  if (!isFindingStatus(check.status)) return 0;

  const explicitCount =
    typeof check.findingCount === "number" && Number.isFinite(check.findingCount)
      ? Math.max(0, Math.floor(check.findingCount))
      : undefined;
  const itemCount = check.items?.filter((item) => isFindingStatus(item.status)).length ?? 0;
  return Math.max(explicitCount ?? itemCount, 1);
}

export function getCategoryFindingCount(category: CategoryReport): number {
  return category.checks.reduce((total, check) => total + getCheckFindingCount(check), 0);
}

export function getReportFindingCount(report: ResumeReport): number {
  return report.categories.reduce((total, category) => total + getCategoryFindingCount(category), 0);
}

export function formatFindingCount(count: number, emptyLabel = "No issues"): string {
  return count === 0 ? emptyLabel : `${count} issue${count === 1 ? "" : "s"}`;
}
