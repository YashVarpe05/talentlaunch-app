"use client";

import { useRef, useState } from "react";
import type { LinkedInResult, LinkedInChecklistItem } from "@/lib/ai";
import { ScoreGauge } from "@/components/score-gauge";

const categories = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

type Status = "idle" | "loading" | "done" | "error";

export function LinkedInFlow() {
  const [category, setCategory] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [jd, setJd] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<LinkedInResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const canSubmit = !!file && jd.trim().length >= 30 && status !== "loading";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setStatus("loading");
    setError("");
    const fd = new FormData();
    fd.append("profile", file);
    fd.append("jd", jd);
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
    setJd("");
  }

  if (status === "done" && result) {
    return <Results result={result} onReset={reset} />;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs text-foreground/55">
        Export your profile from LinkedIn: <span className="text-foreground/80">Profile → More → Save to PDF</span>,
        then upload it below. We analyze and advise — LinkedIn has no API to edit your profile for you.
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

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">LinkedIn profile PDF</label>
        <div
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
            accept=".pdf"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <p className="text-sm">
              <span className="font-medium text-brand-light">{file.name}</span>
              <span className="text-foreground/40"> · click to replace</span>
            </p>
          ) : (
            <>
              <p className="text-sm text-foreground/70">Drop your LinkedIn PDF here, or click to upload</p>
              <p className="mt-1 text-xs text-foreground/40">PDF · max 5 MB</p>
            </>
          )}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">Job description</label>
        <textarea
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          rows={6}
          placeholder="Paste the role you're targeting…"
          className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm outline-none placeholder:text-foreground/30 focus:border-brand/50"
        />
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

function Results({ result, onReset }: { result: LinkedInResult; onReset: () => void }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={result.score} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">LinkedIn match</p>
          <h2 className="mt-1 text-2xl font-semibold">{result.verdict}</h2>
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
