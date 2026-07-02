"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { ScoreGauge } from "@/components/score-gauge";

export function OptimizerEditor({
  initialMarkdown,
  changes,
  jdText,
  category,
  beforeScore,
  onBack,
}: {
  initialMarkdown: string;
  changes: string[];
  jdText: string;
  category?: string;
  beforeScore: number;
  onBack: () => void;
}) {
  const [md, setMd] = useState(initialMarkdown);
  const [afterScore, setAfterScore] = useState<number | null>(null);
  const [scoring, setScoring] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced live re-score as the user edits.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setScoring(true);
      try {
        const res = await fetch("/api/resume/score", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resumeText: md, jdText, category }),
        });
        if (res.ok) {
          const data = await res.json();
          setAfterScore(data.total_score);
        }
      } finally {
        setScoring(false);
      }
    }, 600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [md, jdText, category]);

  async function download(format?: "md") {
    setExporting(true);
    setError("");
    try {
      const res = await fetch(`/api/resume/export${format ? "?format=md" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markdown: md, filename: "optimized-resume" }),
      });
      if (!res.ok) {
        setError("Export failed — please try again.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "md" ? "optimized-resume.md" : "optimized-resume.docx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="space-y-6">
      {/* Before → After */}
      <div className="flex flex-col gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-4">
          <div className="text-center">
            <ScoreGauge value={beforeScore} />
            <p className="mt-1 text-xs text-foreground/45">Before</p>
          </div>
          <span className="text-2xl text-foreground/30">→</span>
          <div className="text-center">
            <ScoreGauge value={afterScore ?? beforeScore} />
            <p className="mt-1 text-xs text-foreground/45">
              After {scoring && <span className="text-foreground/30">· scoring…</span>}
            </p>
          </div>
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold">What the agent changed</h3>
          <ul className="mt-2 space-y-1.5">
            {changes.map((c) => (
              <li key={c} className="flex items-start gap-2 text-sm text-foreground/65">
                <span className="mt-0.5 text-brand-light">✓</span>
                {c}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Editor + preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <label className="mb-2 block text-sm font-medium text-foreground/70">
            Edit your resume (Markdown)
          </label>
          <textarea
            value={md}
            onChange={(e) => setMd(e.target.value)}
            spellCheck={false}
            className="h-[460px] w-full resize-none rounded-xl border border-white/10 bg-white/[0.03] p-4 font-mono text-[13px] leading-relaxed outline-none focus:border-brand/50"
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-foreground/70">Preview</label>
          <div className="md-preview h-[460px] overflow-auto rounded-xl border border-white/10 bg-white/[0.02] p-5">
            <Markdown
              components={{
                h1: (p) => <h1 className="text-xl font-semibold" {...p} />,
                h2: (p) => (
                  <h2
                    className="mt-4 border-b border-white/10 pb-1 text-xs font-semibold uppercase tracking-wider text-foreground/70"
                    {...p}
                  />
                ),
                p: (p) => <p className="mt-1.5 text-sm text-foreground/75" {...p} />,
                ul: (p) => <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-foreground/75" {...p} />,
                strong: (p) => <strong className="font-semibold text-foreground" {...p} />,
              }}
            >
              {md}
            </Markdown>
          </div>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => download()}
          disabled={exporting}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
        >
          {exporting ? "Preparing…" : "Download .docx"}
        </button>
        <button
          onClick={() => download("md")}
          disabled={exporting}
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/80 hover:bg-white/5 disabled:opacity-50"
        >
          Download .md
        </button>
        <button
          onClick={copy}
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/80 hover:bg-white/5"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
        <button onClick={onBack} className="ml-auto text-sm text-foreground/50 hover:text-foreground">
          ← Back to score
        </button>
      </div>
    </div>
  );
}
