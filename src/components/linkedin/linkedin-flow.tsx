"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCopy,
  ClipboardPaste,
  ContactRound,
  FileCheck2,
  FileText,
  History,
  PencilLine,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  X,
} from "lucide-react";
import type { LinkedInResult, LinkedInChecklistItem } from "@/lib/ai";
import type { LinkedInIntelligence, LinkedInImportSource, LinkedInRecommendation } from "@/lib/linkedin-intelligence";
import { ScoreGauge } from "@/components/score-gauge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Progress } from "@/components/ui/feedback";
import { ProcessingSteps } from "@/components/ui/processing-steps";
import { Input, Label, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

const LinkedInContentStudio = dynamic(
  () => import("./linkedin-content-studio").then((module) => module.LinkedInContentStudio),
  { loading: () => <p className="text-sm text-muted" role="status">Loading publishing tools...</p> },
);

type Status = "idle" | "loading" | "done" | "error";
type RecommendationStatus = "pending" | "applied" | "needs_clarification" | "dismissed";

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

  const hasProfileEvidence = sourceMode === "file" ? Boolean(file) : manualProfileText.trim().length >= 50;
  const canSubmit = hasProfileEvidence && status !== "loading";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setStatus("loading");
    setError("");
    const form = new FormData();
    if (sourceMode === "file" && file) form.append("profile", file);
    if (sourceMode === "manual") form.append("manualProfileText", manualProfileText.trim());
    if (profileUrl.trim()) form.append("profileUrl", profileUrl.trim());

    try {
      const response = await authenticatedFetch("/api/linkedin/analyze", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "We could not analyze this profile evidence.");
        setStatus("error");
        return;
      }
      setResult(data);
      setHistory((current) => [data, ...current.filter((item) => item.analysisId !== data.analysisId)].slice(0, 6));
      setStatus("done");
    } catch {
      setError("The analysis could not reach TalentLaunch. Check your connection and try again.");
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
        onSelectHistory={setResult}
        onUpdateRecommendation={updateRecommendation}
        onReset={reset}
        onClear={clearSavedAnalysis}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" aria-busy={status === "loading" || undefined}>
      <JourneySteps activeStep={status === "loading" ? 2 : 1} />

      {status === "loading" && (
        <ProcessingSteps
          title="Reviewing your LinkedIn profile"
          description="This takes a few seconds. Nothing on your LinkedIn or resume is changed — we only prepare suggestions for you to approve."
          ariaLabel="Reviewing your LinkedIn profile"
          steps={[
            { label: "Reading your profile", detail: "Separating your headline, About, and experience sections." },
            { label: "Cross-checking your proof", detail: "Comparing what your profile claims against your resume and public GitHub." },
            { label: "Writing suggestions", detail: "Drafting clearer, stronger wording for you to review — line by line." },
          ]}
        />
      )}

      <Card as="section" className="grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_20rem]" aria-labelledby="linkedin-import-heading">
        <div className="p-5 sm:p-6">
          <div>
            <h2 id="linkedin-import-heading" className="text-lg font-semibold text-foreground">Provide your current profile</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              Use a LinkedIn data export, saved profile PDF, or a manual paste. TalentLaunch never scrapes your profile.
            </p>
          </div>

          <div className="mt-6">
            <Label>Profile source</Label>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="LinkedIn profile source">
              <Button
                type="button"
                variant={sourceMode === "file" ? "primary" : "secondary"}
                aria-pressed={sourceMode === "file"}
                onClick={() => setSourceMode("file")}
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
                Export or PDF
              </Button>
              <Button
                type="button"
                variant={sourceMode === "manual" ? "primary" : "secondary"}
                aria-pressed={sourceMode === "manual"}
                onClick={() => setSourceMode("manual")}
              >
                <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                Manual paste
              </Button>
            </div>
          </div>

          <div className="mt-5">
            <Label htmlFor="linkedin-profile-url">
              LinkedIn profile URL <span className="font-normal text-subtle">(optional)</span>
            </Label>
            <Input
              id="linkedin-profile-url"
              value={profileUrl}
              onChange={(event) => setProfileUrl(event.target.value)}
              placeholder="linkedin.com/in/your-name"
              autoComplete="url"
            />
            {initialProfileUrl && profileUrl === initialProfileUrl && (
              <span className="mt-1.5 block text-xs text-success-light">Detected from your Base Resume.</span>
            )}
          </div>

          {sourceMode === "file" ? (
            <div className="mt-5">
              <Label>LinkedIn profile evidence</Label>
              <div
                data-testid="linkedin-upload-dropzone"
                role="button"
                tabIndex={0}
                aria-label="Choose LinkedIn data export or profile PDF"
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  const nextFile = event.dataTransfer.files?.[0];
                  if (nextFile) setFile(nextFile);
                }}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                className={cn(
                  "flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center outline-none transition-[border-color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none",
                  dragging ? "border-brand bg-brand/8" : "border-ui-strong bg-surface-raised hover:border-brand/55 hover:bg-surface-hover",
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  data-testid="linkedin-upload-input"
                  accept=".zip,.pdf,application/zip,application/pdf"
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                {file ? (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-success/25 bg-success/8 text-success-light" aria-hidden="true">
                      <FileCheck2 className="h-5 w-5" />
                    </span>
                    <p className="mt-3 max-w-full break-all text-sm font-medium text-foreground">{file.name}</p>
                    <p className="mt-1 text-xs text-subtle">Selected. Click or drop another file to replace it.</p>
                  </>
                ) : (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ui bg-surface text-brand-light" aria-hidden="true">
                      <Archive className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-medium text-foreground">Drop your export or profile PDF</p>
                    <p className="mt-1 text-xs text-muted">ZIP up to 20 MB or PDF up to 5 MB</p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-5">
              <Label htmlFor="linkedin-manual-profile">Your LinkedIn profile details</Label>
              <Textarea
                id="linkedin-manual-profile"
                value={manualProfileText}
                onChange={(event) => setManualProfileText(event.target.value)}
                maxLength={20_000}
                rows={14}
                placeholder={"Full Name\nHeadline\nLocation\n\nAbout\n...\n\nExperience\n...\n\nSkills\n...\n\nProjects\n..."}
                className="min-h-72 resize-y"
              />
              <p className="mt-1.5 text-xs leading-5 text-subtle">
                Paste only your own profile information. Keep section headings so evidence can be separated accurately.
              </p>
            </div>
          )}

          {error && status === "error" && <Alert tone="danger" className="mt-5">{error}</Alert>}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!canSubmit}
              pending={status === "loading"}
              pendingLabel="Analyzing evidence"
            >
              Analyze profile evidence
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {!hasProfileEvidence && <p className="text-xs text-subtle">Choose a file or paste at least 50 characters to continue.</p>}
          </div>
        </div>

        <aside className="border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0" aria-label="LinkedIn analysis inputs">
          <h3 className="text-sm font-semibold text-foreground">What gets compared</h3>
          <ol className="mt-4 divide-y divide-ui">
            <EvidenceInputRow icon={<ContactRound className="h-4 w-4" />} title="Your LinkedIn profile" description="The profile evidence you provide in this session." />
            <EvidenceInputRow icon={<FileText className="h-4 w-4" />} title="Base Resume" description="Canonical career facts and wording consistency." />
            <EvidenceInputRow icon={<SearchCheck className="h-4 w-4" />} title="Verified GitHub evidence" description="Public projects and supported technical skills, when available." />
          </ol>
          <div className="mt-5 border-t border-ui pt-4">
            <p className="text-xs font-medium text-foreground">You stay in control</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              TalentLaunch proposes changes for review. It does not update LinkedIn or your Base Resume automatically.
            </p>
          </div>
          <a
            href="https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data"
            target="_blank"
            rel="noreferrer"
            className={buttonStyles({ variant: "ghost", size: "sm", className: "mt-4" })}
          >
            Export instructions
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </aside>
      </Card>
    </form>
  );
}

function JourneySteps({ activeStep }: { activeStep: 1 | 2 | 3 }) {
  const steps = ["Provide profile", "Review evidence", "Apply and verify"];
  return (
    <ol className="grid border-y border-ui sm:grid-cols-3" aria-label="LinkedIn evidence journey">
      {steps.map((step, index) => {
        const number = index + 1;
        const active = number === activeStep;
        const complete = number < activeStep;
        return (
          <li key={step} className={cn("flex items-center gap-3 px-3 py-3 sm:px-4", index > 0 && "border-t border-ui sm:border-l sm:border-t-0")} aria-current={active ? "step" : undefined}>
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-medium tabular-nums", active ? "border-brand/55 bg-brand/12 text-brand-light" : complete ? "border-success/35 bg-success/8 text-success-light" : "border-ui bg-surface text-subtle")}>{complete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : number}</span>
            <span className={cn("text-xs font-medium", active ? "text-foreground" : "text-muted")}>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

function EvidenceInputRow({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ui bg-surface text-subtle" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-xs font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
      </div>
    </li>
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
  const progress = result.recommendationProgress ?? {};
  const unresolvedIndex = result.intelligence.recommendations.findIndex((item) => (progress[item.id]?.status ?? "pending") === "pending");
  const primaryIndex = unresolvedIndex >= 0 ? unresolvedIndex : 0;
  const primaryRecommendation = result.intelligence.recommendations[primaryIndex] ?? null;
  const remainingRecommendations = result.intelligence.recommendations.filter((_, index) => index !== primaryIndex);
  const appliedCount = Object.values(progress).filter((item) => item.status === "applied").length;

  return (
    <div className="space-y-10">
      <JourneySteps activeStep={3} />

      <section data-testid="linkedin-result-overview" className="grid gap-6 border-y border-ui bg-surface py-6 lg:grid-cols-[10rem_minmax(0,1fr)_minmax(17rem,0.55fr)] lg:items-center" aria-labelledby="linkedin-result-heading">
        <div className="flex justify-center lg:justify-start">
          <ScoreGauge value={result.score} />
        </div>
        <div className="min-w-0 text-center lg:text-left">
          <p className="text-xs font-medium text-brand-light">LinkedIn profile score</p>
          <h2 id="linkedin-result-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">{summary?.label ?? result.verdict}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{summary?.explanation ?? "Review the grounded improvements below, starting with the highest-impact unresolved item."}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2 lg:justify-start">
            <StatusBadge tone="info">{sourceLabel(result.source)}</StatusBadge>
            <StatusBadge>{Math.round(result.intelligence.confidence * 100)}% evidence coverage</StatusBadge>
            {appliedCount > 0 && <StatusBadge tone="success">{appliedCount} marked applied</StatusBadge>}
          </div>
          <p className="mt-3 text-xs text-subtle">TalentLaunch diagnostic, not an official LinkedIn score or a guarantee of search position.</p>
        </div>
        <div className="border-t border-ui pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <p className="text-xs font-medium text-subtle">Strongest next move</p>
          <p className="mt-1 text-sm font-semibold text-foreground">{primaryRecommendation?.title ?? "Verify your current profile"}</p>
          <p className="mt-1 text-xs leading-5 text-muted">{primaryRecommendation?.why ?? "Run a fresh import after meaningful changes to keep the evidence current."}</p>
          <a href={primaryRecommendation ? "#linkedin-primary-improvement" : "#linkedin-verify"} className={buttonStyles({ variant: "primary", className: "mt-4 w-full sm:w-auto lg:w-full" })}>
            {primaryRecommendation ? "Review this improvement" : "Verify profile"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>

      {result.generation?.warning && <Alert tone="warning">{result.generation.warning}</Alert>}

      <ProfileUnderstanding result={result} />

      {primaryRecommendation && (
        <PrimaryRecommendation
          recommendation={primaryRecommendation}
          position={primaryIndex + 1}
          status={progress[primaryRecommendation.id]?.status ?? "pending"}
          canUpdate={Boolean(result.analysisId)}
          onUpdate={onUpdateRecommendation}
        />
      )}

      <RewriteWorkspace result={result} />

      <section id="linkedin-verify" className="grid gap-5 border-y border-ui bg-surface py-6 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center" aria-labelledby="linkedin-verify-heading">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
          <RefreshCw className="h-5 w-5" />
        </span>
        <div>
          <h2 id="linkedin-verify-heading" className="text-base font-semibold text-foreground">Verify the improvement</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            Apply approved wording on LinkedIn yourself, then provide a fresh PDF or data export. The verified score changes only after a fresh LinkedIn PDF or data-export ZIP proves the improvement.
          </p>
        </div>
        <Button variant="primary" onClick={onReset} className="w-full md:w-auto">
          Re-analyze profile
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </section>

      <section aria-labelledby="linkedin-supporting-heading">
        <div>
          <h2 id="linkedin-supporting-heading" className="text-lg font-semibold text-foreground">Supporting detail</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Open deeper diagnostics only when you need to understand or verify a recommendation.</p>
        </div>
        <div className="mt-4 border-y border-ui">
          <Disclosure title="Priority improvement roadmap" description={`${result.intelligence.recommendations.length} recommendations ranked by available score impact`}>
            {summary && <ReportSummary summary={summary} confidence={result.intelligence.confidence} />}
            {summary && <PathToTarget summary={summary} currentScore={result.score} />}
            <Recommendations
              recommendations={remainingRecommendations}
              progress={progress}
              canUpdate={Boolean(result.analysisId)}
              onUpdate={onUpdateRecommendation}
              startIndex={primaryIndex === 0 ? 2 : 1}
            />
          </Disclosure>

          <Disclosure title="Diagnostics and supporting evidence" description="Score dimensions, profile differences, skills, structure, and optimization checklist">
            <IntelligenceScores intelligence={result.intelligence} />
            <ProfileSignals intelligence={result.intelligence} />

            {result.intelligence.comparison.length > 0 && <ProfileDifferences intelligence={result.intelligence} />}
            <SkillVerification intelligence={result.intelligence} />
            {result.checks && result.checks.length > 0 && <ProfileStructure checks={result.checks} />}

            <section aria-labelledby="linkedin-checklist-heading">
              <h3 id="linkedin-checklist-heading" className="text-sm font-semibold text-foreground">Optimization checklist</h3>
              <div className="mt-3 divide-y divide-ui border-y border-ui">
                {result.checklist.map((item, index) => <ChecklistRow key={`${item.section}-${index}`} item={item} />)}
              </div>
            </section>
          </Disclosure>

          <Disclosure title="Analysis history" description="Compare fresh imports and confirm which measured signals changed">
            <AnalysisHistory history={history} current={result} onSelect={onSelectHistory} />
          </Disclosure>

          <Disclosure lazy title="Optional publishing tools" description="Draft a professional post from verified work after the profile review is complete">
            <LinkedInContentStudio
              ideas={result.post_ideas ?? []}
              evidence={[
                ...result.intelligence.skills.verified,
                ...result.intelligence.skills.githubSupported,
                ...result.intelligence.profile.sections.projects.evidence.slice(0, 3),
              ]}
            />
          </Disclosure>

          <Disclosure title="Saved analysis controls" description="Clear stored LinkedIn analysis history from TalentLaunch">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="danger"
                onClick={async () => {
                  if (!confirmClear) {
                    setConfirmClear(true);
                    return;
                  }
                  try {
                    await onClear();
                  } catch (clearActionError) {
                    setClearError(clearActionError instanceof Error ? clearActionError.message : "Could not clear the saved analysis.");
                  }
                }}
              >
                {confirmClear ? "Confirm clear" : "Clear saved analysis"}
              </Button>
              {confirmClear && <Button variant="ghost" onClick={() => setConfirmClear(false)}>Cancel</Button>}
              <span className="sr-only" role="status" aria-live="polite">{confirmClear ? "Confirm clearing saved LinkedIn analysis or cancel." : ""}</span>
            </div>
            {clearError && <Alert tone="danger" className="mt-3">{clearError}</Alert>}
          </Disclosure>
        </div>
      </section>

      <p className="text-xs leading-5 text-subtle">
        Sync policy: review required. TalentLaunch never overwrites your Base Resume or LinkedIn profile automatically. Recommendation progress records your review state only; it does not confirm that LinkedIn was changed.
      </p>
    </div>
  );
}

function ProfileUnderstanding({ result }: { result: LinkedInAnalysisResult }) {
  const profile = result.intelligence.profile;
  const positions = result.sourceDetails?.positions ?? profile.sections.experience.count;
  const skills = result.sourceDetails?.skills ?? profile.skills.length;
  const projects = result.sourceDetails?.projects ?? profile.sections.projects.count;
  return (
    <section aria-labelledby="linkedin-understood-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="linkedin-understood-heading" className="text-lg font-semibold text-foreground">What TalentLaunch understood</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Confirm the imported profile before relying on its recommendations.</p>
        </div>
        <p className="text-xs text-subtle">Analyzed {formatAnalysisDate(result.analyzedAt ?? result.intelligence.generatedAt)}</p>
      </div>

      <Card className="mt-4 grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><ContactRound className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-subtle">Imported identity</p>
              <p className="mt-1 truncate text-sm font-semibold text-foreground">{profile.name ?? "Name not detected"}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{profile.headline ?? "No headline detected"}</p>
            </div>
          </div>
          <div className="mt-5 border-t border-ui pt-4">
            <p className="text-xs font-medium text-subtle">About section</p>
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-muted">{profile.about ?? "No About section was detected in the imported evidence."}</p>
          </div>
        </div>
        <dl className="grid grid-cols-3 border-t border-ui bg-surface-raised lg:grid-cols-1 lg:border-l lg:border-t-0">
          <EvidenceCount label="Experience" value={positions} detail="roles detected" />
          <EvidenceCount label="Skills" value={skills} detail="skills detected" />
          <EvidenceCount label="Projects" value={projects} detail="projects detected" />
        </dl>
      </Card>
      <p className="mt-2 text-xs leading-5 text-subtle">Evidence coverage reflects available import and cross-source data. It does not certify that every imported statement is accurate.</p>
    </section>
  );
}

function EvidenceCount({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className="min-w-0 border-r border-ui p-4 last:border-r-0 lg:border-b lg:border-r-0 lg:last:border-b-0">
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</dd>
      <dd className="mt-0.5 text-xs text-muted">{detail}</dd>
    </div>
  );
}

function PrimaryRecommendation({
  recommendation,
  position,
  status,
  canUpdate,
  onUpdate,
}: {
  recommendation: LinkedInRecommendation;
  position: number;
  status: RecommendationStatus;
  canUpdate: boolean;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
}) {
  return (
    <section id="linkedin-primary-improvement" className="scroll-mt-24" aria-labelledby="linkedin-primary-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="linkedin-primary-heading" className="text-lg font-semibold text-foreground">Highest-impact improvement</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Start here, then verify the result with a fresh import.</p>
        </div>
        <StatusBadge tone={recommendation.priority === "high" ? "danger" : recommendation.priority === "medium" ? "warning" : "neutral"}>{recommendation.priority} priority</StatusBadge>
      </div>

      <Card as="article" className="mt-4 overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-ui p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="flex min-w-0 gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-brand/35 bg-brand/10 text-xs font-semibold tabular-nums text-brand-light">{position}</span>
            <div>
              <h3 className="text-base font-semibold text-foreground">{recommendation.title}</h3>
              <p className="mt-1 text-sm leading-6 text-muted">{recommendation.what}</p>
            </div>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="text-lg font-semibold tabular-nums text-success-light">Up to +{recommendation.scoreImpact}</p>
            <p className="text-xs text-subtle">available points</p>
          </div>
        </div>
        <dl className="grid md:grid-cols-3">
          <RecommendationDetail label="Why it matters" value={recommendation.why} />
          <RecommendationDetail label="Evidence" value={recommendation.evidence} />
          <RecommendationDetail label="How to act" value={recommendation.how} />
        </dl>
        {recommendation.requiresClarification && (
          <Alert tone="warning" className="m-5 sm:m-6">Confirm the missing fact before applying this suggestion.</Alert>
        )}
        <div className="border-t border-ui bg-surface-raised p-4 sm:px-6">
          <RecommendationActions recommendationId={recommendation.id} status={status} canUpdate={canUpdate} onUpdate={onUpdate} />
        </div>
      </Card>
    </section>
  );
}

function RecommendationDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-ui p-5 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
      <dt className="text-xs font-medium text-subtle">{label}</dt>
      <dd className="mt-2 text-sm leading-6 text-muted">{value}</dd>
    </div>
  );
}

type RewriteItem = {
  id: string;
  label: string;
  before: string;
  after: string;
  note?: string;
  limit?: number;
  multiline?: boolean;
  suggestionId?: string;
};

function RewriteWorkspace({ result }: { result: LinkedInAnalysisResult }) {
  const rewrites: RewriteItem[] = [
    {
      id: "headline",
      label: "Headline",
      before: result.intelligence.profile.headline ?? "No headline detected",
      after: result.suggested_headline,
      limit: 220,
      suggestionId: result.analysisId ? `${result.analysisId}:headline` : undefined,
    },
    {
      id: "about",
      label: "About",
      before: result.intelligence.profile.about ?? "No About section detected",
      after: result.suggested_about,
      multiline: true,
      suggestionId: result.analysisId ? `${result.analysisId}:about` : undefined,
    },
    ...(result.experience_rewrites ?? []).map((item, index) => ({
      id: `experience-${index}`,
      label: `Experience ${index + 1}`,
      before: item.source,
      after: item.rewrite,
      note: item.reason,
      multiline: true,
      suggestionId: result.analysisId ? `${result.analysisId}:experience:${index}` : undefined,
    })),
  ].filter((item) => item.after.trim().length > 0);
  const [activeId, setActiveId] = useState(rewrites[0]?.id ?? "");
  const active = rewrites.find((item) => item.id === activeId) ?? rewrites[0];

  if (!active) return null;

  return (
    <section aria-labelledby="linkedin-rewrites-heading">
      <div>
        <h2 id="linkedin-rewrites-heading" className="text-lg font-semibold text-foreground">Paste-ready profile improvements</h2>
        <p className="mt-1 text-sm leading-6 text-muted">Review one section at a time. Edit the wording before copying it to LinkedIn.</p>
      </div>

      <div className="mt-4 border-b border-ui" role="tablist" aria-label="Profile rewrite sections">
        <div className="flex gap-5 overflow-x-auto">
          {rewrites.map((item) => {
            const selected = item.id === active.id;
            return (
              <button
                key={item.id}
                id={`linkedin-rewrite-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`linkedin-rewrite-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveId(item.id)}
                className={cn("min-h-11 shrink-0 border-b-2 px-0.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none", selected ? "border-brand text-foreground" : "border-transparent text-muted hover:text-foreground")}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div id={`linkedin-rewrite-panel-${active.id}`} role="tabpanel" aria-labelledby={`linkedin-rewrite-tab-${active.id}`} className="mt-4">
        <RewriteComparison
          key={`${result.analysisId ?? result.intelligence.generatedAt}-${active.id}`}
          label={active.label}
          before={active.before}
          after={active.after}
          note={active.note}
          limit={active.limit}
          analysisId={result.analysisId}
          suggestionId={active.suggestionId}
          multiline={active.multiline}
        />
      </div>
    </section>
  );
}

function Disclosure({ title, description, children, lazy = false }: { title: string; description: string; children: React.ReactNode; lazy?: boolean }) {
  const [hasOpened, setHasOpened] = useState(!lazy);
  return (
    <details className="group border-b border-ui last:border-b-0" onToggle={(event) => {
      if (event.currentTarget.open) setHasOpened(true);
    }}>
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-medium text-foreground">{title}</span>
          <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      {hasOpened && <div className="space-y-8 pb-6">{children}</div>}
    </details>
  );
}

function StatusBadge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "info" | "success" | "warning" | "danger" }) {
  const styles = {
    neutral: "border-ui bg-surface-raised text-muted",
    info: "border-info/30 bg-info/8 text-info-light",
    success: "border-success/30 bg-success/8 text-success-light",
    warning: "border-warning/30 bg-warning/8 text-warning-light",
    danger: "border-danger/30 bg-danger/8 text-danger-light",
  };
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium", styles[tone])}>{children}</span>;
}

function ReportSummary({ summary, confidence }: { summary: NonNullable<LinkedInIntelligence["reportSummary"]>; confidence: number }) {
  return (
    <section aria-label="LinkedIn score summary" className="border-y border-ui py-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryMetric icon={<TrendingUp className="h-4 w-4" />} label="Attainable after top fixes" value={`${summary.projectedScore}/100`} detail={`Up to +${summary.projectedGain} available points`} />
        <SummaryMetric icon={<ShieldCheck className="h-4 w-4" />} label="Scoring signals passed" value={`${summary.passedSignals}/${summary.totalSignals}`} detail="Quality checks passed" />
        <SummaryMetric icon={<SearchCheck className="h-4 w-4" />} label="Evidence coverage" value={`${Math.round(confidence * 100)}%`} detail="Import and cross-source coverage" />
      </div>
      {summary.strengths.length > 0 && <p className="mt-4 text-xs text-muted">Strongest sections: <span className="text-foreground">{summary.strengths.join(", ")}</span></p>}
      <p className="mt-2 text-xs leading-5 text-subtle">{summary.methodology} {summary.disclaimer}</p>
    </section>
  );
}

function SummaryMetric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 text-xs text-muted"><span className="text-brand-light" aria-hidden="true">{icon}</span>{label}</div>
      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>
      <p className="text-xs text-subtle">{detail}</p>
    </div>
  );
}

function PathToTarget({ summary, currentScore }: { summary: NonNullable<LinkedInIntelligence["reportSummary"]>; currentScore: number }) {
  const targetScore = summary.targetScore ?? 90;
  const pointsNeeded = summary.pointsNeeded ?? Math.max(0, targetScore - currentScore);
  const targetReached = summary.targetReached ?? currentScore >= targetScore;
  const targetPlan = summary.targetPlan ?? [];

  return (
    <section aria-labelledby="linkedin-target-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h3 id="linkedin-target-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <TrendingUp className="h-4 w-4 text-success-light" aria-hidden="true" />
            Path to 90+
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">The verified score changes only after a fresh LinkedIn PDF or data-export ZIP proves the improvement.</p>
        </div>
        <p className="text-sm tabular-nums text-muted"><span className="font-semibold text-foreground">{currentScore}</span> / {targetScore}<span className="ml-2 text-xs text-subtle">{targetReached ? "Target verified" : `${pointsNeeded} points remaining`}</span></p>
      </div>
      <Progress value={Math.min(currentScore, targetScore)} max={targetScore} ariaLabel="Progress toward a 90 point LinkedIn score" className="mt-3" />

      {targetReached ? (
        <div className="mt-4 flex items-start gap-2 text-sm text-success-light">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>90+ is verified. Keep the profile current and re-analyze after meaningful career changes.</p>
        </div>
      ) : targetPlan.length ? (
        <ol className="mt-4 divide-y divide-ui border-y border-ui">
          {targetPlan.map((step, index) => (
            <li key={step.checkId} className="grid gap-3 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
              <span className="flex h-6 w-6 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs tabular-nums text-muted">{index + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{step.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{step.action}</p>
                <p className="mt-2 text-xs text-subtle">Evidence: {step.evidence}</p>
                <p className="mt-1 text-xs text-brand-light">Verify: {step.verification}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs font-medium tabular-nums text-success-light">Up to +{step.points}</p>
                <p className="mt-1 text-xs tabular-nums text-subtle">Projects to {step.projectedScore}/100</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-muted">Run a fresh analysis to generate the shortest verified path to 90+.</p>
      )}
    </section>
  );
}

function Recommendations({
  recommendations,
  progress,
  canUpdate,
  onUpdate,
  startIndex,
}: {
  recommendations: LinkedInIntelligence["recommendations"];
  progress: NonNullable<LinkedInAnalysisResult["recommendationProgress"]>;
  canUpdate: boolean;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
  startIndex: number;
}) {
  if (!recommendations.length) return <p className="text-sm text-muted">No additional recommendations are waiting for review.</p>;
  return (
    <section aria-labelledby="linkedin-remaining-recommendations">
      <h3 id="linkedin-remaining-recommendations" className="text-sm font-semibold text-foreground">Remaining recommendations</h3>
      <p className="mt-1 text-xs leading-5 text-muted">Estimated impact updates only after a fresh analysis verifies the change.</p>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {recommendations.map((item, index) => {
          const status = progress[item.id]?.status ?? "pending";
          return (
            <article key={item.id} className="py-5">
              <div className="flex flex-wrap items-start gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs tabular-nums text-muted">{startIndex + index}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-medium text-foreground">{item.title}</h4>
                    <StatusBadge tone={item.priority === "high" ? "danger" : item.priority === "medium" ? "warning" : "neutral"}>{item.priority}</StatusBadge>
                    {status !== "pending" && <StatusBadge tone={status === "applied" ? "success" : "neutral"}>{status.replaceAll("_", " ")}</StatusBadge>}
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted">{item.what}</p>
                </div>
                <p className="text-xs font-medium tabular-nums text-success-light">Up to +{item.scoreImpact} pts</p>
              </div>
              <dl className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
                <div><dt className="font-medium text-subtle">Why</dt><dd className="mt-1 leading-5 text-muted">{item.why}</dd></div>
                <div><dt className="font-medium text-subtle">Evidence</dt><dd className="mt-1 leading-5 text-muted">{item.evidence}</dd></div>
                <div><dt className="font-medium text-subtle">How</dt><dd className="mt-1 leading-5 text-muted">{item.how}</dd></div>
              </dl>
              {item.requiresClarification && <Alert tone="warning" className="mt-4">Confirm the missing fact before applying this suggestion.</Alert>}
              <div className="mt-4 border-t border-ui pt-3"><RecommendationActions recommendationId={item.id} status={status} canUpdate={canUpdate} onUpdate={onUpdate} /></div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function RecommendationActions({ recommendationId, status, canUpdate, onUpdate }: {
  recommendationId: string;
  status: RecommendationStatus;
  canUpdate: boolean;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
}) {
  const [updating, setUpdating] = useState<RecommendationStatus | null>(null);
  const [error, setError] = useState("");
  if (!canUpdate) return <p className="text-xs text-subtle">Progress is available after this analysis is saved.</p>;

  const actions = [
    ["applied", Check, "Mark applied"],
    ["needs_clarification", CircleHelp, "Needs clarification"],
    ["dismissed", X, "Dismiss"],
  ] as const;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {actions.map(([nextStatus, Icon, label]) => (
          <Button
            key={nextStatus}
            type="button"
            variant={nextStatus === "applied" ? "primary" : "secondary"}
            size="sm"
            pending={updating === nextStatus}
            aria-pressed={status === nextStatus}
            onClick={async () => {
              setUpdating(nextStatus);
              setError("");
              try {
                await onUpdate(recommendationId, status === nextStatus ? "pending" : nextStatus);
              } catch (updateError) {
                setError(updateError instanceof Error ? updateError.message : "Could not update progress.");
              } finally {
                setUpdating(null);
              }
            }}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {status === nextStatus ? `${label}: selected` : label}
          </Button>
        ))}
      </div>
      <span className="sr-only" role="status" aria-live="polite">{status === "pending" ? "" : `Recommendation status: ${status.replaceAll("_", " ")}.`}</span>
      {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
    </div>
  );
}

function IntelligenceScores({ intelligence }: { intelligence: LinkedInIntelligence }) {
  return (
    <section aria-labelledby="linkedin-score-dimensions">
      <h3 id="linkedin-score-dimensions" className="text-sm font-semibold text-foreground">Score dimensions</h3>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {intelligence.scores.map((score) => (
          <article key={score.id} className="grid gap-3 py-4 sm:grid-cols-[12rem_minmax(0,1fr)_5rem] sm:items-center" title={score.why}>
            <div>
              <h3 className="text-sm font-medium text-foreground">{score.label}</h3>
              <p className="mt-1 text-xs text-subtle">{score.what}</p>
            </div>
            <div>
              <Progress value={score.score} ariaLabel={`${score.label} score`} />
              <p className="mt-2 text-xs leading-5 text-muted">Evidence: {score.evidence}</p>
              <p className="mt-1 text-xs text-success-light">{score.expectedImprovement}</p>
            </div>
            <span className="text-left text-xl font-semibold tabular-nums text-foreground sm:text-right">{score.score}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

function SkillVerification({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const groups = [
    ["Verified across Resume, LinkedIn, and GitHub", intelligence.skills.verified, "success"],
    ["Partially verified", intelligence.skills.partiallyVerified, "info"],
    ["Resume only", intelligence.skills.resumeOnly, "warning"],
    ["LinkedIn only", intelligence.skills.linkedinOnly, "neutral"],
  ] as const;
  return (
    <section aria-labelledby="linkedin-skill-verification">
      <h3 id="linkedin-skill-verification" className="text-sm font-semibold text-foreground">Skill verification</h3>
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        {groups.map(([label, values, tone]) => (
          <div key={label}>
            <p className="text-xs text-subtle">{label}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {values.length ? values.slice(0, 12).map((value) => <StatusBadge key={value} tone={tone}>{value}</StatusBadge>) : <span className="text-xs text-subtle">None detected</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ProfileSignals({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const profile = intelligence.profile;
  const relevantMissing = intelligence.missingSections.filter((section) => ["experience", "education", "skills", "projects", "featured", "certifications", "recommendations"].includes(section));
  const coreGapCount = [
    !profile.sections.experience.present,
    !profile.sections.education.present,
    profile.sections.skills.count < 3,
    !profile.sections.projects.present && !profile.sections.featured.present,
  ].filter(Boolean).length;
  return (
    <section aria-labelledby="linkedin-profile-signals">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="linkedin-profile-signals" className="text-sm font-semibold text-foreground">Profile completeness signals</h3>
          <p className="mt-1 text-xs leading-5 text-muted">Visual settings remain unknown when the user-provided export cannot verify them.</p>
        </div>
        <StatusBadge tone={coreGapCount ? "warning" : "success"}>{coreGapCount} core gap(s)</StatusBadge>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <StatusBadge>Profile picture: {profile.signals.profilePicture}</StatusBadge>
        <StatusBadge>Banner: {profile.signals.banner}</StatusBadge>
        {relevantMissing.map((section) => <StatusBadge key={section} tone="warning">Not detected: {section.replaceAll("_", " ")}</StatusBadge>)}
      </div>
      {(intelligence.targetKeywords.present.length > 0 || intelligence.targetKeywords.missing.length > 0) && (
        <div className="mt-4 border-t border-ui pt-3">
          <p className="text-xs font-medium text-subtle">Evidence-backed skill coverage</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {intelligence.targetKeywords.present.slice(0, 10).map((keyword) => <StatusBadge key={`present-${keyword}`} tone="success">{keyword}</StatusBadge>)}
            {intelligence.targetKeywords.missing.slice(0, 10).map((keyword) => <StatusBadge key={`missing-${keyword}`} tone="warning">Missing {keyword}</StatusBadge>)}
          </div>
        </div>
      )}
    </section>
  );
}

function ProfileDifferences({ intelligence }: { intelligence: LinkedInIntelligence }) {
  return (
    <section aria-labelledby="linkedin-profile-differences">
      <h3 id="linkedin-profile-differences" className="text-sm font-semibold text-foreground">Resume and LinkedIn differences</h3>
      <p className="mt-1 text-xs leading-5 text-muted">Review every difference before changing either source.</p>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {intelligence.comparison.slice(0, 10).map((item) => (
          <article key={item.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{comparisonLabel(item.kind)}</span>
              <StatusBadge tone={item.severity === "high" ? "danger" : item.severity === "medium" ? "warning" : "neutral"}>{item.severity}</StatusBadge>
            </div>
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <div><p className="font-medium text-subtle">Base Resume</p><p className="mt-1 leading-5 text-muted">{item.resumeValue}</p></div>
              <div><p className="font-medium text-subtle">LinkedIn</p><p className="mt-1 leading-5 text-muted">{item.linkedinValue ?? "Not detected"}</p></div>
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">{item.explanation}</p>
            <p className="mt-1 text-xs text-brand-light">{item.suggestedAction}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProfileStructure({ checks }: { checks: NonNullable<LinkedInAnalysisResult["checks"]> }) {
  return (
    <section aria-labelledby="linkedin-profile-structure">
      <h3 id="linkedin-profile-structure" className="text-sm font-semibold text-foreground">Profile structure</h3>
      <ul className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {checks.map((check) => (
          <li key={check.id} className="flex items-start gap-2 text-sm">
            {check.passed ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" /> : <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-warning-light" aria-hidden="true" />}
            <span className={check.passed ? "text-muted" : "text-warning-light"}>
              {check.label}
              {typeof check.earned === "number" && typeof check.max === "number" && <span className="ml-1 text-xs text-subtle">{check.earned}/{check.max} pts</span>}
              {check.evidence && <span className="mt-1 block text-xs leading-5 text-subtle">Evidence: {check.evidence}</span>}
              {check.detail && <span className="mt-1 block text-xs leading-5 text-muted">{check.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnalysisHistory({ history, current, onSelect }: { history: LinkedInAnalysisResult[]; current: LinkedInAnalysisResult; onSelect: (analysis: LinkedInAnalysisResult) => void }) {
  if (!history.length) return <p className="text-sm text-muted">No saved analyses are available yet.</p>;
  const currentIndex = Math.max(0, history.findIndex((item) => item.analysisId === current.analysisId));
  const previous = history[currentIndex + 1] ?? null;
  const previousSections = new Map((previous?.intelligence.sectionScores ?? []).map((section) => [section.section, section.score]));

  return (
    <section aria-labelledby="linkedin-analysis-history">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="linkedin-analysis-history" className="flex items-center gap-2 text-sm font-semibold text-foreground"><History className="h-4 w-4 text-brand-light" aria-hidden="true" />Analysis history</h3>
          <p className="mt-1 text-xs leading-5 text-muted">Re-analyze after editing LinkedIn to verify which section scores changed.</p>
        </div>
        {previous && <span className={cn("text-sm font-medium tabular-nums", current.score >= previous.score ? "text-success-light" : "text-danger-light")}>{formatDelta(current.score - previous.score)} points since previous</span>}
      </div>

      {previous && current.intelligence.sectionScores?.length ? (
        <div className="mt-4 grid gap-x-5 gap-y-2 border-y border-ui py-3 sm:grid-cols-2 lg:grid-cols-3">
          {current.intelligence.sectionScores.map((section) => {
            const oldScore = previousSections.get(section.section);
            const delta = oldScore == null ? null : section.score - oldScore;
            return (
              <div key={section.section} className="flex items-center justify-between gap-3 text-xs">
                <span className="text-muted">{section.section}</span>
                <span className="tabular-nums text-foreground">{section.score}/{section.max}{delta != null && delta !== 0 ? <span className={cn("ml-1", delta > 0 ? "text-success-light" : "text-danger-light")}>{formatDelta(delta)}</span> : null}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {history.map((analysis, index) => {
          const older = history[index + 1];
          const delta = older ? analysis.score - older.score : null;
          const applied = Object.values(analysis.recommendationProgress ?? {}).filter((entry) => entry.status === "applied").length;
          const selected = analysis.analysisId === current.analysisId;
          return (
            <div key={analysis.analysisId ?? `${analysis.intelligence.generatedAt}-${index}`} className="flex flex-wrap items-center gap-3 py-3 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">{formatAnalysisDate(analysis.analyzedAt ?? analysis.intelligence.generatedAt)}</p>
                <p className="mt-0.5 text-subtle">{sourceLabel(analysis.source)}{applied ? ` - ${applied} applied` : ""}</p>
              </div>
              <span className="text-base font-semibold tabular-nums text-foreground">{analysis.score}</span>
              {delta != null && delta !== 0 && <span className={cn("min-w-10 tabular-nums", delta > 0 ? "text-success-light" : "text-danger-light")}>{formatDelta(delta)}</span>}
              <Button type="button" variant="secondary" size="sm" disabled={selected} onClick={() => onSelect(analysis)}>{selected ? "Viewing" : "Open"}</Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const priorityTone: Record<LinkedInChecklistItem["priority"], "danger" | "warning" | "neutral"> = {
  high: "danger",
  medium: "warning",
  low: "neutral",
};

function ChecklistRow({ item }: { item: LinkedInChecklistItem }) {
  return (
    <article className="py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{item.section}</span>
        <StatusBadge tone={priorityTone[item.priority]}>{item.priority}</StatusBadge>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted">{item.issue}</p>
      <div className="mt-3 flex flex-col gap-3 border-t border-ui pt-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm leading-6 text-foreground">{item.suggestion}</p>
        <CopyButton value={item.suggestion} label="Copy checklist suggestion" />
      </div>
    </article>
  );
}

function RewriteComparison({ label, before, after, note, limit, analysisId, suggestionId, multiline }: {
  label: string;
  before: string;
  after: string;
  note?: string;
  limit?: number;
  analysisId?: string;
  suggestionId?: string;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState(after);
  const [editing, setEditing] = useState(false);
  return (
    <Card as="article" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui px-4 py-3 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{label}</h3>
          <p className="mt-0.5 text-xs text-subtle">Reviewable wording based on imported evidence</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {limit && <span className={cn("text-xs tabular-nums", draft.length > limit ? "text-danger-light" : "text-subtle")}>{draft.length}/{limit}</span>}
          <Button variant="secondary" size="sm" onClick={() => setEditing((current) => !current)}>
            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
            {editing ? "Done editing" : "Edit suggestion"}
          </Button>
          <CopyButton value={draft} label={`Copy ${label} suggestion`} />
        </div>
      </div>

      <div className="grid items-stretch md:grid-cols-[1fr_auto_1fr]">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-subtle">Current LinkedIn wording</p>
          <p className={cn("mt-2 text-sm text-muted", multiline && "leading-6")}>{before}</p>
        </div>
        <div className="flex items-center justify-center border-y border-ui px-3 py-2 md:border-x md:border-y-0" aria-hidden="true">
          <ArrowRight className="h-4 w-4 rotate-90 text-subtle md:rotate-0" />
        </div>
        <div className="bg-brand/5 p-4 sm:p-5">
          <p className="text-xs font-medium text-brand-light">Suggested wording</p>
          {editing ? (
            <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={multiline ? 10 : 4} maxLength={limit} className="mt-2 resize-y bg-control" aria-label={`Edit ${label} suggestion`} />
          ) : (
            <p className={cn("mt-2 text-sm text-foreground", multiline && "whitespace-pre-line leading-6")}>{draft}</p>
          )}
        </div>
      </div>

      <div className="border-t border-ui bg-surface-raised px-4 py-3 sm:px-5">
        {note && <p className="text-xs leading-5 text-muted">Why this is stronger: {note}</p>}
        <p className={cn("text-xs leading-5 text-subtle", note && "mt-1")}>Copying does not publish or change LinkedIn. Review the final wording in LinkedIn before saving it there.</p>
        {analysisId && suggestionId && <RewriteFeedback analysisId={analysisId} suggestionId={suggestionId} label={label} />}
      </div>
    </Card>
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
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-subtle">
      <span role="status" aria-live="polite">{outcome ? "Feedback saved" : "Was this rewrite useful?"}</span>
      <Button type="button" variant="ghost" size="icon" aria-label={`Mark ${label} rewrite helpful`} aria-pressed={outcome === "accepted"} disabled={saving} onClick={() => submit("accepted")} className={outcome === "accepted" ? "text-success-light" : undefined}><ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /></Button>
      <Button type="button" variant="ghost" size="icon" aria-label={`Mark ${label} rewrite not useful`} aria-pressed={outcome === "rejected"} disabled={saving} onClick={() => submit("rejected")} className={outcome === "rejected" ? "text-danger-light" : undefined}><ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" /></Button>
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }}
        aria-label={label}
      >
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <span className="sr-only" role="status" aria-live="polite">{copied ? `${label} copied.` : ""}</span>
    </>
  );
}

function formatAnalysisDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Saved analysis"
    : new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short",
      }).format(date);
}

function formatDelta(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function sourceLabel(source: LinkedInImportSource): string {
  return source === "data_export" ? "LinkedIn data export" : source === "pdf" ? "Profile PDF" : source === "manual" ? "Manual profile" : "Official API";
}

function comparisonLabel(kind: LinkedInIntelligence["comparison"][number]["kind"]): string {
  return kind.split("_").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}
