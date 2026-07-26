import { CheckCircle2, TriangleAlert, XCircle } from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import { EvidenceRows } from "./report-check-evidence";
import { ReportResumePreview } from "./report-resume-preview";

function percentFromSummary(summary: string): number | null {
  const match = summary.match(/(\d{1,3})%/);
  return match ? Math.max(0, Math.min(100, Number(match[1]))) : null;
}

export function ParseRateDetails({ check, report }: { check: CheckResult; report: ResumeReport }) {
  const percent = percentFromSummary(check.summary);
  if (percent == null) return null;

  return (
    <>
      <div className="mt-4 rounded-lg border border-ui bg-surface-raised p-4">
        <div
          className="relative mt-7 h-3 rounded-full border border-ui-strong bg-surface p-0.5"
          role="progressbar"
          aria-label="ATS parse rate"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
          <span
            className="absolute -top-8 -translate-x-1/2 rounded-md bg-brand-light px-2 py-1 text-[11px] font-bold text-background"
            style={{ left: `clamp(1.5rem, ${percent}%, calc(100% - 1.5rem))` }}
          >
            {percent}%
          </span>
        </div>
        <p className="mt-5 text-center text-sm font-medium text-muted">
          We mapped {percent}% of your resume to standard ATS sections.
        </p>
      </div>
      <ReportResumePreview snapshot={report.resumeSnapshot} />
    </>
  );
}

export function SpellingDetails({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) return null;

  return (
    <div className="mt-4 space-y-2" aria-label="Spelling and grammar findings">
      {check.evidence.map((item, index) => {
        const suggestion = item.note?.match(/did you mean\s+(.+?)\?*$/i)?.[1] ?? null;
        if (!suggestion) {
          return (
            <div key={`${item.text}-${index}`} className="flex gap-2 rounded-lg border border-danger/25 bg-danger/10 p-3">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
              <p className="min-w-0 text-sm leading-5 text-muted">
                {item.text}
                {item.note && <span className="mt-1 block text-xs text-muted">{item.note}</span>}
              </p>
            </div>
          );
        }

        return (
          <div key={`${item.text}-${index}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-ui bg-surface p-3">
            <XCircle className="h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
            <span className="rounded-md border border-danger/25 bg-danger/10 px-2 py-1 text-sm font-medium text-danger-light line-through">
              {item.text}
            </span>
            <span className="text-xs text-muted">did you mean</span>
            <span className="rounded-md border border-success/25 bg-success/10 px-2 py-1 text-sm font-medium text-success-light">
              {suggestion}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ChecklistDetails({ check }: { check: CheckResult }) {
  if (!check.items?.length) return null;

  return (
    <ul className="mx-auto mt-4 max-w-xl space-y-2" aria-label={`${check.title} results`}>
      {check.items.map((item, index) => {
        const Icon = item.status === "pass" ? CheckCircle2 : item.status === "warning" ? TriangleAlert : XCircle;
        const iconTone = item.status === "pass" ? "text-success-light" : item.status === "warning" ? "text-warning-light" : "text-danger-light";
        return (
          <li key={`${item.title}-${index}`} className="flex items-start gap-3 rounded-lg border border-ui bg-surface px-3 py-2.5">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{item.title || item.evidence}</p>
              {item.title && item.evidence && <p className="mt-0.5 text-xs leading-5 text-muted">{item.evidence}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function TemplateDetails({ check, report }: { check: CheckResult; report: ResumeReport }) {
  return (
    <>
      <EvidenceRows evidence={check.evidence} status={check.status} />
      <ReportResumePreview snapshot={report.resumeSnapshot} />
    </>
  );
}
