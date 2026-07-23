import { CheckCircle2, Circle, Link2, TriangleAlert, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/resume-checker";
import { EvidenceRows } from "./report-check-evidence";

function statusIcon(status: NonNullable<NonNullable<CheckResult["items"]>[number]["status"]>) {
  if (status === "pass") return { Icon: CheckCircle2, tone: "text-success-light" };
  if (status === "warning" || status === "info") return { Icon: TriangleAlert, tone: "text-warning-light" };
  return { Icon: XCircle, tone: "text-danger-light" };
}

export function SectionOrderDetails({ check }: { check: CheckResult }) {
  if (!check.items?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <ol className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Detected resume section order">
      {check.items.map((item, index) => {
        const { Icon, tone } = statusIcon(item.status ?? "info");
        return (
          <li key={`${item.title}-${index}`} className="flex items-center gap-3 rounded-lg border border-ui bg-surface p-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-raised text-xs font-bold text-subtle">{index + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
              {item.evidence && <p className="mt-0.5 text-xs text-subtle">{item.evidence}</p>}
            </div>
            <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
          </li>
        );
      })}
    </ol>
  );
}

export function DateLinksDetails({ check }: { check: CheckResult }) {
  if (!check.items?.length) return <EvidenceRows evidence={check.evidence} status={check.status} />;

  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {check.items.map((item, index) => {
        const { Icon, tone } = statusIcon(item.status ?? "info");
        const SignalIcon = item.title?.toLowerCase().includes("link") ? Link2 : Icon;
        return (
          <div key={`${item.title}-${index}`} className="rounded-lg border border-ui bg-surface p-4">
            <div className="flex items-center gap-2">
              <SignalIcon className={`h-4 w-4 ${tone}`} aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">{item.title}</p>
            </div>
            {item.evidence && <p className="mt-2 text-sm leading-5 text-muted">{item.evidence}</p>}
          </div>
        );
      })}
    </div>
  );
}

export function TimelineDetails({ check }: { check: CheckResult }) {
  if (!check.evidence?.length) return null;

  return (
    <ol className="mt-4 space-y-3" aria-label={`${check.title} timeline findings`}>
      {check.evidence.map((item, index) => (
        <li key={`${item.text}-${index}`} className="flex gap-3">
          <span className="mt-3 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-danger/15 text-danger-light">
            <Circle className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 rounded-lg border border-danger/25 bg-danger/10 p-3 text-sm leading-5 text-muted">
            {item.text}
            {item.note && <span className="mt-1 block text-xs text-subtle">{item.note}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}
