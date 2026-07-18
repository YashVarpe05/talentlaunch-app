"use client";

import { useRef, useState } from "react";
import { Archive, ArrowRight, Check, CircleHelp, ClipboardPaste, FileText, History, ShieldCheck, ThumbsDown, ThumbsUp, TrendingUp, X } from "lucide-react";
import type { LinkedInResult, LinkedInChecklistItem } from "@/lib/ai";
import type { LinkedInIntelligence, LinkedInImportSource } from "@/lib/linkedin-intelligence";
import { ScoreGauge } from "@/components/score-gauge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Input, Label } from "@/components/ui/form";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { LinkedInContentStudio } from "./linkedin-content-studio";

type Status = "idle" | "loading" | "done" | "error";

type LinkedInAnalysisResult = LinkedInResult & {
  analysisId?: string;
  analyzedAt?: string;
  recommendationProgress?: Record<string, { status: RecommendationStatus; updatedAt: string }>;
  source: LinkedInImportSource;
  intelligence: LinkedInIntelligence;
  sourceDetails?: {
    positions: number;
    skills: number;
    education: number;
    projects: number;
    certifications: number;
  } | null;
};

type RecommendationStatus = "pending" | "applied" | "needs_clarification" | "dismissed";

export function LinkedInFlow({
  initialProfileUrl = "",
  initialResult = null,
  initialHistory = [],
}: {
  initialProfileUrl?: string;
  initialResult?: LinkedInAnalysisResult | null;
  initialHistory?: LinkedInAnalysisResult[];
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [file, setFile] = useState<File | null>(null);
  const [sourceMode, setSourceMode] = useState<"file" | "manual">("file");
  const [manualProfileText, setManualProfileText] = useState("");
  const [profileUrl, setProfileUrl] = useState(initialProfileUrl);
  const [status, setStatus] = useState<Status>(initialResult ? "done" : "idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<LinkedInAnalysisResult | null>(initialResult);
  const [history, setHistory] = useState<LinkedInAnalysisResult[]>(initialHistory);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const canSubmit = (sourceMode === "file" ? Boolean(file) : manualProfileText.trim().length >= 50) && status !== "loading";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setStatus("loading");
    setError("");
    const fd = new FormData();
    if (sourceMode === "file" && file) fd.append("profile", file);
    if (sourceMode === "manual") fd.append("manualProfileText", manualProfileText.trim());
    if (profileUrl.trim()) fd.append("profileUrl", profileUrl.trim());
    try {
      const res = await authenticatedFetch("/api/linkedin/analyze", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      setResult(data);
      setHistory((current) => [data, ...current.filter((item) => item.analysisId !== data.analysisId)].slice(0, 6));
      setStatus("done");
    } catch {
      setError("Network error — please try again.");
      setStatus("error");
    }
  }

  function reset() {
    setStatus("idle");
    setResult(null);
    setError("");
    setFile(null);
    setManualProfileText("");
  }

  async function clearSavedAnalysis() {
    const response = await authenticatedFetch("/api/linkedin/analyze", { method: "DELETE" });
    if (!response.ok) throw new Error("Could not clear the saved LinkedIn analysis.");
    setHistory([]);
    reset();
  }

  async function updateRecommendation(recommendationId: string, recommendationStatus: RecommendationStatus) {
    if (!result?.analysisId) throw new Error("Save this analysis before updating recommendation progress.");
    const response = await authenticatedFetch("/api/linkedin/analyze", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysisId: result.analysisId, recommendationId, status: recommendationStatus }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "Could not update recommendation progress.");
    const applyProgress = (item: LinkedInAnalysisResult) => item.analysisId === result.analysisId
      ? { ...item, recommendationProgress: data.progress }
      : item;
    setResult((current) => current ? applyProgress(current) : current);
    setHistory((current) => current.map(applyProgress));
  }

  if (status === "done" && result) {
    return (
      <Results
        result={result}
        history={history}
        onSelectHistory={(analysis) => setResult(analysis)}
        onUpdateRecommendation={updateRecommendation}
        onReset={reset}
        onClear={clearSavedAnalysis}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs text-foreground/55 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Archive className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" />
          <p>
            For the strongest scan, upload your LinkedIn data-export ZIP with Profile, Positions, Skills, Education,
            Projects, and Certifications. A saved profile PDF also works.
          </p>
        </div>
        <a
          href="https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data"
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-brand-light hover:text-white"
        >
          Export instructions
        </a>
      </div>

      <div>
        <Label>Profile source</Label>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="LinkedIn profile source">
          <Button type="button" variant={sourceMode === "file" ? "primary" : "secondary"} onClick={() => setSourceMode("file")}>
            <Archive className="h-4 w-4" />
            Export or PDF
          </Button>
          <Button type="button" variant={sourceMode === "manual" ? "primary" : "secondary"} onClick={() => setSourceMode("manual")}>
            <ClipboardPaste className="h-4 w-4" />
            Manual paste
          </Button>
        </div>
      </div>

      <div>
        <Label htmlFor="linkedin-profile-url">
          LinkedIn profile URL <span className="text-foreground/35">(optional)</span>
        </Label>
        <Input
          id="linkedin-profile-url"
          value={profileUrl}
          onChange={(event) => setProfileUrl(event.target.value)}
          placeholder="linkedin.com/in/your-name"
        />
        {initialProfileUrl && profileUrl === initialProfileUrl && (
          <span className="mt-1.5 block text-xs text-emerald-200/70">Detected from your Base Resume.</span>
        )}
      </div>

      {sourceMode === "file" ? <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">LinkedIn profile source</label>
        <div
          data-testid="linkedin-upload-dropzone"
          role="button"
          tabIndex={0}
          aria-label="Choose LinkedIn data export or profile PDF"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
            dragging ? "border-brand bg-brand/5" : "border-ui-strong hover:border-brand/45"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            data-testid="linkedin-upload-input"
            accept=".zip,.pdf,application/zip,application/pdf"
            className="hidden"
            onInput={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <p className="text-sm">
              <span className="font-medium text-brand-light">{file.name}</span>
              <span className="text-foreground/40"> · click to replace</span>
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-foreground/70">
                <Archive className="h-4 w-4 text-brand-light" />
                Data-export ZIP
                <span className="text-foreground/30">or</span>
                <FileText className="h-4 w-4" />
                profile PDF
              </div>
              <p className="mt-1 text-xs text-foreground/40">ZIP up to 20 MB · PDF up to 5 MB</p>
            </>
          )}
        </div>
      </div> : (
        <div>
          <Label htmlFor="linkedin-manual-profile">Your LinkedIn profile details</Label>
          <textarea
            id="linkedin-manual-profile"
            value={manualProfileText}
            onChange={(event) => setManualProfileText(event.target.value)}
            maxLength={20_000}
            rows={14}
            placeholder={"Full Name\nHeadline\nLocation\n\nSummary\n...\n\nExperience\n...\n\nSkills\n...\n\nProjects\n..."}
            className="w-full resize-y rounded-lg border border-ui bg-control px-3 py-2 text-sm text-foreground outline-none placeholder:text-subtle focus:border-brand/70 focus:ring-2 focus:ring-brand/20"
          />
          <p className="mt-1.5 text-xs text-foreground/40">
            Paste only your own profile information. Include section headings so the analysis can separate evidence accurately.
          </p>
        </div>
      )}

      {error && status === "error" && <Alert tone="danger">{error}</Alert>}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={!canSubmit}
      >
        {status === "loading" ? "Analyzing…" : "Analyze my profile"}
      </Button>
    </form>
  );
}

function Results({
  result,
  history,
  onSelectHistory,
  onUpdateRecommendation,
  onReset,
  onClear,
}: {
  result: LinkedInAnalysisResult;
  history: LinkedInAnalysisResult[];
  onSelectHistory: (analysis: LinkedInAnalysisResult) => void;
  onUpdateRecommendation: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
  onReset: () => void;
  onClear: () => Promise<void>;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearError, setClearError] = useState("");
  const summary = result.intelligence.reportSummary;
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={result.score} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">LinkedIn profile score</p>
          <h2 className="mt-1 text-2xl font-semibold">{summary?.label ?? result.verdict}</h2>
          {summary && <p className="mt-1 max-w-xl text-sm text-foreground/55">{summary.explanation}</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs sm:justify-start">
            <span className="rounded-full border border-brand/20 bg-brand/10 px-2.5 py-1 text-brand-light">
              {result.source === "data_export" ? "LinkedIn data export" : sourceLabel(result.source)}
            </span>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-foreground/55">
              {Math.round(result.intelligence.confidence * 100)}% confidence
            </span>
          </div>
          {result.sourceDetails && (
            <p className="mt-2 text-xs text-foreground/45">
              {result.sourceDetails.positions} positions · {result.sourceDetails.skills} skills · {result.sourceDetails.projects} projects
            </p>
          )}
          {result.breakdown ? (
            <div className="mt-4 space-y-1.5">
              {result.breakdown.map((b) => (
                <div key={b.section}>
                  <div className="flex items-center justify-between text-xs text-foreground/55">
                    <span>{b.section}</span>
                    <span className="tabular-nums">
                      {b.score} / {b.max}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/8">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${(b.score / b.max) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-foreground/55">
              Copy the suggestions below into LinkedIn — highest-impact changes first.
            </p>
          )}
        </div>
      </div>

      {result.generation?.warning && <Alert tone="warning">{result.generation.warning}</Alert>}

      {summary && <ReportSummary summary={summary} confidence={result.intelligence.confidence} />}
      {summary && <PathToTarget summary={summary} currentScore={result.score} />}

      <Recommendations
        recommendations={result.intelligence.recommendations}
        progress={result.recommendationProgress ?? {}}
        canUpdate={Boolean(result.analysisId)}
        onUpdate={onUpdateRecommendation}
      />

      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Paste-ready profile improvements</h3>
          <p className="mt-1 text-xs text-foreground/45">Compare the imported wording with grounded copy that preserves your verified career facts.</p>
        </div>
        <RewriteComparison label="Headline" before={result.intelligence.profile.headline ?? "No headline detected"} after={result.suggested_headline} limit={220} analysisId={result.analysisId} suggestionId={result.analysisId ? `${result.analysisId}:headline` : undefined} />
        <RewriteComparison label="About" before={result.intelligence.profile.about ?? "No About section detected"} after={result.suggested_about} analysisId={result.analysisId} suggestionId={result.analysisId ? `${result.analysisId}:about` : undefined} multiline />
        {result.experience_rewrites?.map((item, index) => (
          <RewriteComparison key={`${item.source}-${index}`} label={`Experience rewrite ${index + 1}`} before={item.source} after={item.rewrite} note={item.reason} analysisId={result.analysisId} suggestionId={result.analysisId ? `${result.analysisId}:experience:${index}` : undefined} multiline />
        ))}
      </div>

      <IntelligenceScores intelligence={result.intelligence} />
      <ProfileSignals intelligence={result.intelligence} />

      {result.intelligence.comparison.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold">Resume and LinkedIn differences</h3>
          <p className="mt-1 text-xs text-foreground/45">Review every difference before changing either source.</p>
          <div className="mt-4 space-y-3">
            {result.intelligence.comparison.slice(0, 10).map((item) => (
              <div key={item.id} className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{comparisonLabel(item.kind)}</span>
                  <span className={`rounded border px-2 py-0.5 text-[10px] uppercase ${item.severity === "high" ? "border-rose-400/30 text-rose-200" : item.severity === "medium" ? "border-amber-400/30 text-amber-200" : "border-white/15 text-foreground/55"}`}>
                    {item.severity}
                  </span>
                </div>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                  <p className="rounded border border-white/8 p-2 text-foreground/65"><span className="block text-[10px] uppercase text-foreground/35">Base Resume</span>{item.resumeValue}</p>
                  <p className="rounded border border-white/8 p-2 text-foreground/65"><span className="block text-[10px] uppercase text-foreground/35">LinkedIn</span>{item.linkedinValue ?? "Not detected"}</p>
                </div>
                <p className="mt-2 text-xs text-foreground/55">{item.explanation}</p>
                <p className="mt-1 text-xs text-brand-light">{item.suggestedAction}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <SkillVerification intelligence={result.intelligence} />

      {result.checks && result.checks.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold">Profile structure</h3>
          <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {result.checks.map((c) => (
              <li key={c.id} className="text-sm">
                {c.passed ? (
                  <span className="flex items-start gap-2 text-foreground/65">
                    <span className="mt-0.5 text-emerald-300">✓</span>
                    {c.label}
                  </span>
                ) : (
                  <span className="flex items-start gap-2 text-amber-300/90">
                    <span className="mt-0.5">⚠</span>
                    <span>
                      {c.label}
                      {typeof c.earned === "number" && typeof c.max === "number" && (
                        <span className="ml-1 text-[11px] text-foreground/35">{c.earned}/{c.max} pts</span>
                      )}
                      {c.evidence && <span className="block text-xs text-foreground/40">Evidence: {c.evidence}</span>}
                      {c.detail && <span className="block text-xs text-foreground/50">{c.detail}</span>}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">Optimization checklist</h3>
        {result.checklist.map((item, i) => (
          <ChecklistRow key={i} item={item} />
        ))}
      </div>

      <LinkedInContentStudio
        ideas={result.post_ideas ?? []}
        evidence={[
          ...result.intelligence.skills.verified,
          ...result.intelligence.skills.githubSupported,
          ...result.intelligence.profile.sections.projects.evidence.slice(0, 3),
        ]}
      />

      <AnalysisHistory history={history} current={result} onSelect={onSelectHistory} />

      <button
        onClick={onReset}
        className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
      >
        Update profile analysis
      </button>
      <button
        type="button"
        onClick={async () => {
          if (!confirmClear) {
            setConfirmClear(true);
            return;
          }
          try {
            await onClear();
          } catch (error) {
            setClearError(error instanceof Error ? error.message : "Could not clear the saved analysis.");
          }
        }}
        className="ml-2 rounded-full border border-rose-400/25 px-5 py-2.5 text-sm text-rose-200 hover:bg-rose-400/10"
      >
        {confirmClear ? "Confirm clear" : "Clear saved analysis"}
      </button>
      {clearError && <Alert tone="danger">{clearError}</Alert>}
      <p className="text-xs text-foreground/40">
        Sync policy: review required. Talent Launch never overwrites your Base Resume or LinkedIn profile automatically. This analysis does not predict or guarantee LinkedIn search placement.
      </p>
    </div>
  );
}

function ReportSummary({ summary, confidence }: { summary: NonNullable<LinkedInIntelligence["reportSummary"]>; confidence: number }) {
  return (
    <section aria-label="LinkedIn score summary" className="border-y border-white/10 py-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-foreground/45"><TrendingUp className="h-4 w-4 text-emerald-300" />Attainable after top fixes</div>
          <p className="mt-1 text-xl font-semibold tabular-nums">{summary.projectedScore}<span className="text-sm font-normal text-foreground/35">/100</span></p>
          <p className="text-xs text-emerald-200/70">Up to +{summary.projectedGain} available points</p>
        </div>
        <div>
          <div className="flex items-center gap-2 text-xs text-foreground/45"><ShieldCheck className="h-4 w-4 text-brand-light" />Scoring signals passed</div>
          <p className="mt-1 text-xl font-semibold tabular-nums">{summary.passedSignals}<span className="text-sm font-normal text-foreground/35">/{summary.totalSignals}</span></p>
          <p className="text-xs text-foreground/45">Quality checks passed</p>
        </div>
        <div>
          <p className="text-xs text-foreground/45">Evidence confidence</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{Math.round(confidence * 100)}%</p>
          <p className="text-xs text-foreground/45">Import and cross-platform coverage</p>
        </div>
      </div>
      {summary.strengths.length > 0 && <p className="mt-4 text-xs text-foreground/55">Strongest sections: <span className="text-foreground/80">{summary.strengths.join(", ")}</span></p>}
      <p className="mt-2 text-xs text-foreground/40">{summary.methodology} {summary.disclaimer}</p>
    </section>
  );
}

function PathToTarget({ summary, currentScore }: { summary: NonNullable<LinkedInIntelligence["reportSummary"]>; currentScore: number }) {
  const targetScore = summary.targetScore ?? 90;
  const pointsNeeded = summary.pointsNeeded ?? Math.max(0, targetScore - currentScore);
  const targetReached = summary.targetReached ?? currentScore >= targetScore;
  const targetPlan = summary.targetPlan ?? [];
  const progress = Math.min(100, Math.round(currentScore / targetScore * 100));

  return (
    <section aria-labelledby="linkedin-target-heading" className="border-b border-white/10 pb-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h3 id="linkedin-target-heading" className="flex items-center gap-2 text-sm font-semibold">
            <TrendingUp className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            Path to 90+
          </h3>
          <p className="mt-1 max-w-2xl text-xs text-foreground/50">
            The verified score changes only after a fresh LinkedIn PDF or data-export ZIP proves the improvement.
          </p>
        </div>
        <p className="text-sm tabular-nums text-foreground/70">
          <span className="font-semibold text-foreground">{currentScore}</span> / {targetScore}
          <span className="ml-2 text-xs text-foreground/45">{targetReached ? "Target verified" : `${pointsNeeded} points remaining`}</span>
        </p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/8" role="progressbar" aria-label="Progress toward a 90 point LinkedIn score" aria-valuemin={0} aria-valuemax={targetScore} aria-valuenow={Math.min(currentScore, targetScore)}>
        <div className="report-progress h-full w-full rounded-full bg-emerald-400" style={{ transform: `scaleX(${progress / 100})` }} />
      </div>

      {targetReached ? (
        <div className="mt-4 flex items-start gap-2 text-sm text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>90+ is verified. Keep the profile current and reanalyze after meaningful career changes.</p>
        </div>
      ) : targetPlan.length ? (
        <ol className="mt-4 divide-y divide-white/8 border-y border-white/8">
          {targetPlan.map((step, index) => (
            <li key={step.checkId} className="grid gap-3 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-xs tabular-nums text-foreground/65">{index + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{step.title}</p>
                <p className="mt-1 text-xs text-foreground/60">{step.action}</p>
                <p className="mt-2 text-[11px] text-foreground/40">Evidence: {step.evidence}</p>
                <p className="mt-1 text-[11px] text-brand-light">Verify: {step.verification}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs font-medium tabular-nums text-emerald-200">Up to +{step.points}</p>
                <p className="mt-1 text-[11px] tabular-nums text-foreground/40">Projects to {step.projectedScore}/100</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-foreground/55">Run a fresh analysis to generate the shortest verified path to 90+.</p>
      )}
    </section>
  );
}

function Recommendations({
  recommendations,
  progress,
  canUpdate,
  onUpdate,
}: {
  recommendations: LinkedInIntelligence["recommendations"];
  progress: NonNullable<LinkedInAnalysisResult["recommendationProgress"]>;
  canUpdate: boolean;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
}) {
  const [updating, setUpdating] = useState<string | null>(null);
  const [progressError, setProgressError] = useState("");
  if (!recommendations.length) return null;
  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold">Priority improvement roadmap</h3>
        <p className="mt-1 text-xs text-foreground/45">Start at the top. Estimated impact reflects related scoring gaps and updates when you run the analysis again.</p>
      </div>
      {recommendations.map((item, index) => {
        const status = progress[item.id]?.status ?? "pending";
        return <article key={item.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-xs tabular-nums text-foreground/70">{index + 1}</span>
            <span className="text-sm font-medium">{item.title}</span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${priorityStyle[item.priority]}`}>{item.priority}</span>
            {status !== "pending" && <span className="rounded-full border border-brand/20 bg-brand/10 px-2 py-0.5 text-[10px] uppercase text-brand-light">{status.replaceAll("_", " ")}</span>}
            <span className="ml-auto text-xs text-emerald-200/70">Up to +{item.scoreImpact} pts</span>
          </div>
          <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
            <div><dt className="text-foreground/35">What</dt><dd className="mt-1 text-foreground/70">{item.what}</dd></div>
            <div><dt className="text-foreground/35">Why</dt><dd className="mt-1 text-foreground/70">{item.why}</dd></div>
            <div><dt className="text-foreground/35">How</dt><dd className="mt-1 text-foreground/70">{item.how}</dd></div>
            <div><dt className="text-foreground/35">Evidence</dt><dd className="mt-1 text-foreground/70">{item.evidence}</dd></div>
          </dl>
          {item.requiresClarification && <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-2 text-xs text-amber-200">Confirm the missing fact before applying this suggestion.</p>}
          {canUpdate && <div className="mt-3 flex flex-wrap gap-2 border-t border-white/8 pt-3">
            {([
              ["applied", Check, "Mark applied"],
              ["needs_clarification", CircleHelp, "Needs clarification"],
              ["dismissed", X, "Dismiss"],
            ] as const).map(([nextStatus, Icon, label]) => (
              <button
                key={nextStatus}
                type="button"
                disabled={updating === item.id}
                aria-pressed={status === nextStatus}
                onClick={async () => {
                  setUpdating(item.id);
                  setProgressError("");
                  try {
                    await onUpdate(item.id, status === nextStatus ? "pending" : nextStatus);
                  } catch (error) {
                    setProgressError(error instanceof Error ? error.message : "Could not update progress.");
                  } finally {
                    setUpdating(null);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50 ${status === nextStatus ? "border-brand/40 bg-brand/15 text-white" : "border-white/10 text-foreground/55 hover:bg-white/5 hover:text-foreground"}`}
              >
                <Icon className="h-3.5 w-3.5" />{label}
              </button>
            ))}
          </div>}
        </article>
      })}
      {progressError && <Alert tone="danger">{progressError}</Alert>}
    </section>
  );
}

function IntelligenceScores({ intelligence }: { intelligence: LinkedInIntelligence }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {intelligence.scores.map((score) => (
        <article key={score.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-4" title={score.why}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-medium text-foreground/60">{score.label}</h3>
            <span className="text-lg font-semibold tabular-nums">{score.score}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8">
            <div className="h-full rounded-full bg-brand" style={{ width: `${score.score}%` }} />
          </div>
          <p className="mt-3 text-xs text-foreground/65">{score.what}</p>
          <p className="mt-2 text-[11px] text-foreground/40">Evidence: {score.evidence}</p>
          <p className="mt-1 text-[11px] text-emerald-200/60">{score.expectedImprovement}</p>
        </article>
      ))}
    </div>
  );
}

function SkillVerification({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const groups = [
    ["Verified across Resume, LinkedIn, and GitHub", intelligence.skills.verified, "text-emerald-200"],
    ["Partially verified", intelligence.skills.partiallyVerified, "text-sky-200"],
    ["Resume only", intelligence.skills.resumeOnly, "text-amber-200"],
    ["LinkedIn only", intelligence.skills.linkedinOnly, "text-foreground/65"],
  ] as const;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h3 className="text-sm font-semibold">Skill verification</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {groups.map(([label, values, tone]) => (
          <div key={label}>
            <p className="text-xs text-foreground/40">{label}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {values.length ? values.slice(0, 12).map((value) => <span key={value} className={`rounded border border-white/10 px-2 py-1 text-xs ${tone}`}>{value}</span>) : <span className="text-xs text-foreground/30">None detected</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProfileSignals({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const profile = intelligence.profile;
  const values = [
    ["Profile picture", profile.signals.profilePicture],
    ["Banner", profile.signals.banner],
  ];
  const relevantMissing = intelligence.missingSections.filter((section) =>
    ["experience", "education", "skills", "projects", "featured", "certifications", "recommendations"].includes(section),
  );
  const coreGapCount = [
    !profile.sections.experience.present,
    !profile.sections.education.present,
    profile.sections.skills.count < 3,
    !profile.sections.projects.present && !profile.sections.featured.present,
  ].filter(Boolean).length;
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-sm font-semibold">Profile completeness signals</h3><p className="mt-1 text-xs text-foreground/40">Visual settings are reported as unknown and are not scored when the user-provided export cannot verify them.</p></div>
        <span className="text-xs text-foreground/45">{coreGapCount} core gap(s)</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {values.map(([label, value]) => <span key={label} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-foreground/60">{label}: <span className="text-foreground/85">{value}</span></span>)}
        {relevantMissing.map((section) => <span key={section} className="rounded-lg border border-amber-400/20 px-2.5 py-1.5 text-xs text-amber-200/80">Not detected: {section.replaceAll("_", " ")}</span>)}
      </div>
      {(intelligence.targetKeywords.present.length > 0 || intelligence.targetKeywords.missing.length > 0) && (
        <div className="mt-4 border-t border-white/8 pt-3">
          <p className="text-xs text-foreground/40">Evidence-backed skill coverage</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {intelligence.targetKeywords.present.slice(0, 10).map((keyword) => <span key={`present-${keyword}`} className="rounded border border-emerald-400/20 px-2 py-1 text-xs text-emerald-200">{keyword}</span>)}
            {intelligence.targetKeywords.missing.slice(0, 10).map((keyword) => <span key={`missing-${keyword}`} className="rounded border border-amber-400/20 px-2 py-1 text-xs text-amber-200">Missing {keyword}</span>)}
          </div>
        </div>
      )}
    </div>
  );
}

function AnalysisHistory({
  history,
  current,
  onSelect,
}: {
  history: LinkedInAnalysisResult[];
  current: LinkedInAnalysisResult;
  onSelect: (analysis: LinkedInAnalysisResult) => void;
}) {
  if (!history.length) return null;
  const currentIndex = Math.max(0, history.findIndex((item) => item.analysisId === current.analysisId));
  const previous = history[currentIndex + 1] ?? null;
  const previousSections = new Map((previous?.intelligence.sectionScores ?? []).map((section) => [section.section, section.score]));

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-brand-light" />Analysis history</h3>
          <p className="mt-1 text-xs text-foreground/40">Re-analyze after editing LinkedIn to verify which section scores changed.</p>
        </div>
        {previous && <span className={`text-sm font-medium tabular-nums ${current.score >= previous.score ? "text-emerald-300" : "text-rose-300"}`}>{formatDelta(current.score - previous.score)} points since previous</span>}
      </div>

      {previous && current.intelligence.sectionScores?.length ? (
        <div className="mt-4 grid gap-x-5 gap-y-2 border-y border-white/8 py-3 sm:grid-cols-2 lg:grid-cols-3">
          {current.intelligence.sectionScores.map((section) => {
            const oldScore = previousSections.get(section.section);
            const delta = oldScore == null ? null : section.score - oldScore;
            return <div key={section.section} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-foreground/55">{section.section}</span>
              <span className="tabular-nums text-foreground/80">{section.score}/{section.max}{delta != null && delta !== 0 ? <span className={delta > 0 ? "ml-1 text-emerald-300" : "ml-1 text-rose-300"}>{formatDelta(delta)}</span> : null}</span>
            </div>;
          })}
        </div>
      ) : null}

      <div className="mt-3 divide-y divide-white/8">
        {history.map((analysis, index) => {
          const older = history[index + 1];
          const delta = older ? analysis.score - older.score : null;
          const applied = Object.values(analysis.recommendationProgress ?? {}).filter((entry) => entry.status === "applied").length;
          const selected = analysis.analysisId === current.analysisId;
          return <div key={analysis.analysisId ?? `${analysis.intelligence.generatedAt}-${index}`} className="flex flex-wrap items-center gap-3 py-3 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-foreground/80">{formatAnalysisDate(analysis.analyzedAt ?? analysis.intelligence.generatedAt)}</p>
              <p className="mt-0.5 text-foreground/40">{sourceLabel(analysis.source)}{applied ? ` · ${applied} applied` : ""}</p>
            </div>
            <span className="text-base font-semibold tabular-nums">{analysis.score}</span>
            {delta != null && delta !== 0 && <span className={`min-w-10 tabular-nums ${delta > 0 ? "text-emerald-300" : "text-rose-300"}`}>{formatDelta(delta)}</span>}
            <button type="button" disabled={selected} onClick={() => onSelect(analysis)} className="rounded-md border border-white/10 px-2.5 py-1.5 text-foreground/60 hover:bg-white/5 disabled:cursor-default disabled:border-brand/20 disabled:bg-brand/10 disabled:text-brand-light">{selected ? "Viewing" : "Open"}</button>
          </div>;
        })}
      </div>
    </section>
  );
}

function formatAnalysisDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Saved analysis" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatDelta(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function sourceLabel(source: LinkedInImportSource): string {
  return source === "data_export" ? "Data export" : source === "pdf" ? "Profile PDF" : source === "manual" ? "Manual profile" : "Official API";
}

function comparisonLabel(kind: LinkedInIntelligence["comparison"][number]["kind"]): string {
  return kind.split("_").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

const priorityStyle: Record<LinkedInChecklistItem["priority"], string> = {
  high: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  medium: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  low: "border-white/15 bg-white/5 text-foreground/60",
};

function ChecklistRow({ item }: { item: LinkedInChecklistItem }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{item.section}</span>
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${priorityStyle[item.priority]}`}
        >
          {item.priority}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-foreground/60">{item.issue}</p>
      <div className="mt-2 flex items-start justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.02] p-3">
        <p className="text-sm text-foreground/80">{item.suggestion}</p>
        <CopyButton value={item.suggestion} />
      </div>
    </div>
  );
}

function RewriteComparison({
  label,
  before,
  after,
  note,
  limit,
  analysisId,
  suggestionId,
  multiline,
}: {
  label: string;
  before: string;
  after: string;
  note?: string;
  limit?: number;
  analysisId?: string;
  suggestionId?: string;
  multiline?: boolean;
}) {
  return (
    <article className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{label}</h3>
        <div className="flex items-center gap-3">
          {limit && <span className={`text-xs tabular-nums ${after.length > limit ? "text-rose-200" : "text-foreground/40"}`}>{after.length}/{limit}</span>}
          <CopyButton value={after} />
        </div>
      </div>
      <div className="mt-3 grid items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <div className="rounded-lg border border-white/8 bg-black/10 p-3">
          <p className="text-[10px] uppercase text-foreground/35">Current</p>
          <p className={`mt-1 text-sm text-foreground/55 ${multiline ? "leading-relaxed" : ""}`}>{before}</p>
        </div>
        <ArrowRight className="mx-auto h-4 w-4 self-center rotate-90 text-foreground/30 sm:rotate-0" aria-hidden="true" />
        <div className="rounded-lg border border-brand/20 bg-brand/[0.05] p-3">
          <p className="text-[10px] uppercase text-brand-light">Suggested</p>
          <p className={`mt-1 text-sm text-foreground/85 ${multiline ? "leading-relaxed" : ""}`}>{after}</p>
        </div>
      </div>
      {note && <p className="mt-2 text-xs text-foreground/45">Why this is stronger: {note}</p>}
      {analysisId && suggestionId && <RewriteFeedback analysisId={analysisId} suggestionId={suggestionId} label={label} />}
    </article>
  );
}

function RewriteFeedback({ analysisId, suggestionId, label }: { analysisId: string; suggestionId: string; label: string }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [outcome, setOutcome] = useState<"accepted" | "rejected" | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(next: "accepted" | "rejected") {
    setSaving(true);
    const response = await authenticatedFetch("/api/v1/ai/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        feature: "linkedin_analyze",
        promptId: "linkedin.analyze",
        suggestionId,
        outcome: next,
        metadata: { analysisId, suggestionType: label.toLowerCase().replaceAll(" ", "_") },
      }),
    }).catch(() => null);
    if (response?.ok) setOutcome(next);
    setSaving(false);
  }

  return (
    <div className="mt-3 flex items-center gap-2 text-xs text-foreground/40">
      <span>{outcome ? "Feedback saved" : "Was this rewrite useful?"}</span>
      <button type="button" aria-label={`Mark ${label} rewrite helpful`} aria-pressed={outcome === "accepted"} disabled={saving} onClick={() => submit("accepted")} className={`rounded-md p-1.5 hover:bg-white/5 ${outcome === "accepted" ? "text-emerald-300" : "text-foreground/45"}`}><ThumbsUp className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label={`Mark ${label} rewrite not useful`} aria-pressed={outcome === "rejected"} disabled={saving} onClick={() => submit("rejected")} className={`rounded-md p-1.5 hover:bg-white/5 ${outcome === "rejected" ? "text-rose-300" : "text-foreground/45"}`}><ThumbsDown className="h-3.5 w-3.5" /></button>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex-shrink-0 rounded-full border border-white/15 px-3 py-1 text-xs text-foreground/70 hover:bg-white/5"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}
