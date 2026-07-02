"use client";

import { useEffect, useState } from "react";
import { ScoreGauge } from "@/components/score-gauge";
import { PROJECT_TEMPLATES, type ProjectTemplate } from "@/lib/projects";
import type { Category } from "@/lib/ai";

type GhStatus = {
  connected: boolean;
  configured: boolean;
  revoked?: boolean;
  username?: string;
  score?: number;
  repoCount?: number;
  gaps?: string[];
};

const tracks: { id: Category; label: string }[] = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

export function GithubFlow() {
  const [status, setStatus] = useState<GhStatus | null>(null);
  const [track, setTrack] = useState<Category>("web_dev");

  useEffect(() => {
    fetch("/api/github/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ connected: false, configured: false }));
  }, []);

  if (!status) {
    return <p className="text-sm text-foreground/50">Checking your GitHub connection…</p>;
  }

  if (!status.connected) {
    return <ConnectCard configured={status.configured} revoked={status.revoked} />;
  }

  const templates = PROJECT_TEMPLATES.filter((t) => t.category === track);

  return (
    <div className="space-y-8">
      {/* Profile audit */}
      <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
        <ScoreGauge value={status.score ?? 0} />
        <div className="flex-1 text-center sm:text-left">
          <p className="text-xs uppercase tracking-wider text-foreground/40">
            github.com/{status.username} · {status.repoCount} repos
          </p>
          <h2 className="mt-1 text-2xl font-semibold">Profile score</h2>
          <ul className="mt-3 space-y-1.5">
            {(status.gaps ?? []).map((g) => (
              <li key={g} className="flex items-start gap-2 text-sm text-foreground/65">
                <span className="mt-0.5 text-amber-300">⚠</span>
                {g}
              </li>
            ))}
          </ul>
        </div>
        <DisconnectButton onDone={() => setStatus({ connected: false, configured: status.configured })} />
      </div>

      {/* Project recommendations */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">Add a portfolio project</h3>
          <div className="flex gap-2">
            {tracks.map((t) => (
              <button
                key={t.id}
                onClick={() => setTrack(t.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                  track === t.id
                    ? "border-brand bg-brand/15 text-brand-light"
                    : "border-white/10 text-foreground/60 hover:border-white/20"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {templates.map((t) => (
            <ProjectCard key={t.id} template={t} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ConnectCard({ configured, revoked }: { configured: boolean; revoked?: boolean }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center">
      {revoked && (
        <p className="mb-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Your GitHub authorization was revoked — connect again to continue.
        </p>
      )}
      <h2 className="text-xl font-semibold">Connect your GitHub</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-foreground/55">
        We score your profile the way recruiters read it, then create public portfolio repos on your
        account — professional README, working code, one clean commit.
      </p>
      <p className="mx-auto mt-2 max-w-md text-xs text-foreground/40">
        Permission requested: <code>public_repo</code> (public repositories only). Disconnect anytime.
      </p>
      {!configured && (
        <p className="mx-auto mt-4 max-w-md rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — GitHub OAuth keys aren&apos;t set, so pushes are simulated. Add{" "}
          <code>GITHUB_CLIENT_ID</code> + <code>GITHUB_CLIENT_SECRET</code> for real repos.
        </p>
      )}
      <a
        href="/api/github/connect"
        className="mt-6 inline-block rounded-full bg-brand px-6 py-3 text-sm font-medium text-white hover:bg-brand/90"
      >
        {configured ? "Connect GitHub →" : "Continue in dev mode →"}
      </a>
    </div>
  );
}

type PushState =
  | { phase: "idle" }
  | { phase: "pushing"; step: number }
  | { phase: "done"; repoUrl: string; steps: string[]; mock?: boolean }
  | { phase: "error"; message: string };

const PUSH_STEPS = ["Creating repository…", "Generating README…", "Pushing files…"];

function ProjectCard({ template }: { template: ProjectTemplate }) {
  const [state, setState] = useState<PushState>({ phase: "idle" });

  async function push() {
    setState({ phase: "pushing", step: 0 });
    const ticker = setInterval(
      () =>
        setState((s) =>
          s.phase === "pushing" ? { phase: "pushing", step: Math.min(s.step + 1, PUSH_STEPS.length - 1) } : s,
        ),
      900,
    );
    try {
      const res = await fetch("/api/github/push-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: template.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setState({ phase: "error", message: data.error ?? "Push failed." });
        return;
      }
      setState({ phase: "done", repoUrl: data.repoUrl, steps: data.steps, mock: data.mock });
    } catch {
      setState({ phase: "error", message: "Network error — please try again." });
    } finally {
      clearInterval(ticker);
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h4 className="font-medium">{template.title}</h4>
      <p className="mt-1.5 text-sm text-foreground/55">{template.description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {template.skills.map((s) => (
          <span key={s} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-foreground/60">
            {s}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-foreground/35">{template.files.length + 1} files · README included</p>

      <div className="mt-4">
        {state.phase === "idle" && (
          <button
            onClick={push}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
          >
            Create on my GitHub →
          </button>
        )}
        {state.phase === "pushing" && (
          <ul className="space-y-1 text-sm">
            {PUSH_STEPS.map((label, i) => (
              <li
                key={label}
                className={i < state.step ? "text-emerald-300" : i === state.step ? "text-foreground/80" : "text-foreground/30"}
              >
                {i < state.step ? "✓" : i === state.step ? "⋯" : "·"} {label}
              </li>
            ))}
          </ul>
        )}
        {state.phase === "done" && (
          <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/[0.07] p-3 text-sm">
            <p className="text-emerald-300">
              ✓ Repo created{state.mock ? " (simulated — dev mode)" : ""}
            </p>
            <a
              href={state.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate text-brand-light underline-offset-2 hover:underline"
            >
              {state.repoUrl}
            </a>
          </div>
        )}
        {state.phase === "error" && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
            {state.message}
            <button onClick={() => setState({ phase: "idle" })} className="ml-2 underline underline-offset-2">
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function DisconnectButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        await fetch("/api/github/disconnect", { method: "POST" });
        onDone();
      }}
      disabled={busy}
      className="self-start rounded-full border border-white/15 px-4 py-2 text-xs text-foreground/60 hover:bg-white/5 disabled:opacity-50"
    >
      {busy ? "Disconnecting…" : "Disconnect"}
    </button>
  );
}
