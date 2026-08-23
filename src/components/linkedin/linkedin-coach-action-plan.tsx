"use client";

import { useState } from "react";
import { Check, ClipboardCopy, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  buildLinkedInCoachActionPlan,
  type LinkedInCoachActionPlanItem,
} from "@/lib/linkedin-coach-action-plan";
import type { LinkedInCoachStep } from "@/lib/linkedin-intelligence";
import type { LinkedInCoachStepProgress } from "@/lib/linkedin-coach-progress";

export function LinkedInCoachActionPlan({
  steps,
  stepProgress,
  isDraft,
  readOnly = false,
}: {
  steps: LinkedInCoachStep[];
  stepProgress: LinkedInCoachStepProgress;
  isDraft: boolean;
  readOnly?: boolean;
}) {
  const [copiedItem, setCopiedItem] = useState<string | null>(null);
  const plan = buildLinkedInCoachActionPlan({ steps, stepProgress });

  async function copy(value: string, itemId: string) {
    if (!value || readOnly) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedItem(itemId);
      window.setTimeout(() => {
        setCopiedItem((current) => current === itemId ? null : current);
      }, 1_800);
    } catch {
      setCopiedItem(null);
    }
  }

  return (
    <Card
      as="section"
      data-testid="linkedin-coach-action-plan"
      className="scroll-mt-24 overflow-hidden border-brand/25"
      aria-labelledby="linkedin-coach-action-plan-heading"
    >
      <div className="flex flex-col gap-4 border-b border-ui bg-surface-raised p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand-light" aria-hidden="true">
            <ListChecks className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-brand-light">Review complete</p>
            <h3 id="linkedin-coach-action-plan-heading" className="mt-1 text-lg font-semibold text-foreground">
              Your LinkedIn action plan
            </h3>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              {readOnly
                ? "These are the choices saved with this report. Re-analyze before copying or applying them."
                : isDraft
                ? "These are the Resume-derived changes you selected. Verify each one against your live LinkedIn profile before applying it."
                : "These are the exact changes you selected during the review, ready to copy into LinkedIn one at a time."}
            </p>
          </div>
        </div>
        {plan.items.length > 0 && !readOnly && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full shrink-0 sm:w-auto"
            onClick={() => copy(plan.copyText, "all")}
          >
            {copiedItem === "all" ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
            {copiedItem === "all" ? "Copied all" : "Copy all actions"}
          </Button>
        )}
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {copiedItem === "all"
          ? "All LinkedIn actions copied."
          : copiedItem
            ? `${plan.items.find((item) => item.stepId === copiedItem)?.label ?? "LinkedIn"} action copied.`
            : ""}
      </p>

      {plan.items.length ? (
        <ol className="divide-y divide-ui" aria-label="Selected LinkedIn actions">
          {plan.items.map((item, index) => (
            <ActionPlanItem
              key={item.stepId}
              item={item}
              index={index}
              copied={copiedItem === item.stepId}
              readOnly={readOnly}
              onCopy={() => copy(item.copyText, item.stepId)}
            />
          ))}
        </ol>
      ) : (
        <div className="flex items-start gap-3 p-5 sm:p-6">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-success/30 bg-success/8 text-success-light" aria-hidden="true">
            <Check className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">No profile changes selected</p>
            <p className="mt-1 text-sm leading-6 text-muted">
              You reviewed every finding and chose to keep or confirm the current evidence. Your completed analysis remains available above.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

function ActionPlanItem({
  item,
  index,
  copied,
  readOnly,
  onCopy,
}: {
  item: LinkedInCoachActionPlanItem;
  index: number;
  copied: boolean;
  readOnly: boolean;
  onCopy: () => void;
}) {
  return (
    <li className="grid gap-4 p-5 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:p-6">
      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-brand/35 bg-brand/10 text-xs font-semibold tabular-nums text-brand-light" aria-hidden="true">
        {index + 1}
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-subtle">{item.label}</p>
        <h4 className="mt-1 text-sm font-semibold text-foreground">{item.instruction}</h4>
        {item.details.length > 0 && (
          <div className="mt-3 space-y-3">
            {item.details.map((detail, detailIndex) => (
              <div key={`${detail.label ?? "detail"}-${detailIndex}`} className="border-l-2 border-brand/45 pl-3">
                {detail.label && <p className="text-xs font-semibold text-brand-light">{detail.label}</p>}
                <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-foreground">{detail.value}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      {!readOnly && (
        <Button type="button" variant="ghost" size="sm" className="w-full sm:w-auto" onClick={onCopy}>
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      )}
    </li>
  );
}
