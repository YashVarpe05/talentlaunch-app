"use client";

import { useId, type ReactNode } from "react";
import { ChevronRight, CircleHelp } from "lucide-react";

type ReportExplanationContent = {
  what: string;
  why: string;
  how: string;
  expectedImprovement: string;
  evidence: string;
  scoreImpact: string;
};

export type ReportExplanationProps = ReportExplanationContent & {
  summaryLabel?: string;
};

const EXPLANATION_FIELDS: Array<[keyof ReportExplanationContent, string]> = [
  ["what", "What"],
  ["why", "Why"],
  ["how", "How"],
  ["expectedImprovement", "Expected improvement"],
  ["evidence", "Evidence"],
  ["scoreImpact", "Score impact"],
];

export function ReportExplanation({ summaryLabel = "Explain this result", ...content }: ReportExplanationProps) {
  return (
    <details className="group/explanation border-t border-white/8 px-3.5 py-2.5">
      <summary data-testid="report-explanation-toggle" className="cursor-pointer list-none text-[11px] font-medium text-foreground/48 outline-none transition-colors hover:text-foreground/78 focus-visible:rounded focus-visible:ring-2 focus-visible:ring-brand/60 [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
          {summaryLabel}
          <ChevronRight className="h-3 w-3 transition-transform group-open/explanation:rotate-90" aria-hidden="true" />
        </span>
      </summary>
      <dl className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {EXPLANATION_FIELDS.map(([key, label]) => (
          <div key={key} className="min-w-0">
            <dt className="text-[10px] font-semibold uppercase tracking-wider text-foreground/38">{label}</dt>
            <dd className="mt-1 text-xs leading-relaxed text-foreground/68">{content[key]}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function ReportTooltip({ label, children }: { label: string; children?: ReactNode }) {
  const id = useId();
  return (
    <span className="group/tooltip relative inline-flex align-middle">
      <span tabIndex={0} aria-describedby={id} className="inline-flex cursor-help items-center rounded text-foreground/35 outline-none hover:text-foreground/65 focus-visible:ring-2 focus-visible:ring-brand/60">
        {children ?? <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />}
        <span className="sr-only">More information</span>
      </span>
      <span id={id} role="tooltip" className="pointer-events-none invisible absolute right-0 top-full z-30 mt-2 w-64 rounded-md border border-white/12 bg-[#080d13] px-3 py-2 text-left text-[11px] font-normal leading-relaxed text-foreground/75 opacity-0 shadow-2xl transition-opacity group-hover/tooltip:visible group-hover/tooltip:opacity-100 group-focus-within/tooltip:visible group-focus-within/tooltip:opacity-100">
        {label}
      </span>
    </span>
  );
}
