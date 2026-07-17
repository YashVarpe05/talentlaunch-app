"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarCheck2,
  ChevronDown,
  CheckCircle2,
  Copy,
  Download,
  FileUp,
  FileText,
  Filter,
  Gauge,
  GitBranch,
  HelpCircle,
  History,
  LayoutTemplate,
  MessageSquare,
  MoreHorizontal,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import type { CategoryReport, CheckResult, ReportAction, ResumeReport } from "@/lib/resume-checker";
import {
  applyLocalCheckerFix,
  filterMarkdownSections,
  findBlockForEvidence,
  getMarkdownSections,
  getResumeEvidenceMatches,
  isDeterministicCheckerFix,
  moveMarkdownSection,
  previewLocalCheckerFix,
  resumeTextToMarkdown,
} from "@/lib/resume-checker-builder";
import { ScoreGauge } from "@/components/score-gauge";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/form";
import { ReportExplanation } from "./report-explanation";
import type { IntelligenceRecommendation } from "@/lib/resume-intelligence-types";
import {
  applyResumeImprovementSuggestion,
  type ResumeImprovementSuggestion,
} from "@/lib/resume-improvement";
import {
  DEFAULT_BUILDER_SETTINGS,
  RESUME_TEMPLATES,
  normalizeBuilderSettings,
  type EditorBulletStyle,
  type EditorDensity,
  type EditorFont,
  type EditorHeadingCase,
  type EditorHeadingStyle,
  type EditorLineHeight,
  type EditorMargin,
  type EditorRulePosition,
  type ResumeBuilderSettings,
  type ResumePdfTemplate,
  type ResumeTemplateConfig,
} from "@/lib/resume-templates";
import { useAuthenticatedFetch, type AuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { trackProductEvent } from "@/lib/product-analytics";

const DocumentEditor = dynamic(() => import("./document-editor").then((module) => module.DocumentEditor), {
  loading: () => <Skeleton className="h-[720px] w-full" />,
});
const ResumeIntelligenceDashboard = dynamic(
  () => import("./resume-intelligence-dashboard").then((module) => module.ResumeIntelligenceDashboard),
  { loading: () => <Skeleton className="h-72 w-full" /> },
);
const ResumeImprovementStudio = dynamic(
  () => import("./resume-improvement-studio").then((module) => module.ResumeImprovementStudio),
  { loading: () => <Skeleton className="h-80 w-full" /> },
);

type Status = "idle" | "loading" | "done" | "error";
type DraftSaveState = "session" | "pending" | "saving" | "saved" | "error";
type DiagnosticFilter = "all" | CheckResult["status"];
type DiagnosticCounts = Record<DiagnosticFilter, number>;
type ScoreChange = { before: number; after: number; delta: number };

const DRAFT_SAVE_STATUS: Record<DraftSaveState, { label: string; className: string; dotClassName: string }> = {
  session: { label: "Session draft", className: "text-muted", dotClassName: "bg-muted" },
  pending: { label: "Changes waiting to save", className: "text-amber-200", dotClassName: "bg-amber-400" },
  saving: { label: "Saving changes", className: "text-sky-200", dotClassName: "animate-pulse bg-sky-400" },
  saved: { label: "All changes saved", className: "text-emerald-200", dotClassName: "bg-emerald-400" },
  error: { label: "Autosave failed", className: "text-rose-200", dotClassName: "bg-rose-400" },
};

type CheckerHistoryItem = {
  id: string;
  originalName: string | null;
  overallScore: number | null;
  createdAt: string;
  updatedAt: string;
  reportPdfUrl: string | null;
  hasReportPdf: boolean;
  report: ResumeReport | null;
  resumeText: string;
  builderMarkdown: string;
  builderSettings: ResumeBuilderSettings;
  targetRole: string | null;
  jobDescription: string | null;
  baseResume: BaseResumeView | null;
  githubScan: GithubScanView | null;
};

type ResumeInterviewQuestion = {
  id: string;
  kind: "intro" | "technical" | "behavioral" | "role_fit" | "risk";
  question: string;
  whyAsked: string;
  answerGuide: string;
  evidence?: string;
};

type ResumeInterviewAnswer = {
  questionId: string;
  answer: string;
  score: number;
  feedback: string;
  strengths: string[];
  risks: string[];
  answeredAt: string;
};

type ResumeInterviewFinalReport = {
  readinessScore: number;
  verdict: "ready" | "promising" | "needs_practice" | "high_risk";
  summary: string;
  strengths: string[];
  risks: string[];
  nextFixes: string[];
  transcriptSummary: string;
  completedAt: string;
};

type ResumeInterviewSession = {
  id: string;
  checkerReportId: string | null;
  targetRole: string;
  status: "in_progress" | "completed";
  questions: ResumeInterviewQuestion[];
  answers: ResumeInterviewAnswer[];
  finalReport: ResumeInterviewFinalReport | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

type CheckerPersistenceStatus = {
  available: boolean;
  warning: string | null;
};

export type CheckerApplicationJobDescription = {
  id: string;
  company: string;
  roleTitle: string;
  jobDescription: string;
  uploadedAt: string;
};

type GithubScanView = {
  username: string;
  profileUrl: string;
  repoCount: number;
  topLanguages: { name: string; lang: string; repos: number; pct: number }[];
  lastScannedAt: string;
  personalizedSummary: string;
};

type BaseResumeView = {
  id: string;
  version: number;
  uploadedAt: string;
  links: {
    linkedin: { url: string } | null;
    github: { username: string; url: string } | null;
  };
  githubScan: GithubScanView | null;
  parserResult?: {
    document?: {
      basics?: {
        links?: { type: string; url: string }[];
      };
    };
  };
};

const DEFAULT_PERSISTENCE: CheckerPersistenceStatus = {
  available: true,
  warning: null,
};

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function selectedResumeFileError(file: File): string | null {
  if (file.size < 1) return "That file is empty. Choose a PDF or DOCX with readable Resume content.";
  if (file.size > MAX_FILE_BYTES) return "That file is over 5 MB. Export a smaller PDF or DOCX and try again.";
  if (!/\.(pdf|docx)$/i.test(file.name.trim())) return "Only PDF and DOCX Resume files are supported.";
  return null;
}

function resumeScoreLabel(score: number): string {
  if (score >= 85) return "Excellent foundation";
  if (score >= 70) return "Strong foundation";
  if (score >= 55) return "Developing foundation";
  return "Needs focused work";
}

function AnimatedReportScore({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startedAt = performance.now();
    let frame = 0;
    const update = (now: number) => {
      if (reduceMotion) {
        setDisplayValue(value);
        return;
      }
      const progress = Math.min(1, (now - startedAt) / 700);
      const eased = 1 - Math.pow(1 - progress, 4);
      setDisplayValue(Math.round(value * eased));
      if (progress < 1) frame = window.requestAnimationFrame(update);
    };
    frame = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);

  return <ScoreGauge value={displayValue} />;
}

export function CheckerFlow({
  persistence = DEFAULT_PERSISTENCE,
  applicationJobDescription = null,
  canUseInterview = false,
}: {
  persistence?: CheckerPersistenceStatus;
  applicationJobDescription?: CheckerApplicationJobDescription | null;
  canUseInterview?: boolean;
}) {
  const { authenticatedFetch, isLoaded, isSignedIn } = useAuthenticatedFetch();
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [report, setReport] = useState<ResumeReport | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [builderMarkdown, setBuilderMarkdown] = useState("");
  const [reportId, setReportId] = useState<string | null>(null);
  const [originalName, setOriginalName] = useState<string | null>(null);
  const [targetRole, setTargetRole] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [baseResume, setBaseResume] = useState<BaseResumeView | null>(null);
  const [githubScan, setGithubScan] = useState<GithubScanView | null>(null);
  const [builderSettings, setBuilderSettings] = useState<ResumeBuilderSettings>(DEFAULT_BUILDER_SETTINGS);
  const [history, setHistory] = useState<CheckerHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyAvailable, setHistoryAvailable] = useState(persistence.available);
  const [historyWarning, setHistoryWarning] = useState(persistence.warning ?? "");
  const [note, setNote] = useState<string | undefined>();
  const [dragging, setDragging] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [usingApplicationJd, setUsingApplicationJd] = useState(false);
  const [showDifferentJd, setShowDifferentJd] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await authenticatedFetch("/api/resume/check/history");
      if (!res.ok) return;
      const data = await res.json();
      setHistory(Array.isArray(data.reports) ? data.reports : []);
      if (typeof data.historyAvailable === "boolean") setHistoryAvailable(data.historyAvailable);
      if ("historyWarning" in data) {
        setHistoryWarning(typeof data.historyWarning === "string" ? data.historyWarning : "");
      }
    } catch {
      // History is optional in local/dev mode.
    } finally {
      setHistoryLoading(false);
    }
  }, [authenticatedFetch]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const id = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(id);
  }, [isLoaded, isSignedIn, loadHistory]);

  function openHistoryItem(item: CheckerHistoryItem) {
    if (!item.report) return;
    setReport(item.report);
    setResumeText(item.resumeText);
    setBuilderMarkdown(item.builderMarkdown || resumeTextToMarkdown(item.resumeText));
    setBuilderSettings(normalizeBuilderSettings(item.builderSettings));
    setReportId(item.id);
    setOriginalName(item.originalName);
    setTargetRole(item.targetRole ?? item.report.targetRole ?? "");
    setJobDescription(item.jobDescription ?? "");
    setBaseResume(item.baseResume);
    setGithubScan(item.githubScan ?? item.baseResume?.githubScan ?? null);
    setNote(undefined);
    setStatus("done");
  }

  function pickFile(f: File | null) {
    if (status === "loading") return;
    if (status === "error") {
      setError("");
      setStatus("idle");
    }
    if (!f) {
      setFile(null);
      setFileError("");
      return;
    }
    const selectionError = selectedResumeFileError(f);
    if (selectionError) {
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setFileError(selectionError);
      return;
    }
    setFileError("");
    setFile(f);
  }

  async function runCheck() {
    const cleanTargetRole = targetRole.replace(/\s+/g, " ").trim();
    if (!file) return;
    const cleanJobDescription = jobDescription.replace(/\s+/g, " ").trim();
    if (cleanTargetRole.length === 1) {
      setError("Enter at least 2 characters for the target role, or clear it to run a general Resume analysis.");
      setStatus("error");
      return;
    }
    if (cleanJobDescription && cleanJobDescription.length < 20) {
      setError("Add at least 20 characters of the job description, or clear it to run a general Resume analysis.");
      setStatus("error");
      return;
    }
    trackProductEvent("resume_upload_started", {
      file_type: file.name.split(".").pop()?.toLowerCase() || "unknown",
      size_kb: Math.ceil(file.size / 1024),
    });
    setStatus("loading");
    setError("");
    const fd = new FormData();
    fd.append("resume", file);
    if (cleanTargetRole.length >= 2) fd.append("targetRole", cleanTargetRole);
    if (cleanJobDescription.length >= 20) fd.append("jobDescription", cleanJobDescription);
    try {
      const res = await authenticatedFetch("/api/resume/check", { method: "POST", body: fd });
      const payload = await res.json().catch(() => ({}));
      const data = payload?.data && typeof payload.data === "object" ? payload.data : payload;
      if (!res.ok) {
        setError(res.status === 401 ? "Your session expired. Sign in again to continue." : data.error ?? "Something went wrong.");
        setStatus("error");
        return;
      }
      if (!data.report || typeof data.report !== "object") {
        setError("The analysis completed, but the report response was incomplete. Please retry once.");
        setStatus("error");
        return;
      }
      setReport(data.report);
      setResumeText(data.resumeText ?? "");
      setBuilderMarkdown(data.builderMarkdown ?? resumeTextToMarkdown(data.resumeText ?? ""));
      setBuilderSettings(normalizeBuilderSettings(data.builderSettings));
      setTargetRole(typeof data.targetRole === "string" ? data.targetRole : cleanTargetRole);
      setReportId(typeof data.reportId === "string" ? data.reportId : null);
      setBaseResume(data.baseResume ?? null);
      setGithubScan(data.githubScan ?? data.baseResume?.githubScan ?? null);
      if (typeof data.historyAvailable === "boolean") setHistoryAvailable(data.historyAvailable);
      if ("historyWarning" in data) {
        setHistoryWarning(typeof data.historyWarning === "string" ? data.historyWarning : "");
      }
      setOriginalName(file.name);
      setNote(data.redFlagsNote);
      setStatus("done");
      trackProductEvent("resume_report_generated", {
        score: Number(data.report.overallScore) || 0,
        has_target_role: cleanTargetRole.length >= 2,
        has_job_description: cleanJobDescription.length >= 20,
      });
      void loadHistory();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Network error - please try again.");
      setStatus("error");
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runCheck();
  }

  const savedBaseResume = history.find((item) => item.baseResume)?.baseResume ?? null;

  if (status === "done" && report) {
    return (
      <Report
        key={reportId ?? "checker-session"}
        report={report}
        onReportChange={setReport}
        note={note}
        onReset={() => {
          setStatus("idle");
          setReport(null);
          setResumeText("");
          setBuilderMarkdown("");
          setBuilderSettings(DEFAULT_BUILDER_SETTINGS);
          setReportId(null);
          setOriginalName(null);
          setBaseResume(null);
          setGithubScan(null);
          setFile(null);
          setFileError("");
          setError("");
          setNote(undefined);
          if (inputRef.current) inputRef.current.value = "";
          void loadHistory();
        }}
        resumeText={resumeText}
        initialMarkdown={builderMarkdown}
        initialBuilderSettings={builderSettings}
        reportId={reportId}
        originalName={originalName}
        onSaved={loadHistory}
        historyAvailable={historyAvailable}
        historyWarning={historyWarning}
        targetRole={targetRole}
        jobDescription={jobDescription}
        initialBaseResume={baseResume}
        initialGithubScan={githubScan}
        history={history}
        apiFetch={authenticatedFetch}
        canUseInterview={canUseInterview}
      />
    );
  }

  if (status === "loading" && file) {
    return (
      <CheckerAnalysisState
        file={file}
        targetRole={targetRole.trim()}
        updatingBaseResume={Boolean(savedBaseResume)}
      />
    );
  }

  const canRun = Boolean(file) && status !== "loading" && isLoaded && isSignedIn;
  const isUpdatingBaseResume = Boolean(savedBaseResume);

  return (
    <div className="checker-journey-landing space-y-8">
      <form onSubmit={onSubmit} className="overflow-hidden rounded-lg border border-ui bg-surface/35 p-5 sm:p-6 lg:p-8">
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)] xl:gap-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-brand-light">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Resume evaluation
              </span>
              {savedBaseResume && (
                <>
                  <span className="h-3 w-px bg-ui" aria-hidden="true" />
                  <span className="text-xs text-muted">Last checked: Base Resume v{savedBaseResume.version}</span>
                </>
              )}
              <span className="h-3 w-px bg-ui" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setShowHowItWorks(true)}
                className="inline-flex min-h-11 items-center gap-1.5 text-xs text-muted transition-colors hover:text-foreground sm:min-h-0"
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                How it works
              </button>
            </div>
            <h2 className="mt-4 max-w-3xl text-3xl font-semibold text-balance sm:text-4xl">
              {isUpdatingBaseResume ? "Update your Base Resume." : "Upload once. Build your Base Resume."}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
              {isUpdatingBaseResume
                ? "A successful analysis creates a new version while your earlier Resume and report remain in history."
                : "We parse the file, create structured Resume data, run the full report, and save a version you can keep improving."}
            </p>

            <div className="mt-6">
              <span className="mb-2 block text-sm font-medium">{isUpdatingBaseResume ? "Updated Resume file" : "Resume file"}</span>
              <div
                data-testid="checker-upload-dropzone"
                data-state={file ? "ready" : dragging ? "dragging" : "empty"}
                aria-busy={status === "loading"}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (status !== "loading") setDragging(true);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  if (status === "loading") return;
                  const droppedFile = event.dataTransfer.files?.[0];
                  if (droppedFile) pickFile(droppedFile);
                }}
                className={`checker-upload-stage flex min-h-56 items-center justify-center rounded-lg border border-dashed px-5 py-10 transition-[background-color,border-color,box-shadow] ${
                  fileError
                    ? "border-danger/60 bg-danger/5"
                    : dragging
                      ? "border-brand bg-brand/8"
                      : "border-ui-strong bg-surface/45"
                }`}
              >
                <input
                  id="checker-resume-file"
                  ref={inputRef}
                  type="file"
                  data-testid="checker-resume-input"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Resume file"
                  disabled={status === "loading"}
                  aria-invalid={Boolean(fileError)}
                  aria-describedby={fileError ? "checker-resume-help checker-resume-error" : "checker-resume-help"}
                  onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                />
                {file ? (
                  <div className="flex w-full max-w-2xl flex-col gap-5 text-left sm:flex-row sm:items-center">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-success/25 bg-success/8 text-success-light">
                      <FileText className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold text-foreground">{file.name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span>{formatFileSize(file.size)}</span>
                        <span aria-hidden="true">/</span>
                        <span className="inline-flex items-center gap-1 font-medium text-success-light"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Validated and ready</span>
                      </span>
                      <span className="mt-2 block text-xs leading-5 text-subtle">The current Resume remains unchanged until this analysis completes successfully.</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-11 sm:h-8"
                        disabled={status === "loading"}
                        onClick={() => inputRef.current?.click()}
                      >
                        Replace
                      </Button>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        disabled={status === "loading"}
                        onClick={() => {
                          setFile(null);
                          setFileError("");
                          if (inputRef.current) inputRef.current.value = "";
                        }}
                        className={buttonStyles({ variant: "ghost", size: "icon", className: "h-11 w-11 sm:h-8 sm:w-8" })}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </span>
                  </div>
                ) : (
                  <div className="max-w-lg text-center">
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-lg border border-brand/25 bg-brand/10 text-brand-light">
                      <FileUp className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <p className="mt-4 text-base font-semibold">Drop your Resume to begin</p>
                    <p className="mt-1.5 text-sm leading-6 text-muted">We will structure the document, evaluate recruiter evidence, and build a prioritized improvement plan.</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-5 h-11 px-5"
                      disabled={status === "loading"}
                      onClick={() => inputRef.current?.click()}
                    >
                      Choose PDF or DOCX
                    </Button>
                    <p className="mt-3 text-xs text-subtle">Maximum 5 MB / private and securely processed</p>
                  </div>
                )}
              </div>
              <p id="checker-resume-help" className="mt-2 text-xs leading-5 text-subtle">File contents are validated before parsing. Password-protected PDFs and unsafe DOCX files are rejected.</p>
              {fileError && (
                <div id="checker-resume-error" className="mt-3">
                  <Alert tone="danger">{fileError}</Alert>
                </div>
              )}
            </div>

            {applicationJobDescription && !showDifferentJd && (
              <section data-testid="checker-application-jd-card" className="mt-5 border-y border-ui py-4" aria-label="Job Description from Application">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">Job description from application</p>
                      <span className={`text-xs font-medium ${usingApplicationJd ? "text-success-light" : "text-muted"}`}>
                        {usingApplicationJd ? "Currently selected" : "Ready to use"}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm text-muted">
                      {applicationJobDescription.roleTitle} · {applicationJobDescription.company} · {new Date(applicationJobDescription.uploadedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant={usingApplicationJd ? "secondary" : "primary"}
                      size="sm"
                      className="h-11 sm:h-8"
                      onClick={() => {
                        setTargetRole(applicationJobDescription.roleTitle);
                        setJobDescription(applicationJobDescription.jobDescription);
                        setUsingApplicationJd(true);
                        setError("");
                        if (status === "error") setStatus("idle");
                      }}
                    >
                      {usingApplicationJd ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : null}
                      {usingApplicationJd ? "JD selected" : "Use this JD"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-11 sm:h-8"
                      onClick={() => {
                        setUsingApplicationJd(false);
                        setShowDifferentJd(true);
                        setTargetRole("");
                        setJobDescription("");
                      }}
                    >
                      Use a different JD
                    </Button>
                  </div>
                </div>
              </section>
            )}

            {!applicationJobDescription && !showDifferentJd && (
              <button
                type="button"
                onClick={() => setShowDifferentJd(true)}
                aria-expanded={false}
                aria-controls="checker-job-context"
                className="mt-4 flex min-h-11 w-full items-center justify-between gap-4 border-y border-ui py-3 text-left text-sm transition-colors hover:text-brand-light"
              >
                <span>
                  <span className="font-medium">Add a target job</span>
                  <span className="ml-2 text-xs text-muted">Optional · enables keyword and role-fit analysis</span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}

            {showDifferentJd && (
              <section id="checker-job-context" className="mt-5 border-y border-ui py-4" aria-labelledby="job-context-title">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 id="job-context-title" className="text-sm font-semibold">Target job</h3>
                    <p className="mt-1 text-xs leading-5 text-muted">Optional. Add context only when you want job-specific matching.</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 sm:h-8 sm:w-8"
                    aria-label="Close target job fields"
                    onClick={() => {
                      setTargetRole("");
                      setJobDescription("");
                      setUsingApplicationJd(false);
                      setShowDifferentJd(false);
                      setError("");
                      if (status === "error") setStatus("idle");
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                <div className="mt-4 grid gap-4">
                  <div>
                    <Label htmlFor="checker-target-role">Target role</Label>
                    <Input
                      id="checker-target-role"
                      data-testid="checker-target-role"
                      value={targetRole}
                      onChange={(event) => {
                        setTargetRole(event.target.value);
                        if (status === "error") {
                          setError("");
                          setStatus("idle");
                        }
                      }}
                      maxLength={120}
                      placeholder="e.g. Frontend Engineer"
                      className="h-11 sm:h-9"
                    />
                  </div>
                  <div>
                    <Label htmlFor="checker-job-description">Job description</Label>
                    <Textarea
                      id="checker-job-description"
                      data-testid="checker-job-description"
                      value={jobDescription}
                      onChange={(event) => {
                        setJobDescription(event.target.value);
                        if (status === "error") {
                          setError("");
                          setStatus("idle");
                        }
                      }}
                      rows={5}
                      maxLength={6_000}
                      placeholder="Paste the job description for ATS keyword and role-fit analysis"
                      className="min-h-32 resize-y leading-6"
                    />
                  </div>
                  {applicationJobDescription && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-11 w-fit sm:h-8"
                      onClick={() => {
                        setTargetRole(applicationJobDescription.roleTitle);
                        setJobDescription(applicationJobDescription.jobDescription);
                        setUsingApplicationJd(true);
                        setShowDifferentJd(false);
                        setError("");
                        if (status === "error") setStatus("idle");
                      }}
                    >
                      Use application JD instead
                    </Button>
                  )}
                </div>
              </section>
            )}

            <div className="mt-5 space-y-3">
              {error && status === "error" && <Alert tone="danger">{error}</Alert>}
              {isLoaded && !isSignedIn && (
                <Alert tone="warning">
                  Your session expired. <Link href="/sign-in" className="font-medium underline underline-offset-2">Sign in again</Link>
                </Alert>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button type="submit" variant="primary" size="lg" disabled={!canRun} className="w-full sm:w-auto">
                  {status === "loading" ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                  {status === "loading"
                    ? "Analyzing Resume..."
                    : isUpdatingBaseResume
                      ? "Analyze updated Resume"
                      : "Build my Base Resume"}
                </Button>
                {!canRun && status !== "loading" && <span className="text-xs text-muted">Upload a PDF or DOCX to begin.</span>}
              </div>
            </div>
          </div>

          <aside className="border-t border-ui pt-7 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-1" aria-labelledby="analysis-includes-title">
            <p className="text-xs font-medium uppercase text-brand-light">One analysis, clear next steps</p>
            <h3 id="analysis-includes-title" className="mt-2 text-xl font-semibold">Know what recruiters will see.</h3>
            <ul className="mt-6 space-y-0">
              {[
                { icon: FileText, title: "ATS readability", description: "Checks whether systems can understand your sections, dates, links, and contact details." },
                { icon: CheckCircle2, title: "Recruiter evidence", description: "Reviews impact, specificity, skills proof, projects, progression, and writing quality." },
                { icon: Sparkles, title: "Prioritized fixes", description: "Shows the strongest next action first and links evidence to the editable Resume draft." },
              ].map(({ icon: Icon, title, description }, index) => (
                <li key={title} className="grid grid-cols-[36px_minmax(0,1fr)] gap-3 border-b border-ui py-4 first:pt-0 last:border-b-0">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium"><span className="mr-2 text-xs text-subtle">0{index + 1}</span>{title}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-5 flex items-start gap-2 border-t border-ui pt-5 text-xs leading-5 text-subtle">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
              General Resume quality works without a job description. Add one only when you need role-specific keyword matching.
            </p>
          </aside>
        </div>
      </form>
      {showHowItWorks && <HowItWorksModal onClose={() => setShowHowItWorks(false)} />}
      <HistoryPanel reports={history} onOpen={openHistoryItem} available={historyAvailable} warning={historyWarning} loading={historyLoading} />
    </div>
  );
}

// ── Report view ──────────────────────────────────────────────────────

const STATUS_ICON: Record<CheckResult["status"], { glyph: string; cls: string }> = {
  pass: { glyph: "✓", cls: "text-emerald-300" },
  warning: { glyph: "⚠", cls: "text-amber-300" },
  fail: { glyph: "✗", cls: "text-rose-400" },
  info: { glyph: "ℹ", cls: "text-foreground/40" },
};

function scoreTone(score: number): string {
  return score >= 80 ? "text-emerald-300" : score >= 55 ? "text-amber-300" : "text-rose-400";
}

function noticeTone(message: string): { role: "alert" | "status"; className: string } {
  const isError = /could not|failed|error|expired|unavailable|network|needs attention|not saved|no exact matching/i.test(message);
  return isError
    ? { role: "alert", className: "border-rose-400/25 bg-rose-400/[0.07] text-rose-100" }
    : { role: "status", className: "border-sky-400/25 bg-sky-400/[0.07] text-sky-100" };
}

async function downloadBlob(res: Response, filename: string) {
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function CheckerAnalysisState({ file, targetRole, updatingBaseResume }: { file: File; targetRole: string; updatingBaseResume: boolean }) {
  return (
    <section
      className="checker-analysis-experience overflow-hidden rounded-lg border border-ui bg-surface/35 p-5 sm:p-8 lg:p-10"
      data-testid="checker-analysis-state"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Resume analysis in progress"
    >
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-center">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-xs font-medium uppercase text-brand-light">
            <span className="h-2 w-2 animate-pulse rounded-full bg-info motion-reduce:animate-none" aria-hidden="true" />
            Resume intelligence is working
          </p>
          <h2 className="mt-4 max-w-2xl text-3xl font-semibold text-balance sm:text-4xl">Building your Resume report.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            We are reading the document, checking what an ATS can recover, and connecting recommendations to exact Resume evidence.
          </p>

          <div className="mt-6 flex max-w-2xl items-center gap-3 border-y border-ui py-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-success/25 bg-success/8 text-success-light"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.name}</p><p className="mt-0.5 text-xs text-muted">{formatFileSize(file.size)} / file validated</p></div>
            <span className="text-xs font-medium text-success-light">Ready</span>
          </div>

          <ol className="mt-7 max-w-2xl" aria-label="Resume analysis stages">
            <AnalysisStage state="complete" icon={<FileText className="h-4 w-4" />} title="Document received" detail="The file type, size, and upload boundary passed validation." />
            <AnalysisStage state="active" icon={<Gauge className="h-4 w-4" />} title="Resume intelligence in progress" detail="Parsing sections, evaluating ATS compatibility, reviewing evidence, and prioritizing improvements." />
            <AnalysisStage state="pending" icon={<Sparkles className="h-4 w-4" />} title={updatingBaseResume ? "New version and report" : "Base Resume and report"} detail="This appears only after the complete analysis succeeds." />
          </ol>

          <p className="mt-6 flex max-w-2xl items-start gap-2 text-xs leading-5 text-subtle">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            {targetRole ? `Role context: ${targetRole}. ` : "General Resume analysis. "}Scanned files and OCR checks may take longer; keep this page open until the report appears.
          </p>
        </div>

        <div className="checker-analysis-document" aria-hidden="true">
          <div className="checker-analysis-paper">
            <span className="checker-analysis-name" />
            <span className="checker-analysis-contact" />
            {[0, 1, 2, 3].map((section) => (
              <span key={section} className="checker-analysis-section">
                <i />
                <b />
                <b />
              </span>
            ))}
            <span className="checker-analysis-scanline" />
          </div>
          <p>Analyzing the document you uploaded</p>
        </div>
      </div>
    </section>
  );
}

function AnalysisStage({ state, icon, title, detail }: { state: "complete" | "active" | "pending"; icon: ReactNode; title: string; detail: string }) {
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)_auto] gap-3 border-b border-ui py-4 first:pt-0 last:border-b-0" data-state={state}>
      <span className="checker-analysis-stage-icon" aria-hidden="true">{state === "active" ? <RefreshCw className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : icon}</span>
      <div><p className="text-sm font-medium">{title}</p><p className="mt-1 text-xs leading-5 text-muted">{detail}</p></div>
      <span className="text-xs font-medium capitalize text-muted">{state === "complete" ? "Complete" : state === "active" ? "Working" : "Next"}</span>
    </li>
  );
}

function ResumeReportReveal({ report, primaryAction, builderHref, onReview, onOpenEditor }: { report: ResumeReport; primaryAction: ReportAction | null; builderHref: string | null; onReview: () => void; onOpenEditor: () => void }) {
  const revealRef = useRef<HTMLElement>(null);
  const issueCount = report.summary.failedChecks + report.summary.warningChecks;
  const coverage = report.intelligence ? Math.round(report.intelligence.overallScore.coverage * 100) : null;
  const recommendations = report.intelligence?.recommendations.slice(0, 3).map((item) => ({
    id: item.recommendationId,
    title: item.title,
    reason: item.expectedUserValue,
    impact: item.expectedMechanicalDelta,
    confidence: Math.round(item.confidence * 100),
  })) ?? [];
  const improvements = recommendations.length ? recommendations : report.summary.priorityActions.slice(0, 3).map((item) => ({
    id: item.id,
    title: item.title,
    reason: item.why,
    impact: { min: item.expectedImpact.minPoints, max: item.expectedImpact.maxPoints },
    confidence: null,
  }));

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => revealRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <section ref={revealRef} tabIndex={-1} className="checker-report-reveal overflow-hidden rounded-lg border border-ui bg-surface outline-none focus-visible:ring-2 focus-visible:ring-brand/45" data-testid="checker-report-reveal" aria-labelledby="checker-report-reveal-title">
      <div className="grid min-w-0 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="checker-report-score flex min-w-0 flex-col items-center justify-center border-b border-ui p-6 text-center xl:border-b-0 xl:border-r xl:p-8">
          <p className="text-xs font-medium uppercase text-brand-light">Resume Quality</p>
          <div className="mt-2"><AnimatedReportScore value={report.overallScore} /></div>
          <p className={`mt-1 text-base font-semibold ${scoreTone(report.overallScore)}`}>{resumeScoreLabel(report.overallScore)}</p>
          <p className="mt-2 max-w-56 text-xs leading-5 text-muted">A transparent quality baseline, not an employer outcome guarantee.</p>
        </div>

        <div className="min-w-0 p-5 sm:p-7 xl:p-8">
          <p className="inline-flex items-center gap-2 text-xs font-medium text-success-light"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Analysis complete</p>
          <h2 id="checker-report-reveal-title" className="mt-3 max-w-3xl text-2xl font-semibold text-balance sm:text-3xl">Your Resume has a {resumeScoreLabel(report.overallScore).toLowerCase()}.</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{report.summary.headline}</p>

          <dl className="mt-6 grid grid-cols-3 overflow-hidden rounded-lg border border-ui bg-surface-elevated/55">
            <div className="min-w-0 p-3 sm:p-4"><dt className="text-[10px] uppercase text-subtle">Open issues</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{issueCount}</dd></div>
            <div className="min-w-0 border-x border-ui p-3 sm:p-4"><dt className="text-[10px] uppercase text-subtle">Potential gain</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-success-light">{report.summary.estimatedImpactPoints > 0 ? `+${report.summary.estimatedImpactPoints}` : "None"}</dd></div>
            <div className="min-w-0 p-3 sm:p-4"><dt className="text-[10px] uppercase text-subtle">Evidence coverage</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{coverage == null ? "N/A" : `${coverage}%`}</dd></div>
          </dl>

          <div className="mt-6">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Highest-value improvements</h3><span className="text-xs text-muted">Prioritized by evidence and impact</span></div>
            {improvements.length ? (
              <ol className="mt-3 divide-y divide-ui overflow-hidden rounded-lg border border-ui bg-surface-elevated/35 px-3 sm:px-4">
                {improvements.map((item, index) => (
                  <li key={item.id} className="grid gap-2 py-3 sm:grid-cols-[28px_minmax(0,1fr)_auto] sm:items-start">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs font-semibold text-muted">{index + 1}</span>
                    <div className="min-w-0"><p className="text-sm font-medium">{item.title}</p><p className="mt-1 text-xs leading-5 text-muted">{item.reason}</p></div>
                    <div className="flex items-center gap-2 text-xs sm:justify-end"><span className="font-semibold text-success-light">{item.impact.max > 0 ? `+${item.impact.min}-${item.impact.max}` : "Guidance"}</span>{item.confidence != null && <span className="text-subtle">{item.confidence}% confidence</span>}</div>
                  </li>
                ))}
              </ol>
            ) : <p className="mt-3 text-sm text-muted">No open improvement was produced by this report.</p>}
          </div>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            {builderHref ? (
              <Link href={builderHref} className={buttonStyles({ variant: "primary", size: "lg" })} data-testid="checker-review-first-fix">
                Fix this in Builder <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <Button type="button" size="lg" onClick={onReview} disabled={!primaryAction} data-testid="checker-review-first-fix">Review highest-impact fix <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>
            )}
            <Button type="button" variant="secondary" size="lg" onClick={onOpenEditor}>Open editable Resume</Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorksModal({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title="How Base Resume works" description="Upload once, understand the result, then enrich only when useful.">
      <ol className="divide-y divide-ui border-y border-ui">
        {[
          ["Upload", "A PDF or DOCX becomes your versioned Base Resume and normalized Resume JSON."],
          ["Evaluate", "The report reviews ATS compatibility, structure, experience, projects, skills, education, and writing."],
          ["Enrich", "Connect GitHub, add a target job, or complete other career details after the core report is ready."],
        ].map(([title, text], index) => (
          <li key={title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3 py-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-brand/25 bg-brand/10 text-xs font-semibold text-brand-light" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-1 text-sm leading-5 text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

function HistoryPanel({
  reports,
  onOpen,
  available,
  warning,
  loading,
}: {
  reports: CheckerHistoryItem[];
  onOpen: (item: CheckerHistoryItem) => void;
  available: boolean;
  warning: string;
  loading: boolean;
}) {
  if (loading) {
    return (
      <section className="border-y border-ui py-5" aria-busy="true">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-brand-light" />Recent reports</h2>
        <div className="mt-4 space-y-3">{[0, 1].map((item) => <Skeleton key={item} className="h-12" />)}</div>
      </section>
    );
  }
  if (!available) {
    return (
      <Alert tone="warning" className="p-5">
        <h2 className="text-sm font-semibold text-warning-light">Recent reports</h2>
        <p className="mt-2 text-sm leading-relaxed text-current/80">
          {warning || "Saved checker history is temporarily unavailable."}
        </p>
      </Alert>
    );
  }
  if (reports.length === 0) {
    return (
      <section className="border-y border-ui py-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-brand-light" />Recent reports</h2>
        <p className="mt-2 text-sm text-muted">Your first saved report and Resume Version will appear here after analysis.</p>
      </section>
    );
  }
  return (
    <section className="border-y border-ui py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4 text-brand-light" />
          Recent reports
        </h2>
        <span className="text-xs text-muted">{reports.length} saved</span>
      </div>
      <div className="mt-4 divide-y divide-ui">
        {reports.slice(0, 6).map((item) => (
          <div key={item.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">{item.originalName || "Resume checker report"}</p>
              <p className="mt-1 text-xs text-muted">
                {item.overallScore ?? "--"}% score
                {item.targetRole ? ` for ${item.targetRole}` : ""} - updated {new Date(item.updatedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {item.reportPdfUrl && (
                <a
                  href={item.reportPdfUrl}
                  className={buttonStyles({ variant: "secondary", size: "sm", className: "h-11 sm:h-8" })}
                >
                  PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => onOpen(item)}
                disabled={!item.report}
                className={buttonStyles({ variant: "primary", size: "sm", className: "h-11 sm:h-8" })}
              >
                Reopen
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  return `${(bytes / 1_024 / 1_024).toFixed(bytes >= 1_048_576 ? 1 : 2)} MB`;
}

function Report({
  report,
  onReportChange,
  note,
  onReset,
  resumeText,
  initialMarkdown,
  initialBuilderSettings,
  reportId,
  originalName,
  onSaved,
  historyAvailable,
  historyWarning,
  targetRole,
  jobDescription,
  initialBaseResume,
  initialGithubScan,
  history,
  apiFetch,
  canUseInterview,
}: {
  report: ResumeReport;
  onReportChange: (report: ResumeReport) => void;
  note?: string;
  onReset: () => void;
  resumeText: string;
  initialMarkdown: string;
  initialBuilderSettings: ResumeBuilderSettings;
  reportId: string | null;
  originalName: string | null;
  onSaved: () => void | Promise<void>;
  historyAvailable: boolean;
  historyWarning: string;
  targetRole: string;
  jobDescription: string;
  initialBaseResume: BaseResumeView | null;
  initialGithubScan: GithubScanView | null;
  history: CheckerHistoryItem[];
  apiFetch: AuthenticatedFetch;
  canUseInterview: boolean;
}) {
  const active = report.categories.filter((c) => c.checks.length > 0);
  const initialSettings = normalizeBuilderSettings(initialBuilderSettings);
  const [builderMarkdown, setBuilderMarkdown] = useState(initialMarkdown || resumeTextToMarkdown(resumeText));
  const [editorRevision, setEditorRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [scoreChange, setScoreChange] = useState<ScoreChange | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<DraftSaveState>(
    reportId ? "saved" : "session",
  );
  const [exportingReport, setExportingReport] = useState(false);
  const [sharingReport, setSharingReport] = useState(false);
  const [resumeExporting, setResumeExporting] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [density, setDensity] = useState<EditorDensity>(initialSettings.density);
  const [font, setFont] = useState<EditorFont>(initialSettings.font);
  const [bulletStyle, setBulletStyle] = useState<EditorBulletStyle>(initialSettings.bulletStyle);
  const [margin, setMargin] = useState<EditorMargin>(initialSettings.margin);
  const [lineHeight, setLineHeight] = useState<EditorLineHeight>(initialSettings.lineHeight);
  const [headingCase, setHeadingCase] = useState<EditorHeadingCase>(initialSettings.headingCase);
  const [headingStyle, setHeadingStyle] = useState<EditorHeadingStyle>(initialSettings.headingStyle);
  const [rulePosition, setRulePosition] = useState<EditorRulePosition>(initialSettings.rulePosition);
  const [pdfTemplate, setPdfTemplate] = useState<ResumePdfTemplate>(initialSettings.pdfTemplate);
  const [selectedPreset, setSelectedPreset] = useState(initialSettings.templateId);
  const [hiddenSections, setHiddenSections] = useState<string[]>([]);
  const [severityFilter, setSeverityFilter] = useState<DiagnosticFilter>("all");
  const [interviewSession, setInterviewSession] = useState<ResumeInterviewSession | null>(null);
  const [interviewLoading, setInterviewLoading] = useState(false);
  const [interviewAnswering, setInterviewAnswering] = useState(false);
  const [baseResume, setBaseResume] = useState<BaseResumeView | null>(initialBaseResume);
  const [githubScan, setGithubScan] = useState<GithubScanView | null>(initialGithubScan);
  const [githubRefreshing, setGithubRefreshing] = useState(false);
  const [selectedRecommendation, setSelectedRecommendation] = useState<IntelligenceRecommendation | null>(null);
  const [versioning, setVersioning] = useState(false);
  const [draftBaseline, setDraftBaseline] = useState(initialMarkdown || resumeTextToMarkdown(resumeText));
  const autosaveStarted = useRef(false);
  const draftSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const displayRole = targetRole || report.targetRole || "";
  const primaryAction = report.summary.priorityActions[0] ?? null;
  const primaryRecommendation = report.intelligence?.recommendations.find(
    (recommendation) => recommendation.recommendationId === primaryAction?.id,
  ) ?? null;
  const builderJourneyHref = reportId && primaryRecommendation
    ? `/dashboard/builder?${new URLSearchParams({ reportId, recommendationId: primaryRecommendation.recommendationId }).toString()}`
    : null;
  const saveStatus = DRAFT_SAVE_STATUS[saveState];

  const visibleMarkdown = filterMarkdownSections(builderMarkdown, hiddenSections);
  const filteredCategories = useMemo(
    () =>
      report.categories
        .filter((category) => category.checks.length > 0)
        .map((cat) => ({
          ...cat,
          checks: severityFilter === "all" ? cat.checks : cat.checks.filter((check) => check.status === severityFilter),
        }))
        .filter((cat) => cat.checks.length > 0),
    [report.categories, severityFilter],
  );
  const diagnosticCounts = useMemo<DiagnosticCounts>(() => {
    const checks = report.categories.flatMap((category) => category.checks);
    return {
      all: checks.length,
      fail: checks.filter((check) => check.status === "fail").length,
      warning: checks.filter((check) => check.status === "warning").length,
      pass: checks.filter((check) => check.status === "pass").length,
      info: checks.filter((check) => check.status === "info").length,
    };
  }, [report.categories]);
  const evidenceMatches = useMemo(
    () => getResumeEvidenceMatches(
      builderMarkdown,
      report.categories.flatMap((category) => category.checks.flatMap((check) => [
        ...(check.evidence ?? []).map((item) => item.text),
        ...(check.items ?? []).map((item) => item.evidence).filter((item): item is string => Boolean(item)),
      ])),
    ),
    [builderMarkdown, report.categories],
  );
  const safeFixCount = useMemo(
    () => report.categories.reduce(
      (count, category) => count + category.checks.reduce((categoryCount, check) => {
        if (check.status === "pass" || !isDeterministicCheckerFix(check.id)) return categoryCount;
        const evidence = [
          ...(check.evidence ?? []).map((item) => item.text),
          ...(check.items ?? []).map((item) => item.evidence).filter((item): item is string => Boolean(item)),
        ];
        return categoryCount + evidence.filter((item) => {
          const matchedText = evidenceMatches.get(item);
          return Boolean(matchedText && previewLocalCheckerFix(matchedText, check.id));
        }).length;
      }, 0),
      0,
    ),
    [evidenceMatches, report.categories],
  );
  const reportVersions = useMemo(
    () => history
      .filter((item): item is CheckerHistoryItem & { report: ResumeReport } => Boolean(item.report))
      .map((item) => ({
        id: item.id,
        label: `${item.originalName || "Resume"}${item.targetRole ? ` for ${item.targetRole}` : ""}`,
        score: item.overallScore,
        updatedAt: item.updatedAt,
        report: item.report,
      })),
    [history],
  );
  const builderSettings: ResumeBuilderSettings = {
    templateId: selectedPreset,
    pdfTemplate,
    density,
    font,
    bulletStyle,
    margin,
    lineHeight,
    headingCase,
    headingStyle,
    rulePosition,
    fontSize: RESUME_TEMPLATES.find((preset) => preset.templateId === selectedPreset)?.fontSize ?? initialSettings.fontSize,
    contactAlignment: RESUME_TEMPLATES.find((preset) => preset.templateId === selectedPreset)?.contactAlignment ?? initialSettings.contactAlignment,
  };
  const builderSettingsKey = JSON.stringify(builderSettings);

  const persistCheckerDraft = useCallback((markdown: string, settings: ResumeBuilderSettings) => {
    const save = async () => {
      if (!reportId) throw new Error("This checker report is not saved yet.");
      const response = await apiFetch("/api/resume/check/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, builderMarkdown: markdown, builderSettings: settings }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error ?? "Could not save the draft.");
    };
    const queued = draftSaveQueue.current.then(save, save);
    draftSaveQueue.current = queued.then(() => undefined, () => undefined);
    return queued;
  }, [apiFetch, reportId]);

  useEffect(() => {
    if (!reportId || !historyAvailable) return;
    if (!autosaveStarted.current) {
      autosaveStarted.current = true;
      return;
    }

    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        await persistCheckerDraft(builderMarkdown, JSON.parse(builderSettingsKey) as ResumeBuilderSettings);
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [builderMarkdown, builderSettingsKey, historyAvailable, persistCheckerDraft, reportId]);

  function changeBuilderMarkdown(next: string) {
    setBuilderMarkdown(next);
    setScoreChange(null);
    if (reportId && historyAvailable) setSaveState("pending");
  }

  function updateMarkdown(next: string, msg?: string) {
    changeBuilderMarkdown(next);
    setEditorRevision((value) => value + 1);
    if (msg) setMessage(msg);
  }

  const openImprovementStudio = useCallback((recommendation: IntelligenceRecommendation) => {
    setSelectedRecommendation(recommendation);
    window.requestAnimationFrame(() => {
      const studio = document.getElementById("resume-improvement-studio") ?? document.getElementById("report-improvements");
      studio?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [setSelectedRecommendation]);

  function reviewPriorityAction() {
    if (!primaryAction) return;
    if (primaryRecommendation) {
      openImprovementStudio(primaryRecommendation);
      return;
    }
    setSeverityFilter("all");
    window.setTimeout(() => {
      const target = document.getElementById(checkElementId(primaryAction.id));
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    }, 0);
  }

  function acceptImprovement(suggestion: ResumeImprovementSuggestion) {
    const result = applyResumeImprovementSuggestion(builderMarkdown, suggestion);
    if (result.changed) updateMarkdown(result.markdown, "AI suggestion accepted into the Resume Draft. The Base Resume was not overwritten.");
    else setMessage(result.message);
    return { changed: result.changed, message: result.message };
  }

  function discardDraftChanges() {
    updateMarkdown(draftBaseline, "Draft changes discarded. The Base Resume is unchanged.");
    setSelectedRecommendation(null);
  }

  async function createResumeVersion() {
    if (builderMarkdown.trim() === draftBaseline.trim()) return;
    setVersioning(true);
    setMessage("");
    try {
      const response = await apiFetch("/api/resume/check/create-version", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          builderMarkdown,
          reportId: reportId ?? undefined,
          targetRole: displayRole || undefined,
          jobDescription: jobDescription || undefined,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(payload.detail ?? payload.error ?? "The Resume Version could not be created.");
        return;
      }
      const version = payload.data;
      setDraftBaseline(builderMarkdown);
      if (baseResume && version?.versionNumber) setBaseResume({ ...baseResume, version: Number(version.versionNumber) });
      setMessage(`Resume Version ${version?.versionNumber ?? ""} created from the approved draft.`.trim());
      await onSaved();
    } catch {
      setMessage("Network error while creating the Resume Version.");
    } finally {
      setVersioning(false);
    }
  }

  function applyFix(evidence: string, checkId?: string, fix?: string) {
    const result = applyLocalCheckerFix(builderMarkdown, { evidence, checkId, fix });
    if (result.changed) {
      updateMarkdown(result.markdown, result.message);
      trackProductEvent("resume_fix_applied", { check_id: checkId || "unknown", mode: "deterministic" });
    }
    else setMessage(result.message);
  }

  function applyBuilderPreset(preset: ResumeTemplateConfig) {
    setSelectedPreset(preset.templateId);
    setDensity(preset.density);
    setFont(preset.font);
    setBulletStyle(preset.bulletStyle);
    setMargin(preset.margin);
    setLineHeight(preset.lineHeight);
    setHeadingCase(preset.headingCase);
    setHeadingStyle(preset.headingStyle);
    setRulePosition(preset.rulePosition);
    setPdfTemplate(preset.pdfTemplate);
    setMessage(`${preset.label} layout applied.`);
  }

  function applySafeFixes() {
    let next = builderMarkdown;
    let applied = 0;

    for (const category of report.categories) {
      for (const check of category.checks) {
        if (!isDeterministicCheckerFix(check.id) || check.status === "pass") continue;
        for (const evidence of check.evidence ?? []) {
          const result = applyLocalCheckerFix(next, { evidence: evidence.text, checkId: check.id, fix: check.fix });
          if (!result.changed) continue;
          next = result.markdown;
          applied += 1;
        }
      }
    }

    if (applied > 0) updateMarkdown(next, `${applied} safe fix${applied === 1 ? "" : "es"} applied. Re-analyze to refresh the score.`);
    else setMessage("No deterministic fixes are available. Use the line-level AI action for the remaining issues.");
  }

  async function reanalyzeDraft() {
    if (builderMarkdown.trim().length < 50) return;
    setReanalyzing(true);
    setMessage("");
    setScoreChange(null);
    const before = report.overallScore;
    const form = new FormData();
    form.append("resumeText", builderMarkdown);
    if (displayRole) form.append("targetRole", displayRole);
    form.append("mode", "draft");
    if (reportId) form.append("reportId", reportId);
    if (originalName) form.append("filename", originalName);
    if (jobDescription.trim().length >= 20) form.append("jobDescription", jobDescription.trim());

    try {
      const res = await apiFetch("/api/resume/check", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.report) {
        setMessage(data.error ?? "The edited draft could not be re-analyzed.");
        return;
      }
      onReportChange(data.report);
      setSelectedRecommendation(null);
      const after = Number(data.report.overallScore ?? before);
      const delta = after - before;
      setScoreChange({ before, after, delta });
      if (reportId) setSaveState("saved");
      await onSaved();
    } catch {
      setMessage("Network error while re-analyzing the edited draft.");
    } finally {
      setReanalyzing(false);
    }
  }

  function rewriteWithAi(evidence: string) {
    const block = findBlockForEvidence(builderMarkdown, evidence);
    if (!block) return setMessage("No exact matching line found. Copy the fix and edit it manually.");
    openImprovementStudio({
      recommendationId: `editor-${block.id}`,
      version: "1.0.0",
      priority: 50,
      severity: "medium",
      title: "Improve this resume line",
      action: "Rewrite this line with stronger evidence, readability, and ATS-safe wording while preserving every fact.",
      categoryId: block.type === "bullet" ? "impact_evidence" : "content_writing",
      factorIds: [],
      evidenceTarget: { canonicalPath: "editor", itemId: block.id, sourceLineIds: [], quote: evidence },
      expectedMechanicalDelta: { min: 1, max: 3 },
      expectedUserValue: "Clearer evidence helps recruiters understand ownership and impact faster.",
      confidence: 0.65,
      effort: "under_5_min",
      difficulty: "simple_edit",
      truthConstraints: ["Do not invent facts, employers, dates, skills, or metrics."],
      resolutionTest: "The approved line preserves the original facts and reads clearly without first-person pronouns.",
    });
  }

  async function saveDraft() {
    if (!reportId || !historyAvailable) {
      setMessage(historyWarning || "This report was not saved yet. Run the checker again after history storage is ready.");
      return;
    }
    setSaving(true);
    setSaveState("saving");
    setMessage("");
    try {
      await persistCheckerDraft(builderMarkdown, builderSettings);
      setSaveState("saved");
      setMessage("Draft saved to checker history.");
      await onSaved();
    } catch (error) {
      setSaveState("error");
      setMessage(error instanceof Error ? error.message : "Could not save the draft.");
    } finally {
      setSaving(false);
    }
  }

  async function downloadReportPdf() {
    setExportingReport(true);
    setMessage("");
    try {
      const res = await apiFetch("/api/resume/check/export-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: reportId ?? undefined, report, filename: "resume-checker-report" }),
      });
      if (!res.ok) {
        setMessage("Report PDF export failed.");
        return;
      }
      await downloadBlob(res, "resume-checker-report.pdf");
      trackProductEvent("resume_exported", { format: "pdf", artifact: "report" });
      await onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Report PDF export failed.");
    } finally {
      setExportingReport(false);
    }
  }

  async function shareReport() {
    const summary = `TalentLaunch Resume Report: ${report.overallScore}/100 Resume Quality, ${report.summary.failedChecks} required fixes, and ${report.summary.warningChecks} warnings.`;
    setSharingReport(true);
    setMessage("");
    try {
      if (typeof navigator.share !== "function") {
        await navigator.clipboard.writeText(summary);
        setMessage("Report summary copied. Use Report PDF when you need to share the full diagnostic file.");
        trackProductEvent("resume_report_shared", { mode: "clipboard" });
        return;
      }

      if (typeof navigator.canShare !== "function") {
        await navigator.share({ title: "TalentLaunch Resume Report", text: summary });
        setMessage("Report summary shared from your device.");
        trackProductEvent("resume_report_shared", { mode: "text" });
        return;
      }

      const fileProbe = new File([], "resume-checker-report.pdf", { type: "application/pdf" });
      if (!navigator.canShare({ files: [fileProbe] })) {
        await navigator.share({ title: "TalentLaunch Resume Report", text: summary });
        setMessage("Report summary shared from your device.");
        trackProductEvent("resume_report_shared", { mode: "text" });
        return;
      }

      const res = await apiFetch("/api/resume/check/export-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: reportId ?? undefined, report, filename: "resume-checker-report" }),
      });
      if (!res.ok) throw new Error("Report PDF could not be prepared for sharing.");

      const file = new File([await res.blob()], "resume-checker-report.pdf", { type: "application/pdf" });
      const shareData: ShareData = { title: "TalentLaunch Resume Report", text: summary, files: [file] };
      await navigator.share(shareData);
      setMessage("Report PDF shared from your device.");
      trackProductEvent("resume_report_shared", { mode: "file" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage(error instanceof Error ? error.message : "Report sharing failed.");
    } finally {
      setSharingReport(false);
    }
  }

  async function downloadResume(format: "pdf" | "docx") {
    setResumeExporting(true);
    setMessage("");
    try {
      const res = await apiFetch(`/api/resume/export?format=${format}&template=${pdfTemplate}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: visibleMarkdown,
          filename: "fixed-resume",
          options: {
            templateId: selectedPreset,
            density,
            font,
            bulletStyle,
            margin,
            lineHeight,
            headingCase,
            headingStyle,
            rulePosition,
          },
        }),
      });
      const data = res.ok ? null : await res.json().catch(() => null);
      if (!res.ok) {
        setMessage(data?.error ?? `Resume ${format.toUpperCase()} export failed.`);
        return;
      }
      await downloadBlob(res, `fixed-resume.${format}`);
      trackProductEvent("resume_exported", { format, artifact: "resume", template: selectedPreset });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `Resume ${format.toUpperCase()} export failed.`);
    } finally {
      setResumeExporting(false);
    }
  }

  async function refreshGithubScan() {
    setGithubRefreshing(true);
    setMessage("");
    try {
      const res = await apiFetch("/api/resume/base/github-scan", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "GitHub scan could not refresh.");
        return;
      }
      setBaseResume(data.baseResume ?? baseResume);
      setGithubScan(data.githubScan ?? null);
      setMessage(data.githubScan?.personalizedSummary ?? "GitHub scan refreshed.");
    } catch {
      setMessage("Network error while refreshing GitHub scan.");
    } finally {
      setGithubRefreshing(false);
    }
  }

  async function startInterviewSimulation() {
    if (!displayRole) {
      setMessage("Add a target job from Applications before starting interview simulation.");
      return;
    }
    setInterviewLoading(true);
    setMessage("");
    try {
      const res = await apiFetch("/api/resume/interview/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId: reportId ?? undefined,
          report,
          resumeText: builderMarkdown,
          targetRole: displayRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Interview simulation could not start.");
        return;
      }
      setInterviewSession(data.session ?? null);
      setMessage("Interview simulation started.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Interview simulation could not start.");
    } finally {
      setInterviewLoading(false);
    }
  }

  async function submitInterviewAnswer(questionId: string, answer: string) {
    if (!interviewSession) return;
    setInterviewAnswering(true);
    setMessage("");
    try {
      const res = await apiFetch("/api/resume/interview/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: interviewSession.id, questionId, answer }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Could not save that answer.");
        return;
      }
      setInterviewSession(data.session ?? interviewSession);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save that answer.");
    } finally {
      setInterviewAnswering(false);
    }
  }

  async function finishInterviewSimulation() {
    if (!interviewSession) return;
    setInterviewLoading(true);
    setMessage("");
    try {
      const res = await apiFetch("/api/resume/interview/finish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: interviewSession.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.error ?? "Could not finish interview simulation.");
        return;
      }
      setInterviewSession(data.session ?? interviewSession);
      setMessage("Interview readiness report generated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not finish interview simulation.");
    } finally {
      setInterviewLoading(false);
    }
  }

  return (
    <div className="min-w-0 space-y-6 overflow-x-clip" data-testid="checker-workbench" aria-busy={reanalyzing || exportingReport || resumeExporting}>
      <ResumeReportReveal
        report={report}
        primaryAction={primaryAction}
        builderHref={builderJourneyHref}
        onReview={reviewPriorityAction}
        onOpenEditor={() => document.getElementById("resume-builder")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      />

      <div className="flex flex-col gap-4 rounded-lg border border-ui bg-surface/40 p-4 min-[1800px]:flex-row min-[1800px]:items-center min-[1800px]:justify-between sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold tracking-tight">Resume report</h2>
            <span
              role="status"
              aria-live="polite"
              data-testid="checker-draft-save-status"
              className={`inline-flex items-center gap-1.5 text-xs ${saveStatus.className}`}
            >
              <span className={`h-2 w-2 rounded-full ${saveStatus.dotClassName}`} aria-hidden="true" />
              {saveStatus.label}
            </span>
            {originalName && <span className="text-xs text-foreground/35">{originalName}</span>}
            {baseResume && (
              <span className="rounded-md border border-emerald-400/15 bg-emerald-400/[0.07] px-2 py-0.5 text-xs text-emerald-200">
                Base Resume v{baseResume.version}
              </span>
            )}
            {displayRole && (
              <span className="rounded-md border border-brand/20 bg-brand/10 px-2 py-0.5 text-xs text-brand-light">
                Target: {displayRole}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted">
            {report.summary.headline} / {active.length} active report sections / Base Resume version {baseResume?.version ?? 1}
          </p>
          {githubScan && (
            <p className="mt-1 text-xs text-success-light">
              {githubScan.personalizedSummary}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={reanalyzeDraft}
            disabled={reanalyzing}
            data-testid="checker-reanalyze-draft"
            className="h-11 sm:h-8"
          >
            <RefreshCw className={`h-4 w-4 ${reanalyzing ? "animate-spin" : ""}`} aria-hidden="true" />
            {reanalyzing ? "Analyzing..." : "Re-analyze draft"}
          </Button>
          {canUseInterview && <Button
            variant="secondary"
            size="sm"
            onClick={startInterviewSimulation}
            disabled={interviewLoading || !displayRole}
            data-testid="checker-start-interview"
            className="h-11 border-success/25 bg-success/8 text-success-light hover:bg-success/12 sm:h-8"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {interviewLoading ? "Starting..." : "Start interview simulation"}
          </Button>}
          <Button
            variant="secondary"
            size="sm"
            onClick={downloadReportPdf}
            disabled={exportingReport}
            data-testid="checker-export-report"
            className="h-11 sm:h-8"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {exportingReport ? "Exporting..." : "Report PDF"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={shareReport}
            disabled={sharingReport}
            data-testid="checker-share-report"
            className="h-11 sm:h-8"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {sharingReport ? "Preparing..." : "Share report"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onReset}
            data-testid="checker-update-resume"
            className="h-11 sm:h-8"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Update Resume
          </Button>
          <details className="group relative">
            <summary className={`${buttonStyles({ variant: "ghost", size: "sm", className: "h-11 cursor-pointer list-none sm:h-8 [&::-webkit-details-marker]:hidden" })}`}>
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              More
            </summary>
            <div className="absolute right-0 z-30 mt-2 w-64 rounded-lg border border-ui bg-surface-raised p-1.5 shadow-lg">
              <button
                onClick={refreshGithubScan}
                disabled={githubRefreshing}
                data-testid="checker-refresh-github"
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
              >
                <GitBranch className="h-4 w-4" aria-hidden="true" />
                {githubRefreshing ? "Refreshing GitHub..." : "Refresh GitHub evidence"}
              </button>
              <Link href="/dashboard/guidance" className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground">
                <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                Expert review / INR 500
              </Link>
            </div>
          </details>
        </div>
      </div>

      <nav data-testid="checker-report-navigation" aria-label="Resume report navigation" className="sticky top-[72px] z-20 flex max-w-full gap-1 overflow-x-auto rounded-lg border border-ui bg-background/95 p-1.5 shadow-sm [scrollbar-width:thin] supports-[backdrop-filter]:backdrop-blur">
        {[
          ["#report-overview", "Report details"],
          ["#report-diagnostics", "Fix and edit"],
          ["#report-improvements", "Improve Resume"],
          ...(canUseInterview ? [["#report-interview", "Interview"]] : []),
        ].map(([href, label]) => (
          <a key={href} href={href} className="inline-flex min-h-9 shrink-0 items-center rounded-md px-3 text-xs font-medium text-muted outline-none transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand/65">
            {label}
          </a>
        ))}
      </nav>

      {reanalyzing && (
        <div role="status" aria-live="polite" className="overflow-hidden rounded-lg border border-brand/20 bg-brand/[0.07] px-4 py-3 text-sm text-sky-100">
          <div className="flex items-center justify-between gap-3"><span>Re-analyzing the edited draft and recalculating report scores...</span><RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /></div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><span className="report-indeterminate block h-full w-1/3 rounded-full bg-brand-light" /></div>
        </div>
      )}

      {scoreChange && !reanalyzing && (
        <section
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="checker-score-change"
          className={`report-section-enter flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${scoreChange.delta > 0 ? "border-emerald-400/20 bg-emerald-400/[0.055]" : scoreChange.delta < 0 ? "border-rose-400/20 bg-rose-400/[0.055]" : "border-sky-400/20 bg-sky-400/[0.055]"}`}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${scoreChange.delta > 0 ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300" : scoreChange.delta < 0 ? "border-rose-400/20 bg-rose-400/10 text-rose-300" : "border-sky-400/20 bg-sky-400/10 text-sky-300"}`} aria-hidden="true">
              {scoreChange.delta > 0 ? <Trophy className="h-4 w-4" /> : scoreChange.delta < 0 ? <ArrowDown className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${scoreChange.delta > 0 ? "text-emerald-100" : scoreChange.delta < 0 ? "text-rose-100" : "text-sky-100"}`}>Resume Quality updated</p>
              <p className="mt-1 text-xs leading-5 text-foreground/50">
                The edited draft was recalculated with the same methodology. Scores guide improvement; they do not guarantee an employer outcome.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:justify-end" aria-label={`Score changed from ${scoreChange.before} to ${scoreChange.after} out of 100`}>
            <span className="font-mono text-sm tabular-nums text-foreground/45">{scoreChange.before}</span>
            <span className="text-xs text-foreground/30">to</span>
            <span className="font-mono text-xl font-semibold tabular-nums text-white">{scoreChange.after}</span>
            <span className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${scoreChange.delta > 0 ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300" : scoreChange.delta < 0 ? "border-rose-400/25 bg-rose-400/10 text-rose-300" : "border-white/10 bg-white/[0.04] text-foreground/55"}`}>
              {scoreChange.delta > 0 ? "+" : ""}{scoreChange.delta}
            </span>
          </div>
        </section>
      )}

      {note && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-300">
          {note}
        </p>
      )}

      {message && (
        <p role={noticeTone(message).role} aria-live="polite" className={`rounded-lg border px-4 py-2.5 text-sm ${noticeTone(message).className}`}>
          {message}
        </p>
      )}

      {!historyAvailable && historyWarning && (
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.07] px-4 py-2.5 text-sm text-amber-200">
          {historyWarning}
        </p>
      )}

      {primaryAction && (
        <ReportPriorityAction
          action={primaryAction}
          issueCount={report.summary.failedChecks + report.summary.warningChecks}
          guided={Boolean(primaryRecommendation)}
          onReview={reviewPriorityAction}
        />
      )}

      <ResumeIntelligenceDashboard
        report={report}
        versions={reportVersions}
        onImproveRecommendation={openImprovementStudio}
      />

      <CareerProfileCompleteness
        baseResume={baseResume}
        githubScan={githubScan}
        hasTargetJob={Boolean(displayRole || jobDescription.trim())}
      />

      <section id="report-diagnostics" aria-labelledby="fix-edit-title" className="min-w-0 scroll-mt-20">
        <div className="mb-4 flex items-end justify-between gap-3 border-b border-ui pb-3">
          <div><p className="text-[10px] font-medium uppercase text-brand-light">Review workspace</p><h2 id="fix-edit-title" className="mt-1 text-lg font-semibold">Fix and edit</h2></div>
          <span className="text-xs text-muted">
            {report.summary.failedChecks + report.summary.warningChecks} open improvement{report.summary.failedChecks + report.summary.warningChecks === 1 ? "" : "s"}
          </span>
        </div>
        <div
          data-testid="checker-fix-workspace"
          className="grid min-w-0 gap-4 xl:grid-cols-[minmax(300px,340px)_minmax(0,1fr)] 2xl:grid-cols-[220px_360px_minmax(0,1fr)]"
        >
          <ReportScoreRail report={report} />
          <DiagnosticPanel
            report={report}
            categories={filteredCategories}
            counts={diagnosticCounts}
            safeFixCount={safeFixCount}
            severityFilter={severityFilter}
            onSeverityChange={setSeverityFilter}
            onApplyFix={applyFix}
            onAiRewrite={rewriteWithAi}
            onApplySafeFixes={applySafeFixes}
            evidenceMatches={evidenceMatches}
          />
          <BuilderWorkspace
            report={report}
            markdown={builderMarkdown}
            visibleMarkdown={visibleMarkdown}
            reportId={reportId}
            density={density}
            font={font}
            bulletStyle={bulletStyle}
            margin={margin}
            lineHeight={lineHeight}
            headingCase={headingCase}
            headingStyle={headingStyle}
            rulePosition={rulePosition}
            pdfTemplate={pdfTemplate}
            selectedPreset={selectedPreset}
            hiddenSections={hiddenSections}
            saving={saving}
            resumeExporting={resumeExporting}
            historyAvailable={historyAvailable}
            historyWarning={historyWarning}
            onChange={changeBuilderMarkdown}
            onSave={saveDraft}
            onDownloadResume={downloadResume}
            onDensityChange={setDensity}
            onFontChange={setFont}
            onBulletStyleChange={setBulletStyle}
            onMarginChange={setMargin}
            onLineHeightChange={setLineHeight}
            onHeadingCaseChange={setHeadingCase}
            onHeadingStyleChange={setHeadingStyle}
            onRulePositionChange={setRulePosition}
            onPdfTemplateChange={setPdfTemplate}
            onApplyPreset={applyBuilderPreset}
            onHiddenSectionsChange={setHiddenSections}
            jdText={jobDescription}
            onRevisionNeeded={() => setEditorRevision((value) => value + 1)}
            editorRevision={editorRevision}
            onError={setMessage}
          />
        </div>
      </section>

      {report.intelligence && (
        <div id="report-improvements" className="scroll-mt-20">
          <ResumeImprovementStudio
            key={selectedRecommendation?.recommendationId ?? report.intelligence.recommendations[0]?.recommendationId ?? "improvement-studio"}
            recommendations={report.intelligence.recommendations}
            selectedRecommendation={selectedRecommendation}
            markdown={builderMarkdown}
            targetRole={displayRole}
            jobDescription={jobDescription}
            saveMode={reportId && historyAvailable ? "automatic" : "unavailable"}
            saving={saving}
            versioning={versioning}
            hasDraftChanges={builderMarkdown.trim() !== draftBaseline.trim()}
            onSelectRecommendation={setSelectedRecommendation}
            onAccept={acceptImprovement}
            onSaveDraft={() => void saveDraft()}
            onCreateVersion={() => void createResumeVersion()}
            onDiscard={discardDraftChanges}
          />
        </div>
      )}

      {canUseInterview && <InterviewPanel
        targetRole={displayRole}
        session={interviewSession}
        loading={interviewLoading}
        answering={interviewAnswering}
        onStart={startInterviewSimulation}
        onAnswer={submitInterviewAnswer}
        onFinish={finishInterviewSimulation}
      />}

    </div>
  );
}

function CareerProfileCompleteness({
  baseResume,
  githubScan,
  hasTargetJob,
}: {
  baseResume: BaseResumeView | null;
  githubScan: GithubScanView | null;
  hasTargetJob: boolean;
}) {
  const items = [
    { label: "Base Resume", complete: true, href: "/dashboard/checker", action: "Ready" },
    { label: "GitHub", complete: Boolean(baseResume?.links.github || githubScan), href: "/dashboard/github", action: "Connect" },
    { label: "LinkedIn", complete: Boolean(baseResume?.links.linkedin), href: "/dashboard/linkedin", action: "Add profile" },
    { label: "Portfolio", complete: Boolean(baseResume?.parserResult?.document?.basics?.links?.some((link) => link.type === "portfolio" || link.type === "website")), href: "/dashboard/settings", action: "Add link" },
    { label: "Target job", complete: hasTargetJob, href: "/dashboard/applications", action: "Add job" },
  ];
  const completed = items.filter((item) => item.complete).length;
  const percentage = Math.round((completed / items.length) * 100);

  return (
    <section data-testid="career-profile-completeness" className="rounded-xl border border-white/10 bg-[#0f1720]/85 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Career Profile Completeness</h3>
          <p className="mt-1 text-xs text-foreground/42">Your Base Resume is ready. Optional signals improve role-specific guidance.</p>
        </div>
        <p className="text-2xl font-semibold tabular-nums text-emerald-300">{percentage}%</p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Career profile completeness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
        <span className="report-progress block h-full rounded-full bg-emerald-400" style={{ width: `${percentage}%` }} />
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {items.map((item) => (
          <div key={item.label} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/10 px-3 py-2.5">
            <span className="flex min-w-0 items-center gap-2 text-xs text-foreground/70">
              {item.complete ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" /> : <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/20" />}
              <span className="truncate">{item.label}</span>
            </span>
            {item.complete ? <span className="text-[10px] text-emerald-200/70">Ready</span> : <Link href={item.href} className="shrink-0 text-[10px] font-medium text-sky-300 hover:text-sky-200">{item.action}</Link>}
          </div>
        ))}
      </div>
    </section>
  );
}

function InterviewPanel({
  targetRole,
  session,
  loading,
  answering,
  onStart,
  onAnswer,
  onFinish,
}: {
  targetRole: string;
  session: ResumeInterviewSession | null;
  loading: boolean;
  answering: boolean;
  onStart: () => void;
  onAnswer: (questionId: string, answer: string) => void | Promise<void>;
  onFinish: () => void;
}) {
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const activeQuestion = session?.questions.find((questionItem) => questionItem.id === activeQuestionId) ?? session?.questions[0] ?? null;
  const activeAnswer = activeQuestion
    ? session?.answers.find((answerItem) => answerItem.questionId === activeQuestion.id) ?? null
    : null;
  const answerDraft = activeQuestion ? answerDrafts[activeQuestion.id] ?? activeAnswer?.answer ?? "" : "";
  const answeredCount = session?.answers.length ?? 0;

  async function submitAnswer() {
    if (!activeQuestion || answerDraft.trim().length < 12) return;
    await onAnswer(activeQuestion.id, answerDraft);
  }

  return (
    <section id="report-interview" className="scroll-mt-20 rounded-2xl border border-emerald-400/15 bg-[#0d1718]/95 p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)]">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-200">
            <MessageSquare className="h-4 w-4" />
            Interview simulation
          </p>
          <h3 className="mt-3 text-lg font-semibold text-white">
            {targetRole ? `${targetRole} readiness practice` : "Role readiness practice"}
          </h3>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-foreground/55">
            Typed Q&A grounded in your checker report, resume evidence, and target role. Voice can be layered in later without changing this session model.
          </p>
        </div>
        {!session && (
          <button
            type="button"
            onClick={onStart}
            disabled={loading || !targetRole}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlayCircle className="h-4 w-4" />
            {loading ? "Starting..." : "Start simulation"}
          </button>
        )}
      </div>

      {!session && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {[
            ["Resume claims", "Questions probe exact bullets, weak evidence, and project claims."],
            ["Role fit", "Prompts connect your skills to the role you selected."],
            ["Readiness score", "The final report scores ownership, metrics, outcomes, and completion."],
          ].map(([title, text]) => (
            <div key={title} className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
              <p className="text-sm font-semibold text-white">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-foreground/50">{text}</p>
            </div>
          ))}
        </div>
      )}

      {session && (
        <div className="mt-5 grid min-w-0 gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-2">
            {session.questions.map((questionItem, index) => {
              const answered = session.answers.some((answerItem) => answerItem.questionId === questionItem.id);
              const active = activeQuestion?.id === questionItem.id;
              return (
                <button
                  key={questionItem.id}
                  type="button"
                  onClick={() => setActiveQuestionId(questionItem.id)}
                  className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${
                    active
                      ? "border-emerald-400/35 bg-emerald-400/[0.08]"
                      : "border-white/10 bg-black/10 hover:border-white/20"
                  }`}
                >
                  <span className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold uppercase tracking-wider text-foreground/45">
                      Q{index + 1} - {questionItem.kind.replace("_", " ")}
                    </span>
                    <span className={answered ? "text-emerald-300" : "text-foreground/35"}>
                      {answered ? "Answered" : "Open"}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm leading-snug text-foreground/78">{questionItem.question}</span>
                </button>
              );
            })}
          </aside>

          <div className="min-w-0 rounded-xl border border-white/10 bg-black/10 p-4">
            {activeQuestion && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-foreground/45">
                    {activeQuestion.kind.replace("_", " ")}
                  </span>
                  <span className="text-xs text-foreground/40">
                    {answeredCount}/{session.questions.length} answered
                  </span>
                </div>
                <h4 className="mt-3 text-base font-semibold text-white">{activeQuestion.question}</h4>
                <p className="mt-2 text-sm leading-6 text-foreground/55">{activeQuestion.whyAsked}</p>
                {activeQuestion.evidence && (
                  <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2 text-xs leading-relaxed text-foreground/62">
                    Evidence: {activeQuestion.evidence}
                  </p>
                )}
                <p className="mt-3 rounded-lg border border-sky-400/15 bg-sky-400/[0.05] px-3 py-2 text-xs leading-relaxed text-sky-100/75">
                  Guide: {activeQuestion.answerGuide}
                </p>
                <textarea
                  value={answerDraft}
                  onChange={(e) => {
                    if (!activeQuestion) return;
                    setAnswerDrafts((drafts) => ({ ...drafts, [activeQuestion.id]: e.target.value }));
                  }}
                  data-testid="checker-interview-answer"
                  rows={5}
                  className="mt-4 w-full rounded-xl border border-white/10 bg-[#071015] px-3 py-3 text-sm leading-6 text-white outline-none placeholder:text-foreground/30 focus:border-emerald-400/50"
                  placeholder="Answer in STAR format: situation, task, action, result..."
                />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={submitAnswer}
                    disabled={answering || answerDraft.trim().length < 12 || session.status === "completed"}
                    className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {answering ? "Scoring..." : activeAnswer ? "Update answer" : "Submit answer"}
                  </button>
                  <button
                    type="button"
                    onClick={onFinish}
                    disabled={loading || answeredCount === 0}
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-foreground/70 hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trophy className="h-4 w-4" />
                    {loading ? "Finishing..." : "Finish report"}
                  </button>
                </div>

                {activeAnswer && (
                  <div className="mt-4 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-emerald-100">Answer score</p>
                      <span className="text-2xl font-semibold tabular-nums text-emerald-300">{activeAnswer.score}</span>
                    </div>
                    <p className="mt-1 text-sm leading-6 text-foreground/65">{activeAnswer.feedback}</p>
                    <div className="mt-3 grid gap-2 md:grid-cols-2">
                      <FeedbackList title="Strengths" items={activeAnswer.strengths} tone="emerald" />
                      <FeedbackList title="Risks" items={activeAnswer.risks} tone="amber" />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {session?.finalReport && (
        <div className="mt-4 rounded-2xl border border-brand/20 bg-brand/[0.07] p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-light">Final readiness report</p>
              <h4 className="mt-1 text-lg font-semibold text-white">{session.finalReport.summary}</h4>
            </div>
            <span className="text-4xl font-semibold tabular-nums text-white">{session.finalReport.readinessScore}</span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <FeedbackList title="Strengths" items={session.finalReport.strengths} tone="emerald" />
            <FeedbackList title="Risks" items={session.finalReport.risks} tone="amber" />
            <FeedbackList title="Next fixes" items={session.finalReport.nextFixes} tone="sky" />
          </div>
        </div>
      )}
    </section>
  );
}

function FeedbackList({ title, items, tone }: { title: string; items: string[]; tone: "emerald" | "amber" | "sky" }) {
  const toneClass = {
    emerald: "border-emerald-400/15 bg-emerald-400/[0.05] text-emerald-100",
    amber: "border-amber-400/15 bg-amber-400/[0.05] text-amber-100",
    sky: "border-sky-400/15 bg-sky-400/[0.05] text-sky-100",
  }[tone];
  return (
    <div className={`rounded-xl border p-3 ${toneClass}`}>
      <p className="text-xs font-semibold uppercase tracking-wider opacity-80">{title}</p>
      {items.length > 0 ? (
        <ul className="mt-2 space-y-1.5 text-xs leading-relaxed">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs opacity-70">No items yet.</p>
      )}
    </div>
  );
}

function DiagnosticPanel({
  report,
  categories,
  counts,
  safeFixCount,
  severityFilter,
  onSeverityChange,
  onApplyFix,
  onAiRewrite,
  onApplySafeFixes,
  evidenceMatches,
}: {
  report: ResumeReport;
  categories: CategoryReport[];
  counts: DiagnosticCounts;
  safeFixCount: number;
  severityFilter: DiagnosticFilter;
  onSeverityChange: (value: DiagnosticFilter) => void;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
  onApplySafeFixes: () => void;
  evidenceMatches: ReadonlyMap<string, string>;
}) {
  const openCount = report.summary.failedChecks + report.summary.warningChecks;

  return (
    <section data-testid="checker-diagnostic-panel" aria-label="Detailed resume checks" className="min-h-0 min-w-0 self-start overflow-hidden rounded-lg border border-ui bg-surface xl:sticky xl:top-20 xl:max-h-[calc(100vh-96px)]">
      <div className="border-b border-ui bg-surface-elevated/45 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold">Diagnostic report</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              {openCount === 0
                ? "No open issues. Review passed checks or re-analyze after editing."
                : `${report.summary.failedChecks} required ${report.summary.failedChecks === 1 ? "fix" : "fixes"} and ${report.summary.warningChecks} ${report.summary.warningChecks === 1 ? "warning" : "warnings"}.`}
            </p>
          </div>
          <div className="shrink-0">
            <button
              type="button"
              onClick={onApplySafeFixes}
              disabled={safeFixCount === 0}
              data-testid="checker-apply-safe-fixes"
              title="Applies only rule-based edits that preserve the facts already in your resume."
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-emerald-400/20 bg-emerald-400/[0.08] px-3 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/[0.13] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {safeFixCount > 0 ? `Apply ${safeFixCount} local ${safeFixCount === 1 ? "fix" : "fixes"}` : "No local fixes"}
            </button>
            <p className="mt-1.5 text-right text-[10px] leading-4 text-subtle">Rule-based only. No facts added.</p>
          </div>
        </div>
        <ReportFilterBar value={severityFilter} counts={counts} onChange={onSeverityChange} />
      </div>
      <div className="min-w-0 overflow-y-auto xl:max-h-[calc(100vh-220px)]">
        {categories.map((cat) => (
          <CategorySection key={cat.id} cat={cat} onApplyFix={onApplyFix} onAiRewrite={onAiRewrite} evidenceMatches={evidenceMatches} />
        ))}
        {categories.length === 0 && (
          <div className="m-4 rounded-lg border border-dashed border-ui bg-surface-elevated/40 p-5 text-center">
            <Filter className="mx-auto h-5 w-5 text-subtle" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-foreground">No checks match this filter</p>
            <p className="mt-1 text-xs text-muted">The report still contains checks in other status groups.</p>
            <button type="button" onClick={() => onSeverityChange("all")} className="mt-3 min-h-9 rounded-md border border-ui px-3 text-xs font-medium text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/65">Show all checks</button>
          </div>
        )}
      </div>
    </section>
  );
}

function ReportScoreRail({ report }: { report: ResumeReport }) {
  const active = report.categories.filter((c) => c.checks.length > 0);
  const issueCount = report.summary.failedChecks + report.summary.warningChecks;
  return (
    <aside data-testid="checker-score-rail" className="hidden min-w-0 self-start overflow-hidden rounded-lg border border-ui bg-surface p-3 2xl:sticky 2xl:top-20 2xl:block">
      <div className="rounded-xl border border-white/8 bg-black/10 p-3 text-center">
        <p className="text-xs uppercase tracking-wider text-sky-200/70">Resume Quality</p>
        <div className="mt-2 flex justify-center">
          <ScoreGauge value={report.overallScore} />
        </div>
        <p className={`mt-1 text-sm font-semibold ${scoreTone(report.overallScore)}`}>
          {report.overallScore >= 85 ? "Excellent" : report.overallScore >= 70 ? "Strong" : "Needs work"}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-foreground/48">
          {issueCount} issue{issueCount === 1 ? "" : "s"} found across parsing, content, LinkedIn, and role fit.
        </p>
      </div>

      <nav className="mt-3 space-y-2" aria-label="Resume report sections">
        {active.map((cat) => (
          <a
            key={cat.id}
            href={`#cat-${cat.id}`}
            className="block rounded-lg border border-white/8 bg-black/10 px-3 py-2.5 transition-colors hover:border-white/18 hover:bg-white/[0.04]"
          >
            <span className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-foreground/75">{cat.name}</span>
              <span className={`font-semibold tabular-nums ${scoreTone(cat.score)}`}>{cat.score}%</span>
            </span>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10">
              <span
                className={`block h-full rounded-full ${
                  cat.score >= 80 ? "bg-emerald-400" : cat.score >= 55 ? "bg-amber-400" : "bg-rose-400"
                }`}
                style={{ width: `${Math.max(5, Math.min(100, cat.score))}%` }}
              />
            </span>
            <span className="mt-1.5 block text-[11px] text-foreground/38">
              {cat.issues} issue{cat.issues === 1 ? "" : "s"} - {cat.checks.length} checks - {cat.confidence ?? "medium"} confidence
            </span>
          </a>
        ))}
      </nav>

      <div className="mt-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-3">
        <p className="flex items-center gap-2 text-xs font-medium text-emerald-100">
          <Sparkles className="h-3.5 w-3.5" />
          Resume tip
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-sky-100/70">
          Apply the highest-priority fixes first; rerun the checker after changing metrics, links, and section structure.
        </p>
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border border-white/10 bg-black/10">
        <ReportExplanation
          summaryLabel="How this score works"
          what={report.methodology?.explanation ?? "The score combines weighted, active resume-check categories."}
          why="A consistent weighted score makes changes comparable across resume versions."
          how="Fix failed checks first, then warnings, and re-analyze after editing the underlying evidence."
          expectedImprovement={report.summary.estimatedImpactPoints > 0 ? `Current recommendations estimate up to ${report.summary.estimatedImpactPoints} points of improvement.` : "Maintain the current evidence and structure."}
          evidence={`${report.summary.passedChecks} passed, ${report.summary.warningChecks} warning, and ${report.summary.failedChecks} failed checks.`}
          scoreImpact="Category scores roll into the final Resume Quality score using the published methodology."
        />
        {report.methodology?.fairnessNote && <p className="border-t border-white/8 px-3 py-2 text-[11px] leading-relaxed text-foreground/48">{report.methodology.fairnessNote}</p>}
      </div>
    </aside>
  );
}

function checkElementId(checkId: string): string {
  return `resume-check-${checkId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function ReportPriorityAction({
  action,
  issueCount,
  guided,
  onReview,
}: {
  action: ReportAction;
  issueCount: number;
  guided: boolean;
  onReview: () => void;
}) {
  const impact = action.expectedImpact.maxPoints > 0
    ? action.expectedImpact.minPoints === action.expectedImpact.maxPoints
      ? `+${action.expectedImpact.maxPoints} pts`
      : `+${action.expectedImpact.minPoints}-${action.expectedImpact.maxPoints} pts`
    : "Guidance only";
  return (
    <section
      aria-labelledby="checker-priority-title"
      data-testid="checker-priority-action"
      className="min-w-0 overflow-hidden rounded-lg border border-brand/25 bg-brand/[0.055]"
    >
      <div className="grid min-w-0 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-brand-light">Start here</span>
            <StatusBadge status={action.status} />
            <span className="text-xs text-foreground/42">
              1 of {issueCount} open improvement{issueCount === 1 ? "" : "s"}
            </span>
          </div>
          <h3 id="checker-priority-title" className="mt-2 text-lg font-semibold text-white text-balance">
            {action.title}
          </h3>
          <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-foreground/62">{action.detail}</p>
          <p className="mt-2 max-w-[72ch] text-xs leading-relaxed text-foreground/48">
            <span className="font-medium text-foreground/72">Why: </span>
            {action.why}
          </p>
        </div>
        <div className="min-w-0 border-t border-white/10 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-foreground/42">Estimated score impact</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-300">
                {impact}
              </p>
            </div>
            <span className="rounded-md border border-white/10 px-2 py-1 text-[10px] font-medium text-foreground/50">
              {action.priority} priority
            </span>
          </div>
          <Button type="button" size="sm" className="mt-3 w-full" onClick={onReview}>
            {guided ? "Open guided improvement" : "Review exact evidence"}
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <ReportExplanation
        summaryLabel="Why this is the priority"
        what={action.detail}
        why={action.why}
        how={action.fix ?? "Review the exact evidence, make a truthful correction, and re-analyze the edited Resume."}
        expectedImprovement={action.expectedImpact.label}
        evidence={action.evidence ?? "The recommendation is grounded in the highest-priority open diagnostic check."}
        scoreImpact={`${impact}; confirm the actual change by re-analyzing the edited Resume.`}
      />
    </section>
  );
}

function ActionRow({ action }: { action: ReportAction }) {
  return (
    <article className="report-card overflow-hidden rounded-xl border border-white/10 bg-black/10">
      <div className="p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={action.status} />
          <p className="text-sm font-medium">{action.title}</p>
          <span className="text-xs text-foreground/35">{action.category}</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-foreground/55">{action.detail}</p>
        {action.fix && (
          <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
            <p className="text-xs leading-relaxed text-foreground/75"><span className="font-semibold text-emerald-300">Fix: </span>{action.fix}</p>
            <CopyButton value={action.fix} />
          </div>
        )}
        {action.expectedImpact && <p className="mt-2 text-[11px] text-emerald-300">{action.expectedImpact.label}</p>}
      </div>
      <ReportExplanation
        what={action.detail}
        why={action.why}
        how={action.fix ?? "Review the associated diagnostic check and preserve only claims supported by your experience."}
        expectedImprovement={action.expectedImpact.label}
        evidence={action.evidence ?? "This recommendation is based on the report checks associated with this category."}
        scoreImpact={`${action.expectedImpact.minPoints}-${action.expectedImpact.maxPoints} estimated points; confirm by re-analyzing the edited resume.`}
      />
    </article>
  );
}

function ReportFilterBar({
  value,
  counts,
  onChange,
}: {
  value: DiagnosticFilter;
  counts: DiagnosticCounts;
  onChange: (value: DiagnosticFilter) => void;
}) {
  const options: [DiagnosticFilter, string][] = [
    ["all", "All"],
    ["fail", "Required"],
    ["warning", "Warnings"],
    ["pass", "Passed"],
    ["info", "Info"],
  ];
  return (
    <div className="mt-4 border-t border-ui pt-3">
      <div role="group" aria-label="Filter diagnostic checks by status" className="flex flex-wrap gap-1.5">
        {options.map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`checker-filter-${id}`}
            aria-pressed={value === id}
            aria-label={`${label}: ${counts[id]} checks`}
            onClick={() => onChange(id)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/65 ${
              value === id
                ? "border-brand/45 bg-brand/15 text-brand-light"
                : "border-ui bg-surface-raised text-muted hover:border-ui-strong hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            <span>{label}</span>
            <span className="font-mono text-[10px] tabular-nums opacity-70">{counts[id]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusBadge({ status, compact = false }: { status: CheckResult["status"]; compact?: boolean }) {
  const label = status === "pass" ? "Pass" : status === "warning" ? "Warn" : status === "fail" ? "Fix" : "Info";
  const cls =
    status === "pass"
      ? "border-success/25 bg-success/8 text-success-light"
      : status === "warning"
        ? "border-warning/25 bg-warning/8 text-warning-light"
        : status === "fail"
          ? "border-danger/25 bg-danger/8 text-danger-light"
          : "border-ui bg-surface-raised text-muted";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${cls}`}>
      {compact ? label.slice(0, 1) : label}
    </span>
  );
}

function CategorySection({
  cat,
  onApplyFix,
  onAiRewrite,
  evidenceMatches,
}: {
  cat: CategoryReport;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
  evidenceMatches: ReadonlyMap<string, string>;
}) {
  return (
    <section id={`cat-${cat.id}`} className="scroll-mt-20 border-b border-ui last:border-b-0">
      <div className="flex flex-col gap-2 border-b border-ui bg-surface-elevated/55 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h3 className="text-xs font-semibold uppercase text-foreground">{cat.name}</h3><p className="mt-1 text-[11px] leading-4 text-subtle">{cat.rationale ?? `${cat.checks.length} evidence checks`} - {cat.confidence ?? "medium"} confidence</p></div>
        <div className="flex items-center gap-3">
          {cat.issues > 0 && (
            <span className="text-xs text-muted">
              {cat.issues} issue{cat.issues === 1 ? "" : "s"}
            </span>
          )}
          <span className={`text-sm font-semibold tabular-nums ${scoreTone(cat.score)}`}>{cat.score}%</span>
        </div>
      </div>
      <div className="divide-y divide-ui">
        {cat.checks.map((check) => (
          <CheckCard key={check.id} check={check} onApplyFix={onApplyFix} onAiRewrite={onAiRewrite} evidenceMatches={evidenceMatches} />
        ))}
      </div>
    </section>
  );
}

function CheckCard({
  check,
  onApplyFix,
  onAiRewrite,
  evidenceMatches,
}: {
  check: CheckResult;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
  evidenceMatches: ReadonlyMap<string, string>;
}) {
  const [open, setOpen] = useState(check.status === "fail" || check.status === "warning");
  const icon = STATUS_ICON[check.status];
  const panelId = `check-details-${check.category}-${check.id}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  const evidenceSummary = [
    ...(check.evidence ?? []).map((item) => item.text),
    ...(check.items ?? []).map((item) => item.evidence).filter((item): item is string => Boolean(item)),
  ].slice(0, 2).join(" | ") || "No direct resume quote was required for this check.";

  return (
    <article
      id={checkElementId(check.id)}
      tabIndex={-1}
      className="scroll-mt-24 px-4 py-4 outline-none transition-colors hover:bg-surface-elevated/35 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/65 sm:px-5"
    >
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-brand/65">
        <span className={`mt-0.5 text-base ${icon.cls}`} aria-hidden="true">{icon.glyph}</span>
        <span className="flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{check.title}</span>
            <StatusBadge status={check.status} />
            {check.engine === "llm" && (
              <span title="This check includes AI-assisted analysis grounded in the visible resume evidence." className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-brand-light">
                AI
              </span>
            )}
            <span title="Confidence describes evidence reliability, not the quality score itself." className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-foreground/45">{check.confidence ?? (check.engine === "rule" ? "high" : "medium")} confidence</span>
          </span>
          <span className="mt-1 block text-sm leading-5 text-muted">{check.summary}</span>
        </span>
        <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-subtle transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="report-section-enter ml-0 mt-3 space-y-3 sm:ml-8">
          {check.detail && <p className="text-xs text-foreground/50">{check.detail}</p>}
          {check.suggestedRewrite && (
            <div className="rounded-lg border border-sky-400/15 bg-sky-400/[0.05] px-3 py-2 text-xs leading-relaxed text-sky-100/80">
              <span className="font-semibold text-sky-300">Example: </span>{check.suggestedRewrite}
            </div>
          )}

          {check.evidence && check.evidence.length > 0 && (
            <div className="space-y-1.5">
              {check.evidence.map((ev, i) => (
                <EvidenceFixRow
                  key={i}
                  text={ev.text}
                  note={ev.note}
                  checkId={check.id}
                  fix={check.fix}
                  onApplyFix={onApplyFix}
                  onAiRewrite={onAiRewrite}
                  matchedText={evidenceMatches.get(ev.text)}
                />
              ))}
            </div>
          )}

          {check.items && check.items.length > 0 && (
            <div className="space-y-2.5">
              {check.items.map((item, i) => (
                <div key={i} className="rounded-lg border border-white/10 bg-white/[0.02] p-3.5">
                  {item.title && (
                    <p className="text-sm font-medium text-rose-300/90">
                      <span className="mr-1.5">✗</span>
                      {item.title}
                    </p>
                  )}
                  {item.evidence && (
                    <div className={item.title ? "mt-2" : ""}>
                      <EvidenceFixRow
                        text={item.evidence}
                        checkId={check.id}
                        fix={item.fix ?? check.fix}
                        onApplyFix={onApplyFix}
                        onAiRewrite={onAiRewrite}
                        matchedText={evidenceMatches.get(item.evidence)}
                      />
                    </div>
                  )}
                  {item.compare && (
                    <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
                      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-foreground/40">Resume</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.resume}</p>
                      </div>
                      <span className="self-center text-foreground/30">→</span>
                      <div className="rounded-lg border border-sky-400/20 bg-sky-400/[0.05] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-sky-300/60">LinkedIn</p>
                        <p className="mt-1 text-xs text-foreground/75">{item.compare.linkedin}</p>
                      </div>
                    </div>
                  )}
                  {item.question && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-brand-light">Q:</span> {item.question}
                    </p>
                  )}
                  {item.fix && (
                    <p className="mt-2 text-xs text-foreground/70">
                      <span className="font-semibold text-emerald-300">Fix:</span> {item.fix}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {check.fix && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
              <p className="text-xs text-foreground/75">
                <span className="font-semibold text-emerald-300">Fix: </span>
                {check.fix}
              </p>
              <CopyButton value={check.fix} />
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-white/10 bg-black/10">
            <ReportExplanation
              what={check.summary}
              why={check.detail ?? `This check evaluates ${check.title.toLocaleLowerCase()} as part of ${check.category.replaceAll("_", " ")}.`}
              how={check.fix ?? check.suggestedRewrite ?? (check.status === "pass" ? "Keep the current evidence and structure." : "Review the evidence and make a truthful, specific correction.")}
              expectedImprovement={check.status === "pass" ? "Maintains the current category result." : check.status === "info" ? "Improves clarity without a guaranteed score change." : "Improves this check when the underlying evidence passes on re-analysis."}
              evidence={evidenceSummary}
              scoreImpact={`Weight ${check.weight} within the ${check.category.replaceAll("_", " ")} category; the exact overall change is recalculated after editing.`}
            />
          </div>

          {check.faqs.length > 0 && <FaqList faqs={check.faqs} />}
        </div>
      )}
    </article>
  );
}

function EvidenceFixRow({
  text,
  note,
  checkId,
  fix,
  onApplyFix,
  onAiRewrite,
  matchedText,
}: {
  text: string;
  note?: string;
  checkId?: string;
  fix?: string;
  onApplyFix: (evidence: string, checkId?: string, fix?: string) => void;
  onAiRewrite: (evidence: string) => void;
  matchedText?: string;
}) {
  const canTarget = Boolean(matchedText);
  const localPreview = matchedText ? previewLocalCheckerFix(matchedText, checkId) : null;
  const canApplyLocally = Boolean(localPreview);
  const modeLabel = !canTarget ? "Manual edit" : canApplyLocally ? "Rule-based edit" : "AI review";
  const modeDescription = !canTarget
    ? "This quote is not present in the current draft, so TalentLaunch will not edit another line by mistake."
    : canApplyLocally
      ? "Applies a known text rule to this line only. No facts are added."
      : "Opens a reviewable rewrite. Your draft changes only after you approve it.";

  return (
    <div className="report-card rounded-lg border border-rose-400/15 bg-rose-400/[0.045] p-3" data-testid="checker-evidence-fix-row">
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-lg border border-white/8 bg-black/10 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-rose-200/55">{localPreview ? "Before" : "Current evidence"}</p>
          <p data-testid={localPreview ? "checker-fix-preview-before" : undefined} className="mt-1 text-xs leading-relaxed text-foreground/72">
            &quot;{localPreview?.before ?? matchedText ?? text}&quot;{note && <span className="ml-2 text-rose-300/80">- {note}</span>}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-emerald-200/55">{localPreview ? "After" : "Recommended change"}</p>
          <p data-testid={localPreview ? "checker-fix-preview-after" : undefined} className="mt-1 text-xs leading-relaxed text-foreground/72">
            {localPreview?.after ?? fix ?? "Open AI review to generate an evidence-grounded after version for this line."}
          </p>
        </div>
      </div>
      <div data-testid="checker-fix-mode" className="mt-2 flex items-start gap-2 text-[11px] leading-4 text-foreground/45">
        {canTarget ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" /> : <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />}
        <p><span className="font-semibold text-foreground/70">{modeLabel}.</span> {modeDescription}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canTarget && canApplyLocally && (
          <button
            type="button"
            onClick={() => onApplyFix(text, checkId, fix)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-emerald-400/25 bg-emerald-400/[0.08] px-3 py-1.5 text-xs font-medium text-emerald-200 outline-none transition-colors hover:bg-emerald-400/[0.12] focus-visible:ring-2 focus-visible:ring-emerald-400/60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Apply local fix
          </button>
        )}
        {canTarget && (
          <button
            type="button"
            onClick={() => onAiRewrite(text)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-brand/30 bg-brand/10 px-3 py-1.5 text-xs font-medium text-brand-light outline-none transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-brand/65"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Review AI rewrite
          </button>
        )}
        {!canTarget && <span className="text-xs text-amber-100/70">Copy the guidance and edit the intended line manually.</span>}
        {fix && <CopyButton value={fix} />}
      </div>
    </div>
  );
}

function BuilderWorkspace({
  report,
  markdown,
  visibleMarkdown,
  reportId,
  density,
  font,
  bulletStyle,
  margin,
  lineHeight,
  headingCase,
  headingStyle,
  rulePosition,
  pdfTemplate,
  selectedPreset,
  hiddenSections,
  saving,
  resumeExporting,
  historyAvailable,
  historyWarning,
  onChange,
  onSave,
  onDownloadResume,
  onDensityChange,
  onFontChange,
  onBulletStyleChange,
  onMarginChange,
  onLineHeightChange,
  onHeadingCaseChange,
  onHeadingStyleChange,
  onRulePositionChange,
  onPdfTemplateChange,
  onApplyPreset,
  onHiddenSectionsChange,
  jdText,
  onRevisionNeeded,
  editorRevision,
  onError,
}: {
  report: ResumeReport;
  markdown: string;
  visibleMarkdown: string;
  reportId: string | null;
  density: EditorDensity;
  font: EditorFont;
  bulletStyle: EditorBulletStyle;
  margin: EditorMargin;
  lineHeight: EditorLineHeight;
  headingCase: EditorHeadingCase;
  headingStyle: EditorHeadingStyle;
  rulePosition: EditorRulePosition;
  pdfTemplate: ResumePdfTemplate;
  selectedPreset: ResumeBuilderSettings["templateId"];
  hiddenSections: string[];
  saving: boolean;
  resumeExporting: boolean;
  historyAvailable: boolean;
  historyWarning: string;
  onChange: (markdown: string) => void;
  onSave: () => void;
  onDownloadResume: (format: "pdf" | "docx") => void;
  onDensityChange: (density: EditorDensity) => void;
  onFontChange: (font: EditorFont) => void;
  onBulletStyleChange: (style: EditorBulletStyle) => void;
  onMarginChange: (margin: EditorMargin) => void;
  onLineHeightChange: (lineHeight: EditorLineHeight) => void;
  onHeadingCaseChange: (headingCase: EditorHeadingCase) => void;
  onHeadingStyleChange: (headingStyle: EditorHeadingStyle) => void;
  onRulePositionChange: (rulePosition: EditorRulePosition) => void;
  onPdfTemplateChange: (template: ResumePdfTemplate) => void;
  onApplyPreset: (preset: ResumeTemplateConfig) => void;
  onHiddenSectionsChange: (sections: string[]) => void;
  jdText: string;
  onRevisionNeeded: () => void;
  editorRevision: number;
  onError: (message: string) => void;
}) {
  type InspectorTab = "template" | "design" | "content";
  const inspectorTabs: InspectorTab[] = ["template", "design", "content"];
  const sections = getMarkdownSections(markdown);
  const fixes = report.summary.editorHints.filter((hint) => hint.fix);
  const fixText = fixes.map((hint, index) => `${index + 1}. ${hint.title}: ${hint.fix}`).join("\n");
  const visibleWords = visibleMarkdown.split(/\s+/).filter(Boolean).length;
  const hidden = new Set(hiddenSections);
  const [minorVisible, setMinorVisible] = useState(true);
  const [contactLines, setContactLines] = useState("4");
  const [centerBlock, setCenterBlock] = useState("2");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("template");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [canvasZoom, setCanvasZoom] = useState<"fit" | "100">("fit");

  const marginLevel = margin === "narrow" ? "2" : margin === "wide" ? "6" : "4";
  const lineLevel = lineHeight === "tight" ? "2" : lineHeight === "relaxed" ? "6" : "4";
  const onePageWordTarget = density === "compact" ? 760 : density === "spacious" ? 560 : 660;
  const estimatedPages = Math.max(1, Math.ceil(visibleWords / onePageWordTarget));

  function toggleSection(section: string) {
    const next = hidden.has(section)
      ? hiddenSections.filter((item) => item !== section)
      : [...hiddenSections, section];
    onHiddenSectionsChange(next);
  }

  function addSection() {
    const next = `${markdown.trim()}\n\n## New Section\n- New bullet\n`;
    onChange(next);
    onRevisionNeeded();
  }

  function moveSection(section: string, direction: "up" | "down") {
    const result = moveMarkdownSection(markdown, section, direction);
    if (!result.changed) return;
    onChange(result.markdown);
    onRevisionNeeded();
  }

  function resetTemplateControls() {
    onApplyPreset(RESUME_TEMPLATES[0]);
  }

  function setMarginLevel(level: string) {
    onMarginChange(Number(level) <= 2 ? "narrow" : Number(level) >= 5 ? "wide" : "normal");
  }

  function setLineLevel(level: string) {
    onLineHeightChange(Number(level) <= 2 ? "tight" : Number(level) >= 5 ? "relaxed" : "normal");
  }

  function handleInspectorTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, tab: InspectorTab) {
    const current = inspectorTabs.indexOf(tab);
    const offset = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? inspectorTabs.length - 1
        : offset
          ? (current + offset + inspectorTabs.length) % inspectorTabs.length
          : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = inspectorTabs[nextIndex];
    setInspectorTab(nextTab);
    window.requestAnimationFrame(() => document.getElementById(`resume-inspector-tab-${nextTab}`)?.focus());
  }

  function toggleInspector() {
    const nextOpen = !inspectorOpen;
    setInspectorOpen(nextOpen);
    if (nextOpen) {
      window.requestAnimationFrame(() => document.getElementById(`resume-inspector-tab-${inspectorTab}`)?.focus());
    }
  }

  function closeInspector() {
    setInspectorOpen(false);
    window.requestAnimationFrame(() => document.getElementById("resume-inspector-toggle")?.focus());
  }

  return (
    <section
      id="resume-builder"
      className="resume-builder-container min-w-0 self-start scroll-mt-20 overflow-clip rounded-lg border border-white/10 bg-[#0d141d]/95 p-3"
      data-testid="resume-builder-workspace"
    >
      <div className="resume-builder-grid grid min-w-0 gap-3">
        <div className="resume-builder-canvas min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/15 px-3 py-2">
            <div className="flex items-center gap-2">
              <LayoutTemplate className="h-4 w-4 text-brand-light" />
              <div>
                <h3 className="text-sm font-semibold">Resume canvas</h3>
                <p className="text-[11px] text-foreground/40">Edit content and preview format changes live.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                id="resume-inspector-toggle"
                type="button"
                data-testid="resume-inspector-toggle"
                aria-expanded={inspectorOpen}
                aria-controls="resume-builder-inspector"
                onClick={toggleInspector}
                className="resume-builder-inspector-toggle inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-foreground/75 transition-colors hover:border-white/20 hover:bg-white/[0.07] hover:text-white"
              >
                <LayoutTemplate className="h-3.5 w-3.5" />
                Customize
              </button>
              <Segmented
                label="Zoom"
                value={canvasZoom}
                options={[
                  ["fit", "Fit width"],
                  ["100", "100%"],
                ]}
                onChange={(value) => setCanvasZoom(value as "fit" | "100")}
              />
            </div>
          </div>
          <DocumentEditor
            markdown={markdown}
            onChange={onChange}
            jdText={jdText}
            canAi
            onError={onError}
            revision={editorRevision}
            density={density}
            font={font}
            bulletStyle={bulletStyle}
            margin={margin}
            lineHeight={lineHeight}
            headingCase={headingCase}
            headingStyle={headingStyle}
            rulePosition={rulePosition}
            contactLines={contactLines}
            centerBlock={centerBlock}
            canvasZoom={canvasZoom}
          />
        </div>

        <aside
          id="resume-builder-inspector"
          data-testid="resume-builder-inspector"
          data-open={inspectorOpen}
          aria-label="Resume customization inspector"
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            closeInspector();
          }}
          className="resume-builder-inspector min-w-0 space-y-4 overflow-hidden rounded-lg border border-white/10 bg-[#101923] p-3"
        >
          <div className="flex items-start gap-2 border-b border-white/10">
            <div className="flex min-w-0 flex-1 text-sm" role="tablist" aria-label="Resume inspector">
            {inspectorTabs.map((tab) => (
              <button
                id={`resume-inspector-tab-${tab}`}
                key={tab}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab}
                aria-controls="resume-inspector-tabpanel"
                tabIndex={inspectorTab === tab ? 0 : -1}
                data-testid={`resume-inspector-${tab}`}
                onClick={() => setInspectorTab(tab)}
                onKeyDown={(event) => handleInspectorTabKeyDown(event, tab)}
                className={`min-h-9 border-b px-2.5 pb-2 capitalize outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/70 ${inspectorTab === tab ? "border-brand text-white" : "border-transparent text-foreground/55 hover:text-foreground/80"}`}
              >
                {tab}
              </button>
            ))}
            </div>
            <button
              type="button"
              aria-label="Close resume inspector"
              onClick={closeInspector}
              className="resume-builder-inspector-close inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground/50 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            key={inspectorTab}
            id="resume-inspector-tabpanel"
            role="tabpanel"
            aria-labelledby={`resume-inspector-tab-${inspectorTab}`}
            tabIndex={0}
            className="report-section-enter space-y-4 outline-none"
          >
          {inspectorTab === "template" && (
            <>
          <InspectorSection title="Template">
            <div className="grid grid-cols-2 gap-2">
              {RESUME_TEMPLATES.map((preset) => (
                <button
                  key={preset.templateId}
                  type="button"
                  data-testid={`resume-template-${preset.templateId}`}
                  aria-pressed={selectedPreset === preset.templateId}
                  onClick={() => onApplyPreset(preset)}
                  className={`group rounded-lg border p-2 text-left transition-colors ${
                    selectedPreset === preset.templateId
                      ? "border-brand bg-brand/10 shadow-[0_0_0_1px_rgba(61,129,227,0.18)]"
                      : "border-white/10 bg-white/[0.03] hover:border-white/20"
                  }`}
                >
                  <span className="block h-24 rounded-md border border-white/10 bg-white p-2 shadow-sm">
                    <span className="block h-2 w-14 rounded-full" style={{ backgroundColor: preset.accent }} />
                    <span className="mt-3 block h-px w-full bg-slate-300" />
                    <span className="mt-2 block h-1.5 w-full rounded-full bg-slate-300" />
                    <span className="mt-1.5 block h-1.5 w-4/5 rounded-full bg-slate-200" />
                    <span className="mt-3 block h-px w-full" style={{ backgroundColor: preset.accent }} />
                    <span className="mt-2 block h-1.5 w-3/4 rounded-full bg-slate-300" />
                    <span className="mt-1.5 block h-1.5 w-full rounded-full bg-slate-200" />
                  </span>
                  <span className="mt-2 block truncate text-xs font-semibold text-foreground/85">{preset.label}</span>
                </button>
              ))}
            </div>
          </InspectorSection>

          <InspectorSection title="Template settings">
            <CompactControlGroup
              label="Template mode"
              value={pdfTemplate}
              options={[
                ["classic", "ATS-safe"],
                ["modern", "Custom"],
              ]}
              onChange={(value) => onPdfTemplateChange(value as ResumePdfTemplate)}
            />
            <CompactControlGroup
              label="Minor"
              value={minorVisible ? "show" : "hide"}
              options={[
                ["show", "Show"],
                ["hide", "Hide"],
              ]}
              onChange={(value) => {
                setMinorVisible(value === "show");
                if (sections.includes("Minor")) {
                  const shouldHide = value === "hide";
                  const isHidden = hidden.has("Minor");
                  if (shouldHide !== isHidden) toggleSection("Minor");
                }
              }}
            />
            <NumberStrip label="Contact lines" value={contactLines} values={["3", "4", "5"]} onChange={setContactLines} />
            <NumberStrip label="Horizontal margin" value={marginLevel} values={["1", "2", "3", "4", "5", "6"]} onChange={setMarginLevel} />
            <NumberStrip label="Line spacing" value={lineLevel} values={["1", "2", "3", "4", "5", "6"]} onChange={setLineLevel} />
            <NumberStrip label="Center column no." value={centerBlock} values={["1", "2", "3", "4"]} onChange={setCenterBlock} />
          </InspectorSection>
            </>
          )}

          {inspectorTab === "design" && (
          <InspectorSection title="Design">
            <Segmented
              label="Density"
              value={density}
              options={[
                ["compact", "Compact"],
                ["comfortable", "Balanced"],
                ["spacious", "Spacious"],
              ]}
              onChange={(value) => onDensityChange(value as EditorDensity)}
            />
            <Segmented
              label="Font"
              value={font}
              options={[
                ["verdanaSans", "Sans"],
                ["verdanaSerif", "Serif"],
                ["roboto", "Roboto"],
                ["droid", "Classic"],
              ]}
              onChange={(value) => onFontChange(value as EditorFont)}
            />
            <Segmented
              label="Title"
              value={headingStyle}
              options={[
                ["ruled", "Ruled"],
                ["shaded", "Shaded"],
              ]}
              onChange={(value) => onHeadingStyleChange(value as EditorHeadingStyle)}
            />
            <Segmented
              label="Case"
              value={headingCase}
              options={[
                ["uppercase", "Upper"],
                ["normal", "Normal"],
              ]}
              onChange={(value) => onHeadingCaseChange(value as EditorHeadingCase)}
            />
            <Segmented
              label="Rule"
              value={rulePosition}
              options={[
                ["below", "Below"],
                ["above", "Above"],
              ]}
              onChange={(value) => onRulePositionChange(value as EditorRulePosition)}
            />
          </InspectorSection>
          )}

          {inspectorTab === "content" && (
            <>
          {sections.length > 0 && (
            <InspectorSection title="Sections">
              <div className="space-y-2">
                {sections.map((section, index) => (
                  <div key={section} className="flex items-center gap-1 rounded-lg border border-white/8 bg-white/[0.02] px-2 py-1.5 text-xs text-foreground/75">
                    <input
                      type="checkbox"
                      aria-label={`Show ${section}`}
                      checked={!hidden.has(section)}
                      onChange={() => toggleSection(section)}
                      className="h-4 w-4 shrink-0 accent-brand"
                    />
                    <span className="min-w-0 flex-1 truncate">{section}</span>
                    <button
                      type="button"
                      title={`Move ${section} up`}
                      aria-label={`Move ${section} up`}
                      disabled={index === 0}
                      onClick={() => moveSection(section, "up")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-foreground/45 hover:bg-white/5 hover:text-white disabled:opacity-20"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={`Move ${section} down`}
                      aria-label={`Move ${section} down`}
                      disabled={index === sections.length - 1}
                      onClick={() => moveSection(section, "down")}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-foreground/45 hover:bg-white/5 hover:text-white disabled:opacity-20"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </InspectorSection>
          )}

          <InspectorSection title="Lists and points">
            <div className="grid gap-2">
              <button
                type="button"
                onClick={addSection}
                className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-400/15"
              >
                + Insert section
              </button>
              <Segmented
                label="List style"
                value={bulletStyle}
                options={[
                  ["dot", "●"],
                  ["circle", "○"],
                  ["square", "■"],
                  ["dash", "-"],
                  ["decimal", "1."],
                ]}
                onChange={(value) => onBulletStyleChange(value as EditorBulletStyle)}
              />
            </div>
          </InspectorSection>

          <InspectorSection title="Stats">
            <div className="grid grid-cols-3 gap-2">
              <MiniStat label="Words" value={visibleWords.toString()} />
              <MiniStat label="Sections" value={sections.length.toString()} />
              <MiniStat label="Page fit" value={`${estimatedPages}p`} />
            </div>
          </InspectorSection>
            </>
          )}

          </div>

          <InspectorSection title="Export">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="checker-save-draft"
                onClick={onSave}
                disabled={saving || !reportId || !historyAvailable}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-3 py-2 text-xs font-medium text-white hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                data-testid="checker-download-resume"
                onClick={() => onDownloadResume("pdf")}
                disabled={resumeExporting}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-foreground/75 hover:bg-white/5 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {resumeExporting ? "..." : "PDF"}
              </button>
              <button
                type="button"
                data-testid="checker-download-docx"
                onClick={() => onDownloadResume("docx")}
                disabled={resumeExporting}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-foreground/75 hover:bg-white/5 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {resumeExporting ? "..." : "DOCX"}
              </button>
              <CopyButton value={fixText || "No editor fixes found."} />
              <button
                type="button"
                onClick={resetTemplateControls}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>
            </div>
          </InspectorSection>

          <InspectorSection title="History">
            {!historyAvailable && historyWarning ? (
              <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-100/75">
                {historyWarning}
              </p>
            ) : (
              <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-foreground/55">
                {reportId ? "Current version saved with this checker report." : "Session draft only until the checker saves a report."}
              </p>
            )}
          </InspectorSection>

          <InspectorSection title="Editor hints">
            <div className="space-y-2">
              {report.summary.editorHints.slice(0, 3).map((hint) => (
                <ActionRow key={hint.id} action={hint} />
              ))}
            </div>
          </InspectorSection>

          <button
            type="button"
            onClick={onRevisionNeeded}
            className="w-full rounded-lg border border-white/15 px-3 py-2 text-xs text-foreground/60 hover:bg-white/5"
          >
            Refresh editor
          </button>
        </aside>
      </div>
    </section>
  );
}

function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
      <div className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
      <span className="pl-2 text-[10px] uppercase tracking-wider text-foreground/35">{label}</span>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
            value === id ? "bg-brand/20 text-brand-light" : "text-foreground/50 hover:text-foreground/80"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-b border-white/10 pb-4 last:border-b-0 last:pb-0">
      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-foreground/45">{title}</h4>
      {children}
    </section>
  );
}

function CompactControlGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="text-foreground/55">{label}</span>
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-white/10 bg-black/15">
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`px-2 py-1.5 transition-colors ${
              value === id ? "bg-brand text-white" : "text-foreground/60 hover:bg-white/[0.05]"
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function NumberStrip({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: string;
  values: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="text-foreground/55">{label}</span>
      <div className="flex overflow-hidden rounded-lg border border-white/10 bg-black/15">
        {values.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={value === item}
            onClick={() => onChange(item)}
            className={`min-w-0 flex-1 px-2 py-1.5 tabular-nums transition-colors ${
              value === item ? "bg-brand text-white" : "text-foreground/60 hover:bg-white/[0.05]"
            }`}
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/15 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-foreground/35">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-white">{value}</p>
    </div>
  );
}

function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.015] p-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-foreground/35">FAQs</p>
      <div className="mt-1.5 space-y-1">
        {faqs.map((f, i) => (
          <div key={i}>
            <button
              onClick={() => setOpenIdx(openIdx === i ? null : i)}
              className="flex w-full items-center gap-2 py-1 text-left text-xs text-brand-light/90 hover:text-brand-light"
            >
              <span>{openIdx === i ? "−" : "+"}</span>
              {f.q}
            </button>
            {openIdx === i && <p className="pb-1.5 pl-5 text-xs leading-relaxed text-foreground/55">{f.a}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex-shrink-0 rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] text-foreground/60 hover:bg-white/5"
    >
      <span className="inline-flex items-center gap-1">
        <Copy className="h-3 w-3" />
        {copied ? "Copied!" : "Copy"}
      </span>
    </button>
  );
}
