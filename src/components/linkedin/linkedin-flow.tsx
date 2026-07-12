"use client";

import { useRef, useState } from "react";
import { Archive, ClipboardPaste, FileText } from "lucide-react";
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
}: {
  initialProfileUrl?: string;
  initialResult?: LinkedInAnalysisResult | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [file, setFile] = useState<File | null>(null);
  const [sourceMode, setSourceMode] = useState<"file" | "manual">("file");
  const [manualProfileText, setManualProfileText] = useState("");
  const [profileUrl, setProfileUrl] = useState(initialProfileUrl);
  const [status, setStatus] = useState<Status>(initialResult ? "done" : "idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<LinkedInAnalysisResult | null>(initialResult);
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
    reset();
  }

  if (status === "done" && result) {
    return <Results result={result} onReset={reset} onClear={clearSavedAnalysis} />;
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

function Results({ result, onReset, onClear }: { result: LinkedInAnalysisResult; onReset: () => void; onClear: () => Promise<void> }) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearError, setClearError] = useState("");
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={result.score} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">LinkedIn profile score</p>
          <h2 className="mt-1 text-2xl font-semibold">{result.verdict}</h2>
          <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs sm:justify-start">
            <span className="rounded-full border border-brand/20 bg-brand/10 px-2.5 py-1 text-brand-light">
              {result.source === "data_export" ? "LinkedIn data export" : result.source === "pdf" ? "Profile PDF" : result.source === "manual" ? "Manual profile" : "Official API"}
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

      {result.intelligence.recommendations.length > 0 && (
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">Professional branding roadmap</h3>
            <p className="mt-1 text-xs text-foreground/45">Evidence-backed changes, ordered by expected impact.</p>
          </div>
          {result.intelligence.recommendations.map((item) => (
            <div key={item.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{item.title}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase ${priorityStyle[item.priority]}`}>{item.priority}</span>
                <span className="ml-auto text-xs text-emerald-200/70">Up to +{item.scoreImpact} pts</span>
              </div>
              <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                <div><dt className="text-foreground/35">What</dt><dd className="mt-1 text-foreground/70">{item.what}</dd></div>
                <div><dt className="text-foreground/35">Why</dt><dd className="mt-1 text-foreground/70">{item.why}</dd></div>
                <div><dt className="text-foreground/35">How</dt><dd className="mt-1 text-foreground/70">{item.how}</dd></div>
                <div><dt className="text-foreground/35">Evidence</dt><dd className="mt-1 text-foreground/70">{item.evidence}</dd></div>
              </dl>
              {item.requiresClarification && <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-2 text-xs text-amber-200">Confirm the missing fact before applying this suggestion.</p>}
            </div>
          ))}
        </div>
      )}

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
                      {c.detail && <span className="block text-xs text-foreground/50">{c.detail}</span>}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <CopyCard label="Suggested headline" value={result.suggested_headline} />
      <CopyCard label="Suggested About" value={result.suggested_about} multiline />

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
        Sync policy: review required. Talent Launch never overwrites your Base Resume or LinkedIn profile automatically.
      </p>
    </div>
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
    ["Open to Work", profile.signals.openToWork == null ? "unknown" : profile.signals.openToWork ? "yes" : "no"],
    ["Creator mode", profile.signals.creatorMode == null ? "unknown" : profile.signals.creatorMode ? "yes" : "no"],
  ];
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-sm font-semibold">Profile completeness signals</h3><p className="mt-1 text-xs text-foreground/40">Visual settings are reported as unknown when the user-provided export does not include them.</p></div>
        <span className="text-xs text-foreground/45">{intelligence.missingSections.length} missing section(s)</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {values.map(([label, value]) => <span key={label} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-foreground/60">{label}: <span className="text-foreground/85">{value}</span></span>)}
        {intelligence.missingSections.slice(0, 8).map((section) => <span key={section} className="rounded-lg border border-amber-400/20 px-2.5 py-1.5 text-xs text-amber-200/80">Missing {section.replaceAll("_", " ")}</span>)}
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

function CopyCard({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{label}</h3>
        <CopyButton value={value} />
      </div>
      <p className={`mt-2 text-sm text-foreground/80 ${multiline ? "leading-relaxed" : ""}`}>{value}</p>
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
