"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { ArrowLeft, Check, Copy, Download } from "lucide-react";
import { ScoreGauge } from "@/components/score-gauge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Label, Textarea } from "@/components/ui/form";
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
    <div className="ui-stagger space-y-6">
      {/* Before → After */}
      <Card className="flex flex-col gap-6 p-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-4">
          <div className="text-center">
            <ScoreGauge value={beforeScore} />
            <p className="mt-1 text-xs text-subtle">Before</p>
          </div>
          <span className="text-2xl text-subtle">→</span>
          <div className="text-center">
            <ScoreGauge value={afterScore ?? beforeScore} />
            <p className="mt-1 text-xs text-subtle">
              After {scoring && <span className="text-subtle">· scoring…</span>}
            </p>
          </div>
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-foreground">What the agent changed</h3>
          <ul className="mt-2 space-y-1.5">
            {changes.map((c) => (
              <li key={c} className="flex items-start gap-2 text-sm text-muted">
                <span className="mt-0.5 text-brand-light">✓</span>
                {c}
              </li>
            ))}
          </ul>
        </div>
      </Card>

      {/* View toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-lg border border-ui bg-surface-raised p-1">
          {(["document", "markdown"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-md px-3.5 py-1.5 text-xs transition-colors ${
                view === v ? "bg-brand/20 text-brand-light" : "text-subtle hover:text-foreground"
              }`}
            >
              {v === "document" ? "Document (live edit)" : "Markdown"}
            </button>
          ))}
        </div>
        {view === "document" && (
          <p className="hidden text-xs text-subtle sm:block">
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
            <Label className="mb-2 block" htmlFor="optimizer-md">
              Edit your resume (Markdown)
            </Label>
            <Textarea
              id="optimizer-md"
              value={md}
              onChange={(e) => setMd(e.target.value)}
              spellCheck={false}
              className="h-[460px] resize-none p-4 font-mono text-[13px] leading-relaxed"
            />
          </div>
          <div>
            <Label className="mb-2 block">Preview</Label>
            <Card className="md-preview h-[460px] overflow-auto p-5">
              <Markdown
                components={{
                  h1: (p) => <h1 className="text-xl font-semibold" {...p} />,
                  h2: (p) => (
                    <h2
                      className="mt-4 border-b border-ui pb-1 text-xs font-semibold uppercase tracking-wider text-muted"
                      {...p}
                    />
                  ),
                  p: (p) => <p className="mt-1.5 text-sm text-muted" {...p} />,
                  ul: (p) => <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted" {...p} />,
                  strong: (p) => <strong className="font-semibold text-foreground" {...p} />,
                }}
              >
                {md}
              </Markdown>
            </Card>
          </div>
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-lg border border-ui bg-surface-raised p-1">
          {(["classic", "modern"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTemplate(t)}
              aria-pressed={template === t}
              className={`rounded-md px-3 py-1.5 text-xs transition-colors ${
                template === t ? "bg-brand/20 text-brand-light" : "text-subtle hover:text-foreground"
              }`}
            >
              {t === "classic" ? "Classic ATS" : "Modern"}
            </button>
          ))}
        </div>
        <Button variant="primary" onClick={() => download("pdf", template)} pending={exporting} pendingLabel="Preparing…">
          <Download className="h-4 w-4" aria-hidden="true" />
          Download PDF
        </Button>
        <Button variant="secondary" onClick={() => download()} disabled={exporting}>
          .docx
        </Button>
        <Button variant="secondary" onClick={() => download("md")} disabled={exporting}>
          .md
        </Button>
        <Button variant="secondary" onClick={copy}>
          {copied ? <Check className="h-4 w-4 text-success-light" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? "Copied!" : "Copy"}
        </Button>
        <Button variant="ghost" onClick={onBack} className="ml-auto">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to score
        </Button>
      </div>

      <CoverLetterCard resumeText={md} jdText={jdText} />
    </div>
  );
}
