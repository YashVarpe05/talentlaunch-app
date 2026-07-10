"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { MatchResult } from "@/lib/ai";
import type { ProjectSuggestion } from "@/lib/project-gap";
import { ScoreGauge } from "@/components/score-gauge";
import { OptimizerEditor } from "./optimizer-editor";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

const categories = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

type Status = "idle" | "loading" | "done" | "error";

export function MatchFlow({ canOptimize, canGithub }: { canOptimize: boolean; canGithub: boolean }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [category, setCategory] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [jd, setJd] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [projectSuggestion, setProjectSuggestion] = useState<ProjectSuggestion | null>(null);
  const [dragging, setDragging] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [optimized, setOptimized] = useState<{ markdown: string; changes: string[] } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const canSubmit = !!file && jd.trim().length >= 30 && status !== "loading";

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
    fd.append("jd", jd);
    if (category) fd.append("category", category);
    try {
      const res = await authenticatedFetch("/api/resume/match", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      setResult(data);
      setResumeText(data.resumeText ?? ""); // reused by optimize — no re-upload
      setResumeId(data.resumeId ?? null); // links optimize/export back to this history row
      setProjectSuggestion(data.projectSuggestion ?? null);
      setStatus("done");
    } catch {
      setError("Network error — please try again.");
      setStatus("error");
    }
  }

  async function onOptimize() {
    if (!file && !resumeText) return;
    setOptimizing(true);
    setError("");
    const fd = new FormData();
    // Prefer the already-extracted text (skips re-upload + re-parse server-side).
    if (resumeText) fd.append("resumeText", resumeText);
    else if (file) fd.append("resume", file);
    fd.append("jd", jd);
    if (category) fd.append("category", category);
    if (resumeId) fd.append("resumeId", resumeId);
    try {
      const res = await authenticatedFetch("/api/resume/optimize", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not optimize the resume.");
        return;
      }
      setOptimized({ markdown: data.markdown, changes: data.changes });
    } catch {
      setError("Network error — please try again.");
    } finally {
      setOptimizing(false);
    }
  }

  function reset() {
    setStatus("idle");
    setResult(null);
    setOptimized(null);
    setError("");
    setFile(null);
    setResumeText("");
    setResumeId(null);
    setProjectSuggestion(null);
    setJd("");
  }

  // ── Editor view ──
  if (optimized && result) {
    return (
      <OptimizerEditor
        initialMarkdown={optimized.markdown}
        changes={optimized.changes}
        jdText={jd}
        category={category || undefined}
        beforeScore={result.total_score}
        resumeId={resumeId}
        onBack={() => setOptimized(null)}
      />
    );
  }

  // ── Results view ──
  if (status === "done" && result) {
    return (
      <Results
        result={result}
        projectSuggestion={projectSuggestion}
        canOptimize={canOptimize}
        canGithub={canGithub}
        optimizing={optimizing}
        error={error}
        onOptimize={onOptimize}
        onReset={reset}
      />
    );
  }

  // ── Form view ──
  return (
    <form onSubmit={onSubmit} className="space-y-6">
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
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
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

      <div>
        <label className="mb-2 block text-sm font-medium text-foreground/70">Job description</label>
        <textarea
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          rows={7}
          placeholder="Paste the full job description you're targeting…"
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
        {status === "loading" ? "Scoring…" : "Check my match"}
      </button>
    </form>
  );
}

function Results({
  result,
  projectSuggestion,
  canOptimize,
  canGithub,
  optimizing,
  error,
  onOptimize,
  onReset,
}: {
  result: MatchResult;
  projectSuggestion: ProjectSuggestion | null;
  canOptimize: boolean;
  canGithub: boolean;
  optimizing: boolean;
  error: string;
  onOptimize: () => void;
  onReset: () => void;
}) {
  const bars: { label: string; value: number; max: number }[] = [
    { label: "Skill match", value: result.breakdown.skill_match, max: 40 },
    { label: "Semantic similarity", value: result.breakdown.semantic_similarity, max: 30 },
    { label: "Keyword coverage", value: result.breakdown.keyword_coverage, max: 20 },
    { label: "Experience", value: result.breakdown.experience_match, max: 10 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row sm:items-center">
        <ScoreGauge value={result.total_score} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">vs. {result.jd_title}</p>
          <h2 className="mt-1 text-2xl font-semibold">{result.verdict}</h2>
          <div className="mt-4 space-y-2">
            {bars.map((b) => (
              <div key={b.label}>
                <div className="flex items-center justify-between text-xs text-foreground/55">
                  <span>{b.label}</span>
                  <span className="tabular-nums">
                    {b.value} / {b.max}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-brand"
                    style={{ width: `${(b.value / b.max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-2.5 text-xs text-foreground/50">
        <span className="font-medium text-foreground/70">Target: 75–85%.</span> That&apos;s the range
        where recruiters shortlist — above ~90% often reads as keyword-stuffed.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <SkillCard title="Matched skills" empty="No overlapping skills detected." skills={result.matched_skills} tone="ok" />
        <SkillCard title="Missing — add these" empty="Nothing missing — strong coverage!" skills={result.missing_skills} tone="warn" />
      </div>

      {result.keyword_rows && result.keyword_rows.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <h3 className="text-sm font-semibold">Keyword comparison</h3>
          <p className="mt-1 text-xs text-foreground/45">
            How often each skill from the job description appears — ATS ranking weighs frequency.
          </p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-foreground/40">
                <th className="pb-2 font-medium">Keyword</th>
                <th className="pb-2 text-right font-medium">In job post</th>
                <th className="pb-2 text-right font-medium">In your resume</th>
              </tr>
            </thead>
            <tbody>
              {result.keyword_rows.map((row) => (
                <tr key={row.keyword} className="border-t border-white/5">
                  <td className="py-1.5">{row.keyword}</td>
                  <td className="py-1.5 text-right tabular-nums text-foreground/60">{row.jd_count}</td>
                  <td
                    className={`py-1.5 text-right tabular-nums ${
                      row.resume_count === 0 ? "text-amber-300" : "text-emerald-300"
                    }`}
                  >
                    {row.resume_count === 0 ? "missing" : row.resume_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {projectSuggestion && (
        <ProjectGapCard suggestion={projectSuggestion} canGithub={canGithub} />
      )}

      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold">ATS readability</h3>
        {result.ats_checks && result.ats_checks.length > 0 ? (
          <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {result.ats_checks.map((c) => (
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
        ) : result.is_ats_friendly ? (
          <p className="mt-2 text-sm text-emerald-300">✓ Your resume parses cleanly for ATS systems.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {result.ats_issues.map((issue) => (
              <li key={issue} className="flex items-start gap-2 text-sm text-amber-300/90">
                <span className="mt-0.5">⚠</span>
                {issue}
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {error}
        </p>
      )}

      <div className="flex flex-col items-center gap-3 rounded-2xl border border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-foreground/80">
          Want this at <span className="font-semibold text-white">90%+</span> and ATS-perfect? Let the
          agent rewrite it for this exact job.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {canOptimize ? (
            <button
              onClick={onOptimize}
              disabled={optimizing}
              className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
            >
              {optimizing ? "Optimizing…" : "Optimize my resume →"}
            </button>
          ) : (
            <Link
              href="/dashboard/billing"
              className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
            >
              Unlock optimization →
            </Link>
          )}
          <button
            onClick={onReset}
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
          >
            Check another
          </button>
        </div>
      </div>
    </div>
  );
}

function ProjectGapCard({
  suggestion,
  canGithub,
}: {
  suggestion: ProjectSuggestion;
  canGithub: boolean;
}) {
  return (
    <div className="rounded-2xl border border-brand/25 bg-brand/[0.06] p-5">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">Portfolio project gap</h3>
        <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Full Package
        </span>
      </div>
      <p className="mt-1.5 text-sm text-foreground/65">
        {suggestion.has_projects_section ? (
          <>
            This job asks for skills your projects don&apos;t demonstrate yet — and projects are the
            first thing recruiters check for freshers.
          </>
        ) : (
          <>
            Your resume has no <span className="font-medium text-foreground">Projects</span> section —
            for freshers, projects are the #1 signal recruiters check.
          </>
        )}
      </p>
      {suggestion.gap_skills.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {suggestion.gap_skills.map((s) => (
            <span key={s} className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-200">
              {s}
            </span>
          ))}
        </div>
      )}

      {suggestion.templates.length === 0 ? (
        <p className="mt-3 text-xs text-foreground/50">
          We don&apos;t have a one-click project for these skills yet — build a small project that uses
          them, or let Optimize weave them into your Skills section where honest.
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {suggestion.templates.map((t) => (
              <div key={t.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <h4 className="text-sm font-medium">{t.title}</h4>
                <p className="mt-1 text-xs text-foreground/55">{t.description}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.skills.map((s) => (
                    <span
                      key={s}
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        t.covers.includes(s)
                          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                          : "border-white/10 bg-white/5 text-foreground/50"
                      }`}
                    >
                      {s}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-foreground/35">
                  {t.fileCount} files · working code · professional README
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {canGithub ? (
              <Link
                href={`/dashboard/github?track=${suggestion.templates[0]?.category ?? "web_dev"}`}
                className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
              >
                Add to my GitHub →
              </Link>
            ) : (
              <Link
                href="/dashboard/billing"
                className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
              >
                Unlock GitHub auto-projects →
              </Link>
            )}
            <p className="text-xs text-foreground/45">
              Creates a real public repo on your account — one clean commit, ready to list on this resume.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

function SkillCard({
  title,
  skills,
  empty,
  tone,
}: {
  title: string;
  skills: string[];
  empty: string;
  tone: "ok" | "warn";
}) {
  const chip =
    tone === "ok"
      ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
      : "border-amber-400/25 bg-amber-400/10 text-amber-200";
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {skills.length === 0 ? (
        <p className="mt-2 text-sm text-foreground/45">{empty}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {skills.map((s) => (
            <span key={s} className={`rounded-full border px-2.5 py-1 text-xs ${chip}`}>
              {s}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
