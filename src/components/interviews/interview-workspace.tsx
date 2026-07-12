"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BarChart3, BrainCircuit, CheckCircle2, Clock3, LoaderCircle, MessageSquareText, Play, RotateCcw, Send, Sparkles, Target, TriangleAlert } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, StatCard } from "@/components/ui/card";
import { Alert, Progress } from "@/components/ui/feedback";
import { Input, Label, Select } from "@/components/ui/form";
import { INTERVIEW_TYPES, type InterviewDifficulty, type InterviewType } from "@/lib/interview-contract";
import type { InterviewReadinessDimension } from "@/lib/interview-intelligence";
import type { InterviewWorkspace as WorkspaceData } from "@/lib/interview-intelligence-service";
import type { ResumeInterviewAnswer, ResumeInterviewQuestion, ResumeInterviewSession } from "@/lib/resume-interview";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type Envelope<T> = { data?: T; detail?: string; error?: string };

export function InterviewWorkspace({ initialWorkspace, canStart }: { initialWorkspace: WorkspaceData; canStart: boolean }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [session, setSession] = useState<ResumeInterviewSession | null>(() => initialWorkspace.sessions.find((item) => item.status === "in_progress") ?? null);
  const [applicationId, setApplicationId] = useState("");
  const [targetRole, setTargetRole] = useState(initialWorkspace.defaultRole ?? "");
  const [interviewType, setInterviewType] = useState<InterviewType>("technical");
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>("auto");
  const [questionCount, setQuestionCount] = useState(8);
  const [customFocus, setCustomFocus] = useState("");
  const [questionIndex, setQuestionIndex] = useState(() => session?.answers.length ?? 0);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<"start" | "answer" | "finish" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentQuestion = session?.questions[Math.min(questionIndex, Math.max(0, session.questions.length - 1))] ?? null;
  const currentFeedback = currentQuestion ? session?.answers.find((item) => item.questionId === currentQuestion.id) ?? null : null;
  const answered = session?.answers.length ?? 0;
  const completion = session ? Math.round(answered / Math.max(1, session.questions.length) * 100) : 0;
  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await authenticatedFetch(url, init);
    const payload = await response.json() as Envelope<T>;
    if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The request could not be completed.");
    return payload.data;
  }

  async function start() {
    setBusy("start"); setError(null);
    try {
      const next = await request<ResumeInterviewSession>("/api/v1/interviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId: applicationId || undefined, targetRole, interviewType, difficulty, questionCount, customFocus: interviewType === "custom" ? customFocus : undefined }) });
      setSession(next); setQuestionIndex(0); setAnswer("");
      setWorkspace((value) => ({ ...value, sessions: [next, ...value.sessions.filter((item) => item.id !== next.id)] }));
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(null); }
  }

  async function submitAnswer() {
    if (!session || !currentQuestion) return;
    setBusy("answer"); setError(null);
    try {
      const next = await request<ResumeInterviewSession>(`/api/v1/interviews/${session.id}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questionId: currentQuestion.id, answer }) });
      setSession(next); setAnswer("");
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(null); }
  }

  async function finish() {
    if (!session) return;
    setBusy("finish"); setError(null);
    try {
      const next = await request<ResumeInterviewSession>(`/api/v1/interviews/${session.id}/finish`, { method: "POST" });
      setSession(next);
      setWorkspace((value) => ({ ...value, sessions: [next, ...value.sessions.filter((item) => item.id !== next.id)] }));
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(null); }
  }

  function selectApplication(id: string) {
    setApplicationId(id);
    const application = workspace.applications.find((item) => item.id === id);
    if (application) setTargetRole(application.role);
  }

  function openSession(item: ResumeInterviewSession) {
    setSession(item); setQuestionIndex(Math.min(item.answers.length, item.questions.length - 1)); setAnswer(""); setError(null);
  }

  function newPractice() { setSession(null); setQuestionIndex(0); setAnswer(""); setError(null); }

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><div className="flex items-center gap-2"><MessageSquareText className="h-5 w-5 text-brand-light" /><h1 className="text-2xl font-semibold">Interview Coach</h1></div><p className="mt-1 max-w-2xl text-sm leading-6 text-muted">Adaptive practice grounded in your Resume, verified profile evidence, Career Memory, and active applications.</p></div>
        {session && <Button variant="secondary" size="sm" onClick={newPractice}><RotateCcw className="h-4 w-4" />New practice</Button>}
      </header>

      {workspace.readiness && !workspace.profileAvailable && <Alert tone="warning" title="Profile evidence is limited">Practice is using your Base Resume. Generate Profile Sync for stronger GitHub, LinkedIn, portfolio, and application grounding.</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Interview analytics">
        <StatCard label="Readiness" value={workspace.readiness ? `${workspace.readiness.overallScore}%` : "Not scored"} detail={workspace.readiness?.priorityArea ?? "Start with a Base Resume"} icon={<Target className="h-4 w-4" />} />
        <StatCard label="Completed" value={workspace.analytics.completed} detail="practice sessions" icon={<CheckCircle2 className="h-4 w-4" />} />
        <StatCard label="Average score" value={`${workspace.analytics.averageScore}%`} detail={workspace.analytics.improvement == null ? "More practice builds a trend" : `${workspace.analytics.improvement >= 0 ? "+" : ""}${workspace.analytics.improvement} point trend`} icon={<BarChart3 className="h-4 w-4" />} />
        <StatCard label="Practice plan" value={`${workspace.analytics.practiceMinutes} min`} detail={workspace.memoryAvailable ? "Career Memory connected" : "Session history connected"} icon={<Clock3 className="h-4 w-4" />} />
      </section>

      {!session ? <Planner applications={workspace.applications} readiness={workspace.readiness} canStart={canStart} applicationId={applicationId} targetRole={targetRole} interviewType={interviewType} difficulty={difficulty} questionCount={questionCount} customFocus={customFocus} busy={busy === "start"} onApplication={selectApplication} onRole={setTargetRole} onType={setInterviewType} onDifficulty={setDifficulty} onCount={setQuestionCount} onFocus={setCustomFocus} onStart={start} /> : session.status === "completed" ? <FinalReport session={session} onRestart={newPractice} /> : <Practice session={session} question={currentQuestion} feedback={currentFeedback} index={questionIndex} answer={answer} completion={completion} busy={busy} onIndex={setQuestionIndex} onAnswer={setAnswer} onSubmit={submitAnswer} onFinish={finish} />}

      <section className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_360px]">
        <History sessions={workspace.sessions} activeId={session?.id ?? null} onOpen={openSession} />
        <TopicSignals strong={workspace.analytics.strongestTopics} weak={workspace.analytics.weakTopics} />
      </section>
    </div>
  );
}

function Planner(props: { applications: WorkspaceData["applications"]; readiness: WorkspaceData["readiness"]; canStart: boolean; applicationId: string; targetRole: string; interviewType: InterviewType; difficulty: InterviewDifficulty; questionCount: number; customFocus: string; busy: boolean; onApplication: (value: string) => void; onRole: (value: string) => void; onType: (value: InterviewType) => void; onDifficulty: (value: InterviewDifficulty) => void; onCount: (value: number) => void; onFocus: (value: string) => void; onStart: () => void }) {
  return <section className="grid gap-7 xl:grid-cols-[360px_minmax(0,1fr)]">
    <form className="rounded-lg border border-ui bg-surface p-5 shadow-card" onSubmit={(event) => { event.preventDefault(); props.onStart(); }}>
      <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-brand-light" /><h2 className="font-semibold">Build a practice round</h2></div>
      <div className="mt-5 space-y-4">
        <div><Label htmlFor="interview-application">Application context</Label><Select id="interview-application" value={props.applicationId} onChange={(event) => props.onApplication(event.target.value)}><option value="">Use my current career profile</option>{props.applications.map((item) => <option key={item.id} value={item.id}>{item.role} at {item.company}</option>)}</Select></div>
        <div><Label htmlFor="interview-role">Target role</Label><Input id="interview-role" required minLength={2} maxLength={120} value={props.targetRole} onChange={(event) => props.onRole(event.target.value)} placeholder="Backend Engineer" /></div>
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="interview-type">Interview type</Label><Select id="interview-type" value={props.interviewType} onChange={(event) => props.onType(event.target.value as InterviewType)}>{INTERVIEW_TYPES.map((item) => <option key={item} value={item}>{label(item)}</option>)}</Select></div><div><Label htmlFor="interview-difficulty">Difficulty</Label><Select id="interview-difficulty" value={props.difficulty} onChange={(event) => props.onDifficulty(event.target.value as InterviewDifficulty)}><option value="auto">Adaptive</option><option value="foundation">Foundation</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></Select></div></div>
        <div><Label htmlFor="interview-count">Questions: {props.questionCount}</Label><input id="interview-count" className="w-full accent-brand" type="range" min={5} max={12} value={props.questionCount} onChange={(event) => props.onCount(Number(event.target.value))} /></div>
        {props.interviewType === "custom" && <div><Label htmlFor="interview-focus">Custom focus</Label><Input id="interview-focus" required minLength={2} maxLength={160} value={props.customFocus} onChange={(event) => props.onFocus(event.target.value)} placeholder="React performance and architecture" /></div>}
      </div>
      {props.canStart ? <Button className="mt-6 w-full" variant="primary" size="lg" type="submit" disabled={props.busy || props.targetRole.trim().length < 2}>{props.busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{props.busy ? "Preparing interview" : "Start interview"}</Button> : <div className="mt-6"><Alert tone="warning">Interview practice is not included in your current plan.</Alert><Link href="/dashboard/billing" className={buttonStyles({ variant: "primary", size: "lg", className: "mt-3 w-full" })}>View plans <ArrowRight className="h-4 w-4" /></Link></div>}
    </form>
    <Readiness readiness={props.readiness} />
  </section>;
}

function Readiness({ readiness }: { readiness: WorkspaceData["readiness"] }) {
  if (!readiness) return <div className="flex min-h-80 items-center justify-center border-y border-ui px-6 text-center"><div><BrainCircuit className="mx-auto h-8 w-8 text-subtle" /><h2 className="mt-3 font-semibold">Readiness starts with your Base Resume</h2><p className="mt-2 text-sm text-muted">Upload or update your Resume, then return to create an evidence-backed practice plan.</p><Link href="/dashboard/checker" className={buttonStyles({ variant: "primary", className: "mt-4" })}>Open Resume Check</Link></div></div>;
  return <div><div className="flex items-end justify-between gap-4"><div><h2 className="font-semibold">Readiness profile</h2><p className="mt-1 text-xs text-subtle">Confidence {readiness.confidence}% · strongest: {readiness.strongestArea}</p></div><span className="text-4xl font-semibold tabular-nums">{readiness.overallScore}</span></div><Progress className="mt-4" value={readiness.overallScore} label="Overall readiness" /><div className="mt-5 grid gap-3 md:grid-cols-2">{readiness.dimensions.map((item) => <Dimension key={item.id} item={item} />)}</div></div>;
}

function Dimension({ item }: { item: InterviewReadinessDimension }) {
  return <Card as="article" className="p-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium">{item.label}</h3><span className={`font-semibold tabular-nums ${scoreTone(item.score)}`}>{item.score}</span></div><Progress className="mt-2" value={item.score} /><dl className="mt-3 space-y-2 text-xs leading-5"><div><dt className="text-subtle">What</dt><dd>{item.what}</dd></div><div><dt className="text-subtle">Why</dt><dd>{item.why}</dd></div><div><dt className="text-subtle">How</dt><dd>{item.how}</dd></div><div><dt className="text-subtle">Evidence</dt><dd>{item.evidence.join("; ") || "No prior evidence yet."}</dd></div></dl></Card>;
}

function Practice(props: { session: ResumeInterviewSession; question: ResumeInterviewQuestion | null; feedback: ResumeInterviewAnswer | null; index: number; answer: string; completion: number; busy: "start" | "answer" | "finish" | null; onIndex: (value: number) => void; onAnswer: (value: string) => void; onSubmit: () => void; onFinish: () => void }) {
  const { session, question, feedback } = props;
  if (!question) return <Alert tone="danger">This interview does not contain any questions. Start a new practice session.</Alert>;
  const answerForQuestion = session.answers.find((item) => item.questionId === question.id);
  return <section className="grid gap-7 xl:grid-cols-[260px_minmax(0,1fr)_340px]">
    <aside><div className="flex items-center justify-between text-xs text-muted"><span>{label(session.interviewType)}</span><span>{session.difficulty}</span></div><Progress className="mt-3" value={props.completion} label={`${session.answers.length} of ${session.questions.length} answered`} /><nav className="mt-5 space-y-1" aria-label="Interview questions">{session.questions.map((item, index) => { const done = session.answers.some((answer) => answer.questionId === item.id); return <button key={item.id} type="button" onClick={() => props.onIndex(index)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${index === props.index ? "bg-brand/15 text-brand-light" : "text-muted hover:bg-surface-hover hover:text-foreground"}`} aria-current={index === props.index ? "step" : undefined}>{done ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-light" /> : <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-ui text-[9px]">{index + 1}</span>}<span className="truncate">{item.topic ?? label(item.kind)}</span></button>; })}</nav></aside>
    <div className="min-w-0 border-y border-ui py-5"><div className="flex flex-wrap items-center gap-2 text-[10px] uppercase text-subtle"><span>{label(question.kind)}</span><span>·</span><span>{question.difficulty ?? session.difficulty}</span><span>·</span><span>Question {props.index + 1}</span></div><h2 className="mt-3 text-xl font-semibold leading-8">{question.question}</h2><p className="mt-3 text-sm leading-6 text-muted"><span className="font-medium text-foreground">Why this is asked:</span> {question.whyAsked}</p>{question.evidenceRefs?.length ? <div className="mt-4 flex flex-wrap gap-2">{question.evidenceRefs.map((item) => <span key={`${item.source}:${item.label}`} className="rounded border border-ui px-2 py-1 text-[10px] text-subtle">{item.source} · {item.label} · {item.confidence}%</span>)}</div> : null}
      {answerForQuestion ? <AnswerFeedback answer={answerForQuestion} /> : <div className="mt-6"><Label htmlFor="interview-answer">Your answer</Label><textarea id="interview-answer" className="min-h-48 w-full resize-y rounded-lg border border-ui bg-control p-4 text-sm leading-6 text-foreground outline-none placeholder:text-subtle focus:border-brand/70 focus:ring-2 focus:ring-brand/20" value={props.answer} onChange={(event) => props.onAnswer(event.target.value)} minLength={12} maxLength={8_000} placeholder="Answer with a clear structure, specific evidence, your actions, trade-offs, and outcome." disabled={props.busy === "answer"} /><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-subtle">{props.answer.length} / 8,000</span><Button variant="primary" onClick={props.onSubmit} disabled={props.busy === "answer" || props.answer.trim().length < 12}>{props.busy === "answer" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{props.busy === "answer" ? "Evaluating" : "Submit answer"}</Button></div></div>}
      <div className="mt-6 flex flex-wrap justify-between gap-2"><Button variant="ghost" size="sm" onClick={() => props.onIndex(Math.max(0, props.index - 1))} disabled={props.index === 0}>Previous</Button><div className="flex gap-2">{answerForQuestion && props.index < session.questions.length - 1 && <Button size="sm" onClick={() => props.onIndex(props.index + 1)}>Next question <ArrowRight className="h-3.5 w-3.5" /></Button>}<Button variant={session.answers.length === session.questions.length ? "primary" : "secondary"} size="sm" onClick={props.onFinish} disabled={props.busy === "finish" || session.answers.length === 0}>{props.busy === "finish" && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}Finish interview</Button></div></div>
    </div>
    <aside><h2 className="font-semibold">Answer framework</h2><p className="mt-2 text-sm leading-6 text-muted">{question.answerGuide}</p>{question.expectedSignals?.length ? <div className="mt-5"><h3 className="text-xs font-medium uppercase text-subtle">Strong signals</h3><ul className="mt-2 space-y-2 text-sm">{question.expectedSignals.map((item) => <li key={item} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" />{item}</li>)}</ul></div> : null}{question.followUps?.length ? <div className="mt-5"><h3 className="text-xs font-medium uppercase text-subtle">Likely follow-ups</h3><ul className="mt-2 space-y-2 text-sm text-muted">{question.followUps.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}{feedback?.followUpQuestion && <Alert className="mt-5" title="Adaptive follow-up">{feedback.followUpQuestion}</Alert>}</aside>
  </section>;
}

function AnswerFeedback({ answer }: { answer: ResumeInterviewAnswer }) {
  return <div className="mt-6 border-t border-ui pt-5"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Answer feedback</h3><span className={`text-2xl font-semibold tabular-nums ${scoreTone(answer.score)}`}>{answer.score}</span></div><p className="mt-3 text-sm leading-6 text-muted">{answer.feedback}</p>{answer.dimensions && <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">{Object.entries(answer.dimensions).map(([key, value]) => <Progress key={key} label={label(key)} value={value} />)}</div>}<div className="mt-5 grid gap-5 sm:grid-cols-2"><List title="Strengths" values={answer.strengths} good /><List title="Risks" values={answer.risks} /></div>{answer.communicationFeedback && <p className="mt-4 text-xs leading-5 text-muted"><span className="font-medium text-foreground">Communication:</span> {answer.communicationFeedback}</p>}{answer.confidenceFeedback && <p className="mt-2 text-xs leading-5 text-muted"><span className="font-medium text-foreground">Confidence:</span> {answer.confidenceFeedback}</p>}</div>;
}

function FinalReport({ session, onRestart }: { session: ResumeInterviewSession; onRestart: () => void }) {
  const report = session.finalReport;
  if (!report) return <Alert tone="warning">The final report is not available yet.</Alert>;
  return <section><div className="flex flex-wrap items-end justify-between gap-4 border-b border-ui pb-5"><div><span className="text-xs uppercase text-subtle">{label(report.verdict)}</span><h2 className="mt-1 text-2xl font-semibold">Interview readiness report</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{report.summary}</p></div><div className="text-right"><span className={`text-5xl font-semibold tabular-nums ${scoreTone(report.readinessScore)}`}>{report.readinessScore}</span><p className="mt-1 text-xs text-subtle">readiness score</p></div></div>{report.dimensionScores && <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-7">{Object.entries(report.dimensionScores).map(([key, value]) => <Progress key={key} label={label(key)} value={value} />)}</div>}<div className="mt-7 grid gap-7 lg:grid-cols-3"><List title="Strengths" values={report.strengths} good /><List title="Risks" values={report.risks} /><List title="Next fixes" values={report.nextFixes} /></div><div className="mt-7 grid gap-7 lg:grid-cols-2"><div><h3 className="font-semibold">Learning plan</h3><div className="mt-3 divide-y divide-ui border-y border-ui">{report.recommendedLearning?.map((item) => <div key={`${item.type}:${item.topic}`} className="py-3"><p className="text-sm font-medium">{item.topic}</p><p className="mt-1 text-xs leading-5 text-muted">{label(item.type)} · {item.why}</p></div>)}{!report.recommendedLearning?.length && <p className="py-5 text-sm text-subtle">No focused learning recommendations were generated.</p>}</div></div><div><h3 className="font-semibold">Profile improvements</h3><List title="Resume" values={report.resumeImprovements ?? []} /><List title="Evidence projects" values={report.suggestedProjects ?? []} className="mt-5" /></div></div><div className="mt-7 flex flex-wrap gap-2"><Button variant="primary" onClick={onRestart}><RotateCcw className="h-4 w-4" />Practice another round</Button><Link href="/dashboard/memory" className={buttonStyles()}>View Career Memory <ArrowRight className="h-4 w-4" /></Link></div></section>;
}

function History({ sessions, activeId, onOpen }: { sessions: ResumeInterviewSession[]; activeId: string | null; onOpen: (value: ResumeInterviewSession) => void }) {
  return <section><h2 className="font-semibold">Practice history</h2><p className="mt-1 text-xs text-subtle">Every completed session contributes to your readiness trend and Career Memory.</p><div className="mt-3 divide-y divide-ui border-y border-ui">{sessions.slice(0, 12).map((item) => <button key={item.id} type="button" onClick={() => onOpen(item)} className={`flex w-full items-center justify-between gap-4 py-3 text-left hover:bg-surface-hover ${activeId === item.id ? "text-brand-light" : ""}`}><div className="min-w-0"><p className="truncate text-sm font-medium">{label(item.interviewType)} · {item.targetRole}{item.company ? ` at ${item.company}` : ""}</p><p className="mt-1 text-xs text-subtle">{new Date(item.createdAt).toLocaleString()} · {item.answers.length}/{item.questions.length} answered</p></div><span className={`shrink-0 text-lg font-semibold tabular-nums ${item.finalReport ? scoreTone(item.finalReport.readinessScore) : "text-subtle"}`}>{item.finalReport?.readinessScore ?? "Open"}</span></button>)}{!sessions.length && <p className="py-8 text-center text-sm text-subtle">No interview practice yet.</p>}</div></section>;
}

function TopicSignals({ strong, weak }: { strong: string[]; weak: string[] }) {
  return <aside><h2 className="font-semibold">Learning signals</h2><div className="mt-3 border-y border-ui"><Signal title="Strong topics" values={strong} icon={<CheckCircle2 className="h-4 w-4 text-success-light" />} empty="Complete practice to identify strengths." /><Signal title="Needs practice" values={weak} icon={<TriangleAlert className="h-4 w-4 text-warning-light" />} empty="No weak topics identified yet." /></div></aside>;
}

function Signal({ title, values, icon, empty }: { title: string; values: string[]; icon: React.ReactNode; empty: string }) { return <div className="border-b border-ui py-4 last:border-0"><div className="flex items-center gap-2 text-sm font-medium">{icon}{title}</div><p className="mt-2 text-xs leading-5 text-muted">{values.length ? values.join(" · ") : empty}</p></div>; }
function List({ title, values, good = false, className = "" }: { title: string; values: string[]; good?: boolean; className?: string }) { return <div className={className}><h3 className="text-xs font-medium uppercase text-subtle">{title}</h3><ul className="mt-2 space-y-2 text-sm leading-5">{values.map((item) => <li key={item} className="flex gap-2">{good ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" /> : <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />}{item}</li>)}{!values.length && <li className="text-subtle">Nothing recorded yet.</li>}</ul></div>; }
function label(value: string): string { return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function scoreTone(score: number): string { return score >= 75 ? "text-success-light" : score >= 50 ? "text-warning-light" : "text-danger-light"; }
function message(error: unknown): string { return error instanceof Error ? error.message : "The request could not be completed."; }
