"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  ExternalLink,
  FileText,
  FolderGit2,
  GitBranch,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  Unplug,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/lib/ai";
import { loadRazorpayCheckout } from "@/lib/razorpay-client";
import { useAuthenticatedFetch, type AuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { trackProductEvent } from "@/lib/product-analytics";
import type { GithubProjectVerification } from "@/lib/github-project-verification-contract";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, EmptyState, ProcessingState, Progress } from "@/components/ui/feedback";
import { ProfileReadmeCard } from "./profile-readme-card";
import { GithubResumeReview } from "./github-resume-review";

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

const auditSignals: { icon: LucideIcon; title: string; description: string }[] = [
  { icon: FolderGit2, title: "Original repositories", description: "Enough inspectable work to support your claimed skills." },
  { icon: FileText, title: "README coverage", description: "Whether recent projects explain their purpose and setup." },
  { icon: Code2, title: "Technical range", description: "The visible language and stack diversity across projects." },
  { icon: RefreshCw, title: "Recent activity", description: "Whether your public work shows current, maintained evidence." },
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
  const [evidenceRevision, setEvidenceRevision] = useState(0);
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

  const evidenceUpdated = useCallback(() => {
    setEvidenceRevision((revision) => revision + 1);
    setRefreshing(true);
    void loadStatus(true);
  }, [loadStatus]);

  if (isLoaded && !isSignedIn) {
    return (
      <Alert tone="warning" title="Your session has expired">
        <p>Sign in again before connecting or changing your GitHub evidence.</p>
        <Link href="/sign-in" className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-3" })}>
          Sign in again
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </Alert>
    );
  }

  if (!status && !statusError) {
    return (
      <ProcessingState
        title="Checking your GitHub connection"
        description="Confirming access before loading your repository evidence."
        detail="No profile or repository changes are made during this check."
        ariaLabel="Checking your GitHub connection"
      />
    );
  }

  const visibleTemplates = templates.filter((template) => template.category === track);

  return (
    <div className="ui-stagger space-y-8" data-testid="github-evidence-workspace">
      {banner && (
        <Alert tone="danger" title="GitHub could not finish that request">
          <div className="flex items-start justify-between gap-3">
            <p>{banner}</p>
            <Button variant="ghost" size="icon" onClick={() => setBanner("")} aria-label="Dismiss GitHub error" className="-mr-2 -mt-2">
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </Alert>
      )}

      {statusError && (
        <Alert tone="warning" title="GitHub evidence is temporarily unavailable">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{statusError} Your saved TalentLaunch data remains unchanged.</p>
            <Button variant="secondary" size="sm" onClick={() => void loadStatus()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        </Alert>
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
          <EvidenceOverview
            status={status}
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadStatus(true);
            }}
            disconnect={
              <DisconnectButton
                apiFetch={authenticatedFetch}
                onDone={() => setStatus({ connected: false, configured: status.configured })}
                onError={setStatusError}
              />
            }
          />

          <GithubResumeReview key={evidenceRevision} apiFetch={authenticatedFetch} />

          <ProfileReadmeCard username={status.username} apiFetch={authenticatedFetch} />

          <section aria-labelledby="github-project-library" data-testid="github-project-library">
            <div className="flex flex-col gap-4 border-b border-ui pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
                  <FolderGit2 className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="github-project-library" className="text-lg font-semibold text-foreground">Build missing evidence</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
                    Choose a role-aligned project only when your current repositories do not already prove the skill.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 rounded-lg border border-ui bg-surface p-1" role="group" aria-label="Project track">
                {tracks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTrack(t.id)}
                    aria-pressed={track === t.id}
                    className={`min-h-11 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 motion-reduce:transition-none sm:min-h-9 sm:px-3 ${
                      track === t.id
                        ? "bg-surface-raised text-foreground shadow-sm"
                        : "text-muted hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {visibleTemplates.length ? (
              <div className="mt-5 grid items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="github-project-grid">
                {visibleTemplates.map((template) => (
                  <ProjectCard
                    key={template.id}
                    template={template}
                    apiFetch={authenticatedFetch}
                    onEvidenceUpdated={evidenceUpdated}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                className="mt-5"
                icon={<Code2 className="h-5 w-5" />}
                title="No projects in this track yet"
                description="Choose another track. Your existing GitHub evidence remains unchanged."
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}

function EvidenceOverview({
  status,
  refreshing,
  onRefresh,
  disconnect,
}: {
  status: GhStatus;
  refreshing: boolean;
  onRefresh: () => void;
  disconnect: ReactNode;
}) {
  const score = Math.max(0, Math.min(100, status.score ?? 0));
  const gaps = status.gaps ?? [];

  return (
    <section
      className="overflow-hidden rounded-lg border border-ui bg-surface"
      aria-labelledby="github-evidence-overview"
      data-testid="github-evidence-overview"
    >
      <div className="grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="border-b border-ui p-5 sm:p-6 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-success-light">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Connected source
            </span>
            {status.cached && <span className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-[11px] text-subtle">Cached audit</span>}
          </div>

          <div className="mt-5 flex items-end justify-between gap-5">
            <div>
              <p className="text-xs font-medium text-muted">Profile evidence score</p>
              <p className="mt-1 text-4xl font-semibold tabular-nums text-foreground">
                {score}<span className="ml-1 text-base font-medium text-subtle">/100</span>
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-foreground" aria-hidden="true">
              <GitBranch className="h-5 w-5" />
            </span>
          </div>
          <Progress value={score} ariaLabel={`GitHub profile evidence score ${score} out of 100`} className="mt-4" />

          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ui bg-ui">
            <div className="bg-surface-raised p-3">
              <dt className="text-[11px] text-subtle">Account</dt>
              <dd className="mt-1 truncate text-sm font-medium text-foreground" title={status.username}>@{status.username ?? "GitHub"}</dd>
            </div>
            <div className="bg-surface-raised p-3">
              <dt className="text-[11px] text-subtle">Original repositories</dt>
              <dd className="mt-1 text-sm font-medium tabular-nums text-foreground">{status.repoCount ?? 0}</dd>
            </div>
          </dl>
        </div>

        <div className="flex min-w-0 flex-col p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-warning/30 bg-warning/8 text-warning-light" aria-hidden="true">
              <TriangleAlert className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-warning-light">Highest-priority evidence gap</p>
              <h2 id="github-evidence-overview" className="mt-1 text-lg font-semibold leading-7 text-foreground">
                {gaps[0] ?? "Your public work has a solid foundation."}
              </h2>
            </div>
          </div>

          {gaps.length > 1 && (
            <ul className="mt-5 grid gap-2 sm:grid-cols-2" aria-label="Additional GitHub evidence priorities">
              {gaps.slice(1).map((gap) => (
                <li key={gap} className="flex items-start gap-2 border-l border-ui pl-3 text-xs leading-5 text-muted">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
                  {gap}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-auto flex flex-col items-start gap-2 pt-6 sm:flex-row sm:flex-wrap sm:items-center">
            <Button variant="secondary" size="sm" pending={refreshing} pendingLabel="Refreshing audit" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh audit
            </Button>
            {disconnect}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-ui bg-surface-raised/55 px-5 py-3 text-xs leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>GitHub supports your career evidence; your Base Resume remains the authored source of truth.</span>
        <Link href="/dashboard/career" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:min-h-0">
          Review Career Mission
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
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
    <Card as="section" className="overflow-hidden" data-testid="github-connect-card">
      <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]">
        <div className="p-5 sm:p-8">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-ui bg-surface-raised text-foreground" aria-hidden="true">
            <GitBranch className="h-5 w-5" />
          </span>
          <p className="mt-5 font-mono text-[10px] font-medium uppercase text-brand-light">Optional evidence source</p>
          <h2 className="mt-2 text-xl font-semibold text-foreground sm:text-2xl">Connect your public GitHub work</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            TalentLaunch audits the proof recruiters can inspect, then shows the smallest evidence gap worth addressing. Nothing is pushed without your action.
          </p>

          {revoked && (
            <Alert tone="warning" title="GitHub access was revoked" className="mt-5">
              Connect again to refresh your public repository evidence.
            </Alert>
          )}
          {!configured && devModeAllowed && (
            <Alert tone="info" title="Development preview" className="mt-5">
              OAuth keys are not configured, so connection and repository pushes are simulated locally.
            </Alert>
          )}
          {!configured && !devModeAllowed && (
            <Alert tone="warning" title="Connection temporarily unavailable" className="mt-5">
              GitHub OAuth is still being configured. Your existing TalentLaunch data is unaffected.
            </Alert>
          )}

          <div className="mt-5 flex items-start gap-2 text-xs leading-5 text-subtle">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            <p>
              Permission requested: <code className="text-muted">public_repo</code>, limited to public repositories. Disconnect at any time.
            </p>
          </div>

          {(configured || devModeAllowed) && (
            <a href="/api/github/connect" className={buttonStyles({ variant: "primary", size: "lg", className: "mt-6" })}>
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              {configured ? "Connect GitHub" : "Continue in preview mode"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>

        <aside className="border-t border-ui bg-surface-raised/65 p-5 sm:p-8 lg:border-l lg:border-t-0" aria-label="GitHub audit coverage">
          <h3 className="text-sm font-semibold text-foreground">What the audit checks</h3>
          <p className="mt-1 text-xs leading-5 text-muted">A mechanical review of public repository signals, not a hiring prediction.</p>
          <ul className="mt-5 space-y-4">
            {auditSignals.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface text-subtle" aria-hidden="true">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-medium text-foreground">{title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
      <div className="border-t border-ui bg-surface-raised/40 px-5 py-3 text-xs leading-5 text-muted sm:px-8">
        GitHub is supporting proof, not a requirement. Your Base Resume remains your authored career record.
      </div>
    </Card>
  );
}

type PushState =
  | { phase: "idle" }
  | { phase: "unlocking" }
  | { phase: "pushing"; step: number }
  | { phase: "done"; repoUrl: string; projectId: string | null; mock?: boolean }
  | { phase: "error"; message: string };

const PUSH_STEPS = ["Creating repository…", "Generating README…", "Pushing files…"];

function ProjectCard({
  template,
  apiFetch,
  onEvidenceUpdated,
}: {
  template: TemplateMeta;
  apiFetch: AuthenticatedFetch;
  onEvidenceUpdated: () => void;
}) {
  const [state, setState] = useState<PushState>({ phase: "idle" });
  const [unlocked, setUnlocked] = useState(!template.unlock.requiresUnlock || template.unlock.unlocked);
  const [verification, setVerification] = useState<GithubProjectVerification | null>(null);
  const [verificationError, setVerificationError] = useState("");
  const [verifying, setVerifying] = useState(false);

  async function verifyCreatedProject(projectId: string) {
    setVerifying(true);
    setVerificationError("");
    try {
      const response = await apiFetch(`/api/github/project-verification?projectId=${encodeURIComponent(projectId)}`);
      const payload = await response.json().catch(() => ({})) as {
        data?: GithubProjectVerification;
        detail?: string;
        error?: string;
      };
      if (!response.ok || !payload.data) {
        setVerificationError(payload.detail ?? payload.error ?? "Repository evidence could not be verified yet.");
        return;
      }
      setVerification(payload.data);
    } catch {
      setVerificationError("Network error while verifying repository evidence.");
    } finally {
      setVerifying(false);
      onEvidenceUpdated();
    }
  }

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
      const projectId = typeof data.projectId === "string" ? data.projectId : null;
      setState({ phase: "done", repoUrl: data.repoUrl, projectId, mock: data.mock });
      if (projectId) {
        await verifyCreatedProject(projectId);
      } else {
        setVerificationError("The repository was created, but its saved evidence could not be loaded. Refresh your GitHub audit before trying another creation.");
        onEvidenceUpdated();
      }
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
    <Card as="article" interactive className="flex min-h-[360px] flex-col p-5" data-testid="github-project-card">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-subtle" aria-hidden="true">
          <Code2 className="h-4 w-4" />
        </span>
        <div className="flex flex-wrap justify-end gap-1.5">
          {template.isAssigned && (
            <span className="inline-flex items-center gap-1 rounded-md border border-brand/30 bg-brand/10 px-2 py-1 text-[10px] font-medium uppercase text-brand-light">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Assigned
            </span>
          )}
          {template.isAdminTemplate && !template.isAssigned && (
            <span className="rounded-md border border-success/30 bg-success/8 px-2 py-1 text-[10px] font-medium uppercase text-success-light">
              Project library
            </span>
          )}
        </div>
      </div>

      <h3 className="mt-4 text-base font-semibold leading-6 text-foreground">{template.title}</h3>
      <p className="mt-1.5 text-sm leading-6 text-muted">{template.description}</p>

      <div className="mt-4 flex flex-wrap gap-1.5" aria-label="Project skills and tags">
        {template.skills.map((s) => (
          <span key={s} className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-[11px] text-muted">
            {s}
          </span>
        ))}
        {template.tags.map((tag) => (
          <span key={tag} className="rounded-md border border-brand/25 bg-brand/8 px-2 py-1 text-[11px] text-brand-light">
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-auto pt-5">
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-ui pt-4 text-xs text-subtle">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {template.fileCount} files, README included
          </span>
          {template.unlock.requiresUnlock && (
            <span className="inline-flex items-center gap-1.5">
              <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
              {unlocked ? "Unlocked" : `Unlock at push: ${priceLabel(template.unlock.amount, template.unlock.currency)}`}
            </span>
          )}
        </div>

        <div className="mt-4 min-h-11" aria-live="polite">
        {state.phase === "idle" && (
          <Button variant="primary" size="md" onClick={() => void push()} className="w-full sm:w-auto">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            {unlocked
              ? "Create on GitHub"
              : template.unlock.amount > 0
                ? `Pay ${priceLabel(template.unlock.amount, template.unlock.currency)} and create`
                : "Unlock free and create"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
        {state.phase === "unlocking" && (
          <p className="flex min-h-11 items-center gap-2 text-sm text-muted" role="status">
            <LoaderCircle className="h-4 w-4 animate-spin text-brand-light motion-reduce:animate-none" aria-hidden="true" />
            Preparing project unlock...
          </p>
        )}
        {state.phase === "pushing" && (
          <ul className="space-y-2 text-xs" aria-label="Repository creation progress">
            {PUSH_STEPS.map((label, i) => (
              <li
                key={label}
                className={`flex items-center gap-2 ${i < state.step ? "text-success-light" : i === state.step ? "text-foreground" : "text-subtle"}`}
              >
                {i < state.step ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : i === state.step ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                )}
                {label}
              </li>
            ))}
          </ul>
        )}
        {state.phase === "done" && (
          <RepositoryVerification
            repoUrl={state.repoUrl}
            projectId={state.projectId}
            mock={state.mock}
            verification={verification}
            error={verificationError}
            verifying={verifying}
            onRetry={state.projectId ? () => void verifyCreatedProject(state.projectId!) : undefined}
          />
        )}
        {state.phase === "error" && (
          <Alert tone="danger" title="Repository creation stopped">
            <p>{state.message}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setVerification(null);
                setVerificationError("");
                setState({ phase: "idle" });
              }}
              className="mt-2"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </Alert>
        )}
        </div>
      </div>
    </Card>
  );
}

function RepositoryVerification({
  repoUrl,
  projectId,
  mock,
  verification,
  error,
  verifying,
  onRetry,
}: {
  repoUrl: string;
  projectId: string | null;
  mock?: boolean;
  verification: GithubProjectVerification | null;
  error: string;
  verifying: boolean;
  onRetry?: () => void;
}) {
  const title = verification?.mode === "preview"
    ? "Preview checks complete"
    : verification?.status === "verified"
      ? "Repository evidence verified"
      : verification?.status === "attention"
        ? "Repository needs attention"
        : "Repository created";

  return (
    <div className="border-t border-success/30 pt-4" data-testid="github-project-verification">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-success/30 bg-success/8 text-success-light" aria-hidden="true">
          <CheckCircle2 className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex max-w-full items-center gap-1.5 break-all text-xs text-brand-light hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55"
          >
            {repoUrl}
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      {verifying && (
        <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted" role="status">
          <LoaderCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-brand-light motion-reduce:animate-none" aria-hidden="true" />
          Verifying the public repository, README, expected files, and activity. This read-only check cannot create another repository.
        </p>
      )}

      {error && !verifying && (
        <div className="mt-4 border-l-2 border-warning/50 pl-3 text-xs leading-5 text-muted" role="status">
          <p>{error}</p>
          {onRetry && projectId && (
            <Button variant="secondary" size="sm" onClick={onRetry} className="mt-3">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Verify again
            </Button>
          )}
        </div>
      )}

      {verification && !verifying && (
        <div className="mt-4" data-testid="github-project-verification-result">
          {verification.mode === "preview" && (
            <p className="mb-3 text-xs leading-5 text-muted">
              Development preview confirms the simulated files only. It is not a claim that a public GitHub repository exists.
            </p>
          )}
          <ul className="divide-y divide-ui border-y border-ui" aria-label="Repository evidence checks">
            {verification.checks.map((check) => {
              const CheckIcon = check.status === "pass" ? CheckCircle2 : check.status === "attention" ? TriangleAlert : LoaderCircle;
              return (
                <li key={check.id} className="flex items-start gap-2.5 py-2.5 text-xs leading-5">
                  <CheckIcon
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${check.status === "pass" ? "text-success-light" : check.status === "attention" ? "text-warning-light" : "text-subtle"}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <strong className="block font-medium text-foreground">{check.label}</strong>
                    <span className="text-muted">{check.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>

          {verification.skills.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] font-medium uppercase text-subtle">Skills evidenced</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {verification.skills.map((skill) => (
                  <span key={skill} className="rounded-md border border-ui bg-surface-raised px-2 py-1 text-[11px] text-muted">{skill}</span>
                ))}
              </div>
            </div>
          )}

          <p className="mt-3 text-xs leading-5 text-muted">
            {verification.syncStatus === "complete"
              ? "Career evidence refreshed. Your Base Resume was not edited."
              : verification.syncStatus === "resume_required"
                ? "Repository evidence is ready. Add a Base Resume before preparing a grounded Resume review."
                : "Repository checks finished, but Career evidence still needs a refresh."}
          </p>

          <VerificationAction verification={verification} repoUrl={repoUrl} onRetry={onRetry} />
        </div>
      )}

      {!projectId && !error && !verifying && (
        <p className="mt-4 text-xs leading-5 text-muted">
          {mock ? "Preview creation completed" : "Repository creation completed"}, but verification requires a saved project record.
        </p>
      )}
    </div>
  );
}

function VerificationAction({
  verification,
  repoUrl,
  onRetry,
}: {
  verification: GithubProjectVerification;
  repoUrl: string;
  onRetry?: () => void;
}) {
  if (verification.status === "pending" || verification.syncStatus === "pending") {
    return onRetry ? (
      <Button variant="primary" size="sm" onClick={onRetry} className="mt-4">
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Verify again
      </Button>
    ) : null;
  }
  if (verification.status === "attention") {
    return (
    <a
      href={repoUrl}
      target="_blank"
      rel="noreferrer"
      className={buttonStyles({ variant: "primary", size: "sm", className: "mt-4" })}
    >
      Open repository
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
    );
  }
  if (verification.syncStatus === "resume_required") {
    return (
      <Link href="/dashboard/resume-checker" className={buttonStyles({ variant: "primary", size: "sm", className: "mt-4" })}>
        Add Base Resume
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    );
  }
  if (verification.recommendationId) {
    return (
      <Link
        href={{ pathname: "/dashboard/builder", query: { githubRecommendationId: verification.recommendationId } }}
        className={buttonStyles({ variant: "primary", size: "sm", className: "mt-4" })}
      >
        Review Resume evidence
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link href="/dashboard/career" className={buttonStyles({ variant: "primary", size: "sm", className: "mt-4" })}>
      Review Career Mission
      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </Link>
  );
}

function DisconnectButton({ apiFetch, onDone, onError }: { apiFetch: AuthenticatedFetch; onDone: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="danger"
      size="sm"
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
      pending={busy}
      pendingLabel="Disconnecting"
    >
      <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
      Disconnect
    </Button>
  );
}
