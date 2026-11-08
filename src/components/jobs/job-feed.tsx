"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { BookmarkPlus, BriefcaseBusiness, ExternalLink, EyeOff, FileText, LoaderCircle, MapPin, RefreshCw, Search } from "lucide-react";

import type { JobFeedPosting, JobFeedPostingDetail, JobRecommendation, JobRecommendationsResult } from "@/lib/job-recommendations";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { cn } from "@/lib/cn";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Alert, EmptyState, Skeleton } from "@/components/ui/feedback";
import { FormField, Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

type Tab = "recommended" | "all";
type Filters = { q: string; location: string; remote: boolean; earlyCareer: boolean; postedWithin: string };

const EMPTY_FILTERS: Filters = { q: "", location: "", remote: false, earlyCareer: false, postedWithin: "" };

async function readProblem(response: Response): Promise<string> {
  const body = await response.json().catch(() => null) as { detail?: string; error?: string } | null;
  return body?.detail ?? body?.error ?? `Request failed (${response.status}).`;
}

function postedAgo(value: string | null): string | null {
  if (!value) return null;
  const days = Math.floor((Date.now() - Date.parse(value)) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 30) return `Posted ${days} days ago`;
  const months = Math.floor(days / 30);
  return `Posted ${months} month${months === 1 ? "" : "s"} ago`;
}

function seniorityLabel(value: JobFeedPosting["seniority"]): string | null {
  return value === "intern" ? "Internship" : value === "entry" ? "Entry level" : null;
}

export function JobFeed() {
  const [tab, setTab] = useState<Tab>("recommended");
  const tabsId = useId();
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Job views" className="inline-flex rounded-lg border border-ui bg-surface p-1">
        {([["recommended", "Recommended for you"], ["all", "All jobs"]] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`${tabsId}-${value}`}
            aria-selected={tab === value}
            aria-controls={`${tabsId}-${value}-panel`}
            onClick={() => setTab(value)}
            className={cn(
              "rounded-md px-3.5 py-2 text-sm font-medium transition-colors max-sm:min-h-11",
              tab === value ? "bg-surface-raised text-foreground shadow-sm" : "text-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${tabsId}-${tab}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
        {tab === "recommended" ? <RecommendedJobs /> : <AllJobs />}
      </div>
    </div>
  );
}

function RecommendedJobs() {
  const { authenticatedFetch, isLoaded } = useAuthenticatedFetch();
  const [result, setResult] = useState<JobRecommendationsResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (force: boolean) => {
    setError(null);
    if (force) setRefreshing(true);
    try {
      const response = await authenticatedFetch("/api/v1/jobs/recommendations", { method: force ? "POST" : "GET" });
      if (!response.ok) throw new Error(await readProblem(response));
      const body = await response.json() as { data: JobRecommendationsResult };
      setResult(body.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Recommended jobs could not be loaded.");
    } finally {
      setRefreshing(false);
    }
  }, [authenticatedFetch]);

  useEffect(() => {
    if (!isLoaded) return;
    const timer = window.setTimeout(() => { void load(false); }, 0);
    return () => window.clearTimeout(timer);
  }, [isLoaded, load]);

  if (error) return <Alert tone="danger" title="Recommended jobs are unavailable">{error}</Alert>;
  if (!result) return <JobListSkeleton />;
  if (result.state === "no_resume") {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title="Add your resume to get matched jobs"
        description="TalentLaunch ranks live openings against the skills and evidence in your resume. Upload it once and your matches appear here."
        action={<Link href="/dashboard/checker" className={buttonStyles({ variant: "primary" })}>Upload resume</Link>}
      />
    );
  }
  if (result.state === "empty_feed" || !result.items.length) {
    return (
      <EmptyState
        icon={<BriefcaseBusiness className="h-5 w-5" />}
        title="No open roles to match yet"
        description="The job feed refreshes every day from employer career pages. Check back tomorrow, or browse all jobs."
      />
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {result.items.length} roles ranked against your resume. Fit shows visible resume evidence, not your chance of being hired.
        </p>
        <Button variant="ghost" size="sm" onClick={() => void load(true)} disabled={refreshing}>
          {refreshing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          Refresh matches
        </Button>
      </div>
      <JobList
        jobs={result.items}
        onDismissed={(id) => setResult((current) => current ? { ...current, items: current.items.filter((item) => item.id !== id) } : current)}
      />
    </div>
  );
}

function AllJobs() {
  const { authenticatedFetch, isLoaded } = useAuthenticatedFetch();
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [jobs, setJobs] = useState<JobFeedPosting[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(async (active: Filters, cursor: string | null) => {
    const params = new URLSearchParams({ limit: "20" });
    if (active.q.trim()) params.set("q", active.q.trim());
    if (active.location.trim()) params.set("location", active.location.trim());
    if (active.remote) params.set("remote", "1");
    if (active.earlyCareer) params.set("earlyCareer", "1");
    if (active.postedWithin) params.set("postedWithin", active.postedWithin);
    if (cursor) params.set("cursor", cursor);
    const response = await authenticatedFetch(`/api/v1/jobs?${params}`);
    if (!response.ok) throw new Error(await readProblem(response));
    const body = await response.json() as { data: { jobs: JobFeedPosting[] }; meta: { pagination?: { nextCursor: string | null } } };
    return { jobs: body.data.jobs, nextCursor: body.meta.pagination?.nextCursor ?? null };
  }, [authenticatedFetch]);

  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setError(null);
      setJobs(null);
      fetchPage(filters, null)
        .then((page) => { if (!cancelled) { setJobs(page.jobs); setNextCursor(page.nextCursor); } })
        .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Jobs could not be loaded."); });
    }, 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [fetchPage, filters, isLoaded]);

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(filters, nextCursor);
      setJobs((current) => [...(current ?? []), ...page.jobs]);
      setNextCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "More jobs could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setFilters(draft);
  }

  return (
    <div className="space-y-4">
      <Card as="section" className="p-4" aria-label="Job filters">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1.2fr_1fr_auto] lg:items-end">
          <FormField label="Role, skill or company">
            <Input value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder="e.g. frontend, python, Groww" maxLength={100} />
          </FormField>
          <FormField label="Location">
            <Input value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} placeholder="e.g. Bengaluru" maxLength={60} />
          </FormField>
          <FormField label="Posted">
            <Select value={draft.postedWithin} onChange={(event) => setDraft({ ...draft, postedWithin: event.target.value })}>
              <option value="">Any time</option>
              <option value="1">Last 24 hours</option>
              <option value="3">Last 3 days</option>
              <option value="7">Last week</option>
              <option value="30">Last month</option>
            </Select>
          </FormField>
          <Button type="submit" variant="primary"><Search className="h-4 w-4" aria-hidden="true" />Search</Button>
          <div className="flex flex-wrap gap-4 text-sm text-muted sm:col-span-2 lg:col-span-4">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={draft.remote} onChange={(event) => setDraft({ ...draft, remote: event.target.checked })} className="h-4 w-4" />Remote only</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={draft.earlyCareer} onChange={(event) => setDraft({ ...draft, earlyCareer: event.target.checked })} className="h-4 w-4" />Internships and entry level</label>
          </div>
        </form>
      </Card>
      {error && <Alert tone="danger" title="Jobs could not be loaded">{error}</Alert>}
      {!jobs && !error && <JobListSkeleton />}
      {jobs && !jobs.length && (
        <EmptyState icon={<Search className="h-5 w-5" />} title="No jobs match these filters" description="Try a broader role, another city, or a longer posting window." />
      )}
      {jobs && jobs.length > 0 && (
        <>
          <JobList jobs={jobs} />
          {nextCursor && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore && <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                Load more jobs
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function JobList({ jobs, onDismissed }: { jobs: Array<JobFeedPosting | JobRecommendation>; onDismissed?: (id: string) => void }) {
  return <ul className="space-y-3">{jobs.map((job) => <li key={job.id}><JobCard job={job} onDismissed={onDismissed} /></li>)}</ul>;
}

function isRecommendation(job: JobFeedPosting | JobRecommendation): job is JobRecommendation {
  return "fitScore" in job;
}

function JobCard({ job, onDismissed }: { job: JobFeedPosting | JobRecommendation; onDismissed?: (id: string) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [savedApplicationId, setSavedApplicationId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const fit = isRecommendation(job) ? job : null;
  const level = seniorityLabel(job.seniority);
  const posted = postedAgo(job.postedAt);

  async function save() {
    setSaving(true);
    try {
      const response = await authenticatedFetch(`/api/v1/jobs/${job.id}/save`, { method: "POST" });
      if (!response.ok) throw new Error(await readProblem(response));
      const body = await response.json() as { data: { applicationId: string; created: boolean } };
      setSavedApplicationId(body.data.applicationId);
      toast({ tone: "success", title: body.data.created ? "Saved to your tracker" : "Already in your tracker", description: `${job.title} at ${job.company}` });
    } catch (cause) {
      toast({ tone: "danger", title: "Couldn't save this job", description: cause instanceof Error ? cause.message : undefined });
    } finally {
      setSaving(false);
    }
  }

  function interaction(action: "dismissed" | "apply_clicked") {
    return authenticatedFetch(`/api/v1/jobs/${job.id}/interactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
  }

  async function dismiss() {
    try {
      const response = await interaction("dismissed");
      if (!response.ok) throw new Error(await readProblem(response));
      onDismissed?.(job.id);
    } catch (cause) {
      toast({ tone: "danger", title: "Couldn't hide this job", description: cause instanceof Error ? cause.message : undefined });
    }
  }

  return (
    <Card as="article" className="p-4 sm:p-5" aria-labelledby={`job-${job.id}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`job-${job.id}-title`} className="text-base font-semibold text-foreground">{job.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            <span className="font-medium text-foreground/85">{job.company}</span>
            {job.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{job.location}</span>}
            {posted && <span>{posted}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {fit && <Badge tone={fit.fitLabel === "Strong fit" ? "success" : fit.fitLabel === "Possible fit" ? "warning" : "neutral"}>{fit.fitLabel} · {fit.fitScore}</Badge>}
          {job.isRemote && <Badge>Remote</Badge>}
          {level && <Badge>{level}</Badge>}
          {job.employmentType && job.employmentType !== "Full-time" && !level && <Badge>{job.employmentType}</Badge>}
        </div>
      </div>

      {fit ? (
        <div className="mt-3 space-y-2 text-sm">
          <p className="text-muted">{fit.whyFit}</p>
          {fit.reasons.length > 0 && <p className="text-xs text-subtle">{fit.reasons.join(" · ")}</p>}
          <SkillRow label="You show" skills={fit.matchedSkills} tone="success" />
          <SkillRow label="To build" skills={[...fit.missingRequiredSkills, ...fit.missingPreferredSkills].slice(0, 8)} tone="warning" />
          {(fit.missingRequiredSkills.length > 0 || fit.missingPreferredSkills.length > 0) && (
            <Link href="/dashboard/career" className="inline-block text-xs font-medium text-brand-light underline-offset-4 hover:underline">
              See how to close these skill gaps
            </Link>
          )}
        </div>
      ) : (
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted">{job.descriptionPreview}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <a
          href={job.applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => { void interaction("apply_clicked").catch(() => undefined); }}
          className={buttonStyles({ variant: "primary", size: "sm" })}
        >
          View &amp; apply on company site<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        {savedApplicationId ? (
          <Link href="/dashboard/applications" className={buttonStyles({ variant: "secondary", size: "sm" })}>Open in tracker</Link>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => void save()} disabled={saving}>
            {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
            Save to tracker
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setDetailsOpen(true)}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Details</Button>
        {onDismissed && (
          <Button variant="ghost" size="sm" onClick={() => void dismiss()}><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />Not interested</Button>
        )}
        {job.sourceKind === "adzuna" && (
          <a href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer" className="ml-auto text-xs font-semibold text-muted hover:text-foreground">Adzuna</a>
        )}
      </div>
      {detailsOpen && <JobDetailsDialog jobId={job.id} title={job.title} company={job.company} onClose={() => setDetailsOpen(false)} />}
    </Card>
  );
}

function JobDetailsDialog({ jobId, title, company, onClose }: { jobId: string; title: string; company: string; onClose: () => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [detail, setDetail] = useState<JobFeedPostingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    authenticatedFetch(`/api/v1/jobs/${jobId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await readProblem(response));
        const body = await response.json() as { data: { job: JobFeedPostingDetail } };
        if (!cancelled) setDetail(body.data.job);
      })
      .catch((cause: unknown) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "The job description could not be loaded."); });
    return () => { cancelled = true; };
  }, [authenticatedFetch, jobId]);

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={company}
      size="lg"
      footer={detail ? (
        <a href={detail.applyUrl} target="_blank" rel="noopener noreferrer" className={buttonStyles({ variant: "primary" })}>
          View &amp; apply on company site<ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      ) : undefined}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {!detail && !error && <div className="space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-5/6" /></div>}
      {detail && (
        <div className="max-h-[60vh] overflow-y-auto whitespace-pre-line text-sm leading-6 text-muted">{detail.description}</div>
      )}
    </Dialog>
  );
}

function SkillRow({ label, skills, tone }: { label: string; skills: string[]; tone: "success" | "warning" }) {
  if (!skills.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs font-medium text-subtle">{label}</span>
      {skills.map((skill) => <Badge key={skill} tone={tone}>{skill}</Badge>)}
    </div>
  );
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "success" | "warning" | "neutral" }) {
  return (
    <span className={cn(
      "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
      tone === "success" ? "border-success/30 bg-success/10 text-success-light"
        : tone === "warning" ? "border-warning/30 bg-warning/10 text-warning-light"
          : "border-ui bg-surface-raised text-muted",
    )}>
      {children}
    </span>
  );
}

function JobListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading jobs">
      {[0, 1, 2].map((key) => <Skeleton key={key} className="h-36 w-full" />)}
    </div>
  );
}
