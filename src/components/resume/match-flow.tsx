"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileUp, FolderGit2, Lightbulb, Sparkles, Target } from "lucide-react";
import type { MatchResult } from "@/lib/ai";
import type { ProjectSuggestion } from "@/lib/project-gap";
import { ScoreGauge } from "@/components/score-gauge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { ProcessingSteps } from "@/components/ui/processing-steps";
import { Label, Textarea } from "@/components/ui/form";
import { Table, TableCell, TableHead } from "@/components/ui/table";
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

  // ── Scanning view ── (shows the user what's happening at the backend
  // instead of a bare button spinner, since the scan takes a few seconds).
  if (status === "loading") {
    return (
      <div className="ui-section-enter">
        <ProcessingSteps
          title="Scanning your resume against this job"
          description="This usually takes a few seconds — keep this page open."
          ariaLabel="Scanning your resume against the job description"
          steps={[
            { label: "Reading your resume", detail: "Pulling the text, sections, and dates out of your file." },
            { label: "Checking ATS readability", detail: "Testing whether the resume-screening software recruiters use (an ATS) can read it cleanly." },
            { label: "Reading the job description", detail: "Finding the skills and keywords this specific role asks for." },
            { label: "Scoring your match", detail: "Comparing your resume to the job, skill by skill." },
          ]}
        />
      </div>
    );
  }

  // ── Form view ──
  return (
    <form onSubmit={onSubmit} className="ui-section-enter space-y-6">
      <div>
        <Label className="mb-2 block">
          Target track <span className="font-normal text-subtle">(optional)</span>
        </Label>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={category === c.id}
              onClick={() => setCategory(category === c.id ? "" : c.id)}
              className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                category === c.id
                  ? "border-brand bg-brand/15 text-brand-light"
                  : "border-ui text-muted hover:border-ui-strong hover:text-foreground"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label className="mb-2 block">Your resume</Label>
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
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors ${
            dragging ? "border-brand bg-brand/5" : "border-ui-strong bg-surface hover:border-brand/50"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          <FileUp className={`mb-2 h-6 w-6 ${dragging ? "text-brand-light" : "text-subtle"}`} aria-hidden="true" />
          {file ? (
            <p className="text-sm">
              <span className="font-medium text-brand-light">{file.name}</span>
              <span className="text-subtle"> · click to replace</span>
            </p>
          ) : (
            <>
              <p className="text-sm text-muted">Drop your resume here, or click to upload</p>
              <p className="mt-1 text-xs text-subtle">PDF or DOCX · max 5 MB</p>
            </>
          )}
        </div>
      </div>

      <div>
        <Label className="mb-2 block" htmlFor="match-jd">Job description</Label>
        <Textarea
          id="match-jd"
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          rows={7}
          placeholder="Paste the full job description you're targeting…"
          className="resize-y"
        />
      </div>

      {error && status === "error" && <Alert tone="danger">{error}</Alert>}

      <Button type="submit" variant="primary" size="lg" disabled={!canSubmit}>
        <Target className="h-4 w-4" aria-hidden="true" />
        Check my match
      </Button>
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
    <div className="ui-stagger space-y-6">
      <Card className="flex flex-col items-center gap-6 p-6 sm:flex-row sm:items-center">
        <ScoreGauge value={result.total_score} />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-subtle">vs. {result.jd_title}</p>
          <h2 className="mt-1 text-2xl font-semibold text-foreground">{result.verdict}</h2>
          <div className="mt-4 space-y-2">
            {bars.map((b) => (
              <div key={b.label}>
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>{b.label}</span>
                  <span className="tabular-nums">
                    {b.value} / {b.max}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out"
                    style={{ width: `${(b.value / b.max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Alert tone="info" title="Target: 75–85%">
        That&apos;s the range where recruiters shortlist — above ~90% often reads as keyword-stuffed.
      </Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        <SkillCard title="Matched skills" empty="No overlapping skills detected." skills={result.matched_skills} tone="ok" />
        <SkillCard title="Missing — add these" empty="Nothing missing — strong coverage!" skills={result.missing_skills} tone="warn" />
      </div>

      {result.keyword_rows && result.keyword_rows.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground">Keyword comparison</h3>
          <p className="mt-1 text-xs text-subtle">
            How often each skill from the job description appears — ATS ranking weighs frequency.
          </p>
          <div className="mt-3 overflow-x-auto">
            <Table>
              <thead>
                <tr>
                  <TableHead>Keyword</TableHead>
                  <TableHead className="text-right">In job post</TableHead>
                  <TableHead className="text-right">In your resume</TableHead>
                </tr>
              </thead>
              <tbody>
                {result.keyword_rows.map((row) => (
                  <tr key={row.keyword}>
                    <TableCell className="py-2">{row.keyword}</TableCell>
                    <TableCell className="py-2 text-right tabular-nums text-muted">{row.jd_count}</TableCell>
                    <TableCell
                      className={`py-2 text-right tabular-nums ${
                        row.resume_count === 0 ? "text-warning-light" : "text-success-light"
                      }`}
                    >
                      {row.resume_count === 0 ? "missing" : row.resume_count}
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      )}

      {projectSuggestion && (
        <ProjectGapCard suggestion={projectSuggestion} canGithub={canGithub} />
      )}

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-foreground">ATS readability</h3>
        <p className="mt-1 text-xs leading-5 text-subtle">
          An <span className="text-muted">ATS (Applicant Tracking System)</span> is the software that scans your resume before any recruiter sees it. If it can&apos;t read yours, you can be filtered out automatically — so this section checks that it can.
        </p>
        {result.ats_checks && result.ats_checks.length > 0 ? (
          <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {result.ats_checks.map((c) => (
              <li key={c.id} className="text-sm">
                {c.passed ? (
                  <span className="flex items-start gap-2 text-muted">
                    <span className="mt-0.5 text-success-light">✓</span>
                    {c.label}
                  </span>
                ) : (
                  <span className="flex items-start gap-2 text-warning-light">
                    <span className="mt-0.5">⚠</span>
                    <span>
                      {c.label}
                      {c.detail && <span className="block text-xs text-subtle">{c.detail}</span>}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : result.is_ats_friendly ? (
          <p className="mt-2 text-sm text-success-light">✓ An ATS can read your resume cleanly.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {result.ats_issues.map((issue) => (
              <li key={issue} className="flex items-start gap-2 text-sm text-warning-light">
                <span className="mt-0.5">⚠</span>
                {issue}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}

      <Card className="flex flex-col items-center gap-3 border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-foreground">
          Want this at <span className="font-semibold text-foreground">90%+</span> and ATS-perfect? Let the
          agent rewrite it for this exact job.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {canOptimize ? (
            <Button variant="primary" onClick={onOptimize} pending={optimizing} pendingLabel="Optimizing…">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Optimize my resume
            </Button>
          ) : (
            <Link href="/dashboard/billing" className={buttonStyles({ variant: "primary" })}>
              Unlock optimization
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <Button variant="ghost" onClick={onReset}>
            Check another
          </Button>
        </div>
      </Card>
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
    <Card className="border-brand/25 bg-brand/[0.06] p-5">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-brand-light" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-foreground">Portfolio project gap</h3>
        <span className="rounded-full border border-ui bg-surface-raised px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-subtle">
          Full Package
        </span>
      </div>
      <p className="mt-1.5 text-sm text-muted">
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
            <span key={s} className="rounded-full border border-warning/25 bg-warning/10 px-2.5 py-1 text-xs text-warning-light">
              {s}
            </span>
          ))}
        </div>
      )}

      {suggestion.templates.length === 0 ? (
        <p className="mt-3 text-xs text-subtle">
          We don&apos;t have a one-click project for these skills yet — build a small project that uses
          them, or let Optimize weave them into your Skills section where honest.
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {suggestion.templates.map((t) => (
              <Card key={t.id} interactive className="bg-surface-elevated p-4">
                <h4 className="text-sm font-medium text-foreground">{t.title}</h4>
                <p className="mt-1 text-xs text-muted">{t.description}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.skills.map((s) => (
                    <span
                      key={s}
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        t.covers.includes(s)
                          ? "border-success/30 bg-success/10 text-success-light"
                          : "border-ui bg-surface-raised text-subtle"
                      }`}
                    >
                      {s}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-subtle">
                  {t.fileCount} files · working code · professional README
                </p>
              </Card>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {canGithub ? (
              <Link
                href={`/dashboard/github?track=${suggestion.templates[0]?.category ?? "web_dev"}`}
                className={buttonStyles({ variant: "primary" })}
              >
                <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                Add to my GitHub
              </Link>
            ) : (
              <Link href="/dashboard/billing" className={buttonStyles({ variant: "primary" })}>
                Unlock GitHub auto-projects
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <p className="text-xs text-subtle">
              Creates a real public repo on your account — one clean commit, ready to list on this resume.
            </p>
          </div>
        </>
      )}
    </Card>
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
      ? "border-success/25 bg-success/10 text-success-light"
      : "border-warning/25 bg-warning/10 text-warning-light";
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {skills.length === 0 ? (
        <p className="mt-2 text-sm text-subtle">{empty}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {skills.map((s) => (
            <span key={s} className={`rounded-full border px-2.5 py-1 text-xs ${chip}`}>
              {s}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}
