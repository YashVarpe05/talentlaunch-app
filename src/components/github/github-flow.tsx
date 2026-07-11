"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ScoreGauge } from "@/components/score-gauge";
import type { Category } from "@/lib/ai";
import { loadRazorpayCheckout } from "@/lib/razorpay-client";
import { useAuthenticatedFetch, type AuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { trackProductEvent } from "@/lib/product-analytics";
import { ProfileReadmeCard } from "./profile-readme-card";

/** Client-safe template metadata — the file contents stay server-side. */
export type TemplateMeta = {
  id: string;
  category: Category;
  title: string;
  description: string;
  skills: string[];
  fileCount: number;
  isAdminTemplate: boolean;
  isAssigned: boolean;
  tags: string[];
  unlock: {
    templateRef: string;
    adminTemplateId: string | null;
    requiresUnlock: boolean;
    unlocked: boolean;
    amount: number;
    currency: string;
  };
};

function priceLabel(amount: number, currency: string): string {
  if (amount <= 0) return "Free";
  if (currency === "INR") return `₹${Math.round(amount / 100).toLocaleString("en-IN")}`;
  return `${currency} ${(amount / 100).toFixed(2)}`;
}

type GhStatus = {
  connected: boolean;
  configured: boolean;
  devModeAllowed?: boolean;
  revoked?: boolean;
  cached?: boolean;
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

export function GithubFlow({
  templates,
  initialError,
  initialTrack,
}: {
  templates: TemplateMeta[];
  initialError?: string;
  initialTrack?: Category;
}) {
  const { authenticatedFetch, isLoaded, isSignedIn } = useAuthenticatedFetch();
  const [status, setStatus] = useState<GhStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [banner, setBanner] = useState(initialError ?? "");
  const [track, setTrack] = useState<Category>(initialTrack ?? "web_dev");
  const [refreshing, setRefreshing] = useState(false);
  const initialStatusRequest = useRef(false);

  // No synchronous setState before the first await — the effect below calls
  // this directly and the react-hooks/set-state-in-effect rule (rightly)
  // requires state updates to happen past an async boundary.
  const loadStatus = useCallback(async (refresh = false) => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const res = await authenticatedFetch(`/api/github/status${refresh ? "?refresh=1" : ""}`);
      const data = await res.json();
      if (!res.ok) {
        setStatusError(
          res.status === 401
            ? "Your session expired. Sign in again to continue."
            : data.error ?? "Couldn't reach GitHub — try again shortly.",
        );
        return;
      }
      setStatusError("");
      setStatus(data);
    } catch {
      setStatusError("Network error — try again.");
    } finally {
      setRefreshing(false);
    }
  }, [authenticatedFetch, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || initialStatusRequest.current) return;
    initialStatusRequest.current = true;
    void loadStatus();
  }, [isLoaded, isSignedIn, loadStatus]);

  if (isLoaded && !isSignedIn) {
    return (
      <div className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] p-5 text-sm text-amber-200">
        <p>Your session has expired.</p>
        <Link href="/sign-in" className="mt-3 inline-block font-medium text-brand-light underline underline-offset-2">
          Sign in again
        </Link>
      </div>
    );
  }

  if (!status && !statusError) {
    return <p className="text-sm text-foreground/50">Checking your GitHub connection…</p>;
  }

  return (
    <div className="space-y-6">
      {banner && (
        <p className="flex items-start justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
          {banner}
          <button onClick={() => setBanner("")} className="text-rose-300/60 hover:text-rose-200">✕</button>
        </p>
      )}

      {statusError && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-300">
          {statusError}{" "}
          <button onClick={() => loadStatus()} className="underline underline-offset-2">Retry</button>
        </p>
      )}

      {status && !status.connected && (
        <ConnectCard
          configured={status.configured}
          devModeAllowed={status.devModeAllowed !== false}
          revoked={status.revoked}
        />
      )}

      {status?.connected && (
        <>
          {/* Profile audit */}
          <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:flex-row">
            <ScoreGauge value={status.score ?? 0} />
            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs uppercase tracking-wider text-foreground/40">
                github.com/{status.username} · {status.repoCount} repos
                {status.cached && " · cached"}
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
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setRefreshing(true);
                  void loadStatus(true);
                }}
                disabled={refreshing}
                className="rounded-full border border-white/15 px-4 py-2 text-xs text-foreground/60 hover:bg-white/5 disabled:opacity-50"
              >
                {refreshing ? "Re-auditing…" : "Refresh audit"}
              </button>
              <DisconnectButton
                apiFetch={authenticatedFetch}
                onDone={() => setStatus({ connected: false, configured: status.configured })}
                onError={setStatusError}
              />
            </div>
          </div>

          {/* Profile README generator */}
          <ProfileReadmeCard username={status.username} apiFetch={authenticatedFetch} />

          {/* Project recommendations */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">Choose a project to push</h3>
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
              {templates
                .filter((t) => t.category === track)
                .map((t) => (
                  <ProjectCard key={t.id} template={t} apiFetch={authenticatedFetch} />
                ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ConnectCard({
  configured,
  devModeAllowed,
  revoked,
}: {
  configured: boolean;
  devModeAllowed: boolean;
  revoked?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center">
      {revoked && (
        <p className="mb-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Your GitHub authorization was revoked — connect again to continue.
        </p>
      )}
      <h2 className="text-xl font-semibold">Connect your GitHub</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-foreground/55">
        We generate the profile report first. Project payment happens later, only when you pick a
        project to push to your GitHub.
      </p>
      <p className="mx-auto mt-2 max-w-md text-xs text-foreground/40">
        Permission requested: <code>public_repo</code> (public repositories only). Disconnect anytime.
      </p>
      {!configured && devModeAllowed && (
        <p className="mx-auto mt-4 max-w-md rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — GitHub OAuth keys aren&apos;t set, so the connection and pushes are simulated.
          Add <code>GITHUB_CLIENT_ID</code>, <code>GITHUB_CLIENT_SECRET</code> and{" "}
          <code>TOKEN_ENCRYPTION_KEY</code> for real repos.
        </p>
      )}
      {!configured && !devModeAllowed && (
        <p className="mx-auto mt-4 max-w-md rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          GitHub connection is temporarily unavailable while OAuth is being configured.
        </p>
      )}
      {(configured || devModeAllowed) && (
        <a
        href="/api/github/connect"
        className="mt-6 inline-block rounded-full bg-brand px-6 py-3 text-sm font-medium text-white hover:bg-brand/90"
      >
        {configured ? "Connect GitHub →" : "Continue in dev mode →"}
        </a>
      )}
    </div>
  );
}

type PushState =
  | { phase: "idle" }
  | { phase: "unlocking" }
  | { phase: "pushing"; step: number }
  | { phase: "done"; repoUrl: string; mock?: boolean }
  | { phase: "error"; message: string };

const PUSH_STEPS = ["Creating repository…", "Generating README…", "Pushing files…"];

function ProjectCard({ template, apiFetch }: { template: TemplateMeta; apiFetch: AuthenticatedFetch }) {
  const [state, setState] = useState<PushState>({ phase: "idle" });
  const [unlocked, setUnlocked] = useState(!template.unlock.requiresUnlock || template.unlock.unlocked);

  async function unlock(continueToPush = false) {
    setState({ phase: "unlocking" });
    try {
      const res = await apiFetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemType: "project_unlock", templateId: template.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setState({ phase: "error", message: data.error ?? "Could not start checkout." });
        return;
      }
      if (data.unlocked || data.mock) {
        setUnlocked(true);
        trackProductEvent("project_unlocked", {
          template_id: template.id,
          amount: template.unlock.amount,
          currency: template.unlock.currency,
          mode: data.mock ? "mock" : "free",
        });
        if (continueToPush) {
          await pushUnlocked();
        } else {
          setState({ phase: "idle" });
        }
        return;
      }
      const ok = await loadRazorpayCheckout();
      if (!ok || !window.Razorpay) {
        setState({ phase: "error", message: "Could not load the payment window. Check your connection." });
        return;
      }
      const checkout = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: "Talent Launch",
        description: data.itemLabel ?? template.title,
        theme: { color: "#3d81e3" },
        handler: async (result) => {
          const verify = await apiFetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(result),
          });
          const verified = await verify.json().catch(() => ({}));
          if (verify.ok && verified.ok) {
            setUnlocked(true);
            trackProductEvent("project_unlocked", {
              template_id: template.id,
              amount: template.unlock.amount,
              currency: template.unlock.currency,
              mode: "razorpay",
            });
            if (continueToPush) {
              await pushUnlocked();
            } else {
              setState({ phase: "idle" });
            }
          } else {
            setState({ phase: "error", message: "Payment captured but unlock is pending. Refresh in a moment." });
          }
        },
      });
      checkout.open();
    } catch {
      setState({ phase: "error", message: "Something went wrong. Please try again." });
    }
  }

  async function pushUnlocked() {
    setState({ phase: "pushing", step: 0 });
    const ticker = setInterval(
      () =>
        setState((s) =>
          s.phase === "pushing" ? { phase: "pushing", step: Math.min(s.step + 1, PUSH_STEPS.length - 1) } : s,
        ),
      900,
    );
    try {
      const res = await apiFetch("/api/github/push-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: template.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requiresPayment) setUnlocked(false);
        setState({ phase: "error", message: data.error ?? "Push failed." });
        return;
      }
      setState({ phase: "done", repoUrl: data.repoUrl, mock: data.mock });
    } catch {
      setState({ phase: "error", message: "Network error — please try again." });
    } finally {
      clearInterval(ticker);
    }
  }

  async function push() {
    if (!unlocked) {
      await unlock(true);
      return;
    }
    await pushUnlocked();
  }

  return (
    <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.02] p-5">
      <h4 className="font-medium">{template.title}</h4>
      {template.isAssigned && (
        <span className="mt-2 w-fit rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-brand-light">
          Assigned project
        </span>
      )}
      {template.isAdminTemplate && !template.isAssigned && (
        <span className="mt-2 w-fit rounded-full border border-emerald-400/25 bg-emerald-400/[0.08] px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-300">
          Project library
        </span>
      )}
      <p className="mt-1.5 text-sm text-foreground/55">{template.description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {template.skills.map((s) => (
          <span key={s} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-foreground/60">
            {s}
          </span>
        ))}
        {template.tags.map((tag) => (
          <span key={tag} className="rounded-full border border-brand/20 bg-brand/5 px-2 py-0.5 text-[11px] text-brand-light/80">
            {tag}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs text-foreground/35">{template.fileCount} files · README included</p>
      {template.unlock.requiresUnlock && (
        <p className="mt-1 text-xs text-foreground/40">
          {unlocked
            ? "Unlocked for GitHub push"
            : `Payment at push · ${priceLabel(template.unlock.amount, template.unlock.currency)}`}
        </p>
      )}

      <div className="mt-4">
        {state.phase === "idle" && (
          <button
            onClick={push}
            className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
          >
            {unlocked
              ? "Create on my GitHub →"
              : template.unlock.amount > 0
                ? `Pay ${priceLabel(template.unlock.amount, template.unlock.currency)} & create →`
                : "Unlock free & create →"}
          </button>
        )}
        {state.phase === "unlocking" && <p className="text-sm text-foreground/60">Preparing project unlock...</p>}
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
            <p className="text-emerald-300">✓ Repo created{state.mock ? " (simulated — dev mode)" : ""}</p>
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

function DisconnectButton({ apiFetch, onDone, onError }: { apiFetch: AuthenticatedFetch; onDone: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        try {
          const response = await apiFetch("/api/github/disconnect", { method: "POST" });
          if (response.ok) onDone();
          else onError("GitHub could not be disconnected. Try again.");
        } catch {
          onError("Network error while disconnecting GitHub.");
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      className="rounded-full border border-white/15 px-4 py-2 text-xs text-foreground/60 hover:bg-white/5 disabled:opacity-50"
    >
      {busy ? "Disconnecting…" : "Disconnect"}
    </button>
  );
}
