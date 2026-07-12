"use client";

import { useState } from "react";
import {
  Activity,
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Download,
  Gauge,
  LoaderCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { Alert, Progress } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card, StatCard } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form";
import {
  CANDIDATE_SHARE_SCOPES,
  RECRUITER_CANDIDATE_STAGES,
  RECRUITER_ROLES,
  type CandidateShareScopes,
  type RecruiterRole,
} from "@/lib/recruiter-contract";
import type {
  RecruiterCandidateDetail,
  RecruiterJob,
  RecruiterWorkspaceState,
} from "@/lib/recruiter-workspace";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope<T> = { data?: T; detail?: string; error?: string };
type Tab =
  | "overview"
  | "jobs"
  | "pipeline"
  | "candidates"
  | "team"
  | "analytics";
const TABS: Tab[] = [
  "overview",
  "jobs",
  "pipeline",
  "candidates",
  "team",
  "analytics",
];

export function RecruiterWorkspace({
  initialState,
  initialView,
}: {
  initialState: RecruiterWorkspaceState;
  initialView?: string;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [state, setState] = useState(initialState);
  const [tab, setTab] = useState<Tab>(
    TABS.includes(initialView as Tab) ? (initialView as Tab) : "overview",
  );
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(
    null,
  );
  const [detail, setDetail] = useState<RecruiterCandidateDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function request<T>(url: string, init?: RequestInit) {
    const response = await authenticatedFetch(url, init);
    const payload = (await response.json()) as Envelope<T>;
    if (!response.ok || !payload.data)
      throw new Error(
        payload.detail ?? payload.error ?? "Request could not be completed.",
      );
    return payload.data;
  }
  async function mutateWorkspace(
    url: string,
    body: Record<string, unknown>,
    method = "POST",
    key = "mutation",
  ) {
    setBusy(key);
    setError("");
    try {
      const next = await request<RecruiterWorkspaceState>(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setState(next);
      return next;
    } catch (cause) {
      setError(message(cause));
      return null;
    } finally {
      setBusy(null);
    }
  }
  async function openCandidate(id: string) {
    setTab("candidates");
    setSelectedCandidateId(id);
    setBusy("candidate");
    setError("");
    try {
      setDetail(
        await request<RecruiterCandidateDetail>(
          `/api/v1/recruiter/candidates/${id}`,
        ),
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }
  async function candidateAction(path: string, body?: Record<string, unknown>) {
    if (!selectedCandidateId) return;
    setBusy(path);
    setError("");
    try {
      const next = await request<RecruiterCandidateDetail>(
        `/api/v1/recruiter/candidates/${selectedCandidateId}/${path}`,
        {
          method: "POST",
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      setDetail(next);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }
  async function requestConsent(body: Record<string, unknown>) {
    setBusy("invite");
    setError("");
    try {
      await request("/api/v1/recruiter/candidate-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setState(
        await request<RecruiterWorkspaceState>(
          `/api/v1/recruiter/workspace?workspace=${state.workspace!.id}`,
        ),
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }
  async function downloadResume() {
    if (!selectedCandidateId) return;
    setBusy("resume-download");
    setError("");
    try {
      const value = await request<{ signedUrl: string }>(
        `/api/v1/recruiter/candidates/${selectedCandidateId}/resume-download`,
        { method: "POST" },
      );
      window.location.assign(value.signedUrl);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(null);
    }
  }
  if (!state.ready)
    return (
      <div className="mx-auto max-w-2xl py-12">
        <h1 className="mb-5 text-2xl font-semibold">Recruiter Workspace</h1>
        <Alert tone="warning" title="Database is not ready">
          Apply <code>{state.migration}</code>, reload PostgREST, then return
          here.
        </Alert>
      </div>
    );
  if (!state.workspace)
    return (
      <RecruiterOnboarding
        busy={busy === "onboarding"}
        error={error}
        onCreate={(body) =>
          mutateWorkspace(
            "/api/v1/recruiter/workspace",
            body,
            "POST",
            "onboarding",
          )
        }
      />
    );
  const can = (permission: string) =>
    state.permissions.includes(permission as never);
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-brand-light" />
            <h1 className="text-2xl font-semibold">
              {state.organization?.name}
            </h1>
            <span className="rounded border border-ui px-2 py-0.5 text-[10px] uppercase text-subtle">
              {state.currentMember?.role.replaceAll("_", " ")}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {state.workspace.name} · consent-based hiring intelligence
          </p>
          {state.availableWorkspaces.length > 1 && (
            <Select
              aria-label="Active recruiter workspace"
              className="mt-3 w-auto"
              value={state.workspace.id}
              onChange={(event) =>
                window.location.assign(
                  `/recruiter?workspace=${event.target.value}`,
                )
              }
            >
              {state.availableWorkspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.organizationName} / {item.name}
                </option>
              ))}
            </Select>
          )}
        </div>
      </header>
      {error && <Alert tone="danger">{error}</Alert>}
      <Summary state={state} />
      <nav
        className="flex gap-1 overflow-x-auto border-b border-ui"
        aria-label="Recruiter workspace views"
      >
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={`shrink-0 border-b-2 px-4 py-2.5 text-sm capitalize ${tab === item ? "border-brand text-brand-light" : "border-transparent text-muted hover:text-foreground"}`}
          >
            {item}
          </button>
        ))}
      </nav>
      {tab === "overview" && <Overview state={state} onTab={setTab} />}
      {tab === "jobs" && (
        <Jobs
          state={state}
          canWrite={can("jobs:write")}
          busy={busy}
          onCreate={(body) =>
            mutateWorkspace("/api/v1/recruiter/jobs", body, "POST", "job")
          }
          onStatus={(jobId, status) =>
            mutateWorkspace(
              `/api/v1/recruiter/jobs/${jobId}`,
              { status },
              "PATCH",
              jobId,
            )
          }
        />
      )}
      {tab === "pipeline" && (
        <Pipeline
          state={state}
          canMove={can("candidates:move")}
          busy={busy}
          onOpen={openCandidate}
          onMove={(candidateId, stage) =>
            mutateWorkspace(
              `/api/v1/recruiter/candidates/${candidateId}`,
              { stage },
              "PATCH",
              candidateId,
            )
          }
        />
      )}
      {tab === "candidates" && (
        <Candidates
          state={state}
          canInvite={can("candidates:invite")}
          busy={busy}
          selectedId={selectedCandidateId}
          detail={detail}
          onInvite={requestConsent}
          onOpen={openCandidate}
          onMatch={() => candidateAction("match")}
          onDownload={downloadResume}
          onTags={(tags) => candidateAction("tags", { tags })}
          onComment={(body) => candidateAction("comments", { body })}
          onReview={(body) => candidateAction("reviews", body)}
        />
      )}
      {tab === "team" && (
        <Team
          state={state}
          canManage={can("members:manage")}
          busy={busy}
          onInvite={(body) =>
            mutateWorkspace("/api/v1/recruiter/members", body, "POST", "member")
          }
        />
      )}
      {tab === "analytics" && <Analytics state={state} />}
    </div>
  );
}

function RecruiterOnboarding({
  busy,
  error,
  onCreate,
}: {
  busy: boolean;
  error: string;
  onCreate: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const [organizationName, setOrganizationName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("Hiring Team");
  return (
    <div className="mx-auto max-w-2xl py-12">
      <div className="text-center">
        <Building2 className="mx-auto h-10 w-10 text-brand-light" />
        <h1 className="mt-4 text-3xl font-semibold">
          Create your recruiter workspace
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Set up a company hiring space with isolated roles, explicit candidate
          consent, and explainable evidence matching.
        </p>
      </div>
      {error && (
        <Alert tone="danger" className="mt-5">
          {error}
        </Alert>
      )}
      <form
        className="mt-8 rounded-lg border border-ui bg-surface p-6 shadow-card"
        onSubmit={(event) => {
          event.preventDefault();
          onCreate({ organizationName, workspaceName });
        }}
      >
        <Label htmlFor="organization-name">Organization</Label>
        <Input
          id="organization-name"
          value={organizationName}
          onChange={(event) => setOrganizationName(event.target.value)}
          minLength={2}
          maxLength={160}
          placeholder="Acme Labs"
          required
        />
        <Label htmlFor="workspace-name" className="mt-4">
          Workspace
        </Label>
        <Input
          id="workspace-name"
          value={workspaceName}
          onChange={(event) => setWorkspaceName(event.target.value)}
          minLength={2}
          maxLength={160}
          required
        />
        <Button
          className="mt-6 w-full"
          variant="primary"
          size="lg"
          type="submit"
          disabled={busy}
        >
          {busy ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          {busy ? "Creating workspace" : "Create workspace"}
        </Button>
      </form>
    </div>
  );
}
function Summary({ state }: { state: RecruiterWorkspaceState }) {
  const a = state.analytics;
  return (
    <section
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"
      aria-label="Hiring summary"
    >
      <StatCard
        label="Open roles"
        value={a.openRoles}
        detail={`${state.jobs.length} total roles`}
        icon={<BriefcaseBusiness className="h-4 w-4" />}
      />
      <StatCard
        label="Candidates"
        value={a.candidates}
        detail={`${a.consentPending} awaiting consent`}
        icon={<UsersRound className="h-4 w-4" />}
      />
      <StatCard
        label="Shortlisted"
        value={a.shortlisted}
        detail="human reviewed"
        icon={<CheckCircle2 className="h-4 w-4" />}
      />
      <StatCard
        label="Interviews"
        value={a.interviews}
        detail={`${a.interviewPassRate}% positive reviews`}
        icon={<MessageSquareText className="h-4 w-4" />}
      />
      <StatCard
        label="Offers"
        value={a.offers}
        detail={`${a.offerAcceptanceRate}% acceptance`}
        icon={<Activity className="h-4 w-4" />}
      />
      <StatCard
        label="Hires"
        value={a.hires}
        detail={
          a.timeToHireDays == null
            ? "No completed hire cycle"
            : `${a.timeToHireDays} day average`
        }
        icon={<Gauge className="h-4 w-4" />}
      />
    </section>
  );
}
function Overview({
  state,
  onTab,
}: {
  state: RecruiterWorkspaceState;
  onTab: (tab: Tab) => void;
}) {
  return (
    <section className="grid gap-7 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
      <div>
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-semibold">Active hiring</h2>
            <p className="mt-1 text-xs text-subtle">
              Open roles and recent candidate activity.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => onTab("jobs")}>
            All jobs <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="mt-3 divide-y divide-ui border-y border-ui">
          {state.jobs
            .filter((job) => ["open", "paused"].includes(job.status))
            .slice(0, 8)
            .map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between gap-4 py-4"
              >
                <div>
                  <p className="text-sm font-medium">{job.title}</p>
                  <p className="mt-1 text-xs text-subtle">
                    {job.department ?? "General"} ·{" "}
                    {job.location ?? "Location flexible"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">
                    {
                      state.candidates.filter(
                        (candidate) => candidate.jobId === job.id,
                      ).length
                    }
                  </p>
                  <p className="text-[10px] text-subtle">candidates</p>
                </div>
              </div>
            ))}
          {!state.jobs.length && (
            <p className="py-8 text-center text-sm text-subtle">
              Create a role to start hiring.
            </p>
          )}
        </div>
      </div>
      <div>
        <h2 className="font-semibold">Privacy controls</h2>
        <div className="mt-3 border-y border-ui py-4 text-sm leading-6 text-muted">
          <p>Candidate evidence appears only after explicit approval.</p>
          <p className="mt-3">
            Every candidate view and match refresh creates an access audit
            record.
          </p>
          <p className="mt-3">
            Match scores assist human review and never reject candidates
            automatically.
          </p>
        </div>
        <Button
          className="mt-4"
          variant="secondary"
          onClick={() => onTab("candidates")}
        >
          Invite candidate
        </Button>
      </div>
    </section>
  );
}

function Jobs({
  state,
  canWrite,
  busy,
  onCreate,
  onStatus,
}: {
  state: RecruiterWorkspaceState;
  canWrite: boolean;
  busy: string | null;
  onCreate: (body: Record<string, unknown>) => Promise<unknown>;
  onStatus: (id: string, status: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section id="jobs">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">Jobs</h2>
          <p className="mt-1 text-xs text-subtle">
            Structured roles with generated requirements and interview guidance.
          </p>
        </div>
        {canWrite && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setOpen((value) => !value)}
          >
            <Plus className="h-4 w-4" />
            Create job
          </Button>
        )}
      </div>
      {open && (
        <JobForm
          busy={busy === "job"}
          workspaceId={state.workspace!.id}
          members={state.members.filter(
            (member) =>
              ["owner", "workspace_admin", "hiring_manager"].includes(
                member.role,
              ) && member.status === "active",
          )}
          onSubmit={async (body) => {
            const result = await onCreate(body);
            if (result) setOpen(false);
          }}
        />
      )}
      <div className="mt-5 divide-y divide-ui border-y border-ui">
        {state.jobs.map((job) => (
          <div
            key={job.id}
            className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium">{job.title}</h3>
                <span className="rounded border border-ui px-1.5 py-0.5 text-[9px] uppercase text-subtle">
                  {job.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-subtle">
                {job.department ?? "General"} ·{" "}
                {job.employmentType ?? "Employment type open"} ·{" "}
                {job.location ?? "Location flexible"}
              </p>
              {job.hiringManagerMemberId && (
                <p className="mt-1 text-xs text-subtle">
                  Hiring manager:{" "}
                  {state.members.find(
                    (member) => member.id === job.hiringManagerMemberId,
                  )?.name ?? "Assigned team member"}
                </p>
              )}
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted">
                {job.description}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {job.skills.slice(0, 8).map((skill) => (
                  <span
                    key={skill}
                    className="rounded bg-surface-raised px-2 py-1 text-[10px] text-muted"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
            <span className="text-xs text-subtle">
              {
                state.candidates.filter(
                  (candidate) => candidate.jobId === job.id,
                ).length
              }{" "}
              candidates
            </span>
            {canWrite && (
              <Select
                aria-label={`Status for ${job.title}`}
                value={job.status}
                onChange={(event) => onStatus(job.id, event.target.value)}
                disabled={busy === job.id}
                className="w-32"
              >
                <option value="draft">Draft</option>
                <option value="open">Open</option>
                <option value="paused">Paused</option>
                <option value="closed">Closed</option>
                <option value="archived">Archived</option>
              </Select>
            )}
          </div>
        ))}
        {!state.jobs.length && (
          <p className="py-10 text-center text-sm text-subtle">
            No jobs created.
          </p>
        )}
      </div>
    </section>
  );
}
function JobForm({
  busy,
  workspaceId,
  members,
  onSubmit,
}: {
  busy: boolean;
  workspaceId: string;
  members: RecruiterWorkspaceState["members"];
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [form, setForm] = useState({
    title: "",
    department: "",
    employmentType: "Full time",
    location: "",
    hiringManagerMemberId: "",
    salaryMin: "",
    salaryMax: "",
    salaryCurrency: "INR",
    experienceMin: "",
    experienceMax: "",
    skills: "",
    description: "",
    benefits: "",
    interviewProcess:
      "Recruiter screen, Technical interview, Hiring manager interview",
    status: "open",
  });
  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <form
      className="mt-5 border-y border-ui py-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ workspaceId, ...form });
      }}
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Field label="Job title">
          <Input
            required
            minLength={2}
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
          />
        </Field>
        <Field label="Department">
          <Input
            value={form.department}
            onChange={(event) => set("department", event.target.value)}
          />
        </Field>
        <Field label="Employment type">
          <Input
            value={form.employmentType}
            onChange={(event) => set("employmentType", event.target.value)}
          />
        </Field>
        <Field label="Location">
          <Input
            value={form.location}
            onChange={(event) => set("location", event.target.value)}
          />
        </Field>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Field label="Skills (comma separated)">
          <Input
            value={form.skills}
            onChange={(event) => set("skills", event.target.value)}
            placeholder="TypeScript, PostgreSQL, Docker"
          />
        </Field>
        <Field label="Benefits">
          <Input
            value={form.benefits}
            onChange={(event) => set("benefits", event.target.value)}
          />
        </Field>
        <Field label="Interview process">
          <Input
            value={form.interviewProcess}
            onChange={(event) => set("interviewProcess", event.target.value)}
          />
        </Field>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Field label="Hiring manager">
          <Select
            value={form.hiringManagerMemberId}
            onChange={(event) =>
              set("hiringManagerMemberId", event.target.value)
            }
          >
            <option value="">Not assigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name ?? member.email ?? "Team member"}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Minimum salary">
          <Input
            type="number"
            min={0}
            value={form.salaryMin}
            onChange={(event) => set("salaryMin", event.target.value)}
          />
        </Field>
        <Field label="Maximum salary">
          <Input
            type="number"
            min={0}
            value={form.salaryMax}
            onChange={(event) => set("salaryMax", event.target.value)}
          />
        </Field>
        <Field label="Currency">
          <Input
            value={form.salaryCurrency}
            onChange={(event) =>
              set("salaryCurrency", event.target.value.toUpperCase())
            }
            minLength={3}
            maxLength={3}
          />
        </Field>
        <Field label="Experience (years)">
          <div className="flex gap-2">
            <Input
              aria-label="Minimum experience"
              type="number"
              min={0}
              max={50}
              value={form.experienceMin}
              onChange={(event) => set("experienceMin", event.target.value)}
            />
            <Input
              aria-label="Maximum experience"
              type="number"
              min={0}
              max={50}
              value={form.experienceMax}
              onChange={(event) => set("experienceMax", event.target.value)}
            />
          </div>
        </Field>
      </div>
      <Field label="Job description">
        <textarea
          className="mt-1 min-h-40 w-full rounded-lg border border-ui bg-control p-3 text-sm outline-none focus:border-brand/70"
          required
          minLength={40}
          maxLength={50_000}
          value={form.description}
          onChange={(event) => set("description", event.target.value)}
        />
      </Field>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          {busy ? "Generating requirements" : "Create role"}
        </Button>
      </div>
    </form>
  );
}

function Pipeline({
  state,
  canMove,
  busy,
  onOpen,
  onMove,
}: {
  state: RecruiterWorkspaceState;
  canMove: boolean;
  busy: string | null;
  onOpen: (id: string) => void;
  onMove: (id: string, stage: string) => void;
}) {
  const [jobId, setJobId] = useState("all");
  const candidates = state.candidates.filter(
    (candidate) => jobId === "all" || candidate.jobId === jobId,
  );
  return (
    <section id="pipeline">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold">Candidate pipeline</h2>
          <p className="mt-1 text-xs text-subtle">
            Human-controlled progression; AI scores never move candidates.
          </p>
        </div>
        <Select
          aria-label="Filter pipeline by job"
          value={jobId}
          onChange={(event) => setJobId(event.target.value)}
          className="w-auto"
        >
          <option value="all">All jobs</option>
          {state.jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </Select>
      </div>
      <div className="mt-4 overflow-x-auto pb-2">
        <div className="grid min-w-max auto-cols-[260px] grid-flow-col gap-3">
          {RECRUITER_CANDIDATE_STAGES.filter(
            (stage) => stage !== "consent_requested",
          ).map((stage) => (
            <div
              key={stage}
              className="rounded-lg border border-ui bg-surface/40 p-3"
            >
              <div className="flex justify-between px-1 text-xs font-medium capitalize text-muted">
                <span>{stage}</span>
                <span>
                  {candidates.filter((item) => item.stage === stage).length}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {candidates
                  .filter((item) => item.stage === stage)
                  .map((candidate) => (
                    <div
                      key={candidate.id}
                      className="rounded-lg border border-ui bg-surface p-3"
                    >
                      <button
                        type="button"
                        onClick={() => onOpen(candidate.id)}
                        className="w-full text-left"
                      >
                        <p className="truncate text-sm font-medium">
                          {candidate.name}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-subtle">
                          {candidate.jobTitle}
                        </p>
                        <p className="mt-2 text-xs">
                          {candidate.matchScore == null
                            ? "Not analyzed"
                            : `${candidate.matchScore}% match · ${candidate.matchConfidence}% confidence`}
                        </p>
                      </button>
                      {canMove && (
                        <Select
                          aria-label={`Move ${candidate.name}`}
                          value={candidate.stage}
                          onChange={(event) =>
                            onMove(candidate.id, event.target.value)
                          }
                          disabled={busy === candidate.id}
                          className="mt-3 h-8 text-xs"
                        >
                          {RECRUITER_CANDIDATE_STAGES.filter(
                            (item) => item !== "consent_requested",
                          ).map((item) => (
                            <option key={item} value={item}>
                              {item.replaceAll("_", " ")}
                            </option>
                          ))}
                        </Select>
                      )}
                    </div>
                  ))}
                {!candidates.some((item) => item.stage === stage) && (
                  <p className="py-5 text-center text-[11px] text-subtle">
                    No candidates
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Candidates({
  state,
  canInvite,
  busy,
  selectedId,
  detail,
  onInvite,
  onOpen,
  onMatch,
  onDownload,
  onTags,
  onComment,
  onReview,
}: {
  state: RecruiterWorkspaceState;
  canInvite: boolean;
  busy: string | null;
  selectedId: string | null;
  detail: RecruiterCandidateDetail | null;
  onInvite: (body: Record<string, unknown>) => void;
  onOpen: (id: string) => void;
  onMatch: () => void;
  onDownload: () => void;
  onTags: (tags: string) => void;
  onComment: (body: string) => void;
  onReview: (body: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState("");
  const candidates = state.candidates.filter((candidate) =>
    `${candidate.name} ${candidate.jobTitle} ${candidate.stage}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section>
      <div className="grid gap-7 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div>
          <h2 className="font-semibold">Candidates</h2>
          {canInvite && (
            <ConsentRequest
              jobs={state.jobs.filter((job) => job.status === "open")}
              workspaceId={state.workspace!.id}
              busy={busy === "invite"}
              onSubmit={onInvite}
            />
          )}
          <div className="relative mt-5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" />
            <Input
              aria-label="Search candidates"
              className="pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, role, or stage"
            />
          </div>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => onOpen(candidate.id)}
                className={`flex w-full items-center justify-between gap-3 py-3 text-left ${selectedId === candidate.id ? "text-brand-light" : ""}`}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {candidate.name}
                  </p>
                  <p className="mt-1 truncate text-xs text-subtle">
                    {candidate.jobTitle} · {candidate.stage}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {candidate.matchScore ?? "-"}
                </span>
              </button>
            ))}
            {!candidates.length && (
              <p className="py-8 text-center text-sm text-subtle">
                {state.candidates.length
                  ? "No candidates match this search."
                  : "No candidates have approved sharing yet."}
              </p>
            )}
          </div>
        </div>
        <div className="min-w-0">
          {busy === "candidate" ? (
            <div className="flex h-64 items-center justify-center">
              <LoaderCircle className="h-6 w-6 animate-spin text-brand-light" />
            </div>
          ) : detail ? (
            <CandidateDetail
              key={detail.id}
              detail={detail}
              busy={busy}
              onMatch={onMatch}
              onDownload={onDownload}
              onTags={onTags}
              onComment={onComment}
              onReview={onReview}
            />
          ) : (
            <div className="flex h-64 items-center justify-center border-y border-ui text-sm text-subtle">
              Select a candidate to review approved evidence.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
function ConsentRequest({
  jobs,
  workspaceId,
  busy,
  onSubmit,
}: {
  jobs: RecruiterJob[];
  workspaceId: string;
  busy: boolean;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [email, setEmail] = useState("");
  const [jobId, setJobId] = useState(jobs[0]?.id ?? "");
  const [scopes, setScopes] = useState<CandidateShareScopes>({
    resume: true,
    github: true,
    portfolio: true,
    linkedin: false,
    interviews: true,
    applications: false,
  });
  return (
    <form
      className="mt-4 rounded-lg border border-ui bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ workspaceId, email, jobId, scopes });
      }}
    >
      <Label htmlFor="candidate-email">Candidate email</Label>
      <Input
        id="candidate-email"
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="candidate@example.com"
      />
      <Label htmlFor="candidate-job" className="mt-3">
        Job
      </Label>
      <Select
        id="candidate-job"
        required
        value={jobId}
        onChange={(event) => setJobId(event.target.value)}
      >
        <option value="">Choose role</option>
        {jobs.map((job) => (
          <option key={job.id} value={job.id}>
            {job.title}
          </option>
        ))}
      </Select>
      <fieldset className="mt-3">
        <legend className="text-xs font-medium text-muted">
          Request evidence
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {CANDIDATE_SHARE_SCOPES.map((scope) => (
            <label
              key={scope}
              className="flex items-center gap-2 text-xs capitalize"
            >
              <input
                type="checkbox"
                className="accent-brand"
                checked={scopes[scope]}
                onChange={() =>
                  setScopes((value) => ({ ...value, [scope]: !value[scope] }))
                }
              />
              {scope}
            </label>
          ))}
        </div>
      </fieldset>
      <Button
        className="mt-4 w-full"
        variant="primary"
        size="sm"
        type="submit"
        disabled={busy || !jobId || !Object.values(scopes).some(Boolean)}
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <UserPlus className="h-4 w-4" />
        )}
        Request consent
      </Button>
      <p className="mt-2 text-[10px] leading-4 text-subtle">
        The response is intentionally generic and does not reveal whether an
        email has a Talent Launch account.
      </p>
    </form>
  );
}

function CandidateDetail({
  detail,
  busy,
  onMatch,
  onDownload,
  onTags,
  onComment,
  onReview,
}: {
  detail: RecruiterCandidateDetail;
  busy: string | null;
  onMatch: () => void;
  onDownload: () => void;
  onTags: (tags: string) => void;
  onComment: (body: string) => void;
  onReview: (body: Record<string, unknown>) => void;
}) {
  const [comment, setComment] = useState("");
  const [tags, setTags] = useState(detail.tags.join(", "));
  const [review, setReview] = useState({
    stage: "Technical interview",
    type: "technical",
    score: "70",
    feedback: "",
    recommendation: "no_decision",
  });
  const scores = detail.match?.scores.filter((item) => item.available) ?? [];
  const resume = record(detail.shared.resume);
  const hasResumeFile = Boolean(record(resume.sourceFile).id);
  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">{detail.identity.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {detail.identity.headline ?? detail.jobTitle} ·{" "}
            {detail.identity.location ?? "Location not shared"}
          </p>
          <p className="mt-2 text-xs text-subtle">
            Shared:{" "}
            {Object.entries(detail.consent.scopes)
              .filter(([, enabled]) => enabled)
              .map(([scope]) => scope)
              .join(" · ")}
          </p>
          <form
            className="mt-3 flex max-w-md gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              onTags(tags);
            }}
          >
            <Input
              aria-label="Candidate tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="frontend, referral, senior"
              maxLength={500}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={busy === "tags"}
            >
              Save tags
            </Button>
          </form>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasResumeFile && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onDownload}
              disabled={busy === "resume-download"}
            >
              {busy === "resume-download" ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Resume
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={onMatch}
            disabled={busy === "match"}
          >
            {busy === "match" ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {detail.match ? "Refresh match" : "Analyze match"}
          </Button>
        </div>
      </header>
      {detail.match && (
        <Alert title="Human review required">{detail.match.disclaimer}</Alert>
      )}
      {scores.length > 0 && (
        <section>
          <div className="flex items-end justify-between">
            <div>
              <h3 className="font-semibold">Candidate matching</h3>
              <p className="mt-1 text-xs text-subtle">
                Every score shows evidence, confidence, and limitations.
              </p>
            </div>
            <span className="text-3xl font-semibold tabular-nums">
              {detail.match?.overallScore}%
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {scores.map((item) => (
              <Card key={item.id} className="p-4">
                <div className="flex justify-between gap-3">
                  <h4 className="text-sm font-medium">{item.label}</h4>
                  <span className="font-semibold tabular-nums">
                    {item.score}
                  </span>
                </div>
                <Progress className="mt-2" value={item.score} />
                <p className="mt-3 text-xs leading-5 text-muted">
                  <span className="text-subtle">Why:</span> {item.why}
                </p>
                <p className="mt-2 text-xs leading-5">
                  <span className="text-subtle">Evidence:</span>{" "}
                  {item.evidence.join("; ") || "No shared evidence"}
                </p>
                <p className="mt-2 text-[10px] leading-4 text-subtle">
                  Confidence {item.confidence}% · {item.limitations[0]}
                </p>
              </Card>
            ))}
          </div>
        </section>
      )}
      <section className="grid gap-6 lg:grid-cols-2">
        <SharedList
          title="Verified skills"
          values={detail.shared.verifiedSkills.map(
            (item) =>
              `${item.name} · ${item.confidence}% · ${item.sources.join("+")}`,
          )}
        />
        <SharedList
          title="Verified projects"
          values={detail.shared.verifiedProjects.map(
            (item) => `${item.name} · ${item.technologies.join(", ")}`,
          )}
        />
        <SharedList
          title="Experience"
          values={array(resume.experience).map((item) => {
            const value = record(item);
            return [value.role, value.organization]
              .filter(Boolean)
              .join(" at ");
          })}
        />
        <SharedList
          title="Resume variants"
          values={detail.shared.resumeVariants.map((item) =>
            [item.name, item.targetRole, item.company, item.status]
              .filter(Boolean)
              .join(" · "),
          )}
        />
        <SharedList
          title="Career timeline"
          values={detail.shared.timeline.slice(0, 10).map((item) => {
            const value = record(item);
            return `${value.title ?? "Career event"} · ${date(value.occurredAt)}`;
          })}
        />
        <SharedList
          title="Shared interviews"
          values={detail.shared.interviews.map((item) => {
            const value = record(item);
            return `${String(value.type ?? "Interview").replaceAll("_", " ")} · ${value.readinessScore ?? "-"}% · ${value.verdict ?? "completed"}`;
          })}
        />
        <SharedList
          title="Shared applications"
          values={detail.shared.applications.map((item) => {
            const value = record(item);
            return `${value.role ?? "Role"} at ${value.company ?? "Company"} · ${value.stage ?? "saved"}`;
          })}
        />
      </section>
      {detail.match && (
        <section className="grid gap-6 lg:grid-cols-3">
          <SharedList title="Strengths" values={detail.match.strengths} />
          <SharedList
            title="Potential risks"
            values={detail.match.potentialRisks}
          />
          <SharedList
            title="Interview questions"
            values={detail.match.interviewRecommendations}
          />
        </section>
      )}
      <section className="grid gap-7 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">Team comments</h3>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (comment.trim()) {
                onComment(comment);
                setComment("");
              }
            }}
          >
            <Input
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Add hiring note or @mention"
              maxLength={4000}
            />
            <Button
              type="submit"
              size="sm"
              disabled={!comment.trim() || busy === "comments"}
            >
              <MessageSquareText className="h-4 w-4" />
              Add
            </Button>
          </form>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {detail.comments.map((item) => (
              <div key={item.id} className="py-3">
                <p className="text-xs font-medium">
                  {item.author} · {date(item.createdAt)}
                </p>
                <p className="mt-1 text-sm leading-5 text-muted">{item.body}</p>
              </div>
            ))}
            {!detail.comments.length && (
              <p className="py-6 text-center text-xs text-subtle">
                No team comments.
              </p>
            )}
          </div>
        </div>
        <div>
          <h3 className="font-semibold">Interview scorecard</h3>
          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              onReview({ ...review, score: Number(review.score) });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Stage">
                <Input
                  value={review.stage}
                  onChange={(event) =>
                    setReview((value) => ({
                      ...value,
                      stage: event.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="Type">
                <Select
                  value={review.type}
                  onChange={(event) =>
                    setReview((value) => ({
                      ...value,
                      type: event.target.value,
                    }))
                  }
                >
                  <option value="technical">Technical</option>
                  <option value="behavioral">Behavioral</option>
                  <option value="managerial">Managerial</option>
                  <option value="hr">HR</option>
                  <option value="portfolio">Portfolio</option>
                  <option value="general">General</option>
                </Select>
              </Field>
              <Field label="Score">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={review.score}
                  onChange={(event) =>
                    setReview((value) => ({
                      ...value,
                      score: event.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="Recommendation">
                <Select
                  value={review.recommendation}
                  onChange={(event) =>
                    setReview((value) => ({
                      ...value,
                      recommendation: event.target.value,
                    }))
                  }
                >
                  <option value="no_decision">No decision</option>
                  <option value="strong_yes">Strong yes</option>
                  <option value="yes">Yes</option>
                  <option value="mixed">Mixed</option>
                  <option value="no">No</option>
                  <option value="strong_no">Strong no</option>
                </Select>
              </Field>
            </div>
            <textarea
              className="min-h-24 w-full rounded-lg border border-ui bg-control p-3 text-sm outline-none focus:border-brand/70"
              required
              value={review.feedback}
              onChange={(event) =>
                setReview((value) => ({
                  ...value,
                  feedback: event.target.value,
                }))
              }
              placeholder="Evidence-backed feedback"
            />
            <Button
              size="sm"
              variant="primary"
              type="submit"
              disabled={busy === "reviews" || review.feedback.trim().length < 2}
            >
              Save review
            </Button>
          </form>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {detail.reviews.map((item) => (
              <div key={item.id} className="py-3">
                <div className="flex justify-between text-xs">
                  <span>
                    {item.interviewer} · {item.type}
                  </span>
                  <span>
                    {item.score}% · {item.recommendation.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">{item.feedback}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
function SharedList({ title, values }: { title: string; values: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="mt-2 divide-y divide-ui border-y border-ui">
        {values.slice(0, 20).map((value) => (
          <p key={value} className="py-2 text-xs leading-5 text-muted">
            {value}
          </p>
        ))}
        {!values.length && (
          <p className="py-5 text-center text-xs text-subtle">
            Not shared or unavailable.
          </p>
        )}
      </div>
    </div>
  );
}

function Team({
  state,
  canManage,
  busy,
  onInvite,
}: {
  state: RecruiterWorkspaceState;
  canManage: boolean;
  busy: string | null;
  onInvite: (body: Record<string, unknown>) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RecruiterRole>("recruiter");
  return (
    <section>
      <h2 className="font-semibold">Hiring team</h2>
      {canManage && (
        <form
          className="mt-4 flex flex-col gap-3 border-y border-ui py-4 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            onInvite({ workspaceId: state.workspace!.id, email, role });
          }}
        >
          <div className="flex-1">
            <Label htmlFor="team-email">Member email</Label>
            <Input
              id="team-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="sm:w-48">
            <Label htmlFor="team-role">Role</Label>
            <Select
              id="team-role"
              value={role}
              onChange={(event) => setRole(event.target.value as RecruiterRole)}
            >
              {RECRUITER_ROLES.filter((item) => item !== "owner").map(
                (item) => (
                  <option key={item} value={item}>
                    {item.replaceAll("_", " ")}
                  </option>
                ),
              )}
            </Select>
          </div>
          <Button variant="primary" type="submit" disabled={busy === "member"}>
            <UserPlus className="h-4 w-4" />
            Add member
          </Button>
        </form>
      )}
      <div className="mt-5 overflow-x-auto border-y border-ui">
        <table className="w-full min-w-[620px] text-left text-sm">
          <thead className="text-xs text-subtle">
            <tr>
              <th className="py-3 pr-4 font-medium">Member</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="pl-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ui">
            {state.members.map((member) => (
              <tr key={member.id}>
                <td className="py-3 pr-4 font-medium">
                  {member.name ?? "Team member"}
                </td>
                <td className="px-4 py-3 text-muted">{member.email ?? "-"}</td>
                <td className="px-4 py-3 capitalize">
                  {member.role.replaceAll("_", " ")}
                </td>
                <td className="pl-4 py-3 capitalize text-subtle">
                  {member.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Analytics({ state }: { state: RecruiterWorkspaceState }) {
  const a = state.analytics;
  const stageCounts = RECRUITER_CANDIDATE_STAGES.map((stage) => ({
    stage,
    count: state.candidates.filter((item) => item.stage === stage).length,
  }));
  const max = Math.max(1, ...stageCounts.map((item) => item.count));
  return (
    <section>
      <h2 className="font-semibold">Recruiter analytics</h2>
      <p className="mt-1 text-xs text-subtle">
        Live workspace records; no placeholder metrics.
      </p>
      <div className="mt-5 grid gap-6 xl:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium">Pipeline conversion</h3>
          <div className="mt-3 space-y-3">
            {stageCounts.map((item) => (
              <div key={item.stage}>
                <div className="flex justify-between text-xs capitalize">
                  <span>{item.stage.replaceAll("_", " ")}</span>
                  <span>{item.count}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-full bg-brand"
                    style={{ width: `${(item.count / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-medium">Skill demand</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {a.skillDemand.map((item) => (
              <div
                key={item.label}
                className="flex justify-between py-3 text-sm"
              >
                <span>{item.label}</span>
                <span className="text-subtle">{item.count} roles</span>
              </div>
            ))}
            {!a.skillDemand.length && (
              <p className="py-6 text-center text-xs text-subtle">
                Open jobs will populate skill demand.
              </p>
            )}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-medium">Hiring sources</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {a.topSources.map((item) => (
              <div
                key={item.label}
                className="flex justify-between py-3 text-sm"
              >
                <span>{item.label.replaceAll("_", " ")}</span>
                <span>{item.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-medium">Team activity</h3>
          <div className="mt-3 divide-y divide-ui border-y border-ui">
            {a.recruiterProductivity.map((item) => (
              <div
                key={item.label}
                className="flex justify-between py-3 text-sm"
              >
                <span>{item.label}</span>
                <span>{item.count} actions</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function date(value: unknown): string {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString()
    : "";
}
function message(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Request could not be completed.";
}
