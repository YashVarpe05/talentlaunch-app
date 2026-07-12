"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Contact, FileUp, GitBranch, LoaderCircle, MessageSquareText, Sparkles } from "lucide-react";
import { Alert, Progress } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/form";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import {
  buildOnboardingResumeMarkdown,
  EMPTY_RESUME_ONBOARDING,
  missingOnboardingSections,
  onboardingAnswerIsValid,
  type ResumeOnboardingAnswers,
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

export function BuilderOnboarding({ defaultName = "", defaultEmail = "" }: { defaultName?: string; defaultEmail?: string }) {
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

  function begin(first?: keyof ResumeOnboardingAnswers) {
    const keys = QUESTIONS.map((item) => item.key);
    setFlow(first ? [first, ...keys.filter((key) => key !== first)] : keys);
    setStep(0);
    setDraftAnswer(first ? answers[first] : answers[keys[0]]);
    setError("");
    setScreen("questions");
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
  return <Welcome onStart={() => begin()} onUpload={() => { setError(""); setScreen("upload"); }} onLinkedIn={() => begin("linkedin")} onGithub={() => begin("github")} />;
}

function Welcome({ onStart, onUpload, onLinkedIn, onGithub }: { onStart: () => void; onUpload: () => void; onLinkedIn: () => void; onGithub: () => void }) {
  return <div className="mx-auto max-w-4xl py-8"><div className="flex items-center gap-2 text-sm font-medium text-brand-light"><Sparkles className="h-4 w-4" />Talent Launch Resume Assistant</div><h1 className="mt-4 max-w-2xl text-3xl font-semibold">Build the first draft through a conversation.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted">Start from your existing resume or answer one focused question at a time. Talent Launch will create the Base Resume, run its intelligence checks, and open the full editor.</p><div className="mt-8 grid gap-3 sm:grid-cols-2"><Action icon={<MessageSquareText />} title="Start building" detail="Create a resume from guided answers." primary onClick={onStart} /><Action icon={<FileUp />} title="Import existing resume" detail="Securely parse a PDF or DOCX." onClick={onUpload} /><Action icon={<Contact />} title="Add LinkedIn" detail="Store your profile URL, then complete the missing evidence." onClick={onLinkedIn} /><Action icon={<GitBranch />} title="Add GitHub" detail="Check public repositories and technical evidence." onClick={onGithub} /></div><p className="mt-6 text-xs text-subtle">Every generated field remains editable. LinkedIn profiles are never scraped.</p></div>;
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
