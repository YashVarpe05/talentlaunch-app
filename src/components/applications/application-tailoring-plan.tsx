"use client";

import { useState } from "react";
import { CheckCircle2, Clock3, FileEdit, LoaderCircle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/feedback";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import type {
  ResumeTailoringPlan,
  ResumeTailoringPlanItem,
  ResumeTailoringPlanRisk,
} from "@/lib/resume-tailoring-plan";

const riskStyles: Record<ResumeTailoringPlanRisk, string> = {
  low: "border-success/30 bg-success/10 text-success-light",
  medium: "border-warning/30 bg-warning/10 text-warning-light",
  high: "border-danger/30 bg-danger/10 text-danger-light",
};

const statusLabels: Record<ResumeTailoringPlanItem["review"]["status"], string> = {
  ready: "Ready to review",
  needs_user_fact: "Needs your fact",
  needs_external_evidence: "Evidence required",
  conflict: "Resolve conflict",
};

export function ApplicationTailoringPlan({ plan, applicationId, roleTitle, company }: { plan: ResumeTailoringPlan; applicationId: string; roleTitle: string; company: string }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const buckets = [
    ["Quick wins", plan.effortBuckets.quickWins.length, "Under 5 minutes"],
    ["Focused work", plan.effortBuckets.focusedWork.length, "5-60 minutes"],
    ["Evidence work", plan.effortBuckets.majorWork.length, "Blocked or multi-session"],
  ] as const;
  const firstReviewable = plan.items.find((item) => item.review.status === "ready" || item.review.status === "needs_user_fact") ?? plan.items[0] ?? null;
  const actionable = plan.items.filter((item) => item.review.status === "ready" || item.review.status === "needs_user_fact");
  const reviewMinutes = actionable.reduce((sum, item) => sum + item.time.minMinutes, 0);
  const blockedCount = plan.items.length - actionable.length;

  async function openReview(recommendationId: string) {
    setOpeningId(recommendationId);
    setError("");
    try {
      const response = await authenticatedFetch(`/api/applications/${applicationId}/tailoring-review/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recommendationId }),
      });
      const payload = await response.json().catch(() => ({})) as { data?: { href?: string }; detail?: string; error?: string };
      if (!response.ok || !payload.data?.href) throw new Error(payload.detail ?? payload.error ?? "The tailoring review could not be opened.");
      window.location.assign(payload.data.href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The tailoring review could not be opened.");
      setOpeningId(null);
    }
  }

  return (
    <section className="mt-5 border-y border-ui py-5" aria-labelledby="tailoring-plan-heading" data-testid="application-tailoring-plan">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.62fr)] lg:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 id="tailoring-plan-heading" className="text-base font-semibold">AI tailoring plan</h4>
            <span className={`rounded border px-2 py-1 text-[10px] font-medium ${plan.verification.valid ? "border-success/30 bg-success/10 text-success-light" : "border-warning/30 bg-warning/10 text-warning-light"}`}>
              {plan.verification.valid ? "Verified plan" : "Needs review"}
            </span>
          </div>
          <p className="mt-3 max-w-3xl text-xl font-semibold leading-tight text-foreground sm:text-2xl">Your Resume can reach <span className="text-success-light">{plan.potentialScore}%</span> for {roleTitle || "this role"}.</p>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-subtle">TalentLaunch found {plan.items.length} evidence-grounded {plan.items.length === 1 ? "change" : "changes"} for {company || "this application"}. Nothing has been edited yet.</p>
          <div className="mt-4 max-w-2xl">
            <div className="flex items-center justify-between gap-3 text-[10px]"><span className="text-muted">Current {plan.currentScore}%</span><span className="font-medium text-success-light">Potential +{plan.potentialGain}</span></div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label="Estimated role match after reviewed changes" aria-valuemin={0} aria-valuemax={100} aria-valuenow={plan.currentScore} aria-valuetext={`${plan.currentScore}% current, ${plan.potentialScore}% potential`}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-success/30" style={{ width: `${plan.potentialScore}%` }} aria-hidden="true" />
              <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${plan.currentScore}%` }} aria-hidden="true" />
            </div>
          </div>
        </div>
        <div className="min-w-0 border-l border-ui pl-4">
          <div className="grid grid-cols-3 divide-x divide-ui border-y border-ui py-3 text-center">
            <div className="px-2"><p className="text-lg font-semibold tabular-nums">{actionable.length}</p><p className="mt-0.5 text-[10px] text-subtle">Ready now</p></div>
            <div className="px-2"><p className="text-lg font-semibold tabular-nums">{reviewMinutes}</p><p className="mt-0.5 text-[10px] text-subtle">Review minutes</p></div>
            <div className="px-2"><p className="text-lg font-semibold tabular-nums">{blockedCount}</p><p className="mt-0.5 text-[10px] text-subtle">Need evidence</p></div>
          </div>
          {firstReviewable && <Button type="button" size="sm" className="mt-3 w-full" aria-label="Review changes" onClick={() => void openReview(firstReviewable.recommendation.recommendationId)} disabled={openingId !== null || !plan.verification.valid}>
            {openingId ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <FileEdit className="h-4 w-4" />}
            {openingId ? "Opening review" : `Review ${actionable.length || plan.items.length} ${actionable.length === 1 ? "change" : "changes"}`}
          </Button>}
          <p className="mt-2 text-center text-[10px] leading-4 text-subtle">AI proposes. You approve, edit, reject, or skip each change.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {plan.sectionOpportunities.map((section) => (
          <div key={section.section}>
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-muted">{section.label}</span>
              <span className="font-semibold tabular-nums">{section.currentScore}% <span className="text-success-light">+{section.potentialGain}</span></span>
            </div>
            <Progress value={Math.min(100, section.currentScore + section.potentialGain)} className="mt-2" />
            <p className="mt-1 text-[10px] text-subtle">{section.itemCount} planned {section.itemCount === 1 ? "change" : "changes"}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid divide-y divide-ui border-y border-ui sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {buckets.map(([label, count, detail]) => (
          <div key={label} className="px-0 py-3 sm:px-4 sm:first:pl-0 sm:last:pr-0">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium">{label}</span>
              <span className="text-sm font-semibold tabular-nums">{count}</span>
            </div>
            <p className="mt-1 text-[10px] text-subtle">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <p className="text-xs font-medium">Review plan</p>
        <p className="mt-1 text-[11px] leading-4 text-subtle">Open an item to inspect its evidence, effort, expected impact, and truth risk.</p>
        <div className="mt-3 divide-y divide-ui border-y border-ui">
          {plan.items.map((item, index) => <TailoringPlanRow key={item.recommendation.recommendationId} item={item} index={index} lane={effortLane(plan, item.recommendation.recommendationId)} busy={openingId !== null} onReview={(recommendationId) => void openReview(recommendationId)} />)}
          {plan.items.length === 0 && <p className="py-4 text-xs text-subtle">No safe tailoring changes were identified from the available evidence.</p>}
        </div>
      </div>

      {!plan.verification.valid && (
        <div className="mt-4 flex items-start gap-2 text-xs text-warning-light" role="status">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{plan.verification.issues.join(" ")}</p>
        </div>
      )}
      {error && <p className="mt-4 text-xs text-danger-light" role="alert">{error}</p>}
    </section>
  );
}

function TailoringPlanRow({ item, index, lane, busy, onReview }: { item: ResumeTailoringPlanItem; index: number; lane: string; busy: boolean; onReview: (recommendationId: string) => void }) {
  const recommendation = item.recommendation;
  const impact = recommendation.expectedMechanicalDelta;
  return (
    <details className="group py-3" data-testid="tailoring-plan-item">
      <summary className="grid cursor-pointer list-none gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <span className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 w-5 shrink-0 text-right text-[10px] tabular-nums text-subtle">{index + 1}</span>
          <span className="min-w-0">
            <span className="block text-xs font-medium leading-5">{recommendation.title}</span>
            <span className="mt-0.5 block text-[10px] text-subtle">{lane} / {statusLabels[item.review.status]} / {returnLabel(item.returnOnEffort)} return</span>
          </span>
        </span>
        <span className="flex items-center gap-2 pl-8 sm:pl-0">
          <span className={`rounded border px-2 py-1 text-[10px] font-medium ${riskStyles[item.risk.level]}`}>{item.risk.level} risk</span>
          <span className="text-[10px] font-medium tabular-nums text-success-light">+{impact.min}-{impact.max}</span>
        </span>
      </summary>

      <div className="ml-8 mt-3 grid gap-x-5 gap-y-4 border-l border-ui pl-4 text-[11px] leading-5 sm:grid-cols-2">
        <PlanDetail label="What" value={recommendation.action} />
        <PlanDetail label="Why" value={recommendation.expectedUserValue} />
        {item.requirement && <PlanDetail label="Job requirement" value={item.requirement.requirement} />}
        <PlanDetail label="Current Resume evidence" value={item.currentText || "No exact Resume block is selected yet."} />
        <div>
          <p className="font-medium text-foreground">Supporting evidence</p>
          {item.supportingEvidence.length ? (
            <ul className="mt-1 space-y-1 text-muted">
              {item.supportingEvidence.map((evidence) => <li key={`${evidence.source}:${evidence.label}:${evidence.detail}`}><span className="text-foreground">{evidence.label}:</span> {evidence.detail}</li>)}
            </ul>
          ) : <p className="mt-1 text-muted">No connected evidence found.</p>}
        </div>
        <div>
          <p className="font-medium text-foreground">Confidence</p>
          <div className="mt-2 flex items-center gap-3">
            <Progress value={Math.round(recommendation.confidence * 100)} className="max-w-40 flex-1" />
            <span className="tabular-nums text-muted">{Math.round(recommendation.confidence * 100)}%</span>
          </div>
        </div>
        <PlanDetail label="Expected impact" value={`Estimated +${impact.min} to +${impact.max} role-match points. Overall gains are bounded to avoid double counting.`} />
        <div className="flex gap-2">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
          <PlanDetail label="Time" value={item.time.label} />
        </div>
        <PlanDetail label="Risk" value={item.risk.reason} />
        {item.review.question && <PlanDetail label="Fact needed from you" value={item.review.question} />}
        <div className="sm:col-span-2">
          <div className="flex gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            <PlanDetail label="Done when" value={recommendation.resolutionTest} />
          </div>
        </div>
        <div className="flex justify-end sm:col-span-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => onReview(recommendation.recommendationId)} disabled={busy}>
            <FileEdit className="h-4 w-4" />Review this change
          </Button>
        </div>
      </div>
    </details>
  );
}

function PlanDetail({ label, value }: { label: string; value: string }) {
  return <div><p className="font-medium text-foreground">{label}</p><p className="mt-1 text-muted">{value}</p></div>;
}

function returnLabel(value: number): string {
  if (value >= 70) return "High";
  if (value >= 25) return "Medium";
  return "Long-term";
}

function effortLane(plan: ResumeTailoringPlan, recommendationId: string): string {
  if (plan.effortBuckets.quickWins.includes(recommendationId)) return "Quick win";
  if (plan.effortBuckets.focusedWork.includes(recommendationId)) return "Focused work";
  return "Evidence work";
}
