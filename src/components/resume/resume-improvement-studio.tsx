"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GitCompare,
  RefreshCw,
  Save,
  Sparkles,
  ShieldCheck,
  Undo2,
  X,
} from "lucide-react";
import type { IntelligenceRecommendation } from "@/lib/resume-intelligence-types";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import {
  RESUME_IMPROVEMENT_KINDS,
  RESUME_IMPROVEMENT_FACT_LABELS,
  RESUME_IMPROVEMENT_TECHNIQUES,
  RESUME_SUMMARY_STYLES,
  buildResumeWordDiff,
  improvementKindForRecommendation,
  reviewResumeImprovementSuggestionEdit,
  resumeImprovementLocationLabel,
  selectResumeImprovementTarget,
  type ResumeImprovementKind,
  type ResumeImprovementFactLabel,
  type ResumeImprovementSuggestion,
  type ResumeImprovementTechnique,
  type ResumeSummaryStyle,
} from "@/lib/resume-improvement";
import { resumeEvidenceTextIsPresent } from "@/lib/resume-checker-builder";
import type { ResumeBuilderEvidenceContext, ResumeImprovementPlanItem } from "@/lib/resume-improvement-plan";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import { Button, buttonStyles } from "@/components/ui/button";
import { Alert, EmptyState, ProcessingState } from "@/components/ui/feedback";
import { Input, Select, Textarea } from "@/components/ui/form";
import {
  TAILORING_REJECTION_REASONS,
  type TailoringRejectionReason,
  type TailoringReviewOutcome,
} from "@/lib/application-tailoring-review-contract";

const KIND_LABELS: Record<ResumeImprovementKind, string> = {
  bullet: "Bullet point",
  summary: "Resume summary",
  experience: "Experience",
  project: "Project",
  skills: "Skills",
  ats_keywords: "ATS keywords",
  achievement: "Achievement",
  grammar: "Grammar",
  tone: "Professional tone",
  completeness: "Completeness",
};

const TECHNIQUE_LABELS: Record<ResumeImprovementTechnique, string> = {
  direct: "Direct rewrite",
  star: "STAR method",
  xyz: "XYZ formula",
  grammar: "Grammar correction",
  tone: "Tone optimization",
};

const styleLabel = (style: ResumeSummaryStyle) => style.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

const EMPTY_CONFIRMED_FACTS: Record<ResumeImprovementFactLabel, string> = {
  Outcome: "",
  Scope: "",
  Ownership: "",
  Method: "",
  Quality: "",
};

const FACT_GUIDANCE: Record<ResumeImprovementFactLabel, string> = {
  Outcome: "What changed because of this work? A qualitative result is valid.",
  Scope: "Who or what used it, how often, or at what verified scale?",
  Ownership: "What part did you personally design, build, or operate?",
  Method: "Which confirmed technologies, decisions, or approach did you use?",
  Quality: "How was it tested, deployed, measured, or made more reliable?",
};

const REJECTION_LABELS: Record<TailoringRejectionReason, string> = {
  not_accurate: "Not accurate",
  does_not_fit: "Does not fit me",
  too_long: "Too long",
  too_formal: "Too formal",
  other: "Other",
};

export type ResumeImprovementReviewDecision = {
  outcome: TailoringReviewOutcome;
  suggestion: ResumeImprovementSuggestion | null;
  reasonCode: TailoringRejectionReason | null;
};

/**
 * The intelligence engine's default rationale reads "Improves the <factor>
 * factor under the published resume-quality methodology" — accurate, and
 * meaningless to someone writing their first resume. Fall back to plain,
 * recruiter-framed language whenever we'd otherwise show methodology wording.
 */
function plainWhyItMatters(recommendation: IntelligenceRecommendation): string {
  const raw = recommendation.expectedUserValue?.trim() ?? "";
  if (raw && !/under the published resume[- ]quality methodology/i.test(raw)) return raw;
  return "Recruiters skim for proof. Tightening this line makes what you did — and what it changed — obvious at a glance.";
}

export function ResumeImprovementStudio({
  recommendations,
  selectedRecommendation,
  markdown,
  document,
  targetRole,
  jobDescription,
  planItem = null,
  evidenceContext = null,
  resumeVersionId = null,
  appliedSuggestion = null,
  saveMode = "automatic",
  saving,
  versioning,
  hasDraftChanges,
  onSelectRecommendation,
  onAccept,
  onSaveDraft,
  onCreateVersion,
  onDiscard,
  onReviewDecision,
  presentation = "page",
  onClose,
  standaloneBuilderHref = null,
}: {
  recommendations: IntelligenceRecommendation[];
  selectedRecommendation: IntelligenceRecommendation | null;
  markdown: string;
  document?: CanonicalResumeDocument | null;
  targetRole: string;
  jobDescription: string;
  planItem?: ResumeImprovementPlanItem | null;
  evidenceContext?: ResumeBuilderEvidenceContext | null;
  resumeVersionId?: string | null;
  appliedSuggestion?: ResumeImprovementSuggestion | null;
  saveMode?: "automatic" | "external" | "unavailable";
  saving: boolean;
  versioning: boolean;
  hasDraftChanges: boolean;
  onSelectRecommendation: (recommendation: IntelligenceRecommendation) => void;
  onAccept: (suggestion: ResumeImprovementSuggestion) => { changed: boolean; message: string };
  onSaveDraft: () => void;
  onCreateVersion: () => void;
  onDiscard: () => void;
  onReviewDecision?: (decision: ResumeImprovementReviewDecision) => Promise<boolean>;
  presentation?: "page" | "inspector";
  onClose?: () => void;
  standaloneBuilderHref?: string | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const recommendation = selectedRecommendation ?? recommendations[0] ?? null;
  const [kind, setKind] = useState<ResumeImprovementKind>(recommendation ? improvementKindForRecommendation(recommendation) : "bullet");
  const [technique, setTechnique] = useState<ResumeImprovementTechnique>("direct");
  const [summaryStyle, setSummaryStyle] = useState<ResumeSummaryStyle>("professional");
  const [confirmedFacts, setConfirmedFacts] = useState<Record<ResumeImprovementFactLabel, string>>(EMPTY_CONFIRMED_FACTS);
  const restoredSuggestion = onReviewDecision ? null : appliedSuggestion;
  const [suggestion, setSuggestion] = useState<ResumeImprovementSuggestion | null>(restoredSuggestion);
  const [selectedContent, setSelectedContent] = useState(restoredSuggestion?.suggestedContent ?? "");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "deciding" | "accepted" | "rejected" | "error">(restoredSuggestion ? "accepted" : "idle");
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState<TailoringRejectionReason | null>(null);
  const [pendingDecision, setPendingDecision] = useState<ResumeImprovementReviewDecision | null>(null);
  const [decisionOutcome, setDecisionOutcome] = useState<TailoringReviewOutcome | null>(null);
  const [automationReady, setAutomationReady] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const cache = useRef(new Map<string, ResumeImprovementSuggestion>());
  const automaticGenerationAttempted = useRef(Boolean(restoredSuggestion));
  const automaticSaveRequested = useRef<string | null>(restoredSuggestion?.id ?? null);
  const generationRevision = useRef(0);

  const target = useMemo(
    () => recommendation ? selectResumeImprovementTarget(markdown, recommendation, kind, document) : null,
    [document, kind, markdown, recommendation],
  );
  const factEntries = useMemo(() => RESUME_IMPROVEMENT_FACT_LABELS
    .map((label) => ({ label, value: confirmedFacts[label].trim() }))
    .filter((fact) => fact.value), [confirmedFacts]);
  const activeSuggestion = useMemo(() => status === "accepted" && restoredSuggestion
    ? restoredSuggestion
    : suggestion
      ? reviewResumeImprovementSuggestionEdit(suggestion, selectedContent, factEntries)
      : null, [factEntries, restoredSuggestion, selectedContent, status, suggestion]);
  const diff = useMemo(
    () => activeSuggestion ? buildResumeWordDiff(activeSuggestion.currentContent, activeSuggestion.suggestedContent) : [],
    [activeSuggestion],
  );
  const location = activeSuggestion ? resumeImprovementLocationLabel(activeSuggestion) : target ? resumeImprovementLocationLabel(target) : "Resume Draft";
  // Recommendations come from a debounced re-analysis, so right after an edit the target can still
  // point at a line the draft no longer contains. A suggestion for that line can only end in "No
  // exact matching line found", so wait for the analysis to catch up instead of offering it.
  const targetMissingFromDraft = Boolean(target?.operation === "replace" && target.currentContent.trim() && !resumeEvidenceTextIsPresent(markdown, target.currentContent));
  const suggestionMissingFromDraft = Boolean(status !== "accepted" && activeSuggestion?.operation === "replace" && activeSuggestion.currentContent.trim() && !resumeEvidenceTextIsPresent(markdown, activeSuggestion.currentContent));
  const evidenceBlocked = planItem?.status === "conflict" || planItem?.status === "needs_external_evidence" || (planItem?.status === "needs_user_fact" && factEntries.length === 0);
  const generationBlocked = evidenceBlocked || targetMissingFromDraft;
  const recommendationIndex = recommendations.findIndex((item) => item.recommendationId === recommendation?.recommendationId);
  const nextRecommendation = recommendationIndex >= 0 ? recommendations[recommendationIndex + 1] ?? null : null;
  const inspector = presentation === "inspector";

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setAutomationReady(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setAutomationReady(true);
      observer.disconnect();
    }, { rootMargin: "160px 0px", threshold: 0.05 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  function invalidateSuggestion() {
    generationRevision.current += 1;
    setSuggestion(null);
    setSelectedContent("");
    setStatus("idle");
    setError("");
    setPendingDecision(null);
    setDecisionOutcome(null);
  }

  function updateConfirmedFact(label: ResumeImprovementFactLabel, value: string) {
    setConfirmedFacts((current) => ({ ...current, [label]: value }));
    invalidateSuggestion();
  }

  function editSuggestion(value: string) {
    setSelectedContent(value);
    setStatus("ready");
    setError("");
  }

  async function generateSuggestion() {
    if (!recommendation || !target) return;
    const revision = ++generationRevision.current;
    const request = {
      mode: "suggestion",
      kind,
      technique,
      summaryStyle,
      target,
      recommendation: {
        id: recommendation.recommendationId,
        title: recommendation.title,
        problem: recommendation.title,
        whyItMatters: recommendation.expectedUserValue,
        action: recommendation.action,
        categoryId: recommendation.categoryId,
        confidence: recommendation.confidence,
        expectedScoreIncrease: recommendation.expectedMechanicalDelta,
      },
      resumeContext: markdown,
      targetRole: targetRole || null,
      jobDescription: jobDescription || null,
      missingDetails: null,
      confirmedFacts: factEntries,
      profileVersionId: evidenceContext?.profileVersionId ?? null,
      resumeVersionId: resumeVersionId || null,
      evidenceClaimIds: planItem?.evidenceClaimIds ?? [],
    };
    const key = JSON.stringify(request);
    const cached = cache.current.get(key);
    if (cached && !suggestion) {
      setSuggestion(cached);
      setSelectedContent(cached.suggestedContent);
      setStatus("ready");
      return;
    }

    setStatus("loading");
    setError("");
    try {
      const response = await authenticatedFetch("/api/resume/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await response.json().catch(() => ({}));
      if (generationRevision.current !== revision) return;
      if (!response.ok || !data.suggestion) {
        setError(data.error ?? "The suggestion could not be generated.");
        setStatus("error");
        return;
      }
      const next = data.suggestion as ResumeImprovementSuggestion;
      cache.current.set(key, next);
      setSuggestion(next);
      setSelectedContent(next.suggestedContent);
      setStatus("ready");
    } catch {
      if (generationRevision.current !== revision) return;
      setError("Network error while generating the suggestion.");
      setStatus("error");
    }
  }

  const runAutomaticGeneration = useEffectEvent(() => {
    void generateSuggestion();
  });

  useEffect(() => {
    if (!automationReady || automaticGenerationAttempted.current || generationBlocked || status !== "idle" || !recommendation || !target) return;
    automaticGenerationAttempted.current = true;
    runAutomaticGeneration();
  }, [automationReady, generationBlocked, recommendation, status, target]);

  useEffect(() => {
    if (saveMode !== "automatic" || status !== "accepted" || !activeSuggestion || !hasDraftChanges || saving || automaticSaveRequested.current === activeSuggestion.id) return;
    automaticSaveRequested.current = activeSuggestion.id;
    onSaveDraft();
  }, [activeSuggestion, hasDraftChanges, onSaveDraft, saveMode, saving, status]);

  async function acceptSuggestion() {
    if (!activeSuggestion) return;
    const decision = pendingDecision ?? {
      outcome: suggestion?.suggestedContent.trim() !== activeSuggestion.suggestedContent.trim() ? "edited" : "accepted",
      suggestion: activeSuggestion,
      reasonCode: null,
    } satisfies ResumeImprovementReviewDecision;
    if (!pendingDecision) {
      const result = onAccept(activeSuggestion);
      setError(result.changed ? "" : result.message);
      if (!result.changed) { setStatus("error"); return; }
    }
    if (onReviewDecision) {
      setStatus("deciding");
      const recorded = await onReviewDecision(decision);
      setPendingDecision(recorded ? null : decision);
      setDecisionOutcome(recorded ? decision.outcome : null);
      setError(recorded ? "" : "The draft is saved, but the review decision still needs to be recorded. Retry confirmation without applying the text again.");
      setStatus(recorded ? "accepted" : "error");
      return;
    }
    setStatus("accepted");
    void recordFeedback("accepted", activeSuggestion);
  }

  function rejectSuggestion() {
    if (onReviewDecision) {
      setRejecting(true);
      setRejectReason(null);
      return;
    }
    if (activeSuggestion) void recordFeedback("rejected", activeSuggestion);
    setStatus("rejected");
  }

  async function confirmRejection() {
    if (!onReviewDecision || !rejectReason) return;
    setStatus("deciding");
    setError("");
    const recorded = await onReviewDecision({ outcome: "rejected", suggestion: activeSuggestion, reasonCode: rejectReason });
    setDecisionOutcome(recorded ? "rejected" : null);
    setStatus(recorded ? "rejected" : "error");
    if (recorded) setRejecting(false);
  }

  async function skipSuggestion() {
    if (!onReviewDecision) return;
    setStatus("deciding");
    setError("");
    const recorded = await onReviewDecision({ outcome: "ignored", suggestion: activeSuggestion, reasonCode: null });
    setDecisionOutcome(recorded ? "ignored" : null);
    setStatus(recorded ? "rejected" : "error");
  }

  async function recordFeedback(outcome: "accepted" | "rejected", value: ResumeImprovementSuggestion) {
    const requests = [authenticatedFetch("/api/v1/ai/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        feature: "resume_optimize",
        promptId: "resume.improvement",
        suggestionId: value.id,
        outcome,
        metadata: { recommendationId: recommendation?.recommendationId, evidenceClaimIds: planItem?.evidenceClaimIds ?? [] },
      }),
    })];
    if (resumeVersionId && recommendation) requests.push(authenticatedFetch("/api/resume/improve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "decision", resumeVersionId, suggestionId: value.id, recommendationId: recommendation.recommendationId, outcome, evidenceClaimIds: planItem?.evidenceClaimIds ?? [] }),
    }));
    await Promise.allSettled(requests);
  }

  if (!recommendation) return null;

  return (
    <section
      ref={sectionRef}
      id="resume-improvement-studio"
      data-testid="resume-improvement-studio"
      data-presentation={presentation}
      className={inspector ? "min-w-0 bg-surface" : "ui-card overflow-hidden rounded-lg border border-info/20 bg-surface"}
    >
      <header className={inspector
        ? "sticky top-0 z-[3] flex items-start justify-between gap-3 border-b border-ui bg-surface-elevated px-4 py-3"
        : "flex flex-col gap-3 border-b border-ui bg-surface-elevated/55 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"}
      >
        <div className="flex min-w-0 items-start gap-2">
          {inspector && onClose && (
            <button type="button" onClick={onClose} className="icon-command h-8 w-8 shrink-0" aria-label="Back to improvement queue" title="Back to improvement queue">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground"><Sparkles className="h-4 w-4 text-info" aria-hidden="true" />AI Improvement Studio</p>
            <p className="mt-1 text-xs leading-5 text-muted">{inspector ? "Review the proposed wording beside your Resume." : "One evidence-backed change at a time. You approve every edit."}</p>
          </div>
        </div>
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {standaloneBuilderHref && (
            <Link
              href={standaloneBuilderHref}
              prefetch={false}
              className={buttonStyles({ variant: "secondary", size: "sm" })}
              data-testid="checker-open-builder-recommendation"
            >
              Continue in Builder
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <div className={`flex w-fit items-center gap-2 rounded-md border border-ui bg-control px-2.5 py-1.5 text-xs text-muted ${inspector ? "max-w-36" : ""}`} role="status" aria-live="polite" data-testid="improvement-automation-status">
            {status === "loading" ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-info motion-reduce:animate-none" aria-hidden="true" /> : status === "accepted" || saving ? <Save className="h-3.5 w-3.5 text-success-light" aria-hidden="true" /> : <ShieldCheck className="h-3.5 w-3.5 text-brand-light" aria-hidden="true" />}
            <span>{status === "loading" ? "Preparing" : saving ? "Saving" : status === "accepted" ? "Applied" : status === "ready" ? "Ready" : "Approval required"}</span>
          </div>
        </div>
      </header>

      <div className={inspector ? "grid min-w-0" : "grid min-w-0 xl:grid-cols-[minmax(260px,0.68fr)_minmax(0,1.32fr)]"}>
        <aside className={inspector
          ? "order-2 min-w-0 space-y-4 border-t border-ui p-4"
          : "order-2 min-w-0 space-y-4 border-t border-ui p-4 sm:p-5 xl:order-1 xl:border-t-0 xl:border-r"}
          aria-label="Improvement context"
        >
          <div>
            <p className="font-mono text-[10px] font-medium uppercase text-brand-light">1. Improvement</p>
            {recommendations.length > 1 && <label className="mt-3 block"><span className="mb-1.5 block text-xs font-medium text-muted">Choose recommendation</span><Select value={recommendation.recommendationId} onChange={(event) => { const selected = recommendations.find((item) => item.recommendationId === event.target.value); if (selected) onSelectRecommendation(selected); }} className="text-xs">{recommendations.map((item) => <option key={item.recommendationId} value={item.recommendationId}>{item.title}</option>)}</Select></label>}
            <p className="mt-3 text-xs font-medium text-brand-light">{location}</p>
            <h2 className="mt-1 text-base font-semibold leading-6 text-foreground">{recommendation.title}</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">{plainWhyItMatters(recommendation)}</p>
          </div>

          {planItem?.evidence.length ? (
            <details className="rounded-lg border border-success/20 bg-success/5 px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-success-light">Evidence found ({planItem.evidence.length})</summary>
              <div className="mt-3 space-y-2.5">{planItem.evidence.map((claim) => <div key={claim.id}><p className="text-xs font-medium text-foreground">{claim.claim} <span className="ml-1 font-mono text-[9px] uppercase text-success-light">{claim.status} | {claim.confidence}%</span></p><p className="mt-0.5 text-xs leading-5 text-muted">{claim.explanation}</p></div>)}</div>
            </details>
          ) : <p className="border-l border-ui pl-3 text-xs leading-5 text-muted">This suggestion uses only the current Resume and facts you confirm.</p>}

          <details open={planItem?.status === "needs_user_fact"} className="rounded-lg border border-ui bg-surface-elevated/35 px-3 py-2.5">
            <summary className="cursor-pointer text-xs font-medium text-foreground">{planItem?.status === "needs_user_fact" ? "Add a supporting fact" : "Add supporting details (optional)"}</summary>
            <fieldset className="mt-3">
              <legend className="text-xs font-medium text-muted">Evidence interview</legend>
              {planItem?.question && <p className="mt-1 text-xs leading-5 text-warning-light">{planItem.question}</p>}
              <p className="mt-1 text-xs leading-5 text-muted">Use only details you could defend in an interview. Unknown fields can stay blank.</p>
              <div className="mt-3 space-y-2.5">{RESUME_IMPROVEMENT_FACT_LABELS.map((label) => <FactInput key={label} label={label} value={confirmedFacts[label]} placeholder={FACT_GUIDANCE[label]} onChange={(value) => updateConfirmedFact(label, value)} />)}</div>
              <p className={`mt-2 text-xs leading-5 ${planItem?.status === "needs_user_fact" && factEntries.length === 0 ? "text-warning-light" : "text-subtle"}`}>{planItem?.status === "needs_user_fact" && factEntries.length === 0 ? "Confirm one relevant fact to unlock a grounded rewrite. No number is required." : "These facts apply only to this recommendation; changing recommendations clears them."}</p>
            </fieldset>
          </details>

          <details className="rounded-lg border border-ui px-3 py-2.5">
            <summary className="cursor-pointer text-xs font-medium text-muted">Fine-tune suggestion</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <label><span className="mb-1.5 block text-xs font-medium text-muted">Improvement type</span><Select value={kind} onChange={(event) => { setKind(event.target.value as ResumeImprovementKind); invalidateSuggestion(); }} className="text-xs">{RESUME_IMPROVEMENT_KINDS.map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}</Select></label>
              <label><span className="mb-1.5 block text-xs font-medium text-muted">Writing method</span><Select value={technique} onChange={(event) => { setTechnique(event.target.value as ResumeImprovementTechnique); invalidateSuggestion(); }} className="text-xs">{RESUME_IMPROVEMENT_TECHNIQUES.map((item) => <option key={item} value={item}>{TECHNIQUE_LABELS[item]}</option>)}</Select></label>
              {kind === "summary" && <label className="sm:col-span-2 xl:col-span-1 2xl:col-span-2"><span className="mb-1.5 block text-xs font-medium text-muted">Summary style</span><Select value={summaryStyle} onChange={(event) => { setSummaryStyle(event.target.value as ResumeSummaryStyle); invalidateSuggestion(); }} className="text-xs capitalize">{RESUME_SUMMARY_STYLES.map((style) => <option key={style} value={style}>{styleLabel(style)}</option>)}</Select></label>}
            </div>
          </details>

          {planItem?.status === "needs_external_evidence" && <Alert tone="warning">Add real project or profile evidence, then refresh Profile Sync.</Alert>}
          {planItem?.status === "conflict" && <Alert tone="danger">Resolve the conflicting title, organization, or timeline before generating a rewrite.</Alert>}

          <Button variant={activeSuggestion ? "secondary" : "primary"} size="lg" data-testid="improvement-generate" onClick={() => void generateSuggestion()} pending={status === "loading"} pendingLabel="Preparing suggestion" disabled={generationBlocked} className="w-full">
            <Sparkles className="h-4 w-4" aria-hidden="true" />{evidenceBlocked ? "Add evidence to continue" : targetMissingFromDraft ? "Updating for your latest edit" : activeSuggestion ? "Generate another version" : status === "error" ? "Try again" : "Prepare suggestion"}
          </Button>
        </aside>

        <div className={inspector ? "order-1 min-w-0 space-y-4 p-4" : "order-1 min-w-0 space-y-4 p-4 sm:p-5 xl:order-2"}>
          <div>
            <p className="font-mono text-[10px] font-medium uppercase text-brand-light">2. Review and apply</p>
            <p className="mt-1 text-xs leading-5 text-muted">Edit the proposal if needed, then approve it for the working draft.</p>
          </div>

          {error && <Alert tone="danger">{error}</Alert>}
          {status === "loading" ? <ProcessingState title="Building a grounded suggestion" description="Comparing the selected Resume content with the recommendation and available evidence." detail="The draft will not change until you approve the result." /> : !activeSuggestion ? (
            <EmptyState icon={<Sparkles className="h-5 w-5" />} title={evidenceBlocked ? "Evidence is required" : targetMissingFromDraft ? "Catching up with your latest edit" : "Preparing your suggestion"} description={evidenceBlocked ? "Resolve the evidence request on the left before the AI can produce a safe rewrite." : targetMissingFromDraft ? "This recommendation points at a line you just changed. It refreshes in a moment, then the suggestion is prepared for the current text." :"The first suggestion starts automatically when this Studio enters view."} compact />
          ) : (
            <div className="space-y-4" data-testid="improvement-diff-viewer">
              {activeSuggestion.alternatives.length > 0 && <div className="flex max-w-full gap-2 overflow-x-auto pb-1" aria-label="Alternative writing styles">{activeSuggestion.alternatives.map((alternative) => <button type="button" key={`${alternative.style}-${alternative.content}`} onClick={() => setSelectedContent(alternative.content)} aria-pressed={selectedContent === alternative.content} className={`shrink-0 rounded-md border px-3 py-2 text-xs capitalize transition-colors ${selectedContent === alternative.content ? "border-brand bg-brand/15 text-brand-light" : "border-ui text-muted hover:border-ui-strong hover:text-foreground"}`}>{styleLabel(alternative.style)}</button>)}</div>}

              <div className={inspector ? "grid min-w-0 overflow-hidden rounded-lg border border-ui" : "grid min-w-0 overflow-hidden rounded-lg border border-ui lg:grid-cols-2"}>
                <section className={inspector ? "min-w-0 border-b border-ui bg-danger/3 p-4" : "min-w-0 border-b border-ui bg-danger/3 p-4 lg:border-b-0 lg:border-r"}><p className="text-xs font-medium text-muted">Before</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">{activeSuggestion.currentContent || "No section content detected."}</p></section>
                <section className="min-w-0 bg-success/3 p-4"><label htmlFor="resume-suggestion-edit" className="text-xs font-medium text-success-light">Suggested change</label><Textarea id="resume-suggestion-edit" aria-describedby="resume-suggestion-edit-help" value={selectedContent} onChange={(event) => editSuggestion(event.target.value)} disabled={status === "accepted" || Boolean(pendingDecision)} maxLength={4_000} rows={7} className="mt-2 min-h-40 resize-y bg-control text-sm leading-6" /><div id="resume-suggestion-edit-help" className="mt-1.5 flex items-start justify-between gap-3 text-xs leading-5 text-subtle"><span>{pendingDecision ? "The text is already in the draft. Retry only records your decision." : "You can edit this text before applying it."}</span><span className="shrink-0 tabular-nums">{selectedContent.length}/4000</span></div></section>
              </div>

              <div className={inspector
                ? "grid overflow-hidden rounded-lg border border-ui bg-surface-elevated/30"
                : "grid overflow-hidden rounded-lg border border-ui bg-surface-elevated/30 sm:grid-cols-3 sm:divide-x sm:divide-ui"}
              >
                <Metric label="Expected improvement" value={activeSuggestion.expectedImprovement} />
                <Metric label="Score impact" value={`+${activeSuggestion.estimatedScoreIncrease.min}-${activeSuggestion.estimatedScoreIncrease.max} pts`} />
                <Metric label="Confidence" value={`${Math.round(activeSuggestion.confidence.before * 100)}% -> ${Math.round(activeSuggestion.confidence.afterEstimate * 100)}%`} />
              </div>

              <details className="rounded-lg border border-ui px-3 py-2.5">
                <summary className="cursor-pointer text-xs font-medium text-muted">Evidence and exact changes</summary>
                <div className="mt-3 space-y-3">
                  <p className="whitespace-pre-wrap text-xs leading-6">{diff.map((chunk, index) => <span key={`${chunk.type}-${index}`} className={chunk.type === "add" ? "bg-success/15 text-success-light" : chunk.type === "remove" ? "bg-danger/12 text-danger-light line-through" : "text-muted"}>{chunk.text}</span>)}</p>
                  {activeSuggestion.suggestedKeywords.length > 0 && <div><p className="text-xs font-medium text-muted">Supported keywords</p><div className="mt-2 flex flex-wrap gap-1.5">{activeSuggestion.suggestedKeywords.map((keyword) => <span key={keyword} className="rounded-md border border-info/20 px-2 py-1 text-xs text-info-light">{keyword}</span>)}</div></div>}
                  {activeSuggestion.evidence.length > 0 && <div><p className="text-xs font-medium text-muted">Evidence used</p><div className="mt-2 flex flex-wrap gap-1.5">{activeSuggestion.evidence.map((claim) => <span key={claim.id} className="rounded-md border border-success/20 px-2 py-1 text-xs text-success-light">{claim.claim} | {claim.status}</span>)}</div></div>}
                  {factEntries.length > 0 && <div><p className="text-xs font-medium text-muted">Details you confirmed</p><div className="mt-2 flex flex-wrap gap-1.5">{factEntries.map((fact) => <span key={fact.label} className="rounded-md border border-brand/20 px-2 py-1 text-xs text-brand-light">{fact.label}: {fact.value}</span>)}</div></div>}
                </div>
              </details>

              {activeSuggestion.groundingIssues.length > 0 && <Alert tone="danger">Not supported by the supplied evidence: {activeSuggestion.groundingIssues.join(", ")}. Confirm or remove these facts before applying.</Alert>}
              {activeSuggestion.needsClarification && <Alert tone="warning">{activeSuggestion.clarificationQuestion}</Alert>}
              {suggestionMissingFromDraft && <Alert tone="warning">This line changed in your draft after the suggestion was prepared. Generate another version for the current text.</Alert>}

              {rejecting && <fieldset className="rounded-lg border border-ui bg-surface-elevated/35 p-3" data-testid="tailoring-rejection-reasons"><legend className="px-1 text-xs font-medium text-muted">Why does this suggestion not fit?</legend><div className="mt-2 flex flex-wrap gap-2">{TAILORING_REJECTION_REASONS.map((reason) => <button type="button" key={reason} onClick={() => setRejectReason(reason)} aria-pressed={rejectReason === reason} className={`rounded-md border px-2.5 py-1.5 text-xs ${rejectReason === reason ? "border-brand bg-brand/15 text-brand-light" : "border-ui text-muted hover:bg-surface-hover"}`}>{REJECTION_LABELS[reason]}</button>)}</div><div className="mt-3 flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setRejecting(false)}>Cancel</Button><Button variant="secondary" size="sm" onClick={() => void confirmRejection()} disabled={!rejectReason || status === "deciding"}>Confirm rejection</Button></div></fieldset>}

              <div className="flex flex-wrap justify-end gap-2 border-t border-ui pt-4">
                {onReviewDecision && <Button variant="ghost" size="sm" onClick={() => void skipSuggestion()} disabled={status === "deciding" || status === "accepted" || Boolean(pendingDecision)}>Skip for now</Button>}
                <Button variant="secondary" size="sm" data-testid="improvement-reject" onClick={rejectSuggestion} disabled={status === "deciding" || status === "accepted" || Boolean(pendingDecision)}><X className="h-3.5 w-3.5" aria-hidden="true" />Not useful</Button>
                <Button variant="primary" size="sm" data-testid="improvement-accept" onClick={() => void acceptSuggestion()} pending={status === "deciding"} pendingLabel="Saving decision" disabled={activeSuggestion.needsClarification || suggestionMissingFromDraft || status === "accepted" || status === "rejected" || !activeSuggestion.suggestedContent}><Check className="h-3.5 w-3.5" aria-hidden="true" />{status === "accepted" ? "Applied to Draft" : pendingDecision ? "Retry confirmation" : selectedContent.trim() !== suggestion?.suggestedContent.trim() ? "Apply my edit" : "Apply improvement"}</Button>
              </div>

              {status === "accepted" && <div data-testid="improvement-applied" className={inspector ? "flex flex-col gap-3 border-l-2 border-success bg-success/5 px-4 py-3" : "flex flex-col gap-3 border-l-2 border-success bg-success/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"} role="status"><div><p className="flex items-center gap-2 text-sm font-medium text-success-light"><Check className="h-4 w-4" aria-hidden="true" />Applied to Draft</p><p className="mt-1 text-xs leading-5 text-muted">{saving ? "Saving the approved draft now." : saveMode === "external" ? "The approved change and review decision were saved to this draft." : saveMode === "automatic" ? "The approved change was applied and a draft save was requested automatically." : "The approved change is in this session draft. Persistent draft storage is currently unavailable."}</p></div><div className="flex flex-wrap gap-2">{nextRecommendation && <Button variant="primary" size="sm" onClick={() => onSelectRecommendation(nextRecommendation)}>Review next</Button>}<Button variant="secondary" size="sm" onClick={onCreateVersion} disabled={versioning || !hasDraftChanges} data-testid="improvement-create-version"><GitCompare className="h-3.5 w-3.5" aria-hidden="true" />{versioning ? "Creating" : "Publish version"}</Button><Button variant="ghost" size="sm" onClick={onDiscard} disabled={!hasDraftChanges}><Undo2 className="h-3.5 w-3.5" aria-hidden="true" />Reset draft</Button></div></div>}
              {status === "rejected" && <p className="text-right text-xs text-muted">{decisionOutcome === "ignored" ? "Skipped for now. The Resume Draft was not changed." : "Suggestion rejected. The Resume Draft was not changed."}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 border-b border-ui px-3 py-3 last:border-b-0 sm:border-b-0"><p className="text-xs font-medium text-muted">{label}</p><p className="mt-1 line-clamp-3 text-xs leading-5 text-foreground">{value}</p></div>;
}

function FactInput({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return <label className="block"><span className="mb-1 block text-xs font-medium text-muted">{label}</span><Input value={value} onChange={(event) => onChange(event.target.value)} maxLength={500} placeholder={placeholder} className="text-xs" /></label>;
}
