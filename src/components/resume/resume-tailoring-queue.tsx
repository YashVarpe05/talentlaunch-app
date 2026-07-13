"use client";

import { FileCheck2, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { IntelligenceRecommendation } from "@/lib/resume-intelligence-types";
import type { ResumeImprovementPlan, ResumeImprovementPlanItem } from "@/lib/resume-improvement-plan";
import type { JobMatchIntelligence } from "@/lib/resume-job-intelligence";

export function ResumeTailoringQueue({
  jobMatch,
  recommendations,
  plan,
  onLocate,
  onReview,
  onCreateVariant,
  creatingVariant,
}: {
  jobMatch: JobMatchIntelligence;
  recommendations: IntelligenceRecommendation[];
  plan: ResumeImprovementPlan | null;
  onLocate: (recommendation: IntelligenceRecommendation) => void;
  onReview: (recommendation: IntelligenceRecommendation) => void;
  onCreateVariant: () => void;
  creatingVariant: boolean;
}) {
  const planById = new Map(plan?.items.map((item) => [item.recommendationId, item]) ?? []);
  const entries = recommendations.map((recommendation) => ({ recommendation, item: planById.get(recommendation.recommendationId) ?? null }));
  const ready = entries.filter(({ item }) => item?.status === "ready" || item?.status === "needs_user_fact").length;
  const evidenceGaps = entries.filter(({ item }) => item?.status === "needs_external_evidence" || item?.status === "conflict").length;

  return (
    <section className="mt-4 border-y border-ui py-4" aria-labelledby="builder-tailoring-queue" data-testid="builder-tailoring-queue">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="builder-tailoring-queue" className="text-sm font-semibold">Job-fit tailoring</h2>
          <p className="mt-1 text-[10px] leading-4 text-muted">Place supported evidence where recruiters can find it. Missing skills stay blocked until they are real.</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xl font-semibold tabular-nums text-brand-light">{jobMatch.score}<span className="text-xs font-normal text-subtle">/100</span></p>
          <p className="text-[9px] uppercase text-muted">Role fit</p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
        <QueueMetric label="Reviewable" value={ready} tone="text-success-light" />
        <QueueMetric label="Evidence gaps" value={evidenceGaps} tone="text-warning-light" />
      </div>

      <div className="mt-2 divide-y divide-ui">
        {entries.map(({ recommendation, item }) => {
          const blocked = item?.status === "needs_external_evidence" || item?.status === "conflict";
          return (
            <article key={recommendation.recommendationId} className="py-3" data-testid="builder-tailoring-recommendation">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-xs font-medium leading-5">{recommendation.title}</h3>
                  {item && <p className={`mt-0.5 text-[9px] font-semibold uppercase ${statusTone(item.status)}`}>{statusLabel(item.status)}</p>}
                </div>
                <span className="shrink-0 text-[9px] font-medium text-brand-light">+{recommendation.expectedMechanicalDelta.min}-{recommendation.expectedMechanicalDelta.max} fit</span>
              </div>
              <p className="mt-1 text-[10px] leading-4 text-muted">{recommendation.action}</p>
              {recommendation.evidenceTarget?.quote && <p className="mt-2 line-clamp-2 border-l border-ui pl-2 text-[10px] leading-4 text-subtle">{recommendation.evidenceTarget.quote}</p>}
              {item?.question && <p className="mt-2 rounded-md border border-warning/20 bg-warning/5 px-2 py-1.5 text-[10px] leading-4 text-warning-light">{item.question}</p>}
              <details className="mt-2 text-[10px] text-muted">
                <summary className="cursor-pointer font-medium text-foreground/60">Why this matters</summary>
                <p className="mt-1 leading-4">{recommendation.expectedUserValue}</p>
                <p className="mt-1 leading-4">Estimated role-fit impact can overlap with other changes. Re-run the selected JD after every accepted edit.</p>
              </details>
              <div className="mt-2 flex justify-end gap-2">
                {recommendation.evidenceTarget?.quote && <button type="button" onClick={() => onLocate(recommendation)} className="h-7 rounded-md border border-ui px-2 text-[10px] hover:bg-surface-hover">Locate</button>}
                <button type="button" onClick={() => onReview(recommendation)} className={`h-7 rounded-md px-2.5 text-[10px] font-medium ${blocked ? "border border-ui text-foreground hover:bg-surface-hover" : "bg-brand text-white hover:bg-brand-strong"}`}>{blocked ? "View evidence gap" : "Review change"}</button>
              </div>
            </article>
          );
        })}
        {!recommendations.length && <p className="py-4 text-xs leading-5 text-success-light">The current resume already places the selected role&apos;s supported signals in context. Keep the claims truthful and concise.</p>}
      </div>
      <Button type="button" variant="secondary" size="sm" className="mt-3 w-full" disabled={creatingVariant} onClick={onCreateVariant}>
        {creatingVariant ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <FileCheck2 className="h-3.5 w-3.5" />}
        {creatingVariant ? "Verifying variant..." : "Verify and save variant"}
      </Button>
      <p className="mt-2 text-[9px] leading-4 text-subtle">Role fit compares this draft with the selected JD. It is not a hiring probability or an employer ATS score.</p>
    </section>
  );
}

function QueueMetric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="flex items-center justify-between rounded-md border border-ui px-2 py-1.5"><span className="text-muted">{label}</span><span className={`font-semibold tabular-nums ${tone}`}>{value}</span></div>;
}

function statusLabel(status: ResumeImprovementPlanItem["status"]): string {
  return status === "ready" ? "Ready to review" : status === "needs_user_fact" ? "Needs your details" : status === "needs_external_evidence" ? "Build evidence first" : "Resolve conflict first";
}

function statusTone(status: ResumeImprovementPlanItem["status"]): string {
  return status === "ready" ? "text-success-light" : status === "needs_user_fact" ? "text-warning-light" : status === "conflict" ? "text-danger-light" : "text-muted";
}
