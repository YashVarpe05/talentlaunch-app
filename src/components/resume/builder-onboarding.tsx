"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Check, CheckCircle2, CircleDashed, Contact, Database, FileUp, GitBranch, LoaderCircle, MessageSquareText, RefreshCw, Sparkles } from "lucide-react";
import { Alert, Progress } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/form";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import {
  buildOnboardingResumeMarkdown,
  detectedResumeFieldCount,
  EMPTY_RESUME_ONBOARDING,
  mergeDetectedResumeAnswers,
  missingOnboardingSections,
  onboardingAnswerIsValid,
  type ResumeOnboardingAnswers,
  type ResumeBuilderSourceContext,
  type ResumeBuilderSourceId,
} from "@/lib/resume-builder-onboarding";

type Question = {
  key: keyof ResumeOnboardingAnswers;
  prompt: string;
  detail: string;
  placeholder: string;
  required?: boolean;
  multiline?: boolean;
};

const QUESTIONS: Question[] = [
  { key: "fullName", prompt: "What name should appear at the top?", detail: "Use the same professional name recruiters will see elsewhere.", placeholder: "Your full name", required: true },
  { key: "email", prompt: "What email should recruiters use?", detail: "Use a professional address you check regularly.", placeholder: "you@example.com", required: true },
  { key: "phone", prompt: "Add a phone number?", detail: "Optional. Include the country code when applying internationally.", placeholder: "+91 98765 43210" },
  { key: "location", prompt: "Where are you based?", detail: "A city and country is enough. A full address is unnecessary.", placeholder: "Pune, India" },
  { key: "linkedin", prompt: "What is your LinkedIn profile?", detail: "Talent Launch stores the URL. LinkedIn content is imported only through an official data export or manual input.", placeholder: "linkedin.com/in/your-profile" },
  { key: "github", prompt: "What is your GitHub profile?", detail: "Public repositories and languages can be checked automatically.", placeholder: "github.com/your-username" },
  { key: "portfolio", prompt: "Do you have a portfolio?", detail: "Optional. Add the public site that best demonstrates your work.", placeholder: "yourname.dev" },
  { key: "targetRole", prompt: "Which role are you targeting?", detail: "This gives the first analysis and summary a clear direction.", placeholder: "Frontend Developer", required: true },
  { key: "summary", prompt: "How would you describe your professional direction?", detail: "Share your strongest experience, domain, and the value you create. You can improve it with AI in the editor.", placeholder: "Full-stack developer building reliable web products...", multiline: true },
  { key: "skills", prompt: "What skills should the resume prove?", detail: "List languages, frameworks, databases, cloud platforms, and tools you can defend in an interview.", placeholder: "TypeScript, React, Next.js, Node.js, PostgreSQL", multiline: true },
  { key: "experience", prompt: "Tell me about your experience.", detail: "Add role, organization, dates, and evidence bullets. Internships, freelance, research, and open source all count.", placeholder: "Software Engineer Intern | Company | Jan 2025 - Jun 2025\n- Built...\n- Improved...", multiline: true },
  { key: "projects", prompt: "Which projects best prove your skills?", detail: "For each project, add the problem, your contribution, technology, result, and links.", placeholder: "Project Name | Tech stack | GitHub or live URL\n- Built...\n- Reduced...", multiline: true },
  { key: "education", prompt: "What education should be included?", detail: "Add your current or highest qualification. Earlier schooling is optional unless it adds value.", placeholder: "B.Tech in Computer Science | University | 2022 - 2026", multiline: true },
];

const BUILD_STAGES = ["Reading your profile", "Checking public GitHub evidence", "Building the Base Resume", "Running ATS and quality checks", "Opening the editor"];

type Screen = "welcome" | "upload" | "questions" | "review" | "submitting";

export function BuilderOnboarding({ defaultName = "", defaultEmail = "", initialSourceContext = null }: { defaultName?: string; defaultEmail?: string; initialSourceContext?: ResumeBuilderSourceContext | null }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [screen, setScreen] = useState<Screen>("welcome");
  const [flow, setFlow] = useState<Array<keyof ResumeOnboardingAnswers>>(QUESTIONS.map((item) => item.key));
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<ResumeOnboardingAnswers>({ ...EMPTY_RESUME_ONBOARDING, fullName: defaultName, email: defaultEmail });
  const [draftAnswer, setDraftAnswer] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploadRole, setUploadRole] = useState("");
  const [error, setError] = useState("");
  const [buildStage, setBuildStage] = useState(0);
  const [sourceContext, setSourceContext] = useState(initialSourceContext);
  const [refreshingSources, setRefreshingSources] = useState(false);
  const question = QUESTIONS.find((item) => item.key === flow[step]) ?? QUESTIONS[0];
  const markdown = useMemo(() => buildOnboardingResumeMarkdown(answers), [answers]);
  const missing = useMemo(() => missingOnboardingSections(answers), [answers]);
  const hasEvidence = [answers.summary, answers.skills, answers.experience, answers.projects, answers.education].some((value) => value.trim().length >= 2);
  const requiredReady = onboardingAnswerIsValid("fullName", answers.fullName) && onboardingAnswerIsValid("email", answers.email) && onboardingAnswerIsValid("targetRole", answers.targetRole);

  useEffect(() => {
    if (screen !== "submitting") return;
    const timer = window.setInterval(() => setBuildStage((current) => Math.min(current + 1, BUILD_STAGES.length - 1)), 1_200);
    return () => window.clearInterval(timer);
  }, [screen]);

  function begin(first?: keyof ResumeOnboardingAnswers, sourceAnswers = answers) {
    const keys = QUESTIONS.map((item) => item.key);
    setFlow(first ? [first, ...keys.filter((key) => key !== first)] : keys);
    setStep(0);
    setDraftAnswer(first ? sourceAnswers[first] : sourceAnswers[keys[0]]);
    setError("");
    setScreen("questions");
  }

  function applyDetectedDetails(first?: keyof ResumeOnboardingAnswers) {
    if (!sourceContext) return;
    const merged = mergeDetectedResumeAnswers(answers, sourceContext.detectedAnswers);
    setAnswers(merged);
    if (first) begin(first, merged);
    else setScreen("review");
  }

  async function refreshSources() {
    setRefreshingSources(true); setError("");
    try {
      const response = await authenticatedFetch("/api/v1/resume-builder/sources", { method: "POST" });
      const payload = await response.json().catch(() => ({})) as { data?: ResumeBuilderSourceContext; detail?: string; error?: string };
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Profile evidence could not be refreshed.");
      setSourceContext(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Profile evidence could not be refreshed.");
    } finally {
      setRefreshingSources(false);
    }
  }

  function answerQuestion(skip = false) {
    const value = skip ? "" : draftAnswer.trim();
    if (!skip && !onboardingAnswerIsValid(question.key, value)) {
      setError(question.key === "email" ? "Enter a valid email address." : question.key === "linkedin" || question.key === "github" || question.key === "portfolio" ? "Enter a valid public URL." : "Add a little more detail before continuing.");
      return;
    }
    if (question.required && !value) { setError("This detail is required to build the resume."); return; }
    const nextAnswers = { ...answers, [question.key]: value };
    setAnswers(nextAnswers);
    setError("");
    if (step >= flow.length - 1) { setScreen("review"); return; }
    const nextStep = step + 1;
    setStep(nextStep);
    setDraftAnswer(nextAnswers[flow[nextStep]]);
  }

  function goBack() {
    if (step === 0) { setScreen("welcome"); return; }
    const previous = step - 1;
    setStep(previous);
    setDraftAnswer(answers[flow[previous]]);
    setError("");
  }

  async function createBaseResume(resume: File | null, resumeText: string, targetRole: string) {
    setScreen("submitting"); setBuildStage(0); setError("");
    try {
      const form = new FormData();
      if (resume) form.set("resume", resume);
      else form.set("resumeText", resumeText);
      if (targetRole.trim()) form.set("targetRole", targetRole.trim());
      const response = await authenticatedFetch("/api/resume/check", { method: "POST", body: form });
      const payload = await response.json().catch(() => ({})) as { error?: string; baseResume?: unknown };
      if (!response.ok) throw new Error(payload.error ?? "The Base Resume could not be created.");
      if (!payload.baseResume) throw new Error("The analysis finished, but the Base Resume could not be saved. Apply the Resume Foundation migration and try again.");
      setBuildStage(BUILD_STAGES.length - 1);
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The Base Resume could not be created.");
      setScreen(resume ? "upload" : "review");
    }
  }

  if (screen === "submitting") return <BuildingState stage={buildStage} />;
  if (screen === "upload") return <UploadResume file={file} role={uploadRole} error={error} onFile={setFile} onRole={setUploadRole} onBack={() => setScreen("welcome")} onSubmit={() => file && createBaseResume(file, "", uploadRole)} />;
  if (screen === "questions") return (
    <QuestionScreen question={question} value={draftAnswer} step={step} total={flow.length} error={error} onChange={setDraftAnswer} onBack={goBack} onContinue={() => answerQuestion(false)} onSkip={() => answerQuestion(true)} />
  );
  if (screen === "review") return (
    <Review answers={answers} markdown={markdown} missing={missing} ready={requiredReady && hasEvidence && markdown.length >= 50} error={error} onBack={() => { const last = flow.length - 1; setStep(last); setDraftAnswer(answers[flow[last]]); setScreen("questions"); }} onEdit={(key) => { const index = flow.indexOf(key); if (index >= 0) { setStep(index); setDraftAnswer(answers[key]); setScreen("questions"); } }} onBuild={() => createBaseResume(null, markdown, answers.targetRole)} />
  );
  return (
    <Welcome
      sourceContext={sourceContext}
      error={error}
      refreshing={refreshingSources}
      onUseDetected={() => applyDetectedDetails()}
      onRefresh={refreshSources}
      onStart={() => begin()}
      onUpload={() => { setError(""); setScreen("upload"); }}
      onLinkedIn={() => applyDetectedDetails("linkedin")}
      onGithub={() => applyDetectedDetails("github")}
    />
  );
}

type WelcomeProps = {
  sourceContext: ResumeBuilderSourceContext | null;
  error: string;
  refreshing: boolean;
  onUseDetected: () => void;
  onRefresh: () => void;
  onStart: () => void;
  onUpload: () => void;
  onLinkedIn: () => void;
  onGithub: () => void;
};

function Welcome({ sourceContext, error, refreshing, onUseDetected, onRefresh, onStart, onUpload, onLinkedIn, onGithub }: WelcomeProps) {
  const detected = sourceContext ? detectedResumeFieldCount(sourceContext.detectedAnswers) : 0;
  const github = sourceContext?.sources.find((source) => source.id === "github");
  return (
    <div className="mx-auto max-w-5xl py-8">
      <div className="flex items-center gap-2 text-sm font-medium text-brand-light"><Sparkles className="h-4 w-4" />Talent Launch Resume Assistant</div>
      <div className="mt-4 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="max-w-2xl text-3xl font-semibold">Build from evidence you already have.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">Talent Launch organizes your saved profile, user-provided LinkedIn data, public GitHub evidence, projects, and applications. You review every field before the Base Resume is created.</p>
        </div>
        {sourceContext && <Coverage value={sourceContext.coverage} />}
      </div>

      {sourceContext && (
        <SourceInventory
          context={sourceContext}
          detected={detected}
          canRefreshGithub={github?.status !== "missing"}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onUseDetected={onUseDetected}
        />
      )}
      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}

      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <Action icon={<MessageSquareText />} title="Start guided builder" detail="Answer one focused question at a time." primary={!detected} onClick={onStart} />
        <Action icon={<FileUp />} title="Import existing resume" detail="Securely parse a PDF or DOCX." onClick={onUpload} />
        <Action icon={<Contact />} title="Add LinkedIn evidence" detail="Use your profile PDF, data export, or manual text." onClick={onLinkedIn} />
        <Action icon={<GitBranch />} title="Add GitHub" detail="Connect public repositories and technical evidence." onClick={onGithub} />
      </div>

      {sourceContext?.recommendations.length ? <RecommendationList context={sourceContext} /> : null}
      <p className="mt-6 text-xs text-subtle">Public GitHub data is read-only. LinkedIn profiles are never scraped. AI suggestions cannot overwrite source data.</p>
    </div>
  );
}

function Coverage({ value }: { value: number }) {
  return <div className="w-full max-w-64"><div className="flex items-center justify-between text-xs"><span className="font-medium">Profile coverage</span><span className="tabular-nums text-muted">{value}%</span></div><Progress value={value} className="mt-2" /></div>;
}

function SourceInventory({ context, detected, canRefreshGithub, refreshing, onRefresh, onUseDetected }: { context: ResumeBuilderSourceContext; detected: number; canRefreshGithub: boolean; refreshing: boolean; onRefresh: () => void; onUseDetected: () => void }) {
  return (
    <section className="mt-8 border-y border-ui" aria-labelledby="builder-sources-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui py-4">
        <div><h2 id="builder-sources-title" className="font-semibold">Available sources</h2><p className="mt-1 text-xs text-muted">{detected} resume fields detected. Nothing is applied until you approve it.</p></div>
        <div className="flex gap-2">
          {canRefreshGithub && <Button variant="secondary" size="sm" disabled={refreshing} onClick={onRefresh}>{refreshing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Refresh GitHub</Button>}
          <Button variant="primary" size="sm" disabled={detected < 2} onClick={onUseDetected}>Review detected details<ArrowRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid lg:grid-cols-5">{context.sources.map((source) => <SourceSignal key={source.id} source={source} />)}</div>
    </section>
  );
}

function RecommendationList({ context }: { context: ResumeBuilderSourceContext }) {
  return <section className="mt-8" aria-labelledby="builder-plan-title"><div className="flex items-center gap-2"><BriefcaseBusiness className="h-4 w-4 text-brand-light" /><h2 id="builder-plan-title" className="font-semibold">Before the first application</h2></div><div className="mt-3 divide-y divide-ui border-y border-ui">{context.recommendations.slice(0, 5).map((item) => <div key={item.id} className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center"><div><h3 className="text-sm font-medium">{item.title}</h3><p className="mt-1 text-xs leading-5 text-muted">{item.detail}</p></div>{item.href && <Link href={item.href} className="shrink-0 text-xs font-medium text-brand-light">Review source<ArrowRight className="ml-1 inline h-3.5 w-3.5" /></Link>}</div>)}</div></section>;
}

const SOURCE_ICONS: Record<ResumeBuilderSourceId, React.ComponentType<{ className?: string }>> = { profile: Database, linkedin: Contact, github: GitBranch, projects: Sparkles, applications: BriefcaseBusiness };

function SourceSignal({ source }: { source: ResumeBuilderSourceContext["sources"][number] }) {
  const Icon = SOURCE_ICONS[source.id];
  const Status = source.status === "ready" ? CheckCircle2 : CircleDashed;
  return (
    <Link href={source.href} className="min-w-0 border-b border-ui py-4 transition-colors hover:bg-surface-hover lg:border-b-0 lg:border-r lg:px-4 lg:first:pl-0 lg:last:border-r-0 lg:last:pr-0">
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-brand-light" />{source.label}</span><Status className={`h-4 w-4 ${source.status === "ready" ? "text-success" : "text-muted"}`} /></div>
      <p className="mt-2 text-xs leading-5 text-muted">{source.detail}</p>
    </Link>
  );
}

function Action({ icon, title, detail, primary, onClick }: { icon: React.ReactNode; title: string; detail: string; primary?: boolean; onClick: () => void }) {
  return <button type="button" onClick={onClick} className={`min-h-28 rounded-lg border p-5 text-left transition-colors ${primary ? "border-brand/60 bg-brand/10 hover:bg-brand/15" : "border-ui bg-surface hover:bg-surface-hover"}`}><span className={primary ? "text-brand-light" : "text-muted"}>{icon}</span><span className="mt-4 block font-semibold">{title}</span><span className="mt-1 block text-sm text-muted">{detail}</span></button>;
}

function QuestionScreen({ question, value, step, total, error, onChange, onBack, onContinue, onSkip }: { question: Question; value: string; step: number; total: number; error: string; onChange: (value: string) => void; onBack: () => void; onContinue: () => void; onSkip: () => void }) {
  const Control = question.multiline ? Textarea : Input;
  return <div className="mx-auto max-w-3xl py-6"><div className="flex items-center justify-between gap-4"><span className="text-xs text-muted">Resume conversation</span><span className="text-xs tabular-nums text-subtle">{step + 1} / {total}</span></div><Progress value={(step + 1) / total * 100} className="mt-3" /><Card className="mt-6 p-6"><div className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand-light"><Sparkles className="h-4 w-4" /></span><div><h1 className="text-xl font-semibold">{question.prompt}</h1><p className="mt-2 text-sm leading-6 text-muted">{question.detail}</p></div></div><div className="mt-6"><Label htmlFor={`resume-onboarding-${question.key}`}>Your answer{question.required ? "" : " (optional)"}</Label><Control id={`resume-onboarding-${question.key}`} autoFocus value={value} onChange={(event) => onChange(event.target.value)} placeholder={question.placeholder} rows={question.multiline ? 7 : undefined} onKeyDown={(event) => { if (!question.multiline && event.key === "Enter") onContinue(); }} /></div>{error && <Alert tone="danger" className="mt-4">{error}</Alert>}<div className="mt-6 flex flex-wrap items-center justify-between gap-3"><Button variant="ghost" onClick={onBack}><ArrowLeft className="h-4 w-4" />Back</Button><div className="flex gap-2">{!question.required && <Button variant="secondary" onClick={onSkip}>Skip</Button>}<Button variant="primary" onClick={onContinue}>Continue<ArrowRight className="h-4 w-4" /></Button></div></div></Card></div>;
}

function UploadResume({ file, role, error, onFile, onRole, onBack, onSubmit }: { file: File | null; role: string; error: string; onFile: (file: File | null) => void; onRole: (value: string) => void; onBack: () => void; onSubmit: () => void }) {
  return <div className="mx-auto max-w-3xl py-8"><Button variant="ghost" onClick={onBack}><ArrowLeft className="h-4 w-4" />Back</Button><Card className="mt-5 p-6"><FileUp className="h-6 w-6 text-brand-light" /><h1 className="mt-4 text-2xl font-semibold">Import your existing resume</h1><p className="mt-2 text-sm leading-6 text-muted">The secure parser accepts a text-based PDF or DOCX up to 5 MB. The imported document becomes Base Resume version 1.</p><label className="mt-6 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-ui bg-control p-5 text-center hover:border-brand/60"><input type="file" className="sr-only" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => onFile(event.target.files?.[0] ?? null)} /><span className="text-sm font-medium">{file?.name ?? "Choose PDF or DOCX"}</span><span className="mt-1 text-xs text-subtle">{file ? `${Math.ceil(file.size / 1024)} KB` : "Click to browse"}</span></label><div className="mt-5"><Label htmlFor="builder-upload-role">Target role (optional)</Label><Input id="builder-upload-role" value={role} onChange={(event) => onRole(event.target.value)} placeholder="Software Engineer" /></div>{error && <Alert tone="danger" className="mt-4">{error}</Alert>}<Button variant="primary" className="mt-6 w-full" disabled={!file} onClick={onSubmit}>Analyze and open editor<ArrowRight className="h-4 w-4" /></Button></Card></div>;
}

function Review({ answers, markdown, missing, ready, error, onBack, onEdit, onBuild }: { answers: ResumeOnboardingAnswers; markdown: string; missing: string[]; ready: boolean; error: string; onBack: () => void; onEdit: (key: keyof ResumeOnboardingAnswers) => void; onBuild: () => void }) {
  return <div className="mx-auto max-w-5xl py-6"><div className="flex items-end justify-between gap-4"><div><p className="text-xs font-medium uppercase text-brand-light">Completeness check</p><h1 className="mt-1 text-2xl font-semibold">Review before building</h1></div><Button variant="ghost" onClick={onBack}><ArrowLeft className="h-4 w-4" />Back</Button></div><div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]"><Card className="p-6"><h2 className="font-semibold">Resume source</h2><pre className="mt-4 max-h-[520px] overflow-auto whitespace-pre-wrap rounded-lg border border-ui bg-control p-4 font-sans text-sm leading-6 text-muted">{markdown}</pre></Card><div className="space-y-4"><Card className="p-5"><h2 className="font-semibold">Profile coverage</h2><div className="mt-4 divide-y divide-ui">{(["fullName", "email", "targetRole", "summary", "skills", "experience", "projects", "education"] as const).map((key) => <button type="button" key={key} onClick={() => onEdit(key)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm"><span className="capitalize text-muted">{key.replace(/([A-Z])/g, " $1")}</span><span className={answers[key].trim() ? "text-success" : "text-subtle"}>{answers[key].trim() ? <Check className="h-4 w-4" /> : "Add"}</span></button>)}</div></Card>{missing.length > 0 && <Alert tone="warning"><p className="font-medium">Optional sections still missing</p><p className="mt-1 text-sm">{missing.join(", ")}. Empty sections stay hidden.</p></Alert>}{!hasRequiredEvidence(answers) && <Alert tone="danger">Add at least one summary, skill, experience, project, or education entry.</Alert>}{error && <Alert tone="danger">{error}</Alert>}<Button variant="primary" className="w-full" disabled={!ready} onClick={onBuild}>Build my Base Resume<Sparkles className="h-4 w-4" /></Button><p className="text-xs leading-5 text-subtle">The next step runs the same parser, ATS analysis, GitHub enrichment, versioning, and validation used by Resume Checker.</p></div></div></div>;
}

function BuildingState({ stage }: { stage: number }) {
  return <div className="mx-auto max-w-2xl py-20 text-center" aria-live="polite"><LoaderCircle className="mx-auto h-8 w-8 animate-spin text-brand-light" /><h1 className="mt-5 text-2xl font-semibold">Building your Base Resume</h1><p className="mt-2 text-sm text-muted">{BUILD_STAGES[stage]}</p><Progress value={(stage + 1) / BUILD_STAGES.length * 100} className="mx-auto mt-6 max-w-md" /><div className="mx-auto mt-6 max-w-sm space-y-2 text-left">{BUILD_STAGES.map((item, index) => <div key={item} className={`flex items-center gap-2 text-xs ${index <= stage ? "text-foreground" : "text-subtle"}`}><span className={`h-2 w-2 rounded-full ${index < stage ? "bg-success" : index === stage ? "bg-brand" : "bg-ui"}`} />{item}</div>)}</div></div>;
}

function hasRequiredEvidence(answers: ResumeOnboardingAnswers): boolean {
  return [answers.summary, answers.skills, answers.experience, answers.projects, answers.education].some((value) => value.trim().length >= 2);
}
