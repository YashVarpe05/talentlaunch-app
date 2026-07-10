"use client";

import { useRef, useState } from "react";
import { Archive, FileText, Plus, Trash2 } from "lucide-react";
import type { LinkedInResult, LinkedInChecklistItem } from "@/lib/ai";
import { ScoreGauge } from "@/components/score-gauge";

const categories = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

type Status = "idle" | "loading" | "done" | "error";

type LinkedInAnalysisResult = LinkedInResult & {
  source?: "data_export" | "pdf";
  targetCount?: number;
  sourceDetails?: {
    positions: number;
    skills: number;
    education: number;
    projects: number;
    certifications: number;
  } | null;
};

export function LinkedInFlow({ initialProfileUrl = "" }: { initialProfileUrl?: string }) {
  const [category, setCategory] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [jobDescriptions, setJobDescriptions] = useState([""]);
  const [profileUrl, setProfileUrl] = useState(initialProfileUrl);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<LinkedInAnalysisResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const validJobDescriptions = jobDescriptions.map((value) => value.trim()).filter((value) => value.length >= 30);
  const canSubmit = !!file && validJobDescriptions.length > 0 && status !== "loading";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setStatus("loading");
    setError("");
    const fd = new FormData();
    fd.append("profile", file);
    fd.append(
      "jd",
      validJobDescriptions.map((value, index) => `Target job ${index + 1}\n${value}`).join("\n\n---\n\n"),
    );
    fd.append("targetCount", String(validJobDescriptions.length));
    if (profileUrl.trim()) fd.append("profileUrl", profileUrl.trim());
    if (category) fd.append("category", category);
    try {
      const res = await fetch("/api/linkedin/analyze", { method: "POST", body: fd });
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
    setJobDescriptions([""]);
  }

  if (status === "done" && result) {
    return <Results result={result} onReset={reset} />;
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
        <label className="mb-2 block text-sm font-medium text-foreground/70">
          Target track <span className="text-foreground/35">(optional)</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(category === c.id ? "" : c.id)}
              className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                category === c.id
                  ? "border-brand bg-brand/15 text-brand-light"
                  : "border-white/10 text-foreground/60 hover:border-white/20"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <label className="block">
        <span className="mb-2 block text-sm font-medium text-foreground/70">
          LinkedIn profile URL <span className="text-foreground/35">(optional)</span>
        </span>
        <input
          value={profileUrl}
          onChange={(event) => setProfileUrl(event.target.value)}
          placeholder="linkedin.com/in/your-name"
          className="field"
        />
        {initialProfileUrl && profileUrl === initialProfileUrl && (
          <span className="mt-1.5 block text-xs text-emerald-200/70">Detected from your Base Resume.</span>
        )}
      </label>

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">LinkedIn profile source</label>
        <div
          data-testid="linkedin-upload-dropzone"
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
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
            dragging ? "border-brand bg-brand/5" : "border-white/15 hover:border-white/25"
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
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm font-medium text-foreground/70">Target job descriptions</label>
          {jobDescriptions.length < 3 && (
            <button
              type="button"
              onClick={() => setJobDescriptions((current) => [...current, ""])}
              className="inline-flex items-center gap-1.5 text-xs text-brand-light hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add another target
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-foreground/40">
          Add up to three similar roles so one LinkedIn profile stays useful across your search.
        </p>
        <div className="mt-3 space-y-3">
          {jobDescriptions.map((description, index) => (
            <div key={index} className="flex items-start gap-2">
              <textarea
                value={description}
                onChange={(event) =>
                  setJobDescriptions((current) =>
                    current.map((value, itemIndex) => (itemIndex === index ? event.target.value : value)),
                  )
                }
                rows={5}
                aria-label={`Target job description ${index + 1}`}
                placeholder={index === 0 ? "Paste the role you're targeting…" : "Paste another similar role…"}
                className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm outline-none placeholder:text-foreground/30 focus:border-brand/50"
              />
              {jobDescriptions.length > 1 && (
                <button
                  type="button"
                  title={`Remove target ${index + 1}`}
                  aria-label={`Remove target ${index + 1}`}
                  onClick={() => setJobDescriptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-foreground/45 hover:bg-white/5 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {error && status === "error" && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!canSubmit}
        className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === "loading" ? "Analyzing…" : "Analyze my profile"}
      </button>
    </form>
  );
}

function Results({ result, onReset }: { result: LinkedInAnalysisResult; onReset: () => void }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={result.score} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">LinkedIn match</p>
          <h2 className="mt-1 text-2xl font-semibold">{result.verdict}</h2>
          <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs sm:justify-start">
            <span className="rounded-full border border-brand/20 bg-brand/10 px-2.5 py-1 text-brand-light">
              {result.source === "data_export" ? "LinkedIn data export" : "Profile PDF"}
            </span>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-foreground/55">
              {result.targetCount ?? 1} target role{(result.targetCount ?? 1) === 1 ? "" : "s"}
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

      {result.post_ideas && result.post_ideas.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold">Post ideas — build recruiter visibility</h3>
          <p className="mt-1 text-xs text-foreground/45">
            Recruiters check your activity before interviews. Post consistently about your projects
            and learning — one idea per week is enough.
          </p>
          <ul className="mt-3 space-y-2">
            {result.post_ideas.map((idea, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.02] p-3">
                <span className="text-sm text-foreground/80">{idea}</span>
                <CopyButton value={idea} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        onClick={onReset}
        className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
      >
        Analyze another
      </button>
    </div>
  );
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
