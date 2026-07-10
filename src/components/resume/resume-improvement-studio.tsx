"use client";

import { useMemo, useRef, useState } from "react";
import {
  Check,
  GitCompare,
  RefreshCw,
  Save,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import type { IntelligenceRecommendation } from "@/lib/resume-intelligence-types";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import {
  RESUME_IMPROVEMENT_KINDS,
  RESUME_IMPROVEMENT_TECHNIQUES,
  RESUME_SUMMARY_STYLES,
  buildResumeWordDiff,
  improvementKindForRecommendation,
  selectResumeImprovementTarget,
  type ResumeImprovementKind,
  type ResumeImprovementSuggestion,
  type ResumeImprovementTechnique,
  type ResumeSummaryStyle,
} from "@/lib/resume-improvement";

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

export function ResumeImprovementStudio({
  recommendations,
  selectedRecommendation,
  markdown,
  targetRole,
  jobDescription,
  saving,
  versioning,
  hasDraftChanges,
  onSelectRecommendation,
  onAccept,
  onSaveDraft,
  onCreateVersion,
  onDiscard,
}: {
  recommendations: IntelligenceRecommendation[];
  selectedRecommendation: IntelligenceRecommendation | null;
  markdown: string;
  targetRole: string;
  jobDescription: string;
  saving: boolean;
  versioning: boolean;
  hasDraftChanges: boolean;
  onSelectRecommendation: (recommendation: IntelligenceRecommendation) => void;
  onAccept: (suggestion: ResumeImprovementSuggestion) => { changed: boolean; message: string };
  onSaveDraft: () => void;
  onCreateVersion: () => void;
  onDiscard: () => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const recommendation = selectedRecommendation ?? recommendations[0] ?? null;
  const [kind, setKind] = useState<ResumeImprovementKind>(recommendation ? improvementKindForRecommendation(recommendation) : "bullet");
  const [technique, setTechnique] = useState<ResumeImprovementTechnique>("direct");
  const [summaryStyle, setSummaryStyle] = useState<ResumeSummaryStyle>("professional");
  const [missingDetails, setMissingDetails] = useState("");
  const [suggestion, setSuggestion] = useState<ResumeImprovementSuggestion | null>(null);
  const [selectedContent, setSelectedContent] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "accepted" | "rejected" | "error">("idle");
  const [error, setError] = useState("");
  const cache = useRef(new Map<string, ResumeImprovementSuggestion>());

  const target = useMemo(
    () => recommendation ? selectResumeImprovementTarget(markdown, recommendation, kind) : null,
    [kind, markdown, recommendation],
  );
  const activeSuggestion = useMemo(
    () => suggestion && selectedContent ? { ...suggestion, suggestedContent: selectedContent } : suggestion,
    [selectedContent, suggestion],
  );
  const diff = useMemo(
    () => activeSuggestion ? buildResumeWordDiff(activeSuggestion.currentContent, activeSuggestion.suggestedContent) : [],
    [activeSuggestion],
  );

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
      missingDetails: missingDetails || null,
    };
    const key = JSON.stringify(request);
    const cached = cache.current.get(key);
    if (cached) {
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

  function acceptSuggestion() {
    if (!activeSuggestion) return;
    const result = onAccept(activeSuggestion);
    setError(result.changed ? "" : result.message);
    setStatus(result.changed ? "accepted" : "error");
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
            <label><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Improvement</span><select value={kind} onChange={(event) => { setKind(event.target.value as ResumeImprovementKind); setSuggestion(null); setStatus("idle"); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/78 outline-none">{RESUME_IMPROVEMENT_KINDS.map((item) => <option key={item} value={item}>{KIND_LABELS[item]}</option>)}</select></label>
            <label><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Method</span><select value={technique} onChange={(event) => { setTechnique(event.target.value as ResumeImprovementTechnique); setSuggestion(null); setStatus("idle"); }} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs text-foreground/78 outline-none">{RESUME_IMPROVEMENT_TECHNIQUES.map((item) => <option key={item} value={item}>{TECHNIQUE_LABELS[item]}</option>)}</select></label>
          </div>
          {kind === "summary" && <label className="block"><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Summary style</span><select value={summaryStyle} onChange={(event) => setSummaryStyle(event.target.value as ResumeSummaryStyle)} className="mt-1.5 h-10 w-full rounded-lg border border-white/10 bg-[#0b1219] px-3 text-xs capitalize text-foreground/78 outline-none">{RESUME_SUMMARY_STYLES.map((style) => <option key={style} value={style}>{styleLabel(style)}</option>)}</select></label>}
          <div className="rounded-lg border border-white/8 bg-black/10 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-200/75">Problem</p>
            <p className="mt-1 text-sm font-medium text-foreground/82">{recommendation.title}</p>
            <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-sky-200/75">Why it matters</p>
            <p className="mt-1 text-xs leading-relaxed text-foreground/50">{recommendation.expectedUserValue}</p>
          </div>
          <label className="block"><span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Confirmed details</span><textarea value={missingDetails} onChange={(event) => setMissingDetails(event.target.value)} rows={3} maxLength={2000} placeholder="Add truthful scale, result, users, time saved, or other missing evidence" className="mt-1.5 w-full resize-y rounded-lg border border-white/10 bg-[#0b1219] px-3 py-2 text-xs leading-relaxed text-foreground/75 outline-none placeholder:text-foreground/25 focus:border-brand/50" /></label>
          <button type="button" data-testid="improvement-generate" onClick={() => void generateSuggestion()} disabled={status === "loading"} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand/90 disabled:opacity-50">{status === "loading" ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{status === "loading" ? "Generating suggestion..." : suggestion ? "Regenerate suggestion" : "Generate suggestion"}</button>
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
                <section className="min-w-0 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.035] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/70">Suggested version</p><p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-foreground/78">{activeSuggestion.suggestedContent || "More factual detail is required."}</p></section>
              </div>
              <section className="rounded-lg border border-white/8 bg-black/10 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Highlighted changes</p><p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed">{diff.map((chunk, index) => <span key={`${chunk.type}-${index}`} className={chunk.type === "add" ? "bg-emerald-400/15 text-emerald-100" : chunk.type === "remove" ? "bg-rose-400/12 text-rose-200 line-through" : "text-foreground/55"}>{chunk.text}</span>)}</p></section>
              {activeSuggestion.suggestedKeywords.length > 0 && <div><p className="text-[10px] font-semibold uppercase tracking-wider text-foreground/42">Supported keyword suggestions</p><div className="mt-2 flex flex-wrap gap-1.5">{activeSuggestion.suggestedKeywords.map((keyword) => <span key={keyword} className="rounded border border-sky-400/20 px-2 py-1 text-xs text-sky-100">{keyword}</span>)}</div></div>}
              <div className="grid gap-2 sm:grid-cols-3">
                <Metric label="Expected improvement" value={activeSuggestion.expectedImprovement} />
                <Metric label="Estimated score increase" value={`+${activeSuggestion.estimatedScoreIncrease.min}-${activeSuggestion.estimatedScoreIncrease.max} pts`} />
                <Metric label="Confidence" value={`${Math.round(activeSuggestion.confidence.before * 100)}% -> ${Math.round(activeSuggestion.confidence.afterEstimate * 100)}%`} />
              </div>
              {activeSuggestion.needsClarification && <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs leading-relaxed text-amber-100">{activeSuggestion.clarificationQuestion}</p>}
              <div className="flex flex-wrap justify-end gap-2 border-t border-white/8 pt-3">
                <button type="button" data-testid="improvement-reject" onClick={() => setStatus("rejected")} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-4 py-2 text-xs text-foreground/65 hover:bg-white/[0.05]"><X className="h-3.5 w-3.5" />Reject</button>
                <button type="button" data-testid="improvement-accept" onClick={acceptSuggestion} disabled={activeSuggestion.needsClarification || status === "accepted" || !activeSuggestion.suggestedContent} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500/90 disabled:opacity-40"><Check className="h-3.5 w-3.5" />{status === "accepted" ? "Accepted into Draft" : "Accept suggestion"}</button>
              </div>
              {status === "rejected" && <p className="text-right text-xs text-foreground/40">Suggestion rejected. The Resume Draft was not changed.</p>}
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
