"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { ScoreGauge } from "@/components/score-gauge";
import { DocumentEditor } from "./document-editor";
import { CoverLetterCard } from "./cover-letter-card";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

export function OptimizerEditor({
  initialMarkdown,
  changes,
  jdText,
  category,
  beforeScore,
  resumeId,
  onBack,
}: {
  initialMarkdown: string;
  changes: string[];
  jdText: string;
  category?: string;
  beforeScore: number;
  resumeId?: string | null;
  onBack: () => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [md, setMd] = useState(initialMarkdown);
  const [afterScore, setAfterScore] = useState<number | null>(null);
  const [scoring, setScoring] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [template, setTemplate] = useState<"classic" | "modern">("classic");
  const [view, setView] = useState<"document" | "markdown">("document");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScored = useRef<string>("");

  // Debounced live re-score as the user edits. Aborts in-flight requests so a
  // slow older response can't overwrite the score for newer text, and skips
  // the round trip entirely when the text hasn't actually changed.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (md === lastScored.current) return;
    const controller = new AbortController();
    timer.current = setTimeout(async () => {
      setScoring(true);
      try {
        const res = await authenticatedFetch("/api/resume/score", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resumeText: md, jdText, category }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          lastScored.current = md;
          setAfterScore(data.total_score);
        }
      } catch {
        // aborted or network error — keep the previous score
      } finally {
        setScoring(false);
      }
    }, 600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      controller.abort();
    };
  }, [authenticatedFetch, md, jdText, category]);

  async function download(format?: "md" | "pdf", template?: "classic" | "modern") {
    setExporting(true);
    setError("");
    const query = format === "md" ? "?format=md" : format === "pdf" ? `?format=pdf&template=${template ?? "classic"}` : "";
    try {
      const res = await authenticatedFetch(`/api/resume/export${query}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: md,
          filename: "optimized-resume",
          resumeId: resumeId ?? undefined,
          afterScore: afterScore ?? undefined,
        }),
      });
      if (!res.ok) {
        setError("Export failed — please try again.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `optimized-resume.${format ?? "docx"}`;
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

      {/* View toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {(["document", "markdown"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
                view === v ? "bg-brand/20 text-brand-light" : "text-foreground/50 hover:text-foreground/80"
              }`}
            >
              {v === "document" ? "Document (live edit)" : "Markdown"}
            </button>
          ))}
        </div>
        {view === "document" && (
          <p className="hidden text-xs text-foreground/40 sm:block">
            Click any line to edit · hover for <span className="text-brand-light">✨ AI</span>, add, delete
          </p>
        )}
      </div>

      {/* Editor */}
      {view === "document" ? (
        <DocumentEditor
          markdown={md}
          onChange={setMd}
          jdText={jdText}
          canAi
          onError={setError}
        />
      ) : (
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
      )}

      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {(["classic", "modern"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTemplate(t)}
              className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                template === t ? "bg-brand/20 text-brand-light" : "text-foreground/50 hover:text-foreground/80"
              }`}
            >
              {t === "classic" ? "Classic ATS" : "Modern"}
            </button>
          ))}
        </div>
        <button
          onClick={() => download("pdf", template)}
          disabled={exporting}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
        >
          {exporting ? "Preparing…" : "Download PDF"}
        </button>
        <button
          onClick={() => download()}
          disabled={exporting}
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/80 hover:bg-white/5 disabled:opacity-50"
        >
          .docx
        </button>
        <button
          onClick={() => download("md")}
          disabled={exporting}
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/80 hover:bg-white/5 disabled:opacity-50"
        >
          .md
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

      <CoverLetterCard resumeText={md} jdText={jdText} />
    </div>
  );
}
