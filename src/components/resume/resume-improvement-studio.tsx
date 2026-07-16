"use client";

import { useMemo, useRef, useState } from "react";
import {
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
import type { ResumeBuilderEvidenceContext, ResumeImprovementPlanItem } from "@/lib/resume-improvement-plan";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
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
  saving,
  versioning,
  hasDraftChanges,
  onSelectRecommendation,
  onAccept,
  onSaveDraft,
  onCreateVersion,
  onDiscard,
  onReviewDecision,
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
  saving: boolean;
  versioning: boolean;
  hasDraftChanges: boolean;
  onSelectRecommendation: (recommendation: IntelligenceRecommendation) => void;
  onAccept: (suggestion: ResumeImprovementSuggestion) => { changed: boolean; message: string };
  onSaveDraft: () => void;
  onCreateVersion: () => void;
  onDiscard: () => void;
  onReviewDecision?: (decision: ResumeImprovementReviewDecision) => Promise<boolean>;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const recommendation = selectedRecommendation ?? recommendations[0] ?? null;
  const [kind, setKind] = useState<ResumeImprovementKind>(recommendation ? improvementKindForRecommendation(recommendation) : "bullet");
  const [technique, setTechnique] = useState<ResumeImprovementTechnique>("direct");
  const [summaryStyle, setSummaryStyle] = useState<ResumeSummaryStyle>("professional");
  const [confirmedFacts, setConfirmedFacts] = useState<Record<ResumeImprovementFactLabel, string>>(EMPTY_CONFIRMED_FACTS);
  const [suggestion, setSuggestion] = useState<ResumeImprovementSuggestion | null>(null);
  const [selectedContent, setSelectedContent] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "deciding" | "accepted" | "rejected" | "error">("idle");
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState<TailoringRejectionReason | null>(null);
  const [pendingDecision, setPendingDecision] = useState<ResumeImprovementReviewDecision | null>(null);
  const [decisionOutcome, setDecisionOutcome] = useState<TailoringReviewOutcome | null>(null);
  const cache = useRef(new Map<string, ResumeImprovementSuggestion>());

  const target = useMemo(
    () => recommendation ? selectResumeImprovementTarget(markdown, recommendation, kind, document) : null,
    [document, kind, markdown, recommendation],
  );
  const factEntries = useMemo(() => RESUME_IMPROVEMENT_FACT_LABELS
    .map((label) => ({ label, value: confirmedFacts[label].trim() }))
    .filter((fact) => fact.value), [confirmedFacts]);
  const activeSuggestion = useMemo(() => suggestion
    ? reviewResumeImprovementSuggestionEdit(suggestion, selectedContent, factEntries)
    : null, [factEntries, selectedContent, suggestion]);
  const diff = useMemo(
    () => activeSuggestion ? buildResumeWordDiff(activeSuggestion.currentContent, activeSuggestion.suggestedContent) : [],
    [activeSuggestion],
  );
  const location = activeSuggestion ? resumeImprovementLocationLabel(activeSuggestion) : target ? resumeImprovementLocationLabel(target) : "Resume Draft";
  const generationBlocked = planItem?.status === "conflict" || planItem?.status === "needs_external_evidence" || (planItem?.status === "needs_user_fact" && factEntries.length === 0);

  function invalidateSuggestion() {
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
      setError("Network error while generating the suggestion.");
      setStatus("error");
    }
  }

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
    <section id="resume-improvement-studio" data-testid="resume-improvement-studio" className="overflow-hidden rounded-2xl border border-brand/20 bg-[#0f1720]/95">
      <div className="flex flex-col gap-3 border-b border-white/10 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-white"><Sparkles className="h-4 w-4 text-brand-light" />AI Improvement Studio</p>
          <p className="mt-1 truncate text-xs text-foreground/40">Resume Draft - changes require approval</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onSaveDraft} disabled={saving || !hasDraftChanges} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-foreground/70 hover:bg-white/[0.05] disabled:opacity-40"><Save className="h-3.5 w-3.5" />{saving ? "Saving..." : "Save Draft"}</button>
          <button type="button" onClick={onCreateVersion} disabled={versioning || !hasDraftChanges} data-testid="improvement-create-version" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:bg-brand/90 disabled:opacity-40"><GitCompare className="h-3.5 w-3.5" />{versioning ? "Creating..." : "Create Version"}</button>
          <button type="button" onClick={onDiscard} disabled={!hasDraftChanges} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-foreground/55 hover:bg-white/[0.05] disabled:opacity-40" title="Discard draft changes" aria-label="Discard draft changes"><Undo2 className="h-3.5 w-3.5" /></button>
        </div>
      </div>

      <div className="grid min-w-0 gap-4 p-4 xl:grid-cols-[minmax(260px,0.72fr)_minmax(0,1.28fr)]">
        <div className="min-w-0 space-y-3">
          <label className="block"><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Recommendation</span><select value={recommendation.recommendationId} onChange={(event) => { const selected = recommendations.find((item) => item.recommendationId === event.target.value); if (selected) onSelectRecommendation(selected); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/78 outline-none focus:border-brand/50">{recommendations.map((item) => <option key={item.recommendationId} value={item.recommendationId}>{item.title}</option>)}</select></label>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <label><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Improvement</span><select value={kind} onChange={(event) => { setKind(event.target.value as ResumeImprovementKind); invalidateSuggestion(); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/78 outline-none">{RESUME_IMPROVEMENT_KINDS.map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}</select></label>
            <label><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Method</span><select value={technique} onChange={(event) => { setTechnique(event.target.value as ResumeImprovementTechnique); invalidateSuggestion(); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/78 outline-none">{RESUME_IMPROVEMENT_TECHNIQUES.map((item) => <option key={item} value={item}>{TECHNIQUE_LABELS[item]}</option>)}</select></label>
          </div>
          {kind === "summary" && <label className="block"><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Summary style</span><select value={summaryStyle} onChange={(event) => { setSummaryStyle(event.target.value as ResumeSummaryStyle); invalidateSuggestion(); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs capitalize text-foreground/78 outline-none">{RESUME_SUMMARY_STYLES.map((style) => <option key={style} value={style}>{styleLabel(style)}</option>)}</select></label>}
          <div className="rounded-lg border border-white/8 bg-black/10 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light/80">Target</p>
            <p className="mt-1 text-xs font-medium text-foreground/75">{location}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/75">Problem</p>
            <p className="mt-1 text-sm font-medium text-foreground/82">{recommendation.title}</p>
            <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-sky-200/75">Why it matters</p>
            <p className="mt-1 text-xs leading-relaxed text-foreground/50">{recommendation.expectedUserValue}</p>
          </div>
          {planItem?.evidence.length ? <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.035] p-3"><p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/75"><ShieldCheck className="h-3.5 w-3.5" />Candidate evidence</p><div className="mt-2 space-y-2">{planItem.evidence.map((claim) => <div key={claim.id}><p className="text-xs font-medium text-foreground/75">{claim.claim} <span className="ml-1 text-[9px] uppercase text-emerald-200/65">{claim.status} | {claim.confidence}%</span></p><p className="mt-0.5 text-[10px] leading-4 text-foreground/45">{claim.explanation}</p></div>)}</div></div> : <p className="rounded-lg border border-white/8 px-3 py-2 text-[10px] leading-4 text-foreground/40">No independent profile evidence is linked to this recommendation. The rewrite will use only the current Resume and details you confirm.</p>}
          {planItem?.question && <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2 text-xs leading-relaxed text-amber-100">{planItem.question}</p>}
          <fieldset className="rounded-lg border border-white/8 bg-black/10 p-3">
            <div className="flex items-center justify-between gap-3">
              <legend className="text-[10px] font-semibold uppercase tracking-wider text-foreground/55">Evidence interview</legend>
              <span className="text-[10px] tabular-nums text-foreground/35">{factEntries.length}/{RESUME_IMPROVEMENT_FACT_LABELS.length} confirmed</span>
            </div>
            <p className="mt-1 text-[10px] leading-4 text-foreground/42">Add only facts you could defend in an interview. Unknown details can stay blank.</p>
            <div className="mt-3 space-y-2">
              {RESUME_IMPROVEMENT_FACT_LABELS.map((label) => (
                <FactInput
                  key={label}
                  label={label}
                  value={confirmedFacts[label]}
                  placeholder={FACT_GUIDANCE[label]}
                  onChange={(value) => updateConfirmedFact(label, value)}
                />
              ))}
            </div>
            <p className={`mt-2 text-[10px] leading-4 ${planItem?.status === "needs_user_fact" && factEntries.length === 0 ? "text-amber-100" : "text-foreground/35"}`}>
              {planItem?.status === "needs_user_fact" && factEntries.length === 0
                ? "Confirm at least one relevant fact to unlock a grounded rewrite. No number is required."
                : "The agent may use these facts only for this recommendation; changing recommendations clears them."}
            </p>
          </fieldset>
          {planItem?.status === "needs_external_evidence" && <p className="rounded-lg border border-white/10 px-3 py-2 text-xs leading-relaxed text-foreground/55">This recommendation requires real project or profile evidence before rewriting. Add or connect that evidence, then refresh Profile Sync.</p>}
          {planItem?.status === "conflict" && <p className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] px-3 py-2 text-xs leading-relaxed text-rose-100">Resolve the conflicting title, organization, or timeline before generating a rewrite.</p>}
          <button type="button" data-testid="improvement-generate" onClick={() => void generateSuggestion()} disabled={status === "loading" || generationBlocked} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand/90 disabled:opacity-50">{status === "loading" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{status === "loading" ? "Generating suggestion..." : generationBlocked ? "Add or verify evidence first" : suggestion ? "Regenerate suggestion" : "Generate suggestion"}</button>
          {status === "loading" && <div className="h-1 overflow-hidden rounded-full bg-white/8"><span className="block h-full w-2/3 animate-pulse rounded-full bg-brand" /></div>}
          {error && <p className="rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-xs text-rose-200">{error}</p>}
        </div>

        <div className="min-w-0">
          {!activeSuggestion ? (
            <div className="flex min-h-72 items-center justify-center rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-foreground/35">Select an improvement and generate a suggestion.</div>
          ) : (
            <div className="space-y-3" data-testid="improvement-diff-viewer">
              {activeSuggestion.alternatives.length > 0 && <div className="flex max-w-full gap-2 overflow-x-auto pb-1">{activeSuggestion.alternatives.map((alternative) => <button type="button" key={`${alternative.style}-${alternative.content}`} onClick={() => setSelectedContent(alternative.content)} aria-pressed={selectedContent === alternative.content} className={`shrink-0 rounded-lg border px-3 py-2 text-xs capitalize ${selectedContent === alternative.content ? "border-brand bg-brand/15 text-brand-light" : "border-white/10 text-foreground/55"}`}>{styleLabel(alternative.style)}</button>)}</div>}
              <div className="grid min-w-0 gap-3 lg:grid-cols-2">
                <section className="min-w-0 rounded-lg border border-rose-400/15 bg-rose-400/[0.035] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/70">Current resume content</p><p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-foreground/65">{activeSuggestion.currentContent || "No section content detected."}</p></section>
                <section className="min-w-0 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.035] p-3"><label htmlFor="resume-suggestion-edit" className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/70">Suggested version</label><textarea id="resume-suggestion-edit" aria-describedby="resume-suggestion-edit-help" value={selectedContent} onChange={(event) => editSuggestion(event.target.value)} disabled={status === "accepted" || Boolean(pendingDecision)} maxLength={4_000} rows={7} className="mt-2 min-h-32 w-full resize-y rounded-md border border-emerald-300/15 bg-black/15 px-3 py-2 text-xs leading-relaxed text-foreground/78 outline-none focus:border-emerald-300/40 disabled:opacity-60" /><div id="resume-suggestion-edit-help" className="mt-1.5 flex items-start justify-between gap-3 text-[10px] leading-4 text-foreground/38"><span>{pendingDecision ? "The text is already in the draft. Retry only records your decision." : "Edit before applying. New numbers, dates, links, organizations, and skills must be supported."}</span><span className="shrink-0 tabular-nums">{selectedContent.length}/4000</span></div></section>
              </div>
              <section className="rounded-lg border border-white/8 bg-black/10 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Highlighted changes</p><p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed">{diff.map((chunk, index) => <span key={`${chunk.type}-${index}`} className={chunk.type === "add" ? "bg-emerald-400/15 text-emerald-100" : chunk.type === "remove" ? "bg-rose-400/12 text-rose-200 line-through" : "text-foreground/55"}>{chunk.text}</span>)}</p></section>
              {activeSuggestion.suggestedKeywords.length > 0 && <div><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Supported keyword suggestions</p><div className="mt-2 flex flex-wrap gap-1.5">{activeSuggestion.suggestedKeywords.map((keyword) => <span key={keyword} className="rounded border border-sky-400/20 px-2 py-1 text-xs text-sky-100">{keyword}</span>)}</div></div>}
              {activeSuggestion.evidence.length > 0 && <div><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Evidence used</p><div className="mt-2 flex flex-wrap gap-1.5">{activeSuggestion.evidence.map((claim) => <span key={claim.id} className="rounded border border-emerald-400/20 px-2 py-1 text-xs text-emerald-100">{claim.claim} | {claim.status}</span>)}</div></div>}
              {factEntries.length > 0 && <div><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Details you confirmed</p><div className="mt-2 flex flex-wrap gap-1.5">{factEntries.map((fact) => <span key={fact.label} className="rounded border border-brand/20 px-2 py-1 text-xs text-brand-light">{fact.label}: {fact.value}</span>)}</div></div>}
              {activeSuggestion.groundingIssues.length > 0 && <p className="rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-xs leading-relaxed text-rose-100">Not supported by the supplied evidence: {activeSuggestion.groundingIssues.join(", ")}. Confirm or remove these facts before applying.</p>}
              <div className="grid gap-2 sm:grid-cols-3">
                <Metric label="Expected improvement" value={activeSuggestion.expectedImprovement} />
                <Metric label="Estimated score increase" value={`+${activeSuggestion.estimatedScoreIncrease.min}-${activeSuggestion.estimatedScoreIncrease.max} pts`} />
                <Metric label="Confidence" value={`${Math.round(activeSuggestion.confidence.before * 100)}% -> ${Math.round(activeSuggestion.confidence.afterEstimate * 100)}%`} />
              </div>
              {activeSuggestion.needsClarification && <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs leading-relaxed text-amber-100">{activeSuggestion.clarificationQuestion}</p>}
              {rejecting && <fieldset className="rounded-lg border border-white/10 bg-black/10 p-3" data-testid="tailoring-rejection-reasons"><legend className="px-1 text-[10px] font-semibold uppercase tracking-wider text-foreground/55">Why does this suggestion not fit?</legend><div className="mt-2 flex flex-wrap gap-2">{TAILORING_REJECTION_REASONS.map((reason) => <button type="button" key={reason} onClick={() => setRejectReason(reason)} aria-pressed={rejectReason === reason} className={`rounded-md border px-2.5 py-1.5 text-xs ${rejectReason === reason ? "border-brand bg-brand/15 text-brand-light" : "border-white/10 text-foreground/55 hover:bg-white/[0.04]"}`}>{REJECTION_LABELS[reason]}</button>)}</div><div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setRejecting(false)} className="rounded-md px-3 py-2 text-xs text-foreground/55 hover:bg-white/[0.04]">Cancel</button><button type="button" onClick={() => void confirmRejection()} disabled={!rejectReason || status === "deciding"} className="rounded-md border border-white/10 px-3 py-2 text-xs font-medium text-foreground/75 disabled:opacity-40">Confirm rejection</button></div></fieldset>}
              <div className="flex flex-wrap justify-end gap-2 border-t border-white/8 pt-3">
                {onReviewDecision && <button type="button" onClick={() => void skipSuggestion()} disabled={status === "deciding" || status === "accepted" || Boolean(pendingDecision)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-foreground/45 hover:bg-white/[0.04] disabled:opacity-40">Skip for now</button>}
                <button type="button" data-testid="improvement-reject" onClick={rejectSuggestion} disabled={status === "deciding" || status === "accepted" || Boolean(pendingDecision)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-xs text-foreground/65 hover:bg-white/[0.05] disabled:opacity-40"><X className="h-3.5 w-3.5" />Reject</button>
                <button type="button" data-testid="improvement-accept" onClick={() => void acceptSuggestion()} disabled={activeSuggestion.needsClarification || status === "accepted" || status === "rejected" || status === "deciding" || !activeSuggestion.suggestedContent} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500/90 disabled:opacity-40"><Check className="h-3.5 w-3.5" />{status === "deciding" ? "Saving decision..." : status === "accepted" ? "Applied to Draft" : pendingDecision ? "Retry confirmation" : selectedContent.trim() !== suggestion?.suggestedContent.trim() ? "Apply my edit" : `Apply to ${location}`}</button>
              </div>
              {status === "rejected" && <p className="text-right text-xs text-foreground/40">{decisionOutcome === "ignored" ? "Skipped for now. The Resume Draft was not changed." : "Suggestion rejected. The Resume Draft was not changed."}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-lg border border-white/8 bg-black/10 px-3 py-2"><p className="text-[9px] font-semibold uppercase tracking-wider text-foreground/35">{label}</p><p className="mt-1 line-clamp-3 text-xs leading-relaxed text-foreground/70">{value}</p></div>;
}

function FactInput({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return <label className="block"><span className="mb-1 block text-[10px] font-medium text-foreground/55">{label}</span><input value={value} onChange={(event) => onChange(event.target.value)} maxLength={500} placeholder={placeholder} className="h-9 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/75 outline-none placeholder:text-foreground/25 focus:border-brand/50" /></label>;
}
