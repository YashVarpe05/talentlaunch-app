"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export type ProcessingStep = { label: string; detail?: string };

/**
 * Staged "here's what's happening at the backend" progress panel.
 *
 * Two modes:
 *  - Controlled: pass `activeStep` when the backend reports real milestones
 *    (e.g. the GitHub push advances step-by-step from server responses).
 *  - Auto: omit `activeStep` for single-request operations (e.g. the resume
 *    scan). It walks through the early steps on a timer and then HOLDS on the
 *    last step — the honest place the real wait lives — until the result
 *    arrives and this panel unmounts. It never claims a step finished that
 *    hasn't, because the final step stays "Working" the whole time.
 */
export function ProcessingSteps({
  title,
  description,
  steps,
  activeStep,
  autoAdvanceMs = 1600,
  className,
  ariaLabel,
}: {
  title: string;
  description?: string;
  steps: ProcessingStep[];
  activeStep?: number;
  autoAdvanceMs?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const controlled = typeof activeStep === "number";
  const [internal, setInternal] = useState(0);

  useEffect(() => {
    if (controlled) return;
    // Advance through everything except the final step, which we hold on.
    if (internal >= steps.length - 1) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => setInternal((i) => Math.min(i + 1, steps.length - 1)),
      reduced ? autoAdvanceMs * 1.4 : autoAdvanceMs,
    );
    return () => window.clearTimeout(timer);
  }, [controlled, internal, steps.length, autoAdvanceMs]);

  const active = controlled
    ? Math.max(0, Math.min(activeStep, steps.length - 1))
    : internal;

  return (
    <div
      className={cn("relative overflow-hidden rounded-lg border border-info/25 bg-info/5 p-5 sm:p-6", className)}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={ariaLabel ?? title}
    >
      <p className="inline-flex items-center gap-2 text-sm font-medium text-info-light">
        <span className="h-2 w-2 animate-pulse rounded-full bg-info motion-reduce:animate-none" aria-hidden="true" />
        {title}
      </p>
      {description && <p className="mt-1.5 max-w-2xl text-xs leading-5 text-muted">{description}</p>}

      <ol className="mt-5 space-y-3.5" aria-label={`${title} steps`}>
        {steps.map((step, i) => {
          const state = i < active ? "complete" : i === active ? "active" : "pending";
          return (
            <li
              key={step.label}
              className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-3"
              data-state={state}
            >
              <span className="mt-0.5 flex h-5 w-5 items-center justify-center" aria-hidden="true">
                {state === "complete" ? (
                  <Check className="h-4 w-4 text-success-light" />
                ) : state === "active" ? (
                  <LoaderCircle className="h-4 w-4 animate-spin text-info motion-reduce:animate-none" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-subtle" />
                )}
              </span>
              <div className="min-w-0">
                <p className={cn("text-sm", state === "pending" ? "text-subtle" : "text-foreground")}>{step.label}</p>
                {step.detail && state === "active" && (
                  <p className="mt-0.5 text-xs leading-5 text-muted">{step.detail}</p>
                )}
              </div>
              <span className="text-xs font-medium capitalize text-subtle">
                {state === "complete" ? "Done" : state === "active" ? "Working" : "Next"}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
