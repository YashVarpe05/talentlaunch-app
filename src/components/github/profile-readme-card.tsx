"use client";

import { useState } from "react";
import type { AuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Phase = "idle" | "generating" | "ready" | "pushing" | "done";

/** Generate + push the special USERNAME/USERNAME profile README from the
 *  user's real repos. Self-contained so the parent github-flow only mounts it. */
export function ProfileReadmeCard({ username, apiFetch }: { username?: string; apiFetch: AuthenticatedFetch }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [markdown, setMarkdown] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function generate() {
    setPhase("generating");
    setError("");
    try {
      const res = await apiFetch("/api/github/profile-readme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn't generate the README.");
        setPhase("idle");
        return;
      }
      setMarkdown(data.markdown);
      setPhase("ready");
    } catch {
      setError("Network error — please try again.");
      setPhase("idle");
    }
  }

  async function push() {
    setPhase("pushing");
    setError("");
    try {
      const res = await apiFetch("/api/github/profile-readme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "push", markdown }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Push failed.");
        setPhase("ready");
        return;
      }
      setRepoUrl(data.repoUrl);
      setPhase("done");
    } catch {
      setError("Network error — please try again.");
      setPhase("ready");
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Profile README</h3>
          <p className="mt-0.5 text-xs text-foreground/50">
            The <code>{username ?? "username"}/{username ?? "username"}</code> README recruiters see first on your profile — generated from your real repos.
          </p>
        </div>
        {phase === "idle" && (
          <button
            onClick={generate}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
          >
            Generate
          </button>
        )}
        {phase === "generating" && <span className="text-xs text-foreground/50">Reading your repos…</span>}
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      {(phase === "ready" || phase === "pushing") && (
        <div className="mt-4 space-y-3">
          <textarea
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] p-4 font-mono text-[13px] leading-relaxed outline-none focus:border-brand/50"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={push}
              disabled={phase === "pushing"}
              className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
            >
              {phase === "pushing" ? "Pushing…" : "Push to my GitHub profile →"}
            </button>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(markdown);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="rounded-full border border-white/15 px-4 py-2.5 text-sm text-foreground/70 hover:bg-white/5"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
            <button
              onClick={generate}
              className="text-sm text-foreground/50 hover:text-foreground"
            >
              Regenerate
            </button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.07] p-3 text-sm">
          <p className="text-emerald-300">✓ Profile README pushed to your GitHub.</p>
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 block truncate text-brand-light underline-offset-2 hover:underline"
          >
            {repoUrl}
          </a>
        </div>
      )}
    </div>
  );
}
