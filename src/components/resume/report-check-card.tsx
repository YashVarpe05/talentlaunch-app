"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, Copy, Info, TriangleAlert, Wrench, XCircle } from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import { cn } from "@/lib/cn";
import { formatFindingCount, getCheckFindingCount } from "@/lib/resume-report-presentation";
import { Button } from "@/components/ui/button";
import { ReportCheckDetails } from "./report-check-details";

type Tone = "good" | "warn" | "bad" | "neutral";

const toneStyles: Record<Tone, { icon: typeof CheckCircle2; iconWrap: string; iconText: string; headline: string }> = {
  good: { icon: CheckCircle2, iconWrap: "bg-success/15", iconText: "text-success-light", headline: "Great!" },
  warn: { icon: TriangleAlert, iconWrap: "bg-warning/15", iconText: "text-warning-light", headline: "Heads up!" },
  bad: { icon: XCircle, iconWrap: "bg-danger/15", iconText: "text-danger-light", headline: "Oh, no!" },
  neutral: { icon: Info, iconWrap: "bg-brand/15", iconText: "text-brand-light", headline: "Good to know" },
};

function toneFor(check: CheckResult): Tone {
  if (check.status === "pass") return "good";
  if (check.status === "warning") return "warn";
  if (check.status === "fail") return "bad";
  return "neutral";
}

export function ReportCheckCard({
  check,
  report,
  onReview,
}: {
  check: CheckResult;
  report: ResumeReport;
  onReview?: (check: CheckResult) => void;
}) {
  const tone = toneFor(check);
  const meta = toneStyles[tone];
  const Icon = meta.icon;
  const count = getCheckFindingCount(check);
  const statusLabel =
    check.status === "pass"
      ? "Passed"
      : check.status === "info"
        ? "Information"
        : formatFindingCount(count);

  return (
    <details
      id={`report-check-${check.id}`}
      open
      data-testid={`report-check-${check.id}`}
      data-finding-count={count}
      className="group/check scroll-mt-28 overflow-hidden rounded-lg border border-ui bg-surface shadow-sm"
    >
      <summary
        data-testid={`report-check-toggle-${check.id}`}
        className="flex min-h-14 cursor-pointer list-none items-start justify-between gap-3 p-4 outline-none transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/65 group-open/check:border-b group-open/check:border-ui sm:px-5 [&::-webkit-details-marker]:hidden"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">{check.title}</h3>
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", meta.iconWrap, meta.iconText)}>
              {statusLabel}
            </span>
          </div>
          {check.detail && <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{check.detail}</p>}
        </div>
        <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-subtle transition-transform group-open/check:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>

      <div data-testid={`report-check-body-${check.id}`} className="p-4 sm:p-5">
        <div className="flex flex-col items-center rounded-lg border border-ui bg-surface-raised px-4 py-6 text-center">
          <span className={cn("relative flex h-12 w-12 items-center justify-center rounded-full", meta.iconWrap)}>
            <Icon className={cn("h-6 w-6", meta.iconText)} aria-hidden="true" />
            {count > 0 && tone !== "good" && (
              <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-ui bg-danger px-1 text-[11px] font-bold text-background">{count}</span>
            )}
          </span>
          <p className="mt-3 text-base font-semibold text-foreground">{meta.headline}</p>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{check.summary}</p>
        </div>

        <ReportCheckDetails check={check} report={report} />

        {(check.fix || check.suggestedRewrite) && (
          <div className="mt-4 overflow-hidden rounded-lg border border-brand/25 bg-brand/10">
            {check.fix && (
              <div className="flex items-start gap-2 p-4 text-sm leading-6 text-foreground">
                <Wrench className="mt-1 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
                <p><span className="font-semibold">Recommended fix: </span>{check.fix}</p>
              </div>
            )}
            {check.suggestedRewrite && (
              <div className="flex items-start justify-between gap-3 border-t border-brand/25 bg-surface-raised/70 p-4">
                <p className="text-sm leading-6 text-muted"><span className="font-semibold text-foreground">Example: </span>{check.suggestedRewrite}</p>
                <CopyButton text={check.suggestedRewrite} />
              </div>
            )}
            {onReview && (
              <Button
                variant="primary"
                size="md"
                onClick={() => onReview(check)}
                className="h-11 w-full rounded-none border-x-0 border-b-0"
              >
                Review this in the resume editor
              </Button>
            )}
          </div>
        )}

        {check.faqs.length > 0 && (
          <div className="mt-4 rounded-lg border border-ui bg-surface-raised px-4">
            <p className="border-b border-ui py-3 text-xs font-semibold uppercase tracking-wide text-muted">FAQs</p>
            {check.faqs.map((faq) => (
              <details key={faq.q} className="group border-b border-ui last:border-b-0">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-2 text-sm font-medium text-brand-light outline-none hover:text-brand-light focus-visible:ring-2 focus-visible:ring-brand/65 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{faq.q}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <p className="pb-4 pl-6 text-sm leading-6 text-muted">{faq.a}</p>
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); })}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface text-subtle outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/65"
      aria-label={copied ? "Copied example" : "Copy example"}
    >
      {copied ? <CheckCircle2 className="h-4 w-4 text-success-light" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}
