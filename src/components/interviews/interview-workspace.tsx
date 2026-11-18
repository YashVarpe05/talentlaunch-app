"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Lightbulb,
  MessageSquareText,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  TriangleAlert,
} from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import {
  Alert,
  EmptyState,
  ProcessingState,
  Progress,
} from "@/components/ui/feedback";
import { Input, Label, Select, Textarea } from "@/components/ui/form";
import { SkillLearningPicks } from "@/components/learning/skill-learning-picks";
import {
  AnswerModeSwitcher,
  LiveCall,
  VoiceAnswer,
  type AnswerMode,
} from "@/components/interviews/interview-voice";
import {
  INTERVIEW_TYPES,
  type InterviewDifficulty,
  type InterviewType,
} from "@/lib/interview-contract";
import type { InterviewReadinessDimension } from "@/lib/interview-intelligence";
import type { InterviewWorkspace as WorkspaceData } from "@/lib/interview-intelligence-service";
import type {
  ResumeInterviewAnswer,
  ResumeInterviewQuestion,
  ResumeInterviewSession,
} from "@/lib/resume-interview";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

type BusyState = "start" | "answer" | "finish" | null;
type Envelope<T> = { data?: T; detail?: string; error?: string };

export function InterviewWorkspace({
  initialWorkspace,
  initialApplicationId,
  liveCallEnabled = false,
  voiceEnabled = true,
}: {
  initialWorkspace: WorkspaceData;
  initialApplicationId?: string;
  liveCallEnabled?: boolean;
  voiceEnabled?: boolean;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [session, setSession] = useState<ResumeInterviewSession | null>(
    () =>
      initialWorkspace.sessions.find((item) => item.status === "in_progress") ??
      null,
  );
  const initialApplication = initialWorkspace.applications.find((item) => item.id === initialApplicationId);
  const [applicationId, setApplicationId] = useState(initialApplication?.id ?? "");
  const [targetRole, setTargetRole] = useState(
    initialApplication?.role ?? initialWorkspace.defaultRole ?? "",
  );
  const [interviewType, setInterviewType] =
    useState<InterviewType>("technical");
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>("auto");
  const [questionCount, setQuestionCount] = useState(8);
  const [customFocus, setCustomFocus] = useState("");
  const [questionIndex, setQuestionIndex] = useState(
    () => session?.answers.length ?? 0,
  );
  const [answer, setAnswer] = useState("");
  const [answerMode, setAnswerMode] = useState<AnswerMode>("text");
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);

  const currentQuestion =
    session?.questions[
      Math.min(questionIndex, Math.max(0, session.questions.length - 1))
    ] ?? null;
  const answered = session?.answers.length ?? 0;
  const completion = session
    ? Math.round((answered / Math.max(1, session.questions.length)) * 100)
    : 0;

  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await authenticatedFetch(url, init);
    const payload = (await response.json()) as Envelope<T>;
    if (!response.ok || !payload.data) {
      throw new Error(
        payload.detail ??
          payload.error ??
          "The request could not be completed.",
      );
    }
    return payload.data;
  }

  async function start() {
    setBusy("start");
    setError(null);
    try {
      const next = await request<ResumeInterviewSession>("/api/v1/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: applicationId || undefined,
          targetRole,
          interviewType,
          difficulty,
          questionCount,
          customFocus: interviewType === "custom" ? customFocus : undefined,
        }),
      });
      setSession(next);
      setQuestionIndex(0);
      setAnswer("");
      setWorkspace((value) => ({
        ...value,
        sessions: [
          next,
          ...value.sessions.filter((item) => item.id !== next.id),
        ],
      }));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function submitAnswer() {
    if (!session || !currentQuestion) return;
    setBusy("answer");
    setError(null);
    try {
      const next = await request<ResumeInterviewSession>(
        `/api/v1/interviews/${session.id}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId: currentQuestion.id, answer }),
        },
      );
      setSession(next);
      setAnswer("");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function finish() {
    if (!session) return;
    setBusy("finish");
    setError(null);
    try {
      const next = await request<ResumeInterviewSession>(
        `/api/v1/interviews/${session.id}/finish`,
        { method: "POST" },
      );
      setSession(next);
      setWorkspace((value) => ({
        ...value,
        sessions: [
          next,
          ...value.sessions.filter((item) => item.id !== next.id),
        ],
      }));
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  function selectApplication(id: string) {
    setApplicationId(id);
    const application = workspace.applications.find((item) => item.id === id);
    if (application) setTargetRole(application.role);
  }

  function openSession(item: ResumeInterviewSession) {
    setSession(item);
    setQuestionIndex(
      Math.min(item.answers.length, Math.max(0, item.questions.length - 1)),
    );
    setAnswer("");
    setError(null);
  }

  function newPractice() {
    setSession(null);
    setQuestionIndex(0);
    setAnswer("");
    setError(null);
  }

  return (
    <div
      className="ui-stagger space-y-7"
      data-testid="interview-workspace"
      aria-label="Interview Coach workspace"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-ui py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light"
            aria-hidden="true"
          >
            <MessageSquareText className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              Evidence-grounded practice
            </p>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-muted">
              Questions and coaching use the Base Resume, verified profile
              evidence, Career Memory, and the selected application context.
            </p>
          </div>
        </div>
        {session && (
          <Button
            variant="secondary"
            size="sm"
            onClick={newPractice}
            disabled={busy !== null}
          >
            <RotateCcw className="h-4 w-4" />
            New practice
          </Button>
        )}
      </div>

      {workspace.readiness && !workspace.profileAvailable && (
        <Alert tone="warning" title="Profile evidence is limited">
          Practice is using the Base Resume. Profile Sync can add stronger
          GitHub, LinkedIn, portfolio, and application grounding.
        </Alert>
      )}
      {error && (
        <Alert tone="danger" title="Interview action failed">
          {error}
        </Alert>
      )}
      {busy === "start" && (
        <ProcessingState
          title="Preparing your practice round"
          description="Grounding questions in the selected role, Resume evidence, and prior practice."
          detail="This can take a moment when an AI provider is available."
        />
      )}

      <WorkspaceMetrics workspace={workspace} />

      {!session ? (
        <Planner
          applications={workspace.applications}
          readiness={workspace.readiness}
          applicationId={applicationId}
          targetRole={targetRole}
          interviewType={interviewType}
          difficulty={difficulty}
          questionCount={questionCount}
          customFocus={customFocus}
          busy={busy === "start"}
          onApplication={selectApplication}
          onRole={setTargetRole}
          onType={setInterviewType}
          onDifficulty={setDifficulty}
          onCount={setQuestionCount}
          onFocus={setCustomFocus}
          onStart={start}
        />
      ) : session.status === "completed" ? (
        <FinalReport session={session} onRestart={newPractice} />
      ) : (
        <div className="space-y-5">
          <AnswerModeSwitcher
            mode={answerMode}
            onMode={setAnswerMode}
            liveEnabled={liveCallEnabled}
            voiceEnabled={voiceEnabled}
            disabled={busy !== null}
          />
          {answerMode === "live" ? (
            <LiveCall
              session={session}
              onSession={setSession}
              onReview={() => setAnswerMode("text")}
              onFinish={finish}
              finishing={busy === "finish"}
            />
          ) : (
            <Practice
              session={session}
              question={currentQuestion}
              index={questionIndex}
              answer={answer}
              answerMode={answerMode}
              completion={completion}
              busy={busy}
              onIndex={setQuestionIndex}
              onAnswer={setAnswer}
              onSession={setSession}
              onSubmit={submitAnswer}
              onFinish={finish}
            />
          )}
        </div>
      )}

      {session?.status !== "in_progress" && (
        <section className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_340px]">
          <History
            sessions={workspace.sessions}
            activeId={session?.id ?? null}
            onOpen={openSession}
          />
          <TopicSignals
            strong={workspace.analytics.strongestTopics}
            weak={workspace.analytics.weakTopics}
          />
        </section>
      )}
    </div>
  );
}

function WorkspaceMetrics({ workspace }: { workspace: WorkspaceData }) {
  const metrics = [
    {
      label: "Readiness",
      value: workspace.readiness
        ? `${workspace.readiness.overallScore}%`
        : "Not scored",
      detail: workspace.readiness?.priorityArea ?? "Start with a Base Resume",
      icon: <Target className="h-4 w-4" />,
    },
    {
      label: "Completed",
      value: workspace.analytics.completed,
      detail: "practice sessions",
      icon: <CheckCircle2 className="h-4 w-4" />,
    },
    {
      label: "Average score",
      value: `${workspace.analytics.averageScore}%`,
      detail:
        workspace.analytics.improvement == null
          ? "More practice builds a trend"
          : `${workspace.analytics.improvement >= 0 ? "+" : ""}${workspace.analytics.improvement} point trend`,
      icon: <BarChart3 className="h-4 w-4" />,
    },
    {
      label: "Practice time",
      value: `${workspace.analytics.practiceMinutes} min`,
      detail: workspace.memoryAvailable
        ? "Career Memory connected"
        : "Session history connected",
      icon: <Clock3 className="h-4 w-4" />,
    },
  ];

  return (
    <section
      className="overflow-hidden rounded-lg border border-ui bg-surface/25"
      aria-label="Interview analytics"
      data-testid="interview-analytics"
    >
      <div className="grid gap-px bg-ui sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 bg-surface px-4 py-4 sm:px-5"
          >
            <div className="flex items-center justify-between gap-3 text-xs font-medium text-muted">
              <span>{metric.label}</span>
              <span className="text-subtle" aria-hidden="true">
                {metric.icon}
              </span>
            </div>
            <p className="mt-3 text-2xl font-semibold tabular-nums text-foreground">
              {metric.value}
            </p>
            <p className="mt-1.5 truncate text-xs text-subtle">
              {metric.detail}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

type PlannerProps = {
  applications: WorkspaceData["applications"];
  readiness: WorkspaceData["readiness"];
  applicationId: string;
  targetRole: string;
  interviewType: InterviewType;
  difficulty: InterviewDifficulty;
  questionCount: number;
  customFocus: string;
  busy: boolean;
  onApplication: (value: string) => void;
  onRole: (value: string) => void;
  onType: (value: InterviewType) => void;
  onDifficulty: (value: InterviewDifficulty) => void;
  onCount: (value: number) => void;
  onFocus: (value: string) => void;
  onStart: () => void;
};

function Planner(props: PlannerProps) {
  return (
    <section
      className="grid items-start gap-7 xl:grid-cols-[380px_minmax(0,1fr)]"
      data-testid="interview-planner"
      aria-labelledby="interview-planner-heading"
    >
      <form
        className="rounded-lg border border-ui bg-surface p-5 shadow-card sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          props.onStart();
        }}
        aria-busy={props.busy || undefined}
      >
        <div className="flex items-start gap-3">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light"
            aria-hidden="true"
          >
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h3 id="interview-planner-heading" className="font-semibold">
              Prepare a focused round
            </h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              Choose the context. TalentLaunch builds the question plan from
              existing evidence.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <Label htmlFor="interview-application">Application context</Label>
            <Select
              id="interview-application"
              value={props.applicationId}
              onChange={(event) => props.onApplication(event.target.value)}
            >
              <option value="">Use my current career profile</option>
              {props.applications.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.role} at {item.company}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="interview-role">Target role</Label>
            <Input
              id="interview-role"
              required
              minLength={2}
              maxLength={120}
              value={props.targetRole}
              onChange={(event) => props.onRole(event.target.value)}
              placeholder="Backend Engineer"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <div>
              <Label htmlFor="interview-type">Interview type</Label>
              <Select
                id="interview-type"
                value={props.interviewType}
                onChange={(event) =>
                  props.onType(event.target.value as InterviewType)
                }
              >
                {INTERVIEW_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {label(item)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="interview-difficulty">Difficulty</Label>
              <Select
                id="interview-difficulty"
                value={props.difficulty}
                onChange={(event) =>
                  props.onDifficulty(event.target.value as InterviewDifficulty)
                }
              >
                <option value="auto">Adaptive</option>
                <option value="foundation">Foundation</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </Select>
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="interview-count" className="mb-0">
                Questions
              </Label>
              <output
                htmlFor="interview-count"
                className="text-xs tabular-nums text-muted"
              >
                {props.questionCount} questions / about{" "}
                {props.questionCount * 4} min
              </output>
            </div>
            <input
              id="interview-count"
              className="h-11 w-full cursor-pointer accent-brand"
              type="range"
              min={5}
              max={12}
              value={props.questionCount}
              onChange={(event) => props.onCount(Number(event.target.value))}
            />
          </div>
          {props.interviewType === "custom" && (
            <div>
              <Label htmlFor="interview-focus">Custom focus</Label>
              <Input
                id="interview-focus"
                required
                minLength={2}
                maxLength={160}
                value={props.customFocus}
                onChange={(event) => props.onFocus(event.target.value)}
                placeholder="React performance and architecture"
              />
            </div>
          )}
        </div>

        <Button
          className="mt-6 w-full"
          variant="primary"
          size="lg"
          type="submit"
          disabled={props.busy || props.targetRole.trim().length < 2}
          pending={props.busy}
          pendingLabel="Preparing interview"
        >
          <Play className="h-4 w-4" />
          Start practice
        </Button>
      </form>
      <Readiness readiness={props.readiness} />
    </section>
  );
}

function Readiness({ readiness }: { readiness: WorkspaceData["readiness"] }) {
  if (!readiness) {
    return (
      <EmptyState
        className="min-h-72"
        icon={<BrainCircuit className="h-5 w-5" />}
        title="Readiness starts with the Base Resume"
        description="Upload or update the Resume, then return to create an evidence-backed practice plan."
        action={
          <Link
            href="/dashboard/checker"
            className={buttonStyles({ variant: "primary" })}
          >
            Open Resume Check
          </Link>
        }
      />
    );
  }

  return (
    <section aria-labelledby="interview-readiness-heading">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase text-brand-light">
            Current baseline
          </p>
          <h3
            id="interview-readiness-heading"
            className="mt-2 text-xl font-semibold"
          >
            Interview readiness
          </h3>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Prioritize{" "}
            <span className="font-medium text-foreground">
              {readiness.priorityArea}
            </span>
            . Your strongest current area is {readiness.strongestArea}.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p
            className={`text-4xl font-semibold tabular-nums ${scoreTone(readiness.overallScore)}`}
          >
            {readiness.overallScore}
          </p>
          <p className="mt-1 text-xs text-subtle">
            {readiness.confidence}% evidence confidence
          </p>
        </div>
      </div>
      <Progress
        className="mt-5"
        value={readiness.overallScore}
        label="Overall readiness"
      />

      <div className="mt-6 grid gap-px overflow-hidden rounded-lg border border-ui bg-ui sm:grid-cols-2">
        <ReadinessSignal
          label="Priority area"
          value={readiness.priorityArea}
          icon={<Target className="h-4 w-4 text-warning-light" />}
        />
        <ReadinessSignal
          label="Strongest area"
          value={readiness.strongestArea}
          icon={<ShieldCheck className="h-4 w-4 text-success-light" />}
        />
      </div>

      <details className="group mt-6 border-y border-ui">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
          Review all readiness dimensions
          <ChevronDown
            className="h-4 w-4 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </summary>
        <div className="divide-y divide-ui border-t border-ui">
          {readiness.dimensions.map((item) => (
            <Dimension key={item.id} item={item} />
          ))}
        </div>
      </details>
    </section>
  );
}

function ReadinessSignal({
  label: signalLabel,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="bg-surface px-4 py-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted">
        {icon}
        {signalLabel}
      </div>
      <p className="mt-2 text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

function Dimension({ item }: { item: InterviewReadinessDimension }) {
  return (
    <article className="py-5">
      <div className="flex items-center justify-between gap-4">
        <h4 className="text-sm font-medium">{item.label}</h4>
        <span className={`font-semibold tabular-nums ${scoreTone(item.score)}`}>
          {item.score}
        </span>
      </div>
      <Progress
        className="mt-2"
        value={item.score}
        ariaLabel={`${item.label} readiness`}
      />
      <dl className="mt-4 grid gap-4 text-xs leading-5 md:grid-cols-2">
        <div>
          <dt className="font-medium text-muted">What it measures</dt>
          <dd className="mt-1 text-subtle">{item.what}</dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Why it matters</dt>
          <dd className="mt-1 text-subtle">{item.why}</dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Next move</dt>
          <dd className="mt-1 text-subtle">{item.how}</dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Evidence</dt>
          <dd className="mt-1 text-subtle">
            {item.evidence.join("; ") || "No prior evidence yet."}
          </dd>
        </div>
      </dl>
    </article>
  );
}

type PracticeProps = {
  session: ResumeInterviewSession;
  question: ResumeInterviewQuestion | null;
  index: number;
  answer: string;
  answerMode: AnswerMode;
  completion: number;
  busy: BusyState;
  onIndex: (value: number) => void;
  onAnswer: (value: string) => void;
  onSession: (session: ResumeInterviewSession) => void;
  onSubmit: () => void;
  onFinish: () => void;
};

function Practice(props: PracticeProps) {
  const { session, question } = props;
  const questionHeadingRef = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const answerForQuestion = question
    ? session.answers.find((item) => item.questionId === question.id)
    : undefined;
  const focusFeedback = Boolean(answerForQuestion);

  useEffect(() => {
    const target = focusFeedback
      ? feedbackRef.current
      : questionHeadingRef.current;
    target?.focus();
  }, [question?.id, focusFeedback]);

  if (!question) {
    return (
      <Alert tone="danger" title="No questions available">
        This session does not contain any questions. Start a new practice round.
      </Alert>
    );
  }

  return (
    <section
      data-testid="interview-practice"
      aria-labelledby="interview-practice-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ui pb-5">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase text-brand-light">
            Practice in progress
          </p>
          <h3
            id="interview-practice-heading"
            className="mt-2 text-xl font-semibold"
          >
            {session.targetRole}
            {session.company ? ` at ${session.company}` : ""}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {label(session.interviewType)} / {label(session.difficulty)}
          </p>
        </div>
        <div className="w-full sm:max-w-xs">
          <Progress
            value={props.completion}
            label={`${session.answers.length} of ${session.questions.length} answered`}
          />
        </div>
      </div>

      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[220px_minmax(0,1fr)_300px]">
        <nav
          className="flex gap-2 overflow-x-auto pb-2 xl:block xl:space-y-1 xl:overflow-visible xl:pb-0"
          aria-label="Interview questions"
        >
          {session.questions.map((item, index) => {
            const done = session.answers.some(
              (candidate) => candidate.questionId === item.id,
            );
            const current = index === props.index;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => props.onIndex(index)}
                disabled={props.busy !== null}
                className={`flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-60 xl:w-full ${current ? "border-brand/45 bg-brand/10 text-brand-light" : "border-ui bg-surface/40 text-muted hover:bg-surface-hover hover:text-foreground"}`}
                aria-current={current ? "step" : undefined}
                aria-label={`Question ${index + 1}: ${item.topic ?? label(item.kind)}${done ? ", answered" : ""}`}
              >
                {done ? (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-success-light"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current/35 text-[10px]"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                )}
                <span className="hidden truncate xl:block">
                  {item.topic ?? label(item.kind)}
                </span>
              </button>
            );
          })}
        </nav>

        <article
          className="min-w-0 rounded-lg border border-ui bg-surface/60 p-5 sm:p-6"
          aria-busy={props.busy === "answer" || undefined}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
            <span>{label(question.kind)}</span>
            <span aria-hidden="true">/</span>
            <span>{label(question.difficulty ?? session.difficulty)}</span>
            <span aria-hidden="true">/</span>
            <span>
              Question {props.index + 1} of {session.questions.length}
            </span>
          </div>
          <h4
            ref={questionHeadingRef}
            tabIndex={-1}
            className="mt-3 text-xl font-semibold leading-8 outline-none"
          >
            {question.question}
          </h4>
          <p className="mt-3 text-sm leading-6 text-muted">
            <span className="font-medium text-foreground">
              Why this is asked:
            </span>{" "}
            {question.whyAsked}
          </p>

          {question.evidenceRefs?.length ? (
            <div className="mt-5 border-y border-ui py-3">
              <p className="text-xs font-medium text-muted">
                Evidence used for this question
              </p>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {question.evidenceRefs.map((item) => (
                  <li
                    key={`${item.source}:${item.label}`}
                    className="text-xs leading-5 text-subtle"
                  >
                    <span className="font-medium text-foreground">
                      {label(item.source)}
                    </span>
                    : {item.label} ({item.confidence}% confidence)
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {answerForQuestion ? (
            <AnswerFeedback
              feedbackRef={feedbackRef}
              answer={answerForQuestion}
            />
          ) : props.answerMode === "voice" ? (
            <VoiceAnswer
              session={session}
              question={question}
              onSession={props.onSession}
            />
          ) : (
            <div className="mt-6">
              <Label htmlFor="interview-answer">Your answer</Label>
              <Textarea
                id="interview-answer"
                className="min-h-56 resize-y p-4"
                value={props.answer}
                onChange={(event) => props.onAnswer(event.target.value)}
                minLength={12}
                maxLength={8_000}
                placeholder="Use a clear structure. Explain the situation, your actions, trade-offs, and the outcome."
                disabled={props.busy === "answer"}
                aria-describedby="interview-answer-count"
              />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <span
                  id="interview-answer-count"
                  className="text-xs tabular-nums text-subtle"
                >
                  {props.answer.length} / 8,000
                </span>
                <Button
                  variant="primary"
                  onClick={props.onSubmit}
                  disabled={
                    props.busy === "answer" || props.answer.trim().length < 12
                  }
                  pending={props.busy === "answer"}
                  pendingLabel="Evaluating answer"
                >
                  <Send className="h-4 w-4" />
                  Submit answer
                </Button>
              </div>
              {props.busy === "answer" && (
                <ProcessingState
                  className="mt-5"
                  title="Reviewing your answer"
                  description="Checking relevance, structure, evidence, ownership, outcomes, technical depth, and clarity."
                />
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-ui pt-5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => props.onIndex(Math.max(0, props.index - 1))}
              disabled={props.index === 0 || props.busy !== null}
            >
              <ArrowLeft className="h-4 w-4" /> Previous
            </Button>
            <div className="flex flex-wrap justify-end gap-2">
              {answerForQuestion &&
                props.index < session.questions.length - 1 && (
                  <Button
                    size="sm"
                    onClick={() => props.onIndex(props.index + 1)}
                    disabled={props.busy !== null}
                  >
                    Next question <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              <Button
                variant={
                  session.answers.length === session.questions.length
                    ? "primary"
                    : "secondary"
                }
                size="sm"
                onClick={props.onFinish}
                disabled={
                  props.busy === "finish" || session.answers.length === 0
                }
                pending={props.busy === "finish"}
                pendingLabel="Building report"
              >
                Finish interview
              </Button>
            </div>
          </div>
          {props.busy === "finish" && (
            <ProcessingState
              className="mt-5"
              title="Building your readiness report"
              description="Combining answer evidence, recurring risks, strengths, and the next practice priorities."
            />
          )}
        </article>

        <aside
          className="rounded-lg border border-ui bg-surface/40 p-5 lg:sticky lg:top-24"
          aria-labelledby="answer-framework-heading"
        >
          <div className="flex items-center gap-2">
            <Lightbulb
              className="h-4 w-4 text-brand-light"
              aria-hidden="true"
            />
            <h4 id="answer-framework-heading" className="font-semibold">
              Answer framework
            </h4>
          </div>
          <p className="mt-3 text-sm leading-6 text-muted">
            {question.answerGuide}
          </p>
          {question.expectedSignals?.length ? (
            <InsightList
              className="mt-5"
              title="Strong signals"
              values={question.expectedSignals}
              good
            />
          ) : null}
          {question.followUps?.length ? (
            <InsightList
              className="mt-5"
              title="Likely follow-ups"
              values={question.followUps}
              neutral
            />
          ) : null}
          {answerForQuestion?.followUpQuestion && (
            <Alert className="mt-5" title="Adaptive follow-up">
              {answerForQuestion.followUpQuestion}
            </Alert>
          )}
        </aside>
      </div>
    </section>
  );
}

function AnswerFeedback({
  answer,
  feedbackRef,
}: {
  answer: ResumeInterviewAnswer;
  feedbackRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={feedbackRef}
      tabIndex={-1}
      className="mt-6 border-t border-ui pt-5 outline-none"
      data-testid="interview-answer-feedback"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase text-brand-light">
            Coach review
          </p>
          <h5 className="mt-1 font-semibold">Answer feedback</h5>
        </div>
        <span
          className={`text-2xl font-semibold tabular-nums ${scoreTone(answer.score)}`}
          aria-label={`Answer score ${answer.score} out of 100`}
        >
          {answer.score}
        </span>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">{answer.feedback}</p>
      {answer.dimensions && (
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {Object.entries(answer.dimensions).map(([key, value]) => (
            <Progress key={key} label={label(key)} value={value} />
          ))}
        </div>
      )}
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <InsightList title="What worked" values={answer.strengths} good />
        <InsightList title="What to improve" values={answer.risks} />
      </div>
      {answer.communicationFeedback && (
        <FeedbackNote
          label="Communication"
          value={answer.communicationFeedback}
        />
      )}
      {answer.confidenceFeedback && (
        <FeedbackNote label="Confidence" value={answer.confidenceFeedback} />
      )}
    </div>
  );
}

function FeedbackNote({
  label: noteLabel,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <p className="mt-4 text-xs leading-5 text-muted">
      <span className="font-medium text-foreground">{noteLabel}:</span> {value}
    </p>
  );
}

function FinalReport({
  session,
  onRestart,
}: {
  session: ResumeInterviewSession;
  onRestart: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const report = session.finalReport;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  if (!report)
    return <Alert tone="warning">The final report is not available yet.</Alert>;
  const nextAction =
    report.nextFixes[0] ?? "Practice another evidence-backed round.";

  return (
    <section
      data-testid="interview-final-report"
      aria-labelledby="interview-report-heading"
    >
      <div className="flex flex-wrap items-end justify-between gap-5 border-b border-ui pb-5">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase text-brand-light">
            {label(report.verdict)}
          </p>
          <h3
            ref={headingRef}
            tabIndex={-1}
            id="interview-report-heading"
            className="mt-2 text-2xl font-semibold outline-none"
          >
            Interview readiness report
          </h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            {report.summary}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p
            className={`text-4xl font-semibold tabular-nums ${scoreTone(report.readinessScore)}`}
          >
            {report.readinessScore}
          </p>
          <p className="mt-1 text-xs text-subtle">readiness score</p>
        </div>
      </div>

      <div className="mt-6 border-y border-brand/30 bg-brand/5 px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <Target
            className="mt-0.5 h-4 w-4 shrink-0 text-brand-light"
            aria-hidden="true"
          />
          <div>
            <p className="text-xs font-medium text-brand-light">
              Highest-impact next action
            </p>
            <p className="mt-1 text-sm font-medium text-foreground">
              {nextAction}
            </p>
          </div>
        </div>
      </div>

      {report.dimensionScores && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-7">
          {Object.entries(report.dimensionScores).map(([key, value]) => (
            <Progress key={key} label={label(key)} value={value} />
          ))}
        </div>
      )}

      <div className="mt-7 grid gap-7 lg:grid-cols-3">
        <InsightList title="Strengths" values={report.strengths} good />
        <InsightList title="Risks" values={report.risks} />
        <InsightList title="Next fixes" values={report.nextFixes} />
      </div>

      <details className="group mt-7 border-y border-ui">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
          Learning and profile follow-through
          <ChevronDown
            className="h-4 w-4 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </summary>
        <div className="grid gap-7 border-t border-ui py-5 lg:grid-cols-2">
          <div>
            <h4 className="font-semibold">Learning plan</h4>
            <div className="mt-3 divide-y divide-ui border-y border-ui">
              {report.recommendedLearning?.map((item) => (
                <div key={`${item.type}:${item.topic}`} className="py-3">
                  <p className="text-sm font-medium">{item.topic}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {label(item.type)} / {item.why}
                  </p>
                </div>
              ))}
              {!report.recommendedLearning?.length && (
                <p className="py-5 text-sm text-subtle">
                  No focused learning recommendations were generated.
                </p>
              )}
            </div>
          </div>
          <div>
            <h4 className="font-semibold">Profile improvements</h4>
            <InsightList
              title="Resume"
              values={report.resumeImprovements ?? []}
            />
            <InsightList
              title="Evidence projects"
              values={report.suggestedProjects ?? []}
              className="mt-5"
            />
          </div>
        </div>
      </details>

      {report.transcriptSummary && (
        <details className="group mt-4 border-b border-ui">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            Session summary
            <ChevronDown
              className="h-4 w-4 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <p className="border-t border-ui py-4 text-sm leading-6 text-muted">
            {report.transcriptSummary}
          </p>
        </details>
      )}

      <WeakAreaLearning report={report} />

      <div className="mt-7 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onRestart}>
          <RotateCcw className="h-4 w-4" />
          Practice another round
        </Button>
        <Link
          href="/dashboard/career"
          className={buttonStyles({ variant: "secondary" })}
        >
          View career evidence <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

// Skills the interview exposed as gaps, matched to vetted courses, videos and certificates.
function WeakAreaLearning({ report }: { report: NonNullable<ResumeInterviewSession["finalReport"]> }) {
  const skills = [...new Set([...(report.missingKnowledge ?? []), ...(report.technicalGaps ?? [])]
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter((item) => item.length >= 2 && item.length <= 60))].slice(0, 4);
  if (!skills.length) return null;
  return (
    <section className="mt-7" aria-labelledby="interview-learning-heading" data-testid="interview-weak-area-learning">
      <h3 id="interview-learning-heading" className="text-sm font-semibold">Build these before your next round</h3>
      <p className="mt-1 text-xs text-muted">Gaps from this session, matched to free and certificate options.</p>
      <div className="mt-3"><SkillLearningPicks skills={skills} hideEmpty /></div>
    </section>
  );
}

function History({
  sessions,
  activeId,
  onOpen,
}: {
  sessions: ResumeInterviewSession[];
  activeId: string | null;
  onOpen: (value: ResumeInterviewSession) => void;
}) {
  return (
    <section aria-labelledby="interview-history-heading">
      <h3 id="interview-history-heading" className="font-semibold">
        Practice history
      </h3>
      <p className="mt-1 text-xs leading-5 text-muted">
        Reopen a completed report or continue an unfinished session.
      </p>
      {sessions.length ? (
        <div className="mt-4 divide-y divide-ui overflow-hidden rounded-lg border border-ui bg-surface/35">
          {sessions.slice(0, 12).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpen(item)}
              className={`flex min-h-16 w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 ${activeId === item.id ? "bg-brand/5" : ""}`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {label(item.interviewType)} / {item.targetRole}
                  {item.company ? ` at ${item.company}` : ""}
                </p>
                <p className="mt-1 text-xs text-subtle">
                  {formatDate(item.createdAt)} / {item.answers.length} of{" "}
                  {item.questions.length} answered
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`text-lg font-semibold tabular-nums ${item.finalReport ? scoreTone(item.finalReport.readinessScore) : "text-subtle"}`}
                >
                  {item.finalReport?.readinessScore ?? "Open"}
                </span>
                <p className="text-[10px] text-subtle">
                  {item.status === "completed" ? "Complete" : "In progress"}
                </p>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          compact
          className="mt-4"
          icon={<Clock3 className="h-5 w-5" />}
          title="No practice history yet"
          description="Your completed and in-progress sessions will appear here."
        />
      )}
    </section>
  );
}

function TopicSignals({ strong, weak }: { strong: string[]; weak: string[] }) {
  return (
    <aside aria-labelledby="interview-signals-heading">
      <h3 id="interview-signals-heading" className="font-semibold">
        Learning signals
      </h3>
      <p className="mt-1 text-xs leading-5 text-muted">
        Patterns across evaluated answers.
      </p>
      <div className="mt-4 divide-y divide-ui border-y border-ui">
        <Signal
          title="Strong topics"
          values={strong}
          icon={<CheckCircle2 className="h-4 w-4 text-success-light" />}
          empty="Complete practice to identify strengths."
        />
        <Signal
          title="Needs practice"
          values={weak}
          icon={<TriangleAlert className="h-4 w-4 text-warning-light" />}
          empty="No weak topics identified yet."
        />
      </div>
    </aside>
  );
}

function Signal({
  title,
  values,
  icon,
  empty,
}: {
  title: string;
  values: string[];
  icon: ReactNode;
  empty: string;
}) {
  return (
    <div className="py-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        {icon}
        {title}
      </div>
      {values.length ? (
        <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
          {values.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs leading-5 text-muted">{empty}</p>
      )}
    </div>
  );
}

function InsightList({
  title,
  values,
  good = false,
  neutral = false,
  className = "",
}: {
  title: string;
  values: string[];
  good?: boolean;
  neutral?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-xs font-medium text-muted">{title}</p>
      <ul className="mt-2 space-y-2 text-sm leading-5">
        {values.map((item) => (
          <li key={item} className="flex gap-2">
            {good ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-success-light"
                aria-hidden="true"
              />
            ) : (
              <span
                className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${neutral ? "bg-ui-strong" : "bg-warning"}`}
                aria-hidden="true"
              />
            )}
            <span>{item}</span>
          </li>
        ))}
        {!values.length && (
          <li className="text-subtle">Nothing recorded yet.</li>
        )}
      </ul>
    </div>
  );
}

function label(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function scoreTone(score: number): string {
  if (score >= 75) return "text-success-light";
  if (score >= 50) return "text-warning-light";
  return "text-danger-light";
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "The request could not be completed.";
}
