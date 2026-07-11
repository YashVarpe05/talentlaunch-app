"use client";

import { useState } from "react";
import Link from "next/link";
import type { ApplicationKit, InterviewPrep, InterviewQuestion } from "@/lib/ai";
import type { Application, ApplicationStatus } from "@/lib/applications";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

const COLUMNS: { id: ApplicationStatus; label: string; hint: string }[] = [
  { id: "saved", label: "Saved", hint: "JDs you're targeting" },
  { id: "applied", label: "Applied", hint: "Application sent" },
  { id: "interviewing", label: "Interviewing", hint: "In process" },
  { id: "offer", label: "Offer", hint: "🎉" },
  { id: "rejected", label: "Rejected", hint: "On to the next" },
];

const STATUS_ORDER: ApplicationStatus[] = ["saved", "applied", "interviewing", "offer", "rejected"];

const categories = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

export function ApplicationBoard({
  initialApplications,
  canKit,
}: {
  initialApplications: Application[];
  canKit: boolean;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [apps, setApps] = useState<Application[]>(initialApplications);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const selected = apps.find((a) => a.id === selectedId) ?? null;

  function upsert(app: Application) {
    setApps((prev) => {
      const idx = prev.findIndex((a) => a.id === app.id);
      if (idx === -1) return [app, ...prev];
      const next = [...prev];
      next[idx] = app;
      return next;
    });
  }

  async function moveTo(app: Application, status: ApplicationStatus) {
    upsert({ ...app, status }); // optimistic
    const res = await authenticatedFetch(`/api/applications/${app.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) upsert((await res.json()).application);
    else upsert(app); // revert
  }

  async function remove(app: Application) {
    setApps((prev) => prev.filter((a) => a.id !== app.id));
    if (selectedId === app.id) setSelectedId(null);
    const res = await authenticatedFetch(`/api/applications/${app.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) upsert(app); // revert
  }

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-400/20 bg-red-400/[0.06] px-3 py-2 text-xs text-red-300/90">
          {error}
        </p>
      )}

      {/* Board */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {COLUMNS.map((col) => {
          const items = apps.filter((a) => a.status === col.id);
          return (
            <div key={col.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div className="flex items-baseline justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-foreground/50">
                  {col.label}
                </span>
                <span className="font-mono text-[10px] text-foreground/35">{items.length}</span>
              </div>
              <div className="mt-2 space-y-2">
                {items.map((app) => (
                  <ApplicationCard
                    key={app.id}
                    app={app}
                    selected={selectedId === app.id}
                    onSelect={() => setSelectedId(selectedId === app.id ? null : app.id)}
                    onMove={(dir) => {
                      const i = STATUS_ORDER.indexOf(app.status);
                      const next = STATUS_ORDER[i + dir];
                      if (next) moveTo(app, next);
                    }}
                  />
                ))}
                {items.length === 0 && (
                  <p className="px-1 py-3 text-center text-[11px] text-foreground/25">{col.hint}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add */}
      {adding ? (
        <AddForm
          onCancel={() => setAdding(false)}
          onCreated={(app) => {
            upsert(app);
            setAdding(false);
            setSelectedId(app.id);
          }}
          onError={setError}
        />
      ) : (
        <button
          onClick={() => {
            setError("");
            setAdding(true);
          }}
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
        >
          + Track a job
        </button>
      )}

      {/* Detail + kit */}
      {selected && (
        <ApplicationDetail
          key={selected.id}
          app={selected}
          canKit={canKit}
          onUpdated={upsert}
          onDelete={() => remove(selected)}
        />
      )}
    </div>
  );
}

function ApplicationCard({
  app,
  selected,
  onSelect,
  onMove,
}: {
  app: Application;
  selected: boolean;
  onSelect: () => void;
  onMove: (dir: 1 | -1) => void;
}) {
  const first = app.status === STATUS_ORDER[0];
  const last = app.status === STATUS_ORDER[STATUS_ORDER.length - 1];
  return (
    <div
      className={`rounded-xl border p-3 transition-colors ${
        selected ? "border-brand/60 bg-brand/10" : "border-white/10 bg-white/[0.03] hover:border-white/20"
      }`}
    >
      <button onClick={onSelect} className="block w-full text-left">
        <p className="truncate text-sm font-medium text-foreground/90">{app.company}</p>
        <p className="mt-0.5 truncate text-xs text-foreground/50">{app.role_title}</p>
      </button>
      <div className="mt-2 flex items-center justify-between">
        <div className="flex gap-1">
          <button
            onClick={() => onMove(-1)}
            disabled={first}
            title="Move back"
            className="rounded-md border border-white/10 px-1.5 py-0.5 text-xs text-foreground/50 hover:border-white/25 disabled:opacity-25"
          >
            ←
          </button>
          <button
            onClick={() => onMove(1)}
            disabled={last}
            title="Move forward"
            className="rounded-md border border-white/10 px-1.5 py-0.5 text-xs text-foreground/50 hover:border-white/25 disabled:opacity-25"
          >
            →
          </button>
        </div>
        <div className="flex gap-1">
          {app.kit && (
            <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] text-emerald-300/90">
              kit ✓
            </span>
          )}
          {app.interview_prep && (
            <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px] text-sky-300/90">
              prep ✓
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function AddForm({
  onCreated,
  onCancel,
  onError,
}: {
  onCreated: (app: Application) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);

  const canSubmit = company.trim() && roleTitle.trim() && jd.trim().length >= 30 && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    onError("");
    try {
      const res = await authenticatedFetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company, roleTitle, jdText: jd }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data.error ?? "Something went wrong.");
        return;
      }
      onCreated(data.application);
    } catch {
      onError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground/30 focus:border-brand/50 focus:outline-none";

  return (
    <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <p className="text-sm font-medium text-foreground/80">Track a job</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <input
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Company (e.g. Zerodha)"
          className={field}
        />
        <input
          value={roleTitle}
          onChange={(e) => setRoleTitle(e.target.value)}
          placeholder="Role (e.g. SDE 1 — Backend)"
          className={field}
        />
      </div>
      <textarea
        value={jd}
        onChange={(e) => setJd(e.target.value)}
        placeholder="Paste the full job description…"
        rows={6}
        className={`${field} mt-3 resize-y`}
      />
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={!canSubmit}
          className="rounded-full bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-white/10 px-5 py-2 text-sm text-foreground/60 hover:border-white/25"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function ApplicationDetail({
  app,
  canKit,
  onUpdated,
  onDelete,
}: {
  app: Application;
  canKit: boolean;
  onUpdated: (app: Application) => void;
  onDelete: () => void;
}) {
  const [showJd, setShowJd] = useState(false);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground/95">
            {app.company} — {app.role_title}
          </h2>
          <p className="mt-0.5 text-xs text-foreground/40">
            Added {new Date(app.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/dashboard/checker?applicationId=${encodeURIComponent(app.id)}`}
            className="rounded-full border border-brand/25 bg-brand/10 px-4 py-1.5 text-xs text-brand-light hover:border-brand/45"
          >
            Use in Resume Checker
          </Link>
          <button
            onClick={() => setShowJd((s) => !s)}
            className="rounded-full border border-white/10 px-4 py-1.5 text-xs text-foreground/60 hover:border-white/25"
          >
            {showJd ? "Hide JD" : "View JD"}
          </button>
          <button
            onClick={onDelete}
            className="rounded-full border border-red-400/20 px-4 py-1.5 text-xs text-red-300/80 hover:border-red-400/40"
          >
            Delete
          </button>
        </div>
      </div>

      {showJd && (
        <pre className="mt-4 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-black/20 p-4 text-xs leading-relaxed text-foreground/60">
          {app.jd_text}
        </pre>
      )}

      <div className="mt-6">
        {app.kit ? (
          <KitView kit={app.kit} />
        ) : (
          <KitGenerator app={app} canKit={canKit} onUpdated={onUpdated} />
        )}
      </div>

      {/* Interview Prep (Phase 8) */}
      <div className="mt-6 border-t border-white/10 pt-6">
        {app.interview_prep ? (
          <InterviewPrepView prep={app.interview_prep} />
        ) : (
          <InterviewPrepGenerator app={app} canPrep={canKit} onUpdated={onUpdated} />
        )}
      </div>
    </div>
  );
}

function InterviewPrepGenerator({
  app,
  canPrep,
  onUpdated,
}: {
  app: Application;
  canPrep: boolean;
  onUpdated: (app: Application) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [resume, setResume] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!canPrep) {
    return (
      <p className="text-xs text-foreground/45">
        <span className="font-medium text-foreground/70">Interview Prep</span> — likely questions with
        STAR answer guides for this exact JD — unlocks with any paid plan.
      </p>
    );
  }

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const res = await authenticatedFetch(`/api/applications/${app.id}/interview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText: resume, category: category || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      onUpdated(data.application);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-sm font-medium text-foreground/80">Generate Interview Prep</p>
      <p className="mt-1 text-xs text-foreground/50">
        The questions this interview is likely to ask — behavioral + technical — each with a STAR
        answer guide grounded in your resume, plus smart questions to ask them.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(category === c.id ? "" : c.id)}
            className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
              category === c.id
                ? "border-brand bg-brand/15 text-brand-light"
                : "border-white/10 text-foreground/60 hover:border-white/20"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <textarea
        value={resume}
        onChange={(e) => setResume(e.target.value)}
        placeholder="Paste your resume text here…"
        rows={7}
        className="mt-3 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground/30 focus:border-brand/50 focus:outline-none"
      />
      {error && <p className="mt-2 text-xs text-red-300/90">{error}</p>}
      <button
        onClick={generate}
        disabled={resume.trim().length < 100 || busy}
        className="mt-3 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-40"
      >
        {busy ? "Preparing…" : "Generate prep"}
      </button>
    </div>
  );
}

const KIND_STYLES: Record<InterviewQuestion["kind"], string> = {
  technical: "border-sky-400/25 bg-sky-400/10 text-sky-300/90",
  behavioral: "border-violet-400/25 bg-violet-400/10 text-violet-300/90",
  role: "border-amber-400/25 bg-amber-400/10 text-amber-300/90",
};

function InterviewPrepView({ prep }: { prep: InterviewPrep }) {
  const tabs = ["Questions", "Ask them", "Prep tips"] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]>("Questions");

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium text-foreground/80">Interview Prep</span>
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full border px-4 py-1.5 text-xs transition-colors ${
              tab === t
                ? "border-brand bg-brand/15 text-brand-light"
                : "border-white/10 text-foreground/60 hover:border-white/20"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "Questions" && (
          <div className="space-y-3">
            {prep.questions.map((q, i) => (
              <div key={i} className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-foreground/85">{q.question}</p>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${KIND_STYLES[q.kind]}`}
                  >
                    {q.kind}
                  </span>
                </div>
                <p className="mt-2 text-xs italic text-foreground/45">{q.why_asked}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/65">
                  {q.answer_guide}
                </p>
              </div>
            ))}
          </div>
        )}

        {tab === "Ask them" && (
          <ul className="space-y-2">
            {prep.questions_to_ask.map((q, i) => (
              <li
                key={i}
                className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-foreground/75"
              >
                {q}
              </li>
            ))}
          </ul>
        )}

        {tab === "Prep tips" && (
          <ul className="space-y-2">
            {prep.prep_tips.map((t, i) => (
              <li
                key={i}
                className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-foreground/75"
              >
                {t}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function KitGenerator({
  app,
  canKit,
  onUpdated,
}: {
  app: Application;
  canKit: boolean;
  onUpdated: (app: Application) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [resume, setResume] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!canKit) {
    return (
      <div className="rounded-xl border border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-foreground/80">
          Generate a full <span className="font-semibold text-white">Application Kit</span> — tailored
          resume, cover letter and form answers for this exact JD — with any paid plan.
        </p>
        <Link
          href="/dashboard/billing"
          className="mt-4 inline-block rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90"
        >
          See plans →
        </Link>
      </div>
    );
  }

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const res = await authenticatedFetch(`/api/applications/${app.id}/kit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText: resume, category: category || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      onUpdated(data.application);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-sm font-medium text-foreground/80">Generate the Application Kit</p>
      <p className="mt-1 text-xs text-foreground/50">
        Tailored resume + cover letter + answers to the standard form questions, built from your resume
        and this JD. You review and paste — we never auto-submit applications.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(category === c.id ? "" : c.id)}
            className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
              category === c.id
                ? "border-brand bg-brand/15 text-brand-light"
                : "border-white/10 text-foreground/60 hover:border-white/20"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <textarea
        value={resume}
        onChange={(e) => setResume(e.target.value)}
        placeholder="Paste your resume text here…"
        rows={7}
        className="mt-3 w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground/30 focus:border-brand/50 focus:outline-none"
      />
      {error && <p className="mt-2 text-xs text-red-300/90">{error}</p>}
      <button
        onClick={generate}
        disabled={resume.trim().length < 100 || busy}
        className="mt-3 rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-40"
      >
        {busy ? "Generating…" : "Generate kit"}
      </button>
    </div>
  );
}

function KitView({ kit }: { kit: ApplicationKit }) {
  const tabs = ["Cover letter", "Form answers", "Resume", "Highlights"] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]>("Cover letter");
  const [copied, setCopied] = useState("");

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }

  const copyBtn = (label: string, text: string) => (
    <button
      onClick={() => copy(label, text)}
      className="rounded-md border border-white/10 px-2.5 py-1 text-[11px] text-foreground/50 hover:border-white/25"
    >
      {copied === label ? "Copied ✓" : "Copy"}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full border px-4 py-1.5 text-xs transition-colors ${
              tab === t
                ? "border-brand bg-brand/15 text-brand-light"
                : "border-white/10 text-foreground/60 hover:border-white/20"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "Cover letter" && (
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex justify-end">{copyBtn("cover", kit.cover_letter)}</div>
            <pre className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground/80">
              {kit.cover_letter}
            </pre>
          </div>
        )}

        {tab === "Form answers" && (
          <div className="space-y-3">
            {kit.form_answers.map((fa, i) => (
              <div key={i} className="rounded-xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-foreground/85">{fa.question}</p>
                  {copyBtn(`fa-${i}`, fa.answer)}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/65">
                  {fa.answer}
                </p>
              </div>
            ))}
          </div>
        )}

        {tab === "Resume" && (
          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-foreground/45">
                JD-tailored resume (Markdown) — polish it further in the{" "}
                <Link href="/dashboard/resume" className="text-brand-light underline">
                  Resume editor
                </Link>
                .
              </p>
              {copyBtn("resume", kit.resume_markdown)}
            </div>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-foreground/70">
              {kit.resume_markdown}
            </pre>
          </div>
        )}

        {tab === "Highlights" && (
          <ul className="space-y-2">
            {kit.highlights.map((h, i) => (
              <li
                key={i}
                className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-foreground/75"
              >
                {h}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
