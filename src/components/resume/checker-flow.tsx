"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { CategoryReport, CheckResult, ResumeReport } from "@/lib/resume-checker";
import { ScoreGauge } from "@/components/score-gauge";

type Status = "idle" | "loading" | "done" | "error";

export function CheckerFlow() {
  const [file, setFile] = useState<File | null>(null);
  const [linkedin, setLinkedin] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [report, setReport] = useState<ResumeReport | null>(null);
  const [note, setNote] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const liInputRef = useRef<HTMLInputElement>(null);

  const MAX_FILE_BYTES = 5 * 1024 * 1024;

  function pickFile(f: File | null) {
    if (f && f.size > MAX_FILE_BYTES) {
      setError("That file is over 5 MB — export a smaller PDF/DOCX.");
      setStatus("error");
      return;
    }
    setError("");
    if (status === "error") setStatus("idle");
    setFile(f);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setStatus("loading");
    setError("");
    const fd = new FormData();
    fd.append("resume", file);
    if (linkedin) fd.append("linkedin", linkedin);
    try {
      const res = await fetch("/api/resume/check", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      setReport(data.report);
      setNote(data.redFlagsNote);
      setStatus("done");
    } catch {
      setError("Network error — please try again.");
      setStatus("error");
    }
  }

  if (status === "done" && report) {
    return (
      <Report
        report={report}
        note={note}
        onReset={() => {
          setStatus("idle");
          setReport(null);
          setFile(null);
          setLinkedin(null);
          setNote(undefined);
        }}
      />
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">Your resume</label>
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
            if (f) pickFile(f);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand bg-brand/5" : "border-white/15 hover:border-white/25"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <p className="text-sm">
              <span className="font-medium text-brand-light">{file.name}</span>
              <span className="text-foreground/40"> · click to replace</span>
            </p>
          ) : (
            <>
              <p className="text-sm text-foreground/70">Drop your resume here, or click to upload</p>
              <p className="mt-1 text-xs text-foreground/40">PDF or DOCX · max 5 MB</p>
            </>
          )}
        </div>
      </div>

      {/* Optional LinkedIn cross-check */}
      <div>
        <label className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground/70">
          LinkedIn profile PDF
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] uppercase tracking-wider text-foreground/40">
            Optional
          </span>
        </label>
        <p className="mb-2 text-xs text-foreground/40">
          Add it for a resume ↔ LinkedIn compatibility check — recruiters cross-reference both.
          Export via LinkedIn: <span className="text-foreground/60">Profile → More → Save to PDF</span>.
        </p>
        <input
          ref={liInputRef}
          type="file"
          accept=".pdf"
          className="hidden"
          onChange={(e) => setLinkedin(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => liInputRef.current?.click()}
          className="rounded-xl border border-dashed border-white/15 px-4 py-2.5 text-sm text-foreground/60 hover:border-white/25"
        >
          {linkedin ? (
            <span className="text-brand-light">{linkedin.name}</span>
          ) : (
            "+ Add LinkedIn PDF"
          )}
        </button>
        {linkedin && (
          <button
            type="button"
            onClick={() => setLinkedin(null)}
            className="ml-2 text-xs text-foreground/40 hover:text-foreground/70"
          >
            remove
          </button>
        )}
      </div>

      {error && status === "error" && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={!file || status === "loading"}
        className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === "loading" ? "Running checks…" : "Check my resume"}
      </button>
    </form>
  );
}

// ── Report view ──────────────────────────────────────────────────────

const STATUS_ICON: Record<CheckResult["status"], { glyph: string; cls: string }> = {
  pass: { glyph: "✓", cls: "text-emerald-300" },
  warning: { glyph: "⚠", cls: "text-amber-300" },
  fail: { glyph: "✗", cls: "text-rose-400" },
  info: { glyph: "ℹ", cls: "text-foreground/40" },
};

function scoreTone(score: number): string {
  return score >= 80 ? "text-emerald-300" : score >= 55 ? "text-amber-300" : "text-rose-400";
}

function Report({ report, note, onReset }: { report: ResumeReport; note?: string; onReset: () => void }) {
  const active = report.categories.filter((c) => c.checks.length > 0);
  const totalIssues = active.reduce((n, c) => n + c.issues, 0);

  return (
    <div className="space-y-6">
      {/* Score header */}
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={report.overallScore} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">Resume intelligence report</p>
          <h2 className="mt-1 text-2xl font-semibold">
            {totalIssues === 0 ? "Recruiter-ready" : `${totalIssues} issue${totalIssues === 1 ? "" : "s"} found`}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {active.map((c) => (
              <a
                key={c.id}
                href={`#cat-${c.id}`}
                className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-foreground/70 hover:border-white/25"
              >
                {c.name} <span className={`ml-1 tabular-nums ${scoreTone(c.score)}`}>{c.score}%</span>
              </a>
            ))}
          </div>
        </div>
        <button
          onClick={onReset}
          className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
        >
          Check another
        </button>
      </div>

      {note && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-300">
          {note}
        </p>
      )}

      {active.map((cat) => (
        <CategorySection key={cat.id} cat={cat} />
      ))}

      <div className="flex flex-col items-center gap-3 rounded-2xl border border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-foreground/80">
          Ready to fix these? Run <span className="font-semibold text-white">Resume match</span> with a job
          description and let the AI rewrite it — issues above get addressed automatically.
        </p>
        <Link
          href="/dashboard/resume"
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
        >
          Match &amp; optimize →
        </Link>
      </div>
    </div>
  );
}

function CategorySection({ cat }: { cat: CategoryReport }) {
  return (
    <section id={`cat-${cat.id}`} className="rounded-2xl border border-white/10 bg-white/[0.02]">
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider">{cat.name}</h3>
        <div className="flex items-center gap-3">
          {cat.issues > 0 && (
            <span className="text-xs text-foreground/40">
              {cat.issues} issue{cat.issues === 1 ? "" : "s"}
            </span>
          )}
          <span className={`text-sm font-semibold tabular-nums ${scoreTone(cat.score)}`}>{cat.score}%</span>
        </div>
      </div>
      <div className="divide-y divide-white/5">
        {cat.checks.map((check) => (
          <CheckCard key={check.id} check={check} />
        ))}
      </div>
    </section>
  );
}

function CheckCard({ check }: { check: CheckResult }) {
  const [open, setOpen] = useState(check.status === "fail" || check.status === "warning");
  const icon = STATUS_ICON[check.status];

  return (
    <div className="px-5 py-4">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 text-left">
        <span className={`mt-0.5 text-base ${icon.cls}`}>{icon.glyph}</span>
        <span className="flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{check.title}</span>
            {check.engine === "llm" && (
              <span className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-brand-light">
                AI
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-sm text-foreground/55">{check.summary}</span>
        </span>
        <span className="mt-1 text-foreground/30">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="ml-8 mt-3 space-y-3">
          {check.detail && <p className="text-xs text-foreground/50">{check.detail}</p>}

          {check.evidence && check.evidence.length > 0 && (
            <div className="space-y-1.5">
              {check.evidence.map((ev, i) => (
                <p key={i} className="rounded-lg border border-rose-400/15 bg-rose-400/[0.06] px-3 py-2 text-xs text-foreground/70">
                  “{ev.text}”{ev.note && <span className="ml-2 text-rose-300/80">— {ev.note}</span>}
                </p>
              ))}
            </div>
          )}

          {check.items && check.items.length > 0 && (
            <div className="space-y-2.5">
              {check.items.map((item, i) => (
                <div key={i} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                  {item.title && (
                    <p className="text-sm font-medium text-rose-300/90">
                      <span className="mr-1.5">✗</span>
                      {item.title}
                    </p>
                  )}
                  {item.evidence && (
                    <p className={`${item.title ? "mt-2" : ""} rounded-lg bg-rose-400/[0.07] px-3 py-2 text-xs text-foreground/70`}>
                      “{item.evidence}”
                    </p>
                  )}
                  {item.compare && (
                    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-foreground/40">Resume</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.resume}</p>
                      </div>
                      <span className="self-center text-foreground/30">→</span>
                      <div className="rounded-lg border border-sky-400/20 bg-sky-400/[0.05] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-sky-300/60">LinkedIn</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.linkedin}</p>
                      </div>
                    </div>
                  )}
                  {item.question && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-brand-light">Q:</span> {item.question}
                    </p>
                  )}
                  {item.fix && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-emerald-300">Fix:</span> {item.fix}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {check.fix && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
              <p className="text-xs text-foreground/75">
                <span className="font-semibold text-emerald-300">Fix: </span>
                {check.fix}
              </p>
              <CopyButton value={check.fix} />
            </div>
          )}

          {check.faqs.length > 0 && <FaqList faqs={check.faqs} />}
        </div>
      )}
    </div>
  );
}

function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.015] p-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-foreground/35">FAQs</p>
      <div className="mt-1.5 space-y-1">
        {faqs.map((f, i) => (
          <div key={i}>
            <button
              onClick={() => setOpenIdx(openIdx === i ? null : i)}
              className="flex w-full items-center gap-2 py-1 text-left text-xs text-brand-light/90 hover:text-brand-light"
            >
              <span>{openIdx === i ? "−" : "+"}</span>
              {f.q}
            </button>
            {openIdx === i && <p className="pb-1.5 pl-5 text-xs leading-relaxed text-foreground/55">{f.a}</p>}
          </div>
        ))}
      </div>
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
      className="flex-shrink-0 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-foreground/60 hover:bg-white/5"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}
