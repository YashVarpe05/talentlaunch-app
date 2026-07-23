"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Copy, Info, TriangleAlert, Wrench, XCircle } from "lucide-react";
import type { CheckResult, ResumeReport } from "@/lib/resume-checker";
import { cn } from "@/lib/cn";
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

function issueCount(check: CheckResult): number {
  return Math.max(check.evidence?.length ?? 0, check.items?.length ?? 0, check.status === "pass" ? 0 : 1);
}

export function ReportCheckCard({ check, report, onReview }: { check: CheckResult; report: ResumeReport; onReview?: () => void }) {
  const tone = toneFor(check);
  const meta = toneStyles[tone];
  const Icon = meta.icon;
  const count = issueCount(check);

  return (
    <article id={`report-check-${check.id}`} className="scroll-mt-28 rounded-lg border border-ui bg-surface p-4 shadow-sm sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">{check.title}</h3>
          {check.detail && <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{check.detail}</p>}
        </div>
        <ChevronUp className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
      </header>

      <div className="mt-4 flex flex-col items-center rounded-lg border border-ui bg-surface-raised px-4 py-6 text-center">
        <span className={cn("relative flex h-12 w-12 items-center justify-center rounded-full", meta.iconWrap)}>
          <Icon className={cn("h-6 w-6", meta.iconText)} aria-hidden="true" />
          {count > 0 && tone !== "good" && (
            <span className="absolute -bottom-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-ui bg-danger px-1 text-[11px] font-bold text-white">{count}</span>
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
            <button
              type="button"
              onClick={onReview}
              className="flex min-h-11 w-full items-center justify-center border-t border-brand/25 bg-brand px-4 text-sm font-semibold text-white outline-none transition-colors hover:bg-brand-strong focus-visible:ring-2 focus-visible:ring-brand/65 focus-visible:ring-offset-2"
            >
              Review this in the resume editor
            </button>
          )}
        </div>
      )}

      {check.faqs.length > 0 && (
        <div className="mt-4 rounded-lg border border-ui bg-surface-raised px-4">
          <p className="border-b border-ui py-3 text-xs font-semibold uppercase tracking-wide text-subtle">FAQs</p>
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
    </article>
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
