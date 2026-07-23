import { CheckCircle2, HelpCircle, Lightbulb, XCircle } from "lucide-react";
import type { CheckResult } from "@/lib/resume-checker";

export function EvidenceRows({ evidence, status }: Pick<CheckResult, "evidence" | "status">) {
  if (!evidence?.length) return null;
  const positive = status === "pass";
  return (
    <div className="mt-4 space-y-2" aria-label="Evidence from your resume">
      {evidence.map((item, index) => (
        <div
          key={`${item.text}-${index}`}
          className={positive ? "flex gap-2 rounded-lg border border-success/25 bg-success/10 p-3" : "flex gap-2 rounded-lg border border-danger/25 bg-danger/10 p-3"}
        >
          {positive ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />
          )}
          <p className="min-w-0 text-sm leading-5 text-muted">
            {item.text}
            {item.note && <span className="mt-1 block text-xs text-subtle">{item.note}</span>}
          </p>
        </div>
      ))}
    </div>
  );
}

export function CheckItems({ items }: Pick<CheckResult, "items">) {
  if (!items?.length) return null;
  return (
    <div className="mt-4 space-y-3" aria-label="Detailed findings">
      {items.map((item, index) => {
        const positive = item.status === "pass";
        if (item.compare) {
          return (
            <div key={index} className="overflow-hidden rounded-lg border border-ui">
              {item.title && <p className="border-b border-ui bg-surface-raised px-3 py-2 text-sm font-semibold text-foreground">{item.title}</p>}
              <div className="grid sm:grid-cols-2">
                <div className="border-b border-ui p-3 sm:border-b-0 sm:border-r">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Resume</p>
                  <p className="mt-1 text-sm leading-5 text-muted">{item.compare.resume || "Not found"}</p>
                </div>
                <div className="p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">LinkedIn</p>
                  <p className="mt-1 text-sm leading-5 text-muted">{item.compare.linkedin || "Not found"}</p>
                </div>
              </div>
              {item.fix && <p className="border-t border-ui bg-warning/10 px-3 py-2 text-xs leading-5 text-warning-light"><span className="font-semibold">How to fix: </span>{item.fix}</p>}
            </div>
          );
        }
        return (
          <div key={index} className="rounded-lg border border-ui bg-surface p-3">
            <div className="flex items-start gap-2">
              {positive ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-light" aria-hidden="true" />}
              <div className="min-w-0 flex-1">
                {item.title && <p className="text-sm font-semibold text-foreground">{item.title}</p>}
                {item.evidence && <p className="mt-1 text-sm leading-5 text-muted">{item.evidence}</p>}
              </div>
            </div>
            {item.question && (
              <div className="mt-3 flex gap-2 rounded-lg bg-brand/10 p-3 text-sm leading-5 text-brand-light">
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
                <p><span className="font-semibold">A recruiter may ask: </span>{item.question}</p>
              </div>
            )}
            {item.fix && (
              <div className="mt-3 flex gap-2 rounded-lg bg-success/10 p-3 text-sm leading-5 text-success-light">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
                <p><span className="font-semibold">How to fix: </span>{item.fix}</p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
