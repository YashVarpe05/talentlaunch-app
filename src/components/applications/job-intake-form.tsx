"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileText, Link2, RefreshCw, Type, Upload } from "lucide-react";
import type { Application } from "@/lib/applications";
import type { JobProfileSourceKind, NormalizedJobProfile } from "@/lib/job-profile";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { Button } from "@/components/ui/button";
import { Alert, ProcessingState, Progress } from "@/components/ui/feedback";
import { FormField, Input, Textarea } from "@/components/ui/form";
import { JobJourneyProgress } from "@/components/applications/job-journey-progress";

type IntakeMode = "text" | "file" | "url";

export function JobIntakeForm({ onCreated, onCancel, onError }: {
  onCreated: (application: Application) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<IntakeMode>("text");
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [profile, setProfile] = useState<NormalizedJobProfile | null>(null);
  const [profileCurrent, setProfileCurrent] = useState(false);
  const [sourceEdited, setSourceEdited] = useState(false);
  const [busy, setBusy] = useState<"understand" | "save" | null>(null);
  const [message, setMessage] = useState("");

  const hasSource = mode === "text" ? jobDescription.trim().length >= 80 : mode === "url" ? /^https:\/\//i.test(sourceUrl.trim()) : Boolean(file);
  const canSave = Boolean(profile && profileCurrent && company.trim() && roleTitle.trim() && jobDescription.trim().length >= 80 && !busy);

  function changeMode(next: IntakeMode) {
    setMode(next);
    setProfile(null);
    setProfileCurrent(false);
    setSourceEdited(false);
    setMessage("");
  }

  async function understand(event?: React.FormEvent) {
    event?.preventDefault();
    if (!hasSource || busy) return;
    setBusy("understand");
    setMessage("");
    onError("");
    try {
      const form = new FormData();
      const sourceKind: JobProfileSourceKind = sourceEdited ? "text" : mode === "file"
        ? file?.name.toLowerCase().endsWith(".pdf") ? "pdf" : "docx"
        : mode;
      form.set("sourceKind", sourceKind);
      if (company.trim()) form.set("company", company.trim());
      if (roleTitle.trim()) form.set("roleTitle", roleTitle.trim());
      if (location.trim()) form.set("location", location.trim());
      if (employmentType.trim()) form.set("employmentType", employmentType.trim());
      if (mode === "text" || sourceEdited) form.set("jobDescription", jobDescription);
      if (mode === "url" && !sourceEdited) form.set("sourceUrl", sourceUrl.trim());
      if (mode === "file" && file && !sourceEdited) form.set("file", file);
      const response = await authenticatedFetch("/api/job-tailoring/understand", { method: "POST", body: form });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "The job description could not be understood.");
      const nextProfile = (payload.jobProfile ?? payload.data?.jobProfile) as NormalizedJobProfile | undefined;
      const extractedText = String(payload.jobDescription ?? payload.data?.jobDescription ?? "");
      if (!nextProfile || extractedText.length < 80) throw new Error("The job profile response was incomplete.");
      setProfile(nextProfile);
      setProfileCurrent(true);
      setSourceEdited(false);
      setJobDescription(extractedText);
      setCompany(company.trim() || nextProfile.target.company || "");
      setRoleTitle(roleTitle.trim() || nextProfile.target.roleTitle || "");
      setLocation(nextProfile.target.location || location);
      setEmploymentType(nextProfile.target.employmentType || employmentType);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The job description could not be understood.");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!canSave || !profile) return;
    setBusy("save");
    setMessage("");
    onError("");
    try {
      const applicationSource = profile.source.url ?? (profile.source.kind === "pdf" || profile.source.kind === "docx" ? profile.source.label : null);
      const response = await authenticatedFetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: company.trim(),
          roleTitle: roleTitle.trim(),
          jdText: jobDescription.trim(),
          location: location.trim() || null,
          employmentType: employmentType.trim() || null,
          applicationSource,
          confirmJobProfile: true,
          jobProfileSourceKind: profile.source.kind,
          jobProfileSourceLabel: profile.source.label,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "The job could not be saved.");
      const application = (payload.application ?? payload.data?.application) as Application | undefined;
      if (!application) throw new Error("The saved Application response was incomplete.");
      onCreated(application);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The job could not be saved.";
      setMessage(detail);
      onError(detail);
    } finally {
      setBusy(null);
    }
  }

  function editSource(value: string) {
    setJobDescription(value);
    setProfileCurrent(false);
    setSourceEdited(true);
  }

  return (
    <section className="rounded-lg border border-ui bg-surface px-4 py-5 shadow-card sm:px-6 sm:py-6" aria-labelledby="job-intake-title">
      <JobJourneyProgress current={1} className="mb-5" />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-light">Job Tailoring / Step 1</p>
          <h2 id="job-intake-title" className="mt-1.5 text-xl font-semibold leading-7">Help TalentLaunch understand the job</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Add the complete job description, then confirm the role, requirements, and responsibilities before Resume matching begins.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>

      <form onSubmit={understand} className="mt-6">
        <div className="flex w-full overflow-x-auto rounded-lg border border-ui bg-control p-1 sm:w-fit" aria-label="Job description source">
          {([
            ["text", Type, "Paste text"],
            ["file", FileText, "PDF or DOCX"],
            ["url", Link2, "Public URL"],
          ] as const).map(([value, Icon, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => changeMode(value)} className={`inline-flex h-9 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 sm:flex-none ${mode === value ? "bg-surface-raised text-foreground shadow-sm" : "text-muted hover:bg-surface-hover hover:text-foreground"}`}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}
            </button>
          ))}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <FormField label="Company" help="Optional before analysis; confirm it before saving."><Input value={company} onChange={(event) => { setCompany(event.target.value); if (profile) setProfileCurrent(false); }} placeholder="Company (e.g. Zerodha)" maxLength={200} /></FormField>
          <FormField label="Role title" help="Optional before analysis; confirm it before saving."><Input value={roleTitle} onChange={(event) => { setRoleTitle(event.target.value); if (profile) setProfileCurrent(false); }} placeholder="Role (e.g. SDE 1 - Backend)" maxLength={200} /></FormField>
        </div>

        {mode === "text" && <FormField className="mt-4" label="Job description"><Textarea className="min-h-64 resize-y text-sm leading-6" value={jobDescription} onChange={(event) => editSource(event.target.value)} rows={10} placeholder="Paste the full job description..." /></FormField>}
        {mode === "url" && <FormField className="mt-3" label="Public job URL" help="Only public HTTPS pages are read. Private and local network URLs are blocked."><Input type="url" value={sourceUrl} onChange={(event) => { setSourceUrl(event.target.value); setProfile(null); setProfileCurrent(false); }} placeholder="https://company.com/careers/job" /></FormField>}
        {mode === "file" && <div className="mt-3"><input ref={fileInput} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setProfile(null); setProfileCurrent(false); }} /><button type="button" onClick={() => fileInput.current?.click()} className="flex min-h-24 w-full items-center justify-center gap-3 border border-dashed border-ui px-4 text-left text-sm text-muted transition-colors hover:border-ui-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55"><Upload className="h-5 w-5 text-brand-light" aria-hidden="true" /><span>{file ? <><span className="block font-medium text-foreground">{file.name}</span><span className="mt-0.5 block text-xs">Click to replace</span></> : <><span className="block font-medium text-foreground">Choose a job-description file</span><span className="mt-0.5 block text-xs">PDF or DOCX, up to 5 MB</span></>}</span></button></div>}

        {!profile && <Button type="submit" variant="primary" size="lg" className="mt-4" disabled={!hasSource || busy !== null} pending={busy === "understand"} pendingLabel="Understanding job">Understand this job</Button>}
      </form>

      {busy === "understand" && <ProcessingState className="mt-4" title="Building the Job Profile" description="Reading the source, separating required and preferred signals, and checking the role context." detail="You will review every extracted requirement before Resume matching begins." />}

      {message && <Alert tone="danger" className="mt-4">{message}</Alert>}
      {profile && <JobProfileReview profile={profile} company={company} roleTitle={roleTitle} location={location} employmentType={employmentType} jobDescription={jobDescription} profileCurrent={profileCurrent} busy={busy} onCompany={(value) => { setCompany(value); setProfileCurrent(false); }} onRoleTitle={(value) => { setRoleTitle(value); setProfileCurrent(false); }} onLocation={(value) => { setLocation(value); setProfileCurrent(false); }} onEmploymentType={(value) => { setEmploymentType(value); setProfileCurrent(false); }} onJobDescription={editSource} onReanalyze={() => void understand()} onSave={() => void save()} canSave={canSave} />}
    </section>
  );
}

function JobProfileReview({ profile, company, roleTitle, location, employmentType, jobDescription, profileCurrent, busy, onCompany, onRoleTitle, onLocation, onEmploymentType, onJobDescription, onReanalyze, onSave, canSave }: {
  profile: NormalizedJobProfile;
  company: string;
  roleTitle: string;
  location: string;
  employmentType: string;
  jobDescription: string;
  profileCurrent: boolean;
  busy: "understand" | "save" | null;
  onCompany: (value: string) => void;
  onRoleTitle: (value: string) => void;
  onLocation: (value: string) => void;
  onEmploymentType: (value: string) => void;
  onJobDescription: (value: string) => void;
  onReanalyze: () => void;
  onSave: () => void;
  canSave: boolean;
}) {
  const required = profile.skills.filter((skill) => skill.priority === "required");
  const preferred = profile.skills.filter((skill) => skill.priority === "preferred");
  const optional = profile.skills.filter((skill) => skill.priority === "optional");
  return (
    <div className="mt-7 border-t border-ui pt-6" data-testid="job-understanding-review">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0"><div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-success-light" aria-hidden="true" /><h3 className="text-base font-semibold">What TalentLaunch understood</h3></div><p className="mt-1.5 text-sm leading-6 text-muted">Confirm this interpretation before Resume matching begins.</p></div>
        <div className="w-full max-w-56 sm:w-56"><Progress value={profile.confidence.overall} label="Extraction confidence" /></div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="Company" required><Input value={company} onChange={(event) => onCompany(event.target.value)} /></FormField>
        <FormField label="Role" required><Input value={roleTitle} onChange={(event) => onRoleTitle(event.target.value)} /></FormField>
        <FormField label="Location"><Input value={location} onChange={(event) => onLocation(event.target.value)} /></FormField>
        <FormField label="Employment type"><Input value={employmentType} onChange={(event) => onEmploymentType(event.target.value)} /></FormField>
      </div>

      <div className="mt-6 grid gap-6 border-y border-ui py-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="min-w-0">
          <p className="text-sm font-medium">Skill signals</p>
          <p className="mt-1 text-xs leading-5 text-subtle">Required signals lead the comparison. Preferred and optional signals remain secondary.</p>
          <SkillGroup label="Required" skills={required} tone="required" />
          <SkillGroup label="Preferred" skills={preferred} tone="preferred" />
          <SkillGroup label="Other signals" skills={optional} tone="optional" />
          {!profile.skills.length && <p className="mt-2 text-xs text-muted">No known skill signals were detected.</p>}
        </div>
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <TextList title="Responsibilities" values={profile.responsibilities} empty="No clear responsibilities detected." />
          <TextList title="Qualifications" values={profile.qualifications} empty="No explicit qualifications detected." />
        </div>
      </div>

      {profile.warnings.length > 0 && <Alert tone="warning" className="mt-4" title="Review needed"><ul className="space-y-1">{profile.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></Alert>}

      <details className="group mt-5 border-y border-ui py-4"><summary className="cursor-pointer text-sm font-medium text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55">Review or correct extracted source text</summary><Textarea className="mt-4 max-h-[32rem] min-h-64 resize-y text-sm leading-6" value={jobDescription} onChange={(event) => onJobDescription(event.target.value)} rows={12} /></details>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!profileCurrent ? <Button variant="primary" size="lg" onClick={onReanalyze} pending={busy === "understand"} pendingLabel="Re-analyzing" disabled={busy !== null || jobDescription.trim().length < 80}><RefreshCw className="h-4 w-4" aria-hidden="true" />Re-analyze corrections</Button> : <Button variant="primary" size="lg" onClick={onSave} pending={busy === "save"} pendingLabel="Saving job" disabled={!canSave}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Confirm and save job</Button>}
        <span className="text-xs text-subtle">No Resume content is changed in this step.</span>
      </div>
    </div>
  );
}

function SkillGroup({ label, skills, tone }: { label: string; skills: NormalizedJobProfile["skills"]; tone: "required" | "preferred" | "optional" }) {
  if (!skills.length) return null;
  const style = tone === "required" ? "border-danger/25 bg-danger/8 text-danger-light" : tone === "preferred" ? "border-warning/25 bg-warning/8 text-warning-light" : "border-ui bg-surface-raised text-muted";
  return <div className="mt-4"><p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label} <span className="ml-1 tabular-nums">{skills.length}</span></p><div className="mt-2 flex flex-wrap gap-2">{skills.map((skill) => <span key={skill.name} title={skill.evidence} className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${style}`}>{skill.name}</span>)}</div></div>;
}

function TextList({ title, values, empty }: { title: string; values: string[]; empty: string }) {
  return <div className="min-w-0"><p className="text-sm font-medium">{title}</p>{values.length ? <ul className="mt-3 space-y-3">{values.slice(0, 6).map((value) => <li key={value} className="border-l-2 border-ui pl-3 text-xs leading-5 text-muted">{value}</li>)}</ul> : <p className="mt-2 text-xs leading-5 text-subtle">{empty}</p>}</div>;
}
