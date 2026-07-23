import { ArrowRight, CheckCircle2, TriangleAlert, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/resume-checker";
import { EvidenceRows } from "./report-check-evidence";

function metricCounts(summary: string): { missing: number; total: number } | null {
  const match = summary.match(/(\d+)\s+of\s+(\d+)\s+bullets?/i);
  if (!match) return null;
  return { missing: Number(match[1]), total: Number(match[2]) };
}

export function ImpactDetails({ check }: { check: CheckResult }) {
  const counts = metricCounts(check.summary);
  const measured = counts ? Math.max(0, counts.total - counts.missing) : check.status === "pass" ? 1 : 0;
  const total = counts?.total ?? (check.status === "pass" ? 1 : check.evidence?.length ?? 0);
  const measuredPercent = total ? Math.round((measured / total) * 100) : 100;

  return (
    <div className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-success/25 bg-success/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-success-light">Measured bullets</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{counts ? measured : check.status === "pass" ? "All" : measured}</p>
        </div>
        <div className="rounded-lg border border-danger/25 bg-danger/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-danger-light">Need a metric</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{counts?.missing ?? check.evidence?.length ?? 0}</p>
        </div>
      </div>
      <div className="rounded-lg border border-ui bg-surface p-4">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-muted">Evidence coverage</span>
          <span className="font-bold text-foreground">{measuredPercent}%</span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-surface-raised" role="progressbar" aria-label="Measurable bullet coverage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={measuredPercent}>
          <div className="h-full rounded-full bg-success" style={{ width: `${measuredPercent}%` }} />
        </div>
      </div>
      {check.status !== "pass" && (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-brand/25 bg-brand/10 p-3 text-xs font-semibold text-brand-light">
          <span>Action</span><ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Scope</span><ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Measurable outcome</span>
        </div>
      )}
      <EvidenceRows evidence={check.evidence} status={check.status} />
    </div>
  );
}

export function RepetitionDetails({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) {
    return (
      <div className="mt-4 flex items-center gap-3 rounded-lg border border-success/25 bg-success/10 p-4 text-sm text-success-light">
        <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
        Your bullet openings show good variety.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-ui bg-surface p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Repeated opening words</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {check.evidence.map((item, index) => (
          <span key={`${item.text}-${index}`} className="inline-flex items-center gap-2 rounded-md border border-warning/25 bg-warning/10 px-3 py-2 text-sm">
            <TriangleAlert className="h-4 w-4 text-warning-light" aria-hidden="true" />
            <span className="font-semibold capitalize text-foreground">{item.text}</span>
            {item.note && <span className="text-xs text-warning-light">{item.note}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BulletLengthDetails({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) {
    return (
      <div className="mt-4 flex items-center gap-3 rounded-lg border border-success/25 bg-success/10 p-4 text-sm text-success-light">
        <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
        Every reviewed bullet stays inside the readable range.
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-2" aria-label="Bullet length findings">
      {check.evidence.map((item, index) => {
        const words = Number(item.note?.match(/\d+/)?.[0] ?? 0);
        const label = words > 35 ? "Too long" : "Too short";
        return (
          <div key={`${item.text}-${index}`} className="rounded-lg border border-ui bg-surface p-3">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning-light">
                <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />{label}
              </span>
              <span className="rounded-md bg-surface-raised px-2 py-1 text-xs font-bold text-muted">{words || "?"} words</span>
            </div>
            <p className="mt-2 text-sm leading-5 text-muted">{item.text}</p>
          </div>
        );
      })}
      <p className="rounded-lg bg-brand/10 px-3 py-2 text-center text-xs font-medium text-brand-light">Target: 10–35 words per bullet</p>
    </div>
  );
}

export function ActionVerbDetails({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <div className="mt-4 space-y-2" aria-label="Bullets with weak openings">
      {check.evidence.map((item, index) => {
        const [opener = "", ...rest] = item.text.split(/\s+/);
        return (
          <div key={`${item.text}-${index}`} className="flex items-start gap-3 rounded-lg border border-danger/25 bg-danger/10 p-3">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
            <p className="min-w-0 text-sm leading-5 text-muted">
              <span className="mr-1 font-semibold text-danger-light">{opener}</span>{rest.join(" ")}
            </p>
          </div>
        );
      })}
    </div>
  );
}
