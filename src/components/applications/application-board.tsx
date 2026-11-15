"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ApplicationKit, InterviewPrep, InterviewQuestion } from "@/lib/ai";
import type { Application, ApplicationAttachment, ApplicationCompany, ApplicationEvent, ApplicationFollowUp } from "@/lib/applications";
import type { ApplicationAnalytics, ApplicationStage } from "@/lib/application-intelligence";
import type { NormalizedJobProfile } from "@/lib/job-profile";
import { normalizeApplicationResumeArtifact } from "@/lib/application-resume-artifacts";
import { readResumeVariantMetrics, resumeVariantFreshnessMessages } from "@/lib/resume-variants";
import type { ResumeVariantSummary } from "@/lib/resume-builder-repository";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Activity, ArrowLeft, ArrowRight, BellRing, BriefcaseBusiness, Building2, CalendarClock, ChartNoAxesCombined, CircleCheck, Download, Eye, EyeOff, FileCheck2, Gauge, LoaderCircle, Plus, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { StatCard } from "@/components/ui/card";
import { FormField as Field, Input, Label, Select, Textarea } from "@/components/ui/form";
import { Alert, EmptyState, ProcessingState, Progress } from "@/components/ui/feedback";
import { ConfirmationDialog } from "@/components/ui/dialog";
import { JobIntakeForm } from "@/components/applications/job-intake-form";
import { JobEvidenceMatch } from "@/components/applications/job-evidence-match";
import { ApplicationTailoringPlan } from "@/components/applications/application-tailoring-plan";
import { JobJourneyProgress } from "@/components/applications/job-journey-progress";

const COLUMNS: { id: Application["status"]; label: string; hint: string }[] = [
  { id: "saved", label: "Saved", hint: "JDs you're targeting" },
  { id: "applied", label: "Applied", hint: "Application sent" },
  { id: "interviewing", label: "Interviewing", hint: "In process" },
  { id: "offer", label: "Offer", hint: "🎉" },
  { id: "rejected", label: "Rejected", hint: "On to the next" },
];

const categories = [
  { id: "dsa", label: "DSA / Core" },
  { id: "web_dev", label: "Web Dev" },
  { id: "ai_ml", label: "AI / ML" },
];

export function ApplicationBoard({
  initialApplications,
  initialStages,
  initialFollowUps,
  initialCompanies,
  initialAnalytics,
  initialResumeVariants,
  initialAdding = false,
  initialSelectedId = null,
  canKit,
  canExport,
}: {
  initialApplications: Application[];
  initialStages: ApplicationStage[];
  initialFollowUps: ApplicationFollowUp[];
  initialCompanies: ApplicationCompany[];
  initialAnalytics: ApplicationAnalytics;
  initialResumeVariants: ResumeVariantSummary[];
  initialAdding?: boolean;
  initialSelectedId?: string | null;
  canKit: boolean;
  canExport: boolean;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [apps, setApps] = useState<Application[]>(initialApplications);
  const [stages, setStages] = useState<ApplicationStage[]>(initialStages);
  const [followUps, setFollowUps] = useState<ApplicationFollowUp[]>(initialFollowUps);
  const [companies, setCompanies] = useState<ApplicationCompany[]>(initialCompanies);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [adding, setAdding] = useState(initialAdding);
  const [addingStage, setAddingStage] = useState(false);
  const [query, setQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [error, setError] = useState("");

  const selected = apps.find((a) => a.id === selectedId) ?? null;
  const filteredApps = useMemo(() => apps.filter((app) => {
    const matchesQuery = !query.trim() || `${app.company} ${app.role_title} ${app.location ?? ""}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (priorityFilter === "all" || app.priority === priorityFilter);
  }), [apps, priorityFilter, query]);
  const pipelineStages: ApplicationStage[] = stages.length ? stages : COLUMNS.map((column, index) => ({ id: null, key: legacyStage(column.id), label: column.label, position: index * 10, category: column.id === "offer" ? "won" : column.id === "rejected" ? "lost" : "active", custom: false }));

  function upsert(app: Application) {
    setApps((prev) => {
      const idx = prev.findIndex((a) => a.id === app.id);
      if (idx === -1) return [app, ...prev];
      const next = [...prev];
      next[idx] = app;
      return next;
    });
  }

  async function moveTo(app: Application, stage: ApplicationStage) {
    upsert({ ...app, stage_key: stage.key });
    const res = await authenticatedFetch(`/api/applications/${app.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stageKey: stage.key }),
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
    <div className="ui-stagger space-y-6">
      {error && (
        <Alert tone="danger" title="The application could not be updated">{error}</Alert>
      )}

      <ApplicationSummary analytics={deriveAnalytics(apps, followUps, initialAnalytics)} />

      {apps.length > 0 && (
        <section className="rounded-lg border border-ui bg-surface/70 p-3 sm:p-4" aria-labelledby="application-pipeline-controls">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h2 id="application-pipeline-controls" className="text-sm font-medium text-foreground">Application pipeline</h2>
              <p className="mt-1 text-xs text-subtle" aria-live="polite">
                Showing {filteredApps.length} of {apps.length} tracked {apps.length === 1 ? "application" : "applications"}
              </p>
            </div>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row lg:min-w-[34rem]">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-subtle" aria-hidden="true" />
                <Input aria-label="Search applications" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search company, role, or location" className="pl-9" />
              </div>
              <Select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="sm:w-40"><option value="all">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></Select>
              <Button variant="secondary" size="sm" className="h-10" onClick={() => setAddingStage((value) => !value)}><Plus className="h-4 w-4" aria-hidden="true" />Custom stage</Button>
            </div>
          </div>
        </section>
      )}
      {addingStage && <AddStageForm onCreated={(stage) => { setStages((current) => [...current, stage].sort((a, b) => a.position - b.position)); setAddingStage(false); }} onError={setError} />}

      {apps.length === 0 && !adding ? (
        <EmptyState
          icon={<BriefcaseBusiness className="h-5 w-5" />}
          title="Track your first opportunity"
          description="Save a job description to organize the application, compare your evidence, and prepare role-specific materials in one place."
          action={<Button variant="primary" onClick={() => { setError(""); setAdding(true); }} aria-label="+ Track a job"><Plus className="h-4 w-4" aria-hidden="true" />Track a job</Button>}
        />
      ) : filteredApps.length === 0 && !adding ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No applications match these filters"
          description="Try a different company, role, location, or priority. Your saved applications are unchanged."
          action={<Button variant="secondary" size="sm" onClick={() => { setQuery(""); setPriorityFilter("all"); }}>Clear filters</Button>}
        />
      ) : apps.length > 0 ? (
        <div className="pb-2 sm:overflow-x-auto" aria-label="Application pipeline">
          <div className="grid gap-3 sm:min-w-max sm:auto-cols-[280px] sm:grid-flow-col">
            {pipelineStages.map((col) => {
              const items = filteredApps.filter((app) => (app.stage_key || legacyStage(app.status)) === col.key);
              const stageTone = col.category === "won" ? "border-success/25 bg-success/5" : col.category === "lost" ? "border-danger/25 bg-danger/5" : col.category === "archived" ? "border-ui bg-surface/35" : "border-ui bg-surface/55";
              return (
                <section key={col.key} className={`${items.length === 0 ? "hidden sm:flex" : "flex"} min-w-0 flex-col rounded-lg border p-3 sm:w-[280px] ${stageTone}`} aria-labelledby={`application-stage-${col.key}`}>
                  <div className="flex items-center justify-between gap-3 border-b border-ui/80 px-1 pb-3">
                    <div className="min-w-0">
                      <h3 id={`application-stage-${col.key}`} className="truncate text-xs font-semibold text-foreground">{col.label}</h3>
                      <p className="mt-0.5 text-[11px] text-subtle">{stageDescription(col)}</p>
                    </div>
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-md border border-ui bg-surface-raised px-1.5 text-[11px] font-medium tabular-nums text-muted">{items.length}</span>
                  </div>
                  <div className="mt-3 space-y-2 sm:max-h-[34rem] sm:overflow-y-auto sm:pr-1">
                    {items.map((app) => (
                      <ApplicationCard
                        key={app.id}
                        app={app}
                        stage={col}
                        selected={selectedId === app.id}
                        onSelect={() => setSelectedId(selectedId === app.id ? null : app.id)}
                        onMove={(dir) => {
                          const i = pipelineStages.findIndex((stage) => stage.key === col.key);
                          const next = pipelineStages[i + dir];
                          if (next) moveTo(app, next);
                        }}
                      />
                    ))}
                    {items.length === 0 && <p className="px-1 py-5 text-center text-xs text-subtle">No applications in this stage</p>}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Add */}
      {adding ? (
        <JobIntakeForm
          onCancel={() => setAdding(false)}
          onCreated={(application) => {
            upsert(application);
            setAdding(false);
            setSelectedId(application.id);
          }}
          onError={setError}
        />
      ) : apps.length > 0 ? (
        <Button variant="primary" onClick={() => { setError(""); setAdding(true); }} aria-label="+ Track a job"><Plus className="h-4 w-4" aria-hidden="true" />Track a job</Button>
      ) : null}

      {/* Detail + kit */}
      {selected && (
        <ApplicationDetail
          key={selected.id}
          app={selected}
          canKit={canKit}
          canExport={canExport}
          resumeVariant={initialResumeVariants.find((variant) => variant.id === selected.resume_variant_id) ?? null}
          onUpdated={upsert}
          onDelete={() => remove(selected)}
          followUps={followUps.filter((item) => item.applicationId === selected.id)}
          onFollowUp={(id) => setFollowUps((current) => current.filter((item) => item.id !== id))}
          companyApplications={apps.filter((item) => item.company.trim().toLowerCase() === selected.company.trim().toLowerCase())}
          companyProfile={companies.find((item) => item.name.trim().toLowerCase() === selected.company.trim().toLowerCase()) ?? null}
          onCompanyUpdated={(company) => setCompanies((current) => current.map((item) => item.id === company.id ? company : item))}
        />
      )}

      <FollowUpQueue followUps={followUps} applications={apps} onDone={(id) => setFollowUps((current) => current.filter((item) => item.id !== id))} />
    </div>
  );
}

function ApplicationSummary({ analytics }: { analytics: ApplicationAnalytics }) {
  const values = [
    ["Applications", analytics.total, "tracked", Building2], ["Active", analytics.active, "in progress", Activity],
    ["Interview rate", `${analytics.interviewRate}%`, `${analytics.interviews} reached`, ChartNoAxesCombined], ["Offer rate", `${analytics.offerRate}%`, `${analytics.offers} offers`, CircleCheck],
    ["Average match", `${analytics.averageMatchScore}%`, "application evidence", Gauge], ["Follow-ups", analytics.followUpsDue, "due now", BellRing],
  ] as const;
  return <section className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6" aria-label="Application analytics">{values.map(([label, value, detail, Icon]) => <StatCard key={label} label={label} value={value} detail={detail} icon={<Icon className="h-4 w-4" />} />)}</section>;
}

function stageDescription(stage: ApplicationStage) {
  if (stage.category === "won") return "Successful outcome";
  if (stage.category === "lost") return "Closed opportunity";
  if (stage.category === "archived") return "Stored for reference";
  return stage.key === "wishlist" ? "Roles to review" : "Active progress";
}

function AddStageForm({ onCreated, onError }: { onCreated: (stage: ApplicationStage) => void; onError: (message: string) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [label, setLabel] = useState(""); const [category, setCategory] = useState("active"); const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); setBusy(true); onError(""); try { const response = await authenticatedFetch("/api/applications/stages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label, category }) }); const payload = await response.json(); if (!response.ok) onError(payload.error ?? "Stage could not be created."); else onCreated(payload.stage); } catch { onError("Network error - try again."); } finally { setBusy(false); } }
  return <form onSubmit={submit} className="flex flex-col gap-3 border-y border-ui py-4 sm:flex-row sm:items-end"><div className="flex-1"><Label htmlFor="stage-label">Stage name</Label><Input id="stage-label" value={label} onChange={(event) => setLabel(event.target.value)} maxLength={60} placeholder="On-site interview" /></div><div className="sm:w-40"><Label htmlFor="stage-category">Outcome</Label><Select id="stage-category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="active">Active</option><option value="won">Won</option><option value="lost">Lost</option><option value="archived">Archived</option></Select></div><Button type="submit" variant="primary" disabled={busy || label.trim().length < 2}>{busy ? "Adding" : "Add stage"}</Button></form>;
}

function ApplicationIntelligencePanel({ app, busy, error, onAnalyze }: { app: Application; busy: boolean; error: string; onAnalyze: () => void }) {
  const intelligence = app.intelligence;
  if (!intelligence) return (
    <section className="border-y border-ui py-6" aria-labelledby="application-intelligence">
      <JobJourneyProgress current={2} className="mb-5" />
      {busy ? (
        <ProcessingState title="Matching your career evidence" description="Comparing the confirmed Job Profile with the Base Resume and connected GitHub, LinkedIn, project, and portfolio evidence." detail="Visible Resume proof and connected-but-hidden proof are scored separately." />
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light">Job Tailoring / Step 2</p><h3 id="application-intelligence" className="mt-1.5 text-lg font-semibold leading-7">See how your evidence fits this role</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Compare the selected Resume with the confirmed job requirements and connected career proof.</p>{error && <p className="mt-2 text-xs text-danger-light" role="alert">{error}</p>}</div>
          <Button variant="primary" size="sm" onClick={onAnalyze}><Sparkles className="h-4 w-4" />Analyze application</Button>
        </div>
      )}
    </section>
  );
  const visible = intelligence.scores.filter((score) => score.available).slice(0, 6);
  return (
    <section aria-labelledby="application-intelligence" aria-busy={busy}>
      <JobJourneyProgress current={3} className="mb-5" />
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ui pb-5">
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light">Job Tailoring / Evidence analyzed</p><h3 id="application-intelligence" className="mt-1.5 text-lg font-semibold leading-7">{app.role_title} at {app.company}</h3><p className="mt-2 text-sm leading-6 text-muted">Evidence readiness, not a hiring prediction. Analysis confidence {intelligence.confidence}%.</p></div>
        <Button variant="secondary" size="sm" onClick={onAnalyze} disabled={busy}><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin motion-reduce:animate-none" : ""}`} />{busy ? "Refreshing" : "Refresh analysis"}</Button>
      </div>
      {busy && <ProcessingState className="mt-4" title="Refreshing the match" description="Rechecking the current Resume and connected evidence against the confirmed Job Profile." />}
      {error && <p className="mt-2 text-xs text-danger-light" role="alert">{error}</p>}
      {intelligence.jobProfile && <SavedJobProfileSummary profile={intelligence.jobProfile} confirmed={Boolean(intelligence.jobProfileConfirmed)} />}
      {intelligence.jobMatch?.requirements && <JobEvidenceMatch jobMatch={intelligence.jobMatch} />}
      {intelligence.tailoringPlan && <ApplicationTailoringPlan plan={intelligence.tailoringPlan} applicationId={app.id} roleTitle={app.role_title} company={app.company} />}
      <div className="mt-5 grid gap-4 border-y border-ui py-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map((item) => <div key={item.id}><div className="flex items-center justify-between gap-2"><span className="text-xs text-muted">{item.label}</span><span className="font-semibold tabular-nums">{item.score}</span></div><Progress value={item.score} className="mt-2" /><p className="mt-2 text-[11px] leading-4 text-subtle" title={item.how}>{item.evidence.slice(0, 2).join("; ")}</p></div>)}</div>
      {intelligence.risks.length > 0 && <div className="mt-5"><p className="text-xs font-medium text-warning-light">Priority risks</p><div className="mt-2 divide-y divide-ui border-y border-ui">{intelligence.risks.slice(0, 4).map((risk) => <div key={risk.key} className="py-3"><p className="text-xs font-medium">{risk.summary}</p><p className="mt-1 text-[11px] text-subtle">{risk.mitigation}</p></div>)}</div></div>}
    </section>
  );
}

function SavedJobProfileSummary({ profile, confirmed }: { profile: NormalizedJobProfile; confirmed: boolean }) {
  return (
    <div className="mt-6 border-y border-ui py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">What TalentLaunch understood</p>
          <p className="mt-1.5 text-xs text-subtle">{profile.target.roleTitle ?? "Role not detected"} at {profile.target.company ?? "company not detected"}</p>
        </div>
        <span className={`rounded-md border px-2 py-1 text-[10px] font-medium ${confirmed ? "border-success/30 bg-success/10 text-success-light" : "border-warning/30 bg-warning/10 text-warning-light"}`}>
          {confirmed ? "Confirmed" : "Needs confirmation"}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {profile.skills.slice(0, 12).map((skill) => <span key={skill.name} title={skill.evidence} className={`rounded-md border px-2 py-1 text-[10px] font-medium ${skill.priority === "required" ? "border-danger/25 bg-danger/8 text-danger-light" : skill.priority === "preferred" ? "border-warning/25 bg-warning/8 text-warning-light" : "border-ui bg-surface-raised text-muted"}`}>{skill.name} · {skill.priority}</span>)}
        {!profile.skills.length && <span className="text-[11px] text-subtle">No known skill signals detected.</span>}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <p className="text-[11px] leading-5 text-muted"><span className="font-medium text-foreground">Responsibilities:</span> {profile.responsibilities.slice(0, 3).join(" ") || "Review the source text."}</p>
        <p className="text-[11px] leading-5 text-muted"><span className="font-medium text-foreground">Qualifications:</span> {profile.qualifications.slice(0, 3).join(" ") || "No explicit qualifications detected."}</p>
      </div>
    </div>
  );
}

function ApplicationMetadataEditor({ app, onUpdated }: { app: Application; onUpdated: (application: Application) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [form, setForm] = useState({ department: app.department ?? "", location: app.location ?? "", employmentType: app.employment_type ?? "", applicationSource: app.application_source ?? "", priority: app.priority, deadline: app.deadline?.slice(0, 10) ?? "", recruiterName: app.recruiter_name ?? "", recruiterEmail: app.recruiter_email ?? "", salaryMin: app.salary_min?.toString() ?? "", salaryMax: app.salary_max?.toString() ?? "", salaryCurrency: app.salary_currency ?? "INR", salaryPeriod: app.salary_period ?? "year" });
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  async function save() { setBusy(true); setMessage(""); try { const response = await authenticatedFetch(`/api/applications/${app.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); const payload = await response.json(); if (!response.ok) setMessage(payload.error ?? "Details could not be saved."); else { onUpdated(payload.application); setMessage("Saved"); } } catch { setMessage("Network error - try again."); } finally { setBusy(false); } }
  return <details className="mt-5 border-y border-ui py-3"><summary className="cursor-pointer text-xs font-medium">Application details</summary><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Field label="Department"><Input value={form.department} onChange={(event) => set("department", event.target.value)} /></Field><Field label="Location"><Input value={form.location} onChange={(event) => set("location", event.target.value)} /></Field><Field label="Employment type"><Input value={form.employmentType} onChange={(event) => set("employmentType", event.target.value)} /></Field><Field label="Source"><Input value={form.applicationSource} onChange={(event) => set("applicationSource", event.target.value)} /></Field><Field label="Priority"><Select value={form.priority} onChange={(event) => set("priority", event.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></Select></Field><Field label="Deadline"><Input type="date" value={form.deadline} onChange={(event) => set("deadline", event.target.value)} /></Field><Field label="Recruiter"><Input value={form.recruiterName} onChange={(event) => set("recruiterName", event.target.value)} /></Field><Field label="Recruiter email"><Input type="email" value={form.recruiterEmail} onChange={(event) => set("recruiterEmail", event.target.value)} /></Field><Field label="Salary minimum"><Input type="number" min={0} value={form.salaryMin} onChange={(event) => set("salaryMin", event.target.value)} /></Field><Field label="Salary maximum"><Input type="number" min={0} value={form.salaryMax} onChange={(event) => set("salaryMax", event.target.value)} /></Field><Field label="Currency"><Input value={form.salaryCurrency} maxLength={3} onChange={(event) => set("salaryCurrency", event.target.value.toUpperCase())} /></Field><Field label="Period"><Select value={form.salaryPeriod} onChange={(event) => set("salaryPeriod", event.target.value)}><option value="hour">Hour</option><option value="month">Month</option><option value="year">Year</option></Select></Field></div><div className="mt-4 flex items-center gap-3"><Button variant="secondary" size="sm" onClick={save} disabled={busy}>{busy ? "Saving" : "Save details"}</Button>{message && <span className="text-xs text-subtle">{message}</span>}</div></details>;
}

function CompanyIntelligence({ company, applications, profile, onUpdated }: { company: string; applications: Application[]; profile: ApplicationCompany | null; onUpdated: (company: ApplicationCompany) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const interviews = applications.filter((item) => /interview|assessment|recruiter_call/.test(item.stage_key)).length;
  const offers = applications.filter((item) => ["offer", "accepted"].includes(item.stage_key)).length;
  const scores = applications.map((item) => item.match_score).filter((value): value is number => value != null);
  const [form, setForm] = useState({ industry: profile?.industry ?? "", size: profile?.size ?? "", websiteUrl: profile?.websiteUrl ?? "", recruiterNotes: profile?.recruiterNotes ?? "" }); const [busy, setBusy] = useState(false);
  async function save() { if (!profile) return; setBusy(true); const response = await authenticatedFetch(`/api/applications/companies/${profile.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }); const payload = await response.json(); if (response.ok) onUpdated(payload.company); setBusy(false); }
  return <details className="border-b border-ui py-3"><summary className="cursor-pointer text-xs font-medium">Company intelligence</summary><div className="mt-3 grid gap-3 sm:grid-cols-4"><MiniMetric label="Applications" value={applications.length} /><MiniMetric label="Interview rate" value={`${Math.round(interviews / Math.max(applications.length, 1) * 100)}%`} /><MiniMetric label="Offer rate" value={`${Math.round(offers / Math.max(applications.length, 1) * 100)}%`} /><MiniMetric label="Average match" value={`${scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : 0}%`} /></div>{profile && <div className="mt-4 grid gap-3 sm:grid-cols-3"><Field label="Industry"><Input value={form.industry} onChange={(event) => setForm((current) => ({ ...current, industry: event.target.value }))} /></Field><Field label="Company size"><Input value={form.size} onChange={(event) => setForm((current) => ({ ...current, size: event.target.value }))} /></Field><Field label="Website"><Input type="url" value={form.websiteUrl} onChange={(event) => setForm((current) => ({ ...current, websiteUrl: event.target.value }))} /></Field><div className="sm:col-span-3"><Label>Recruiter notes</Label><textarea value={form.recruiterNotes} onChange={(event) => setForm((current) => ({ ...current, recruiterNotes: event.target.value }))} rows={3} className="w-full rounded-lg border border-ui bg-control px-3 py-2 text-sm outline-none focus:border-brand/70" /></div><Button variant="secondary" size="sm" onClick={save} disabled={busy}>{busy ? "Saving" : "Save company profile"}</Button></div>}<p className="mt-3 text-[11px] text-subtle">Based only on your saved history for {company}. Talent Launch does not infer market-wide hiring trends without a verified data source.</p></details>;
}

function MiniMetric({ label, value }: { label: string; value: string | number }) { return <div className="border-l border-ui pl-3"><p className="text-[10px] uppercase text-subtle">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums">{value}</p></div>; }

function AttachmentManager({ applicationId, attachments, onChange }: { applicationId: string; attachments: ApplicationAttachment[]; onChange: React.Dispatch<React.SetStateAction<ApplicationAttachment[]>> }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function upload(file: File | undefined) { if (!file) return; setBusy(true); setMessage(""); try { const form = new FormData(); form.set("file", file); const response = await authenticatedFetch(`/api/applications/${applicationId}/attachments`, { method: "POST", body: form }); const payload = await response.json(); if (!response.ok) setMessage(payload.error ?? "Upload failed."); else onChange((current) => [payload.attachment, ...current]); } catch { setMessage("Network error - try again."); } finally { setBusy(false); } }
  async function download(item: ApplicationAttachment) { const response = await authenticatedFetch(`/api/applications/${applicationId}/attachments/${item.id}`, { method: "POST" }); const payload = await response.json(); if (response.ok) window.open(payload.signedUrl, "_blank", "noopener,noreferrer"); else setMessage(payload.error ?? "Download failed."); }
  async function remove(item: ApplicationAttachment) { const response = await authenticatedFetch(`/api/applications/${applicationId}/attachments/${item.id}`, { method: "DELETE" }); if (response.ok) onChange((current) => current.filter((entry) => entry.id !== item.id)); else setMessage("Document could not be removed."); }
  return <details className="border-b border-ui py-3"><summary className="cursor-pointer text-xs font-medium">Private documents ({attachments.length})</summary><div className="mt-3"><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ui px-3 py-2 text-xs hover:bg-surface-hover"><Plus className="h-4 w-4" />{busy ? "Uploading" : "Add PDF or DOCX"}<input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" disabled={busy} onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>{message && <p className="mt-2 text-xs text-danger-light">{message}</p>}<div className="mt-3 divide-y divide-ui">{attachments.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-2 text-xs"><div className="min-w-0"><p className="truncate">{item.originalName}</p><p className="text-[10px] text-subtle">{Math.ceil(item.byteSize / 1024)} KB - {new Date(item.createdAt).toLocaleDateString()}</p></div><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => download(item)}>Open</Button><Button variant="ghost" size="sm" onClick={() => remove(item)}>Remove</Button></div></div>)}</div></div></details>;
}

function ApplicationEventForm({ applicationId, onCreated }: { applicationId: string; onCreated: (event: ApplicationEvent) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch(); const [open, setOpen] = useState(false); const [type, setType] = useState("interview_scheduled"); const [summary, setSummary] = useState(""); const [occurredAt, setOccurredAt] = useState(""); const [busy, setBusy] = useState(false);
  const labels: Record<string, string> = { application_viewed: "Application viewed", assessment: "Assessment", interview_scheduled: "Interview scheduled", interview_completed: "Interview completed", offer_received: "Offer received", accepted: "Offer accepted", rejected: "Application rejected", follow_up: "Follow-up sent", note: "Note", document_requested: "Document requested" };
  async function save() { setBusy(true); const response = await authenticatedFetch(`/api/applications/${applicationId}/events`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, title: labels[type], summary, occurredAt: occurredAt || undefined }) }); const payload = await response.json(); if (response.ok) { onCreated(payload.event); setOpen(false); setSummary(""); setOccurredAt(""); } setBusy(false); }
  if (!open) return <Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Record</Button>;
  return <div className="mt-3 grid w-full gap-2 sm:grid-cols-2"><Select aria-label="Event type" value={type} onChange={(event) => setType(event.target.value)}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select><Input aria-label="Event notes" value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Optional notes" /><Input aria-label="Event date" type="datetime-local" value={occurredAt} onChange={(event) => setOccurredAt(event.target.value)} /><div className="flex items-center justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" size="sm" onClick={save} disabled={busy}>{busy ? "Saving" : "Save event"}</Button></div></div>;
}

function FollowUpRow({ item, onDone }: { item: ApplicationFollowUp; onDone: (id: string) => void }) {
  const { authenticatedFetch } = useAuthenticatedFetch(); const [busy, setBusy] = useState(false);
  async function complete() { setBusy(true); const response = await authenticatedFetch(`/api/applications/follow-ups/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "completed" }) }); if (response.ok) onDone(item.id); else setBusy(false); }
  return <div className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="text-xs font-medium leading-5 text-foreground">{item.title}</p><p className="mt-1 text-[11px] leading-4 text-muted">{item.reason}</p><p className="mt-1.5 text-[10px] text-subtle">Due {new Date(item.dueAt).toLocaleString()}</p></div><Button variant="ghost" size="icon" title="Mark complete" aria-label={`Complete ${item.title}`} onClick={complete} disabled={busy}><CircleCheck className="h-4 w-4" /></Button></div>;
}

function FollowUpQueue({ followUps, applications, onDone }: { followUps: ApplicationFollowUp[]; applications: Application[]; onDone: (id: string) => void }) {
  if (!followUps.length) return null;
  return <section className="rounded-lg border border-ui bg-surface/55 p-4 sm:p-5" aria-labelledby="follow-up-queue"><div className="flex items-start gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><CalendarClock className="h-4 w-4" /></span><div><h2 id="follow-up-queue" className="text-sm font-medium">Follow-up queue</h2><p className="mt-1 text-xs text-subtle">Time-sensitive actions across tracked opportunities.</p></div></div><div className="mt-4 divide-y divide-ui border-y border-ui">{followUps.slice(0, 12).map((item) => <div key={item.id}><p className="pt-3 text-[10px] font-medium text-subtle">{applications.find((app) => app.id === item.applicationId)?.company ?? "Application"}</p><FollowUpRow item={item} onDone={onDone} /></div>)}</div></section>;
}

function legacyStage(status: Application["status"]): string { return status === "saved" ? "wishlist" : status === "interviewing" ? "technical_interview" : status; }

function deriveAnalytics(applications: Application[], followUps: ApplicationFollowUp[], initial: ApplicationAnalytics): ApplicationAnalytics {
  const active = applications.filter((app) => !["accepted", "rejected", "archived"].includes(app.stage_key)).length;
  const interviews = applications.filter((app) => /interview|assessment|recruiter_call/.test(app.stage_key)).length;
  const offers = applications.filter((app) => ["offer", "accepted"].includes(app.stage_key)).length;
  const match = applications.map((app) => app.match_score).filter((value): value is number => value != null);
  return { ...initial, total: applications.length, active, interviews, offers, rejected: applications.filter((app) => app.stage_key === "rejected").length, followUpsDue: followUps.filter((item) => Date.parse(item.dueAt) <= Date.now()).length, interviewRate: Math.round(interviews / Math.max(applications.filter((app) => app.status !== "saved").length, 1) * 100), offerRate: Math.round(offers / Math.max(applications.filter((app) => app.status !== "saved").length, 1) * 100), averageMatchScore: match.length ? Math.round(match.reduce((sum, value) => sum + value, 0) / match.length) : 0 };
}

function ApplicationCard({
  app,
  stage,
  selected,
  onSelect,
  onMove,
}: {
  app: Application;
  stage: ApplicationStage;
  selected: boolean;
  onSelect: () => void;
  onMove: (dir: 1 | -1) => void;
}) {
  const first = stage.position === Math.min(stage.position, 10);
  const last = stage.category === "archived" || stage.key === "rejected";
  return (
    <div
      className={`rounded-lg border p-3 transition-[background-color,border-color] duration-150 motion-reduce:transition-none ${
        selected ? "border-brand/60 bg-brand/10" : "border-ui bg-surface-raised/65 hover:border-ui-strong hover:bg-surface-hover"
      }`}
    >
      <button onClick={onSelect} aria-pressed={selected} className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-surface">
        <p className="truncate text-sm font-medium text-foreground" title={app.company}>{app.company}</p>
        <p className="mt-1 truncate text-xs text-muted" title={app.role_title}>{app.role_title}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium capitalize ${app.priority === "urgent" ? "border-danger/30 bg-danger/10 text-danger-light" : app.priority === "high" ? "border-warning/30 bg-warning/10 text-warning-light" : "border-ui bg-surface text-subtle"}`}>{app.priority}</span>
          {app.match_score != null && <span className="text-[11px] font-medium tabular-nums text-brand-light">{app.match_score}% match</span>}
        </div>
        {app.match_score != null && <Progress value={app.match_score} className="mt-2" />}
      </button>
      <div className="mt-3 flex items-center justify-between border-t border-ui/75 pt-2.5">
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onMove(-1)}
            disabled={first}
            title="Move back"
            aria-label={`Move ${app.company} back`}
            className="h-8 w-8"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onMove(1)}
            disabled={last}
            title="Move forward"
            aria-label={`Move ${app.company} forward`}
            className="h-8 w-8"
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
        <div className="flex gap-1">
          {app.kit && (
            <span className="rounded-md border border-success/25 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success-light">
              Kit ready
            </span>
          )}
          {app.interview_prep && (
            <span className="rounded-md border border-info/25 bg-info/10 px-2 py-0.5 text-[10px] font-medium text-info-light">
              Prep ready
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function ApplicationResumeHandoff({ app, canExport, resumeVariant, events, onTimelineChanged }: { app: Application; canExport: boolean; resumeVariant: ResumeVariantSummary | null; events: ApplicationEvent[]; onTimelineChanged: () => Promise<void> }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [busy, setBusy] = useState<"open" | "pdf" | "docx" | "submit" | null>(null);
  const [message, setMessage] = useState("");
  const [confirmingSubmission, setConfirmingSubmission] = useState(false);
  const metrics = readResumeVariantMetrics(app.tailoring_report);
  const qualityScore = metrics.resumeQualityScore ?? app.ats_score;
  const jobFitScore = metrics.jobFitScore ?? app.match_score;
  const freshness = resumeVariant?.freshness ?? { status: "unknown" as const, reasons: ["verification_context_missing" as const] };
  const isCurrent = freshness.status === "current";
  const canDownload = isCurrent && metrics.exportCertified;
  const latestExport = useMemo(() => events
    .filter((event) => event.type === "resume_exported")
    .map((event) => ({ event, artifact: normalizeApplicationResumeArtifact(event.metadata) }))
    .find((item) => item.artifact?.variantId === app.resume_variant_id && item.artifact.applicationId === app.id) ?? null, [app.id, app.resume_variant_id, events]);
  const confirmedSubmission = useMemo(() => latestExport ? events.find((event) => event.type === "resume_submitted" && event.metadata.exportEventId === latestExport.event.id) ?? null : null, [events, latestExport]);

  if (!app.resume_variant_id) {
    const hasTailoringPlan = Boolean(app.intelligence?.tailoringPlan?.items.length);
    return <section className="mt-5 flex flex-col gap-3 border-y border-ui py-4 sm:flex-row sm:items-center sm:justify-between" aria-labelledby="application-resume">
      <div><h3 id="application-resume" className="text-sm font-medium">Application draft</h3><p className="mt-1 text-xs text-subtle">{hasTailoringPlan ? "Start from the verified tailoring plan so Builder opens on the highest-priority change." : "Create a role-specific Resume Variant from this saved job description."}</p></div>
      {hasTailoringPlan
        ? <a href="#tailoring-plan-heading" className="inline-flex h-9 items-center justify-center rounded-md border border-brand/30 bg-brand/10 px-3 text-xs font-medium text-brand-light">Review tailoring plan</a>
        : <Link href="/dashboard/builder" className="inline-flex h-9 items-center justify-center rounded-md border border-brand/30 bg-brand/10 px-3 text-xs font-medium text-brand-light">Open Resume Builder</Link>}
    </section>;
  }

  async function openInBuilder() {
    setBusy("open"); setMessage("");
    try {
      const stateResponse = await authenticatedFetch("/api/v1/resume-builder");
      const statePayload = await stateResponse.json().catch(() => ({})) as {
        data?: { revision?: unknown };
        revision?: unknown;
        detail?: string;
        error?: string;
      };
      if (!stateResponse.ok) {
        throw new Error(statePayload.detail ?? statePayload.error ?? "The current Resume Draft could not be checked.");
      }
      const expectedRevision = Number(statePayload.data?.revision ?? statePayload.revision);
      if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
        throw new Error("The current Resume Draft revision is unavailable. Reload and try again.");
      }
      const response = await authenticatedFetch(`/api/v1/resume-variants/${app.resume_variant_id}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.detail ?? payload.error ?? "The linked Resume Variant could not be opened.");
      }
      window.location.assign("/dashboard/builder");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The linked Resume Variant could not be opened.");
      setBusy(null);
    }
  }

  async function download(format: "pdf" | "docx") {
    if (!canExport) { setMessage("Resume downloads require a configured paid plan."); return; }
    setBusy(format); setMessage("");
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${app.resume_variant_id}/export?format=${format}`, { method: "POST" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.detail ?? payload.error ?? "The certified Resume Variant could not be downloaded.");
      }
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `${app.company}_${app.role_title}_Resume.${format}`.replace(/[^\w.-]+/g, "_");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      await onTimelineChanged();
      setMessage(`Certified ${format.toUpperCase()} exported and recorded in the application timeline.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The certified Resume Variant could not be downloaded.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmSubmission() {
    if (!latestExport) return;
    setBusy("submit"); setMessage("");
    try {
      const response = await authenticatedFetch(`/api/applications/${app.id}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "resume_submitted", exportEventId: latestExport.event.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "The Resume submission could not be confirmed.");
      setConfirmingSubmission(false);
      await onTimelineChanged();
      setMessage("Resume submission confirmed. The exact exported artifact is now in the timeline.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The Resume submission could not be confirmed.");
    } finally {
      setBusy(null);
    }
  }

  return <><section className="mt-5 border-y border-ui py-4" aria-labelledby="application-resume">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="flex items-center gap-2"><FileCheck2 className={`h-4 w-4 ${canDownload ? "text-success-light" : "text-warning-light"}`} aria-hidden="true" /><h3 id="application-resume" className="text-sm font-medium">Application resume</h3></div><p className="mt-1 text-xs text-subtle">The exact Resume Variant linked to this application.</p></div>
      <span className={`rounded border px-2 py-1 text-[10px] font-medium ${canDownload ? "border-success/25 text-success-light" : "border-warning/25 text-warning-light"}`}>{!isCurrent ? "Update required" : metrics.verified90Plus ? "90+ verified" : metrics.exportCertified ? "PDF and DOCX verified" : "Verification required"}</span>
    </div>
    <div className="mt-3 grid max-w-sm grid-cols-2 gap-3 text-xs"><div className="border-l border-ui pl-3"><p className="text-subtle">Resume quality</p><p className="mt-1 font-semibold tabular-nums">{qualityScore == null ? "--" : `${Math.round(qualityScore)}/100`}</p></div><div className="border-l border-ui pl-3"><p className="text-subtle">Job fit</p><p className="mt-1 font-semibold tabular-nums">{jobFitScore == null ? "--" : `${Math.round(jobFitScore)}/100`}</p></div></div>
    <div className="mt-3 border-l border-ui pl-3 text-xs">
      <p className="text-subtle">Submission artifact</p>
      {latestExport?.artifact ? <p className="mt-1 text-muted"><span className="font-medium">{latestExport.artifact.format.toUpperCase()}</span> exported {new Date(latestExport.artifact.exportedAt).toLocaleString()} <span className="text-subtle">- SHA-256 {latestExport.artifact.sha256.slice(0, 12)}</span></p> : <p className="mt-1 text-subtle">Download a certified PDF or DOCX to create an exact artifact record.</p>}
      {confirmedSubmission && <p className="mt-1 inline-flex items-center gap-1.5 font-medium text-success-light"><CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />Submission confirmed {new Date(confirmedSubmission.occurredAt).toLocaleString()}</p>}
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" onClick={() => isCurrent ? void openInBuilder() : window.location.assign(`/dashboard/builder?variantId=${encodeURIComponent(app.resume_variant_id!)}`)} disabled={busy !== null}>{busy === "open" ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <FileCheck2 className="h-4 w-4" />}{isCurrent ? metrics.exportCertified ? "Open linked resume" : "Reopen and verify" : "Review updates"}</Button>
      {canDownload && <><Button variant="secondary" size="sm" onClick={() => download("pdf")} disabled={busy !== null || !canExport}>{busy === "pdf" ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Download className="h-4 w-4" />}PDF</Button><Button variant="secondary" size="sm" onClick={() => download("docx")} disabled={busy !== null || !canExport}>{busy === "docx" ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Download className="h-4 w-4" />}DOCX</Button></>}
      {latestExport && !confirmedSubmission && <Button variant="primary" size="sm" onClick={() => setConfirmingSubmission(true)} disabled={busy !== null}><CircleCheck className="h-4 w-4" />Mark as submitted</Button>}
      {!canExport && <Link href="/dashboard/billing" className="text-xs text-brand-light">Unlock downloads</Link>}
    </div>
    {!isCurrent && <p className="mt-3 text-[11px] leading-4 text-warning-light">{resumeVariantFreshnessMessages(freshness).join(" ")} Review competing section changes in the Builder before rebasing.</p>}
    {message && <p role="status" className="mt-3 text-xs text-warning-light">{message}</p>}
  </section><ConfirmationDialog
    open={confirmingSubmission}
    onClose={() => { if (busy !== "submit") setConfirmingSubmission(false); }}
    onConfirm={() => void confirmSubmission()}
    title="Confirm Resume submission"
    description="Only confirm this after you sent this exact Resume artifact with the application."
    confirmLabel="Confirm submitted"
    confirmVariant="primary"
    pending={busy === "submit"}
    pendingLabel="Confirming"
  >
    {latestExport?.artifact && <div className="space-y-2 text-sm"><p className="font-medium">{latestExport.artifact.filename}</p><p className="text-muted">{latestExport.artifact.format.toUpperCase()} - {Math.ceil(latestExport.artifact.byteSize / 1024)} KB</p><p className="break-all font-mono text-xs text-subtle">SHA-256 {latestExport.artifact.sha256}</p></div>}
  </ConfirmationDialog></>;
}

function ApplicationDetail({
  app,
  canKit,
  canExport,
  resumeVariant,
  onUpdated,
  onDelete,
  followUps,
  onFollowUp,
  companyApplications,
  companyProfile,
  onCompanyUpdated,
}: {
  app: Application;
  canKit: boolean;
  canExport: boolean;
  resumeVariant: ResumeVariantSummary | null;
  onUpdated: (app: Application) => void;
  onDelete: () => void;
  followUps: ApplicationFollowUp[];
  onFollowUp: (id: string) => void;
  companyApplications: Application[];
  companyProfile: ApplicationCompany | null;
  onCompanyUpdated: (company: ApplicationCompany) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [showJd, setShowJd] = useState(false);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [events, setEvents] = useState<ApplicationEvent[]>([]);
  const [attachments, setAttachments] = useState<ApplicationAttachment[]>([]);

  const refreshEvents = useCallback(async () => {
    const response = await authenticatedFetch(`/api/applications/${app.id}/events`);
    if (response.ok) setEvents((await response.json()).events ?? []);
  }, [app.id, authenticatedFetch]);

  useEffect(() => {
    authenticatedFetch(`/api/applications/${app.id}/events`).then(async (response) => {
      if (response.ok) setEvents((await response.json()).events ?? []);
    }).catch(() => undefined);
    authenticatedFetch(`/api/applications/${app.id}/attachments`).then(async (response) => {
      if (response.ok) setAttachments((await response.json()).attachments ?? []);
    }).catch(() => undefined);
  }, [app.id, authenticatedFetch]);

  async function analyze() {
    setAnalysisBusy(true); setAnalysisError("");
    try {
      const response = await authenticatedFetch(`/api/applications/${app.id}/analyze`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force: true }) });
      const payload = await response.json();
      if (!response.ok) { setAnalysisError(payload.error ?? "Analysis is unavailable."); return; }
      onUpdated({ ...app, intelligence: payload.intelligence, match_score: payload.intelligence.overallScore });
    } catch { setAnalysisError("Network error - try again."); } finally { setAnalysisBusy(false); }
  }

  return (
    <div className="rounded-lg border border-ui bg-surface p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ui pb-5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light">Selected application</p>
          <h2 className="mt-1.5 break-words text-xl font-semibold leading-7 text-foreground">
            {app.company} — {app.role_title}
          </h2>
          <p className="mt-1.5 text-xs text-subtle">
            Added {new Date(app.created_at).toLocaleDateString()}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          <Link
            href={`/dashboard/checker?applicationId=${encodeURIComponent(app.id)}`}
            className={buttonStyles({ variant: "secondary", size: "sm", className: "flex-1 sm:flex-none" })}
          >
            Use in Resume Checker
          </Link>
          <Link
            href={`/dashboard/interviews?applicationId=${encodeURIComponent(app.id)}`}
            className={buttonStyles({ variant: "secondary", size: "sm", className: "flex-1 sm:flex-none" })}
          >
            Practice interview
          </Link>
          <Button variant="ghost" size="sm" onClick={() => setShowJd((s) => !s)} aria-expanded={showJd} aria-controls="selected-job-description">
            {showJd ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            {showJd ? "Hide JD" : "View JD"}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}><Trash2 className="h-4 w-4" aria-hidden="true" />Delete</Button>
        </div>
      </div>

      <div className="mt-5"><ApplicationIntelligencePanel app={app} busy={analysisBusy} error={analysisError} onAnalyze={analyze} /></div>

      <ApplicationResumeHandoff app={app} canExport={canExport} resumeVariant={resumeVariant} events={events} onTimelineChanged={refreshEvents} />

      <ApplicationMetadataEditor app={app} onUpdated={onUpdated} />
      <AttachmentManager applicationId={app.id} attachments={attachments} onChange={setAttachments} />
      <CompanyIntelligence company={app.company} applications={companyApplications} profile={companyProfile} onUpdated={onCompanyUpdated} />

      {showJd && (
        <section id="selected-job-description" className="mt-6 border-y border-ui py-5" aria-labelledby="selected-job-description-heading">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div><h3 id="selected-job-description-heading" className="text-sm font-medium">Job description</h3><p className="mt-1 text-xs text-subtle">The confirmed source used for this application analysis.</p></div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-subtle">Source text</span>
          </div>
          <pre className="mt-4 max-h-[32rem] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-ui bg-control p-4 font-sans text-sm leading-6 text-muted sm:p-5">{app.jd_text}</pre>
        </section>
      )}

      <div className="mt-6 grid gap-6 border-t border-ui pt-6 lg:grid-cols-2">
        <section aria-labelledby="application-upcoming-actions">
          <div>
            <h3 id="application-upcoming-actions" className="text-sm font-medium">Upcoming actions</h3>
            <p className="mt-1 text-xs text-subtle">Follow-ups and deadlines attached to this opportunity.</p>
          </div>
          {followUps.length > 0 ? (
            <div className="mt-3 divide-y divide-ui border-y border-ui">{followUps.map((item) => <FollowUpRow key={item.id} item={item} onDone={onFollowUp} />)}</div>
          ) : (
            <EmptyState compact className="mt-3" icon={<CalendarClock className="h-4 w-4" />} title="No pending follow-ups" description="New reminders will appear here when this application needs attention." />
          )}
        </section>
        <section aria-labelledby="application-timeline-heading">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 id="application-timeline-heading" className="text-sm font-medium">Application timeline</h3>
              <p className="mt-1 text-xs text-subtle">A chronological record of important application activity.</p>
            </div>
            <ApplicationEventForm applicationId={app.id} onCreated={(event) => setEvents((current) => [event, ...current])} />
          </div>
          {events.length > 0 ? (
            <div className="mt-3 max-h-72 divide-y divide-ui overflow-y-auto border-y border-ui pr-1">
              {events.map((event) => (
                <article key={event.id} className="flex gap-3 py-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><Activity className="h-3.5 w-3.5" /></span>
                  <div className="min-w-0"><p className="text-xs font-medium leading-5 text-foreground">{event.title}</p>{event.summary && <p className="mt-0.5 break-words text-[11px] leading-4 text-muted">{event.summary}</p>}<time className="mt-1.5 block text-[10px] text-subtle" dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString()}</time></div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState compact className="mt-3" icon={<Activity className="h-4 w-4" />} title="No timeline events yet" description="Record an interview, assessment, note, or follow-up to build the history." />
          )}
        </section>
      </div>

      <div className="mt-6">
        {app.kit ? (
          <KitView kit={app.kit} />
        ) : (
          <KitGenerator app={app} canKit={canKit} onUpdated={onUpdated} />
        )}
      </div>

      {/* Interview Prep (Phase 8) */}
      <div className="mt-6 border-t border-ui pt-6">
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
      <p className="text-xs text-muted">
        <span className="font-medium text-foreground">Interview Prep</span> — likely questions with
        STAR answer guides for this exact JD — unlocks with the Full Package plan.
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
      <p className="text-sm font-medium text-foreground">Generate Interview Prep</p>
      <p className="mt-1 text-xs text-muted">
        The questions this interview is likely to ask — behavioral + technical — each with a STAR
        answer guide grounded in your resume, plus smart questions to ask them.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(category === c.id ? "" : c.id)}
            className={`min-h-9 rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 ${
              category === c.id
                ? "border-brand/60 bg-brand/15 text-brand-light"
                : "border-ui bg-control text-muted hover:border-ui-strong hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <Textarea
        value={resume}
        onChange={(e) => setResume(e.target.value)}
        placeholder="Paste your resume text here…"
        rows={7}
        className="mt-3 min-h-40 resize-y"
      />
      {error && <p className="mt-2 text-xs text-danger-light" role="alert">{error}</p>}
      <Button
        variant="primary"
        pending={busy}
        pendingLabel="Preparing..."
        onClick={generate}
        disabled={resume.trim().length < 100 || busy}
        className="mt-3"
      >
        Generate prep
      </Button>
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
        <span className="mr-1 text-sm font-medium text-foreground">Interview Prep</span>
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`min-h-9 rounded-md border px-4 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 ${
              tab === t
                ? "border-brand/60 bg-brand/15 text-brand-light"
                : "border-ui bg-control text-muted hover:border-ui-strong hover:bg-surface-hover hover:text-foreground"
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
              <div key={i} className="rounded-lg border border-ui bg-control p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-foreground">{q.question}</p>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${KIND_STYLES[q.kind]}`}
                  >
                    {q.kind}
                  </span>
                </div>
                <p className="mt-2 text-xs italic text-subtle">{q.why_asked}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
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
                className="rounded-lg border border-ui bg-control px-4 py-3 text-sm text-muted"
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
                className="rounded-lg border border-ui bg-control px-4 py-3 text-sm text-muted"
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
      <div className="rounded-lg border border-brand/30 bg-brand/10 p-6 text-center">
        <p className="text-sm text-muted">
          Generate a full <span className="font-semibold text-foreground">Application Kit</span> — tailored
          resume, cover letter and form answers for this exact JD — with the Full Package plan.
        </p>
        <Link
          href="/dashboard/billing"
          className={buttonStyles({ variant: "primary", size: "lg", className: "mt-4" })}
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
      <p className="text-sm font-medium text-foreground">Generate the Application Kit</p>
      <p className="mt-1 text-xs text-muted">
        Tailored resume + cover letter + answers to the standard form questions, built from your resume
        and this JD. You review and paste — we never auto-submit applications.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(category === c.id ? "" : c.id)}
            className={`min-h-9 rounded-md border px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 ${
              category === c.id
                ? "border-brand/60 bg-brand/15 text-brand-light"
                : "border-ui bg-control text-muted hover:border-ui-strong hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <Textarea
        value={resume}
        onChange={(e) => setResume(e.target.value)}
        placeholder="Paste your resume text here…"
        rows={7}
        className="mt-3 min-h-40 resize-y"
      />
      {error && <p className="mt-2 text-xs text-danger-light" role="alert">{error}</p>}
      <Button
        variant="primary"
        pending={busy}
        pendingLabel="Generating..."
        onClick={generate}
        disabled={resume.trim().length < 100 || busy}
        className="mt-3"
      >
        Generate kit
      </Button>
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
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => copy(label, text)}
      className="text-[11px]"
    >
      {copied === label ? "Copied ✓" : "Copy"}
    </Button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`min-h-9 rounded-md border px-4 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 ${
              tab === t
                ? "border-brand/60 bg-brand/15 text-brand-light"
                : "border-ui bg-control text-muted hover:border-ui-strong hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === "Cover letter" && (
          <div className="rounded-lg border border-ui bg-control p-4">
            <div className="flex justify-end">{copyBtn("cover", kit.cover_letter)}</div>
            <pre className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted">
              {kit.cover_letter}
            </pre>
          </div>
        )}

        {tab === "Form answers" && (
          <div className="space-y-3">
            {kit.form_answers.map((fa, i) => (
              <div key={i} className="rounded-lg border border-ui bg-control p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-foreground">{fa.question}</p>
                  {copyBtn(`fa-${i}`, fa.answer)}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">
                  {fa.answer}
                </p>
              </div>
            ))}
          </div>
        )}

        {tab === "Resume" && (
          <div className="rounded-lg border border-ui bg-control p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-subtle">
                JD-tailored resume (Markdown) — polish it further in the{" "}
                <Link href="/dashboard/builder" className="text-brand-light underline">
                  Resume Builder
                </Link>
                .
              </p>
              {copyBtn("resume", kit.resume_markdown)}
            </div>
            <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-muted">
              {kit.resume_markdown}
            </pre>
          </div>
        )}

        {tab === "Highlights" && (
          <ul className="space-y-2">
            {kit.highlights.map((h, i) => (
              <li
                key={i}
                className="rounded-lg border border-ui bg-control px-4 py-3 text-sm text-muted"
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
