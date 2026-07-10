"use client";

import { useState } from "react";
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
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Cover letter</h3>
          <p className="mt-0.5 text-xs text-foreground/50">
            A tailored letter connecting your resume to this exact job — grounded only in what your resume says.
          </p>
        </div>
        {!open && (
          <button
            onClick={generate}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
          >
            Generate cover letter
          </button>
        )}
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      {loading && <p className="mt-3 text-sm text-foreground/50">Writing your cover letter…</p>}

      {open && !loading && letter && (
        <div className="mt-4 space-y-3">
          <textarea
            value={letter}
            onChange={(e) => setLetter(e.target.value)}
            rows={14}
            className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed outline-none focus:border-brand/50"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={download}
              className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
            >
              Download .docx
            </button>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(letter);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="rounded-full border border-white/15 px-4 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
            <button onClick={generate} className="text-sm text-foreground/50 hover:text-foreground">
              Regenerate
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
