"use client";

import { useState } from "react";
import { Check, Copy, Download, Mail, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ProcessingState } from "@/components/ui/feedback";
import { Textarea } from "@/components/ui/form";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

/** Generate a tailored cover letter from the (optimized) resume + JD.
 *  Self-contained; the optimizer editor just mounts it with its data. */
export function CoverLetterCard({ resumeText, jdText }: { resumeText: string; jdText: string }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [letter, setLetter] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function generate() {
    setOpen(true);
    setLoading(true);
    setError("");
    try {
      const res = await authenticatedFetch("/api/resume/cover-letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, jdText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn't generate the cover letter.");
        return;
      }
      setLetter(data.coverLetter);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function download() {
    const res = await authenticatedFetch("/api/resume/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markdown: letter, filename: "cover-letter" }),
    });
    if (!res.ok) {
      setError("Export failed — please try again.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cover-letter.docx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
            <Mail className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Cover letter</h3>
            <p className="mt-0.5 text-xs text-subtle">
              A tailored letter connecting your resume to this exact job — grounded only in what your resume says.
            </p>
          </div>
        </div>
        {!open && (
          <Button variant="primary" onClick={generate}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Generate cover letter
          </Button>
        )}
      </div>

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}

      {loading && (
        <ProcessingState
          className="mt-4"
          title="Writing your cover letter"
          description="Connecting your real experience to this job's requirements."
          ariaLabel="Generating cover letter"
        />
      )}

      {open && !loading && letter && (
        <div className="ui-section-enter mt-4 space-y-3">
          <Textarea
            value={letter}
            onChange={(e) => setLetter(e.target.value)}
            rows={14}
            className="resize-y p-4 leading-relaxed"
            aria-label="Cover letter text"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={download}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Download .docx
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(letter);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="h-4 w-4 text-success-light" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? "Copied!" : "Copy"}
            </Button>
            <Button variant="ghost" onClick={generate}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Regenerate
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
