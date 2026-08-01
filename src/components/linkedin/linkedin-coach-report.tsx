"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardCopy,
  FileEdit,
  ImageIcon,
  Info,
  Mail,
  Send,
  ShieldCheck,
  Target,
} from "lucide-react";
import type { LinkedInCoachStep, LinkedInImportSource } from "@/lib/linkedin-intelligence";
import type {
  LinkedInCoachStepDecision,
  LinkedInCoachStepProgress,
} from "@/lib/linkedin-coach-progress";
import {
  LinkedInCoachTurn,
  LinkedInMemberTurn,
} from "@/components/linkedin/linkedin-coach-conversation";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

type LinkedInCoachReportProps = {
  steps: LinkedInCoachStep[];
  source: LinkedInImportSource;
  stepProgress?: LinkedInCoachStepProgress;
  targetPosition?: string | null;
  competencies?: string[];
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  verifiedEmail?: string | null;
  resumeReviewHref?: string;
  emailDelivery?: {
    status: "processing" | "delivered" | "failed" | "skipped";
    attemptedAt: string;
    sentAt: string | null;
    recipient?: string | null;
    requiresReconciliation?: boolean;
    retryAvailableAt?: string | null;
  };
  onDecision?: (stepId: string, decision: LinkedInCoachStepDecision) => Promise<void>;
  onSendChecklistEmail?: () => Promise<{ email: string; sentAt: string | null; alreadySent: boolean }>;
};

const statusPresentation: Record<
  LinkedInCoachStep["status"],
  { label: string; icon: typeof CheckCircle2; className: string; iconClassName: string }
> = {
  pass: {
    label: "Looks strong",
    icon: CheckCircle2,
    className: "border-success/30 bg-success/8 text-success-light",
    iconClassName: "text-success-light",
  },
  warning: {
    label: "Needs attention",
    icon: AlertTriangle,
    className: "border-warning/30 bg-warning/8 text-warning-light",
    iconClassName: "text-warning-light",
  },
  info: {
    label: "Review",
    icon: Info,
    className: "border-info/30 bg-info/8 text-info-light",
    iconClassName: "text-info-light",
  },
  unknown: {
    label: "Not verified",
    icon: CircleHelp,
    className: "border-ui bg-surface-raised text-muted",
    iconClassName: "text-subtle",
  },
};

function stepAnchor(step: LinkedInCoachStep, index: number) {
  const slug = step.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return `linkedin-coach-${slug || "step"}-${index + 1}`;
}

export function LinkedInCoachReport({
  steps,
  source,
  stepProgress = {},
  targetPosition,
  competencies = [],
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  verifiedEmail,
  resumeReviewHref = "/dashboard/builder?panel=review&source=linkedin",
  emailDelivery,
  onDecision,
  onSendChecklistEmail,
}: LinkedInCoachReportProps) {
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [savingDecision, setSavingDecision] = useState<LinkedInCoachStepDecision | null>(null);
  const [decisionError, setDecisionError] = useState("");
  const [emailStatus, setEmailStatus] = useState<"idle" | "sending" | "sent" | "error" | "locked">(
    emailDelivery?.status === "delivered"
      ? "sent"
      : emailDelivery?.status === "processing"
        ? emailDelivery.requiresReconciliation ? "locked" : "sending"
        : "idle",
  );
  const [emailError, setEmailError] = useState("");
  const [emailSentAt, setEmailSentAt] = useState<string | null>(emailDelivery?.sentAt ?? null);
  const [emailRecipient, setEmailRecipient] = useState<string | null>(
    emailDelivery?.status === "delivered"
      ? emailDelivery.recipient ?? null
      : emailDelivery?.recipient ?? verifiedEmail ?? null,
  );
  const railButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const findingHeadingRef = useRef<HTMLHeadingElement>(null);
  const completionStatusRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<"completion" | "finding" | "rail" | null>(null);
  const isDraft = source === "base_resume_draft";
  const visibleCompetencies = competencies.filter(Boolean);
  const activeIndex = steps.length ? Math.min(activeStepIndex, steps.length - 1) : 0;
  const activeStep = steps[activeIndex] ?? null;
  const activeDecision = activeStep ? stepProgress[activeStep.id]?.decision ?? null : null;
  const decisionsLocked = emailDelivery?.status === "processing"
    || emailStatus === "sending"
    || emailStatus === "sent"
    || emailStatus === "locked";
  const reviewedCount = steps.filter((step) => Boolean(stepProgress[step.id])).length;
  const reviewComplete = steps.length > 0 && reviewedCount === steps.length;
  const statusCounts = steps.reduce(
    (counts, step) => {
      if (step.status === "pass") counts.strong += 1;
      else if (step.status === "warning") counts.attention += 1;
      else counts.review += 1;
      return counts;
    },
    { strong: 0, attention: 0, review: 0 },
  );
  const copiedStep = copiedStepId
    ? steps.find((step) => step.id === copiedStepId) ?? null
    : null;

  useEffect(() => {
    const focusTarget = pendingFocusRef.current;
    if (!focusTarget) return;
    pendingFocusRef.current = null;
    if (focusTarget === "completion") {
      completionStatusRef.current?.focus();
    } else if (focusTarget === "rail") {
      railButtonRefs.current[activeIndex]?.focus();
    } else {
      findingHeadingRef.current?.focus();
    }
  }, [activeIndex, reviewComplete, savingDecision, stepProgress]);

  useEffect(() => {
    if (
      emailDelivery?.status !== "processing"
      || emailDelivery.requiresReconciliation
      || !emailDelivery.retryAvailableAt
    ) return;
    const retryAt = Date.parse(emailDelivery.retryAvailableAt);
    if (!Number.isFinite(retryAt)) return;
    const timeout = window.setTimeout(() => {
      setEmailStatus((current) => current === "sending" ? "idle" : current);
    }, Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [emailDelivery]);

  function activateStep(nextIndex: number, focusTarget: "finding" | "rail") {
    if (!steps.length) return;
    const boundedIndex = Math.max(0, Math.min(nextIndex, steps.length - 1));
    if (boundedIndex === activeIndex) {
      if (focusTarget === "rail") railButtonRefs.current[activeIndex]?.focus();
      else findingHeadingRef.current?.focus();
      return;
    }
    setCopiedStepId(null);
    setDecisionError("");
    pendingFocusRef.current = focusTarget;
    setActiveStepIndex(boundedIndex);
  }

  async function saveDecision(decision: LinkedInCoachStepDecision) {
    if (!activeStep || !onDecision || savingDecision) return;
    setSavingDecision(decision);
    setDecisionError("");
    try {
      await onDecision(activeStep.id, decision);
      setCopiedStepId(null);
      const nextUnreviewedIndex = steps.findIndex(
        (step, index) => index > activeIndex && step.id !== activeStep.id && !stepProgress[step.id],
      );
      const fallbackUnreviewedIndex = steps.findIndex(
        (step) => step.id !== activeStep.id && !stepProgress[step.id],
      );
      const willComplete = steps.every(
        (step) => step.id === activeStep.id || Boolean(stepProgress[step.id]),
      );
      if (willComplete) {
        pendingFocusRef.current = "completion";
      } else {
        const nextIndex = nextUnreviewedIndex >= 0 ? nextUnreviewedIndex : fallbackUnreviewedIndex;
        if (nextIndex >= 0) {
          pendingFocusRef.current = "finding";
          setActiveStepIndex(nextIndex);
        }
      }
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : "Could not save this coach decision.");
    } finally {
      setSavingDecision(null);
    }
  }

  function handleRailKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = index + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = index - 1;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = steps.length - 1;
    if (nextIndex == null) return;
    event.preventDefault();
    activateStep(nextIndex, "rail");
  }

  async function copySuggestion(step: LinkedInCoachStep) {
    if (!step.suggestion) return;
    try {
      await navigator.clipboard.writeText(step.suggestion);
      setCopiedStepId(step.id);
      window.setTimeout(() => setCopiedStepId((current) => current === step.id ? null : current), 1800);
    } catch {
      setCopiedStepId(null);
    }
  }

  async function sendChecklistEmail() {
    if (
      !onSendChecklistEmail
      || emailStatus === "sending"
      || emailStatus === "sent"
      || emailStatus === "locked"
    ) return;
    setEmailStatus("sending");
    setEmailError("");
    try {
      const delivered = await onSendChecklistEmail();
      setEmailSentAt(delivered.sentAt);
      setEmailRecipient(delivered.email);
      setEmailStatus("sent");
    } catch (error) {
      setEmailError(error instanceof Error ? error.message : "Could not send your LinkedIn checklist.");
      setEmailStatus(
        error && typeof error === "object" && "deliveryLocked" in error && error.deliveryLocked
          ? "locked"
          : "error",
      );
    }
  }

  return (
    <section
      data-testid="linkedin-coach-report"
      aria-labelledby="linkedin-coach-heading"
      className="space-y-5"
    >
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {copiedStep ? `Suggestion copied for ${copiedStep.label}.` : ""}
      </p>
      <header className="border-y border-ui bg-surface py-5 sm:py-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand-light" aria-hidden="true">
            <Target className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-brand-light">
              {isDraft ? "LinkedIn planning coach" : "LinkedIn coach"}
            </p>
            <h2 id="linkedin-coach-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              {isDraft ? "Review your Resume-derived LinkedIn draft" : "Your evidence-led profile review"}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
              {isDraft
                ? "This is a planning proposal built from your Base Resume and connected evidence, not a scan of your current LinkedIn profile. Choose an explicit decision for every draft finding."
                : "Work through each finding in order. Every recommendation shows what was detected, why it matters, and the next change to review. Choose an explicit decision before a finding counts as reviewed."}
            </p>
          </div>
        </div>

        {steps.length > 0 && (
          <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-ui bg-ui" aria-label="Coach finding summary">
            <CoachSummaryMetric label="Strong signals" value={statusCounts.strong} tone="success" />
            <CoachSummaryMetric label="Needs attention" value={statusCounts.attention} tone="warning" />
            <CoachSummaryMetric label="Needs verification" value={statusCounts.review} tone="neutral" />
          </div>
        )}

        <div className="mt-5 grid gap-3 border-t border-ui pt-4 md:grid-cols-2">
          <ContextItem label="Target position" value={targetPosition?.trim() || "No target position supplied"} />
          <ContextItem
            label="Priority competencies"
            value={visibleCompetencies.length ? visibleCompetencies.join(", ") : "No competencies supplied"}
          />
        </div>
        <p className="mt-3 flex max-w-3xl items-start gap-2 text-xs leading-5 text-subtle">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />
          Target details are saved as context for AI-assisted rewrites when that service is available. Deterministic checks and scoring remain evidence-only, and target text is never treated as proof.
        </p>
      </header>

      {steps.length === 0 ? (
        <Card role="status" className="p-6 text-center">
          <CircleHelp className="mx-auto h-6 w-6 text-subtle" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-semibold text-foreground">No coach findings yet</h3>
          <p className="mt-1 text-sm leading-6 text-muted">Analyze member-provided profile evidence to build this guided report.</p>
        </Card>
      ) : (
        <>
          <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <CoachRail
              steps={steps}
              activeIndex={activeIndex}
              stepProgress={stepProgress}
              isDraft={isDraft}
              buttonRefs={railButtonRefs}
              onSelect={(index) => activateStep(index, "rail")}
              onKeyDown={handleRailKeyDown}
            />
            {activeStep && (
              <CoachFinding
                step={activeStep}
                index={activeIndex}
                total={steps.length}
                copied={copiedStepId === activeStep.id}
                reviewComplete={reviewComplete}
                decision={activeDecision}
                savingDecision={savingDecision}
                decisionError={decisionError}
                canSaveDecision={Boolean(onDecision) && !decisionsLocked}
                decisionsLocked={decisionsLocked}
                isDraft={isDraft}
                headingRef={findingHeadingRef}
                completionStatusRef={completionStatusRef}
                profilePhotoPreviewUrl={profilePhotoPreviewUrl}
                bannerPreviewUrl={bannerPreviewUrl}
                onCopy={copySuggestion}
                onDecision={saveDecision}
                onPrevious={() => activateStep(activeIndex - 1, "finding")}
                onNext={() => activateStep(activeIndex + 1, "finding")}
              />
            )}
          </div>
          {(reviewComplete || !onDecision) && (
            <CoachEmailAction
              email={emailRecipient}
              status={emailStatus}
              error={emailError}
              sentAt={emailSentAt}
              canSend={Boolean(onSendChecklistEmail)}
              isDraft={isDraft}
              resumeReviewHref={resumeReviewHref}
              onSend={sendChecklistEmail}
            />
          )}
        </>
      )}
    </section>
  );
}

function CoachSummaryMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "warning" | "neutral";
}) {
  return (
    <div className="min-w-0 bg-surface-raised px-2 py-3 text-center sm:px-4">
      <p
        className={cn(
          "text-lg font-semibold tabular-nums",
          tone === "success"
            ? "text-success-light"
            : tone === "warning"
              ? "text-warning-light"
              : "text-muted",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[11px] leading-4 text-subtle sm:text-xs">{label}</p>
    </div>
  );
}

function CoachEmailAction({
  email,
  status,
  error,
  sentAt,
  canSend,
  isDraft,
  resumeReviewHref,
  onSend,
}: {
  email?: string | null;
  status: "idle" | "sending" | "sent" | "error" | "locked";
  error: string;
  sentAt: string | null;
  canSend: boolean;
  isDraft: boolean;
  resumeReviewHref: string;
  onSend: () => Promise<void>;
}) {
  return (
    <Card
      as="section"
      data-testid="linkedin-coach-email"
      className="grid overflow-hidden border-brand/25 lg:grid-cols-[minmax(0,1fr)_18rem]"
      aria-labelledby="linkedin-coach-email-heading"
    >
      <div className="p-5 sm:p-6">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-brand/35 bg-brand/10 text-brand-light" aria-hidden="true">
          <Mail className="h-5 w-5" />
        </span>
        <p className="mt-4 text-xs font-medium uppercase tracking-wide text-brand-light">Your action plan</p>
        <h3 id="linkedin-coach-email-heading" className="mt-1 text-lg font-semibold text-foreground">
          {isDraft ? "Your LinkedIn planning checklist is ready" : "Your LinkedIn optimization checklist is ready"}
        </h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          {isDraft
            ? "The email keeps every selected action labeled as a Resume-derived proposal to verify against your live LinkedIn profile."
            : "The email includes the actions you explicitly added to your checklist, supported skill gaps, and review reminders from this evidence-led analysis."}
        </p>
        <p className="mt-3 text-xs leading-5 text-subtle">
          Sending is optional and uses only your verified TalentLaunch account email. TalentLaunch does not read an email address from the public LinkedIn URL.
        </p>
      </div>
      <div className="flex flex-col justify-center border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0">
        {status === "sent" ? (
          <div role="status" aria-live="polite" className="text-success-light">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold">Checklist sent</p>
            <p className="mt-1 break-all text-xs leading-5 text-muted">
              {email || "Original recipient unavailable"}
            </p>
            {sentAt && <p className="mt-1 text-xs text-subtle">{formatEmailDate(sentAt)}</p>}
          </div>
        ) : status === "locked" ? (
          <div role="alert" className="text-warning-light">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold">Delivery locked or in progress</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              {error || "This checklist delivery needs operator reconciliation before another send can be attempted."}
            </p>
          </div>
        ) : status === "sending" ? (
          <div role="status" aria-live="polite" className="text-brand-light">
            <Send className="h-5 w-5" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold">Checklist delivery in progress</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              Saved decisions remain locked while TalentLaunch confirms the delivery attempt.
            </p>
          </div>
        ) : email && canSend ? (
          <>
            <p className="text-xs font-medium text-subtle">Send to verified email</p>
            <p className="mt-1 break-all text-sm font-semibold text-foreground">{email}</p>
            <Button
              type="button"
              variant="primary"
              className="mt-4 w-full"
              onClick={onSend}
            >
              {isDraft ? "Email my planning checklist" : "Email my checklist"}
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <p className="mt-2 text-[11px] leading-4 text-subtle">Nothing is sent until you press this button.</p>
          </>
        ) : email ? (
          <>
            <p className="text-sm font-semibold text-foreground">Save this report to email its checklist</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              Re-analyze when report storage is available. Email delivery and saved decisions require a persisted analysis.
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-foreground">Verified email required</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              Verify your primary account email, then reopen this report to send the checklist.
            </p>
          </>
        )}
        {status === "error" && error && (
          <p role="alert" className="mt-3 text-xs leading-5 text-danger-light">{error}</p>
        )}
        <div className="mt-5 border-t border-ui pt-4">
          <p className="text-xs font-medium text-foreground">Resume evidence stays in Resume Builder</p>
          <p className="mt-1 text-[11px] leading-4 text-muted">Open the review queue to improve supporting Resume evidence. LinkedIn findings are never copied into your Resume automatically.</p>
          <Link href={resumeReviewHref} className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-3 w-full" })}>
            <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
            Review Resume evidence
          </Link>
        </div>
      </div>
    </Card>
  );
}

function formatEmailDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Delivery recorded"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
}

function CoachFinding({
  step,
  index,
  total,
  copied,
  reviewComplete,
  decision,
  savingDecision,
  decisionError,
  canSaveDecision,
  decisionsLocked,
  isDraft,
  headingRef,
  completionStatusRef,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  onCopy,
  onDecision,
  onPrevious,
  onNext,
}: {
  step: LinkedInCoachStep;
  index: number;
  total: number;
  copied: boolean;
  reviewComplete: boolean;
  decision: LinkedInCoachStepDecision | null;
  savingDecision: LinkedInCoachStepDecision | null;
  decisionError: string;
  canSaveDecision: boolean;
  decisionsLocked: boolean;
  isDraft: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  completionStatusRef: RefObject<HTMLDivElement | null>;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  onCopy: (step: LinkedInCoachStep) => Promise<void>;
  onDecision: (decision: LinkedInCoachStepDecision) => Promise<void>;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const status = statusPresentation[step.status];
  const StatusIcon = status.icon;
  const anchor = stepAnchor(step, index);
  const progress = (index + 1) / total;

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-3 border-y border-ui bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p
            data-testid="linkedin-coach-progress"
            className="text-sm font-semibold tabular-nums text-foreground"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            Finding {index + 1} of {total}
          </p>
          <p className="mt-0.5 text-xs text-muted">Review this finding, then continue when you are ready.</p>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised sm:w-44"
          role="progressbar"
          aria-label="LinkedIn coach review position"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}
          aria-valuetext={`Finding ${index + 1} of ${total}`}
        >
          <span
            className="block h-full w-full origin-left rounded-full bg-brand transition-transform duration-200 motion-reduce:transition-none"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>

      {reviewComplete && (
        <div
          ref={completionStatusRef}
          data-testid="linkedin-coach-completion"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={-1}
          className="flex items-start gap-3 border border-success/30 bg-success/8 p-4 text-success-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success/55"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">All {total} findings reviewed</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              {isDraft
                ? "Your draft decisions were saved. No live profile fields were fetched or changed; a connected photo may have received technical crop and quality checks."
                : "Your decisions were saved. No LinkedIn recommendation or profile change was applied."}
            </p>
          </div>
        </div>
      )}

      <Card
        as="article"
        id={anchor}
        data-testid="linkedin-coach-active-finding"
        className="scroll-mt-24 overflow-hidden break-words"
        aria-labelledby={`${anchor}-title`}
      >
        <div className="flex flex-col gap-3 border-b border-ui bg-surface-raised p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand/40 bg-brand/10 text-xs font-medium tabular-nums text-brand-light" aria-hidden="true">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-subtle">{step.label}</p>
              <h3
                ref={headingRef}
                id={`${anchor}-title`}
                tabIndex={-1}
                className="mt-1 rounded-sm text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                {step.title}
              </h3>
            </div>
          </div>
          <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", status.className)}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {status.label}
          </span>
        </div>

        <div className="space-y-5 p-4 sm:p-5">
          <LinkedInCoachTurn>
            <p
              data-testid="linkedin-coach-conversation-finding"
              className="text-sm font-semibold text-foreground"
            >
              Here&apos;s what I found about {step.label.toLowerCase()}.
            </p>
            <p className="mt-1 text-sm leading-6 text-muted">{step.summary}</p>
          </LinkedInCoachTurn>

          <MediaPreview
            stepId={step.id}
            profilePhotoPreviewUrl={profilePhotoPreviewUrl}
            bannerPreviewUrl={bannerPreviewUrl}
          />

          <ReportField label="Evidence">
            {step.evidence.length ? (
              <ul className="space-y-2" role="list">
                {step.evidence.map((item, evidenceIndex) => (
                  <li key={`${item}-${evidenceIndex}`} className="flex items-start gap-2 text-sm leading-6 text-muted">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                    <span className="min-w-0 break-words">{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm leading-6 text-muted">The supplied profile evidence could not verify this signal.</p>
            )}
          </ReportField>

          {step.findings && step.findings.length > 0 && (
            <CoachFindingBreakdown
              findings={step.findings}
              idPrefix={`${anchor}-finding`}
            />
          )}

          <ReportField label="Why it matters">
            <p className="text-sm leading-6 text-muted">{step.why}</p>
          </ReportField>

          <LinkedInCoachTurn>
            <p className="text-sm font-semibold text-foreground">My suggestion</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <ReportField label="Suggested change" emphasized>
                <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                  {step.suggestion ?? (step.status === "pass"
                    ? "No change is needed based on the current evidence."
                    : "No wording change is suggested until stronger evidence is available.")}
                </p>
                {step.suggestion && (
                  <Button variant="ghost" size="sm" className="mt-3" onClick={() => onCopy(step)}>
                    {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
                    {copied ? "Copied" : "Copy suggestion"}
                  </Button>
                )}
              </ReportField>
              <ReportField label="Next action" emphasized>
                <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                  {step.action ?? (step.status === "pass"
                    ? "No action is required for this check. Re-run it after a meaningful profile change."
                    : "Keep this item under review and verify it with updated member-provided evidence.")}
                </p>
              </ReportField>
            </div>
          </LinkedInCoachTurn>

          <section
            className="border-t border-ui pt-5"
            aria-labelledby={`${anchor}-decision-heading`}
          >
            <LinkedInCoachTurn>
              <p className="text-xs font-medium uppercase tracking-wide text-brand-light">Your decision</p>
              <h4
                id={`${anchor}-decision-heading`}
                data-testid="linkedin-coach-question"
                className="mt-1 text-sm font-semibold text-foreground"
              >
                {coachQuestion(step, isDraft)}
              </h4>
              <p className="mt-1 text-xs leading-5 text-muted">
                {isDraft
                  ? "Your answer records how you want to handle this proposal. It does not prove that the draft matches your live profile."
                  : "Your answer records the review choice only. It does not change LinkedIn or alter the evidence-based score."}
              </p>
            </LinkedInCoachTurn>
            <div className="mt-3 rounded-lg border border-ui bg-surface-raised p-3 sm:ml-11">
              <div
                className={cn("grid gap-2", step.status === "pass" ? "sm:grid-cols-3" : "sm:grid-cols-2")}
                role="group"
                aria-label={`Decision for ${step.label}`}
              >
                <Button
                  variant={decision === "add_to_checklist" ? "primary" : "secondary"}
                  className="w-full"
                  aria-pressed={decision === "add_to_checklist"}
                  pending={savingDecision === "add_to_checklist"}
                  pendingLabel="Saving"
                  disabled={!canSaveDecision || Boolean(savingDecision)}
                  onClick={() => onDecision("add_to_checklist")}
                >
                  Add to checklist
                </Button>
                <Button
                  variant={decision === "keep_current" ? "primary" : "secondary"}
                  className="w-full"
                  aria-pressed={decision === "keep_current"}
                  pending={savingDecision === "keep_current"}
                  pendingLabel="Saving"
                  disabled={!canSaveDecision || Boolean(savingDecision)}
                  onClick={() => onDecision("keep_current")}
                >
                  {isDraft ? "No draft change" : "Keep current"}
                </Button>
                {step.status === "pass" && (
                  <Button
                    variant={decision === "confirmed" ? "primary" : "secondary"}
                    className="w-full"
                    aria-pressed={decision === "confirmed"}
                    pending={savingDecision === "confirmed"}
                    pendingLabel="Saving"
                    disabled={!canSaveDecision || Boolean(savingDecision)}
                    onClick={() => onDecision("confirmed")}
                  >
                    {isDraft ? "Confirm as context" : "Confirm finding"}
                  </Button>
                )}
              </div>
            </div>
            {decision && !savingDecision && (
              <div role="status" aria-live="polite">
                <LinkedInMemberTurn label="Your decision" className="mt-3">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-light" aria-hidden="true" />
                    {decisionLabel(decision, isDraft)}
                  </span>
                  <span className="mt-1 block text-xs text-muted">
                    {decisionsLocked ? "Checklist delivery has locked this decision." : "You can change this answer before sending."}
                  </span>
                </LinkedInMemberTurn>
              </div>
            )}
            {!canSaveDecision && (
              <p className="mt-3 text-xs leading-5 text-warning-light">
                {decisionsLocked
                  ? "Checklist delivery has started, so saved decisions are locked."
                  : "Save this analysis before recording coach decisions."}
              </p>
            )}
            {decisionError && (
              <p role="alert" className="mt-3 text-xs leading-5 text-danger-light">{decisionError}</p>
            )}
          </section>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-ui bg-surface-raised p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-xs leading-5 text-subtle">
            {decision
              ? "This finding counts as reviewed because its decision was saved."
              : "Choose and save a decision before this finding counts as reviewed."}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
              disabled={index === 0}
              onClick={onPrevious}
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </Button>
            {index === total - 1 ? (
              <Button
                variant="primary"
                size="sm"
                className="w-full sm:w-auto"
                disabled
              >
                {reviewComplete && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                {reviewComplete ? "Review complete" : "Decision required"}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                className="w-full sm:w-auto"
                disabled={!decision}
                onClick={onNext}
              >
                Next finding
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

function CoachFindingBreakdown({
  findings,
  idPrefix,
}: {
  findings: NonNullable<LinkedInCoachStep["findings"]>;
  idPrefix: string;
}) {
  const headingId = `${idPrefix}-heading`;
  return (
    <section aria-labelledby={headingId} data-testid="linkedin-coach-finding-breakdown">
      <div className="border-b border-ui pb-3">
        <p className="text-xs font-medium uppercase tracking-wide text-brand-light">Experience detail</p>
        <h4 id={headingId} className="mt-1 text-sm font-semibold text-foreground">Role-by-role findings</h4>
        <p className="mt-1 text-xs leading-5 text-muted">
          Review each role independently so one strong entry does not hide a thin or inconsistent one.
        </p>
      </div>
      <ol className="mt-3 space-y-3">
        {findings.map((finding, index) => {
          const status = statusPresentation[finding.status];
          const StatusIcon = status.icon;
          const titleId = `${idPrefix}-${index + 1}-title`;
          return (
            <li key={`${finding.id}-${index}`} className="border border-ui bg-surface-raised p-4" aria-labelledby={titleId}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-ui bg-surface text-[11px] font-medium tabular-nums text-muted" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h5 id={titleId} className="min-w-0 break-words text-sm font-semibold text-foreground">
                    {finding.title}
                  </h5>
                </div>
                <span className={cn("inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", status.className)}>
                  <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {status.label}
                </span>
              </div>
              <dl className="mt-3 grid gap-3 border-t border-ui pt-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">Evidence</dt>
                  <dd className="mt-1 break-words text-sm leading-6 text-muted">{finding.evidence}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">Action</dt>
                  <dd className="mt-1 break-words text-sm leading-6 text-muted">
                    {finding.action ?? "No role-specific action is required for this finding."}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function CoachRail({
  steps,
  activeIndex,
  stepProgress,
  isDraft,
  buttonRefs,
  onSelect,
  onKeyDown,
}: {
  steps: LinkedInCoachStep[];
  activeIndex: number;
  stepProgress: LinkedInCoachStepProgress;
  isDraft: boolean;
  buttonRefs: MutableRefObject<Array<HTMLButtonElement | null>>;
  onSelect: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
}) {
  const reviewedCount = steps.filter((step) => Boolean(stepProgress[step.id])).length;
  return (
    <Card as="aside" className="overflow-hidden lg:sticky lg:top-24" aria-label="LinkedIn coach progress">
      <div className="border-b border-ui px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground">Review checklist</p>
        <p className="mt-1 text-xs text-muted">{reviewedCount} reviewed · {steps.length} total</p>
      </div>
      <nav className="overflow-x-auto overscroll-x-contain" aria-label="Choose a coach finding">
        <ol className="flex min-w-max lg:block lg:min-w-0">
          {steps.map((step, index) => {
            const status = statusPresentation[step.status];
            const StatusIcon = status.icon;
            const active = index === activeIndex;
            const decision = stepProgress[step.id]?.decision ?? null;
            const completed = Boolean(decision);
            const reviewState = active
              ? completed ? "Active and reviewed" : "Active finding"
              : completed ? "Reviewed" : "To review";
            return (
              <li key={`${step.id}-${index}`} className="w-56 flex-none border-r border-ui last:border-r-0 lg:w-auto lg:border-b lg:border-r-0 lg:last:border-b-0">
                <button
                  ref={(node) => {
                    buttonRefs.current[index] = node;
                  }}
                  type="button"
                  data-testid={`linkedin-coach-step-${index + 1}`}
                  tabIndex={active ? 0 : -1}
                  aria-current={active ? "step" : undefined}
                  aria-label={`${index + 1}. ${step.label}: ${reviewState}; ${status.label}`}
                  onClick={() => onSelect(index)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-2.5 px-3 py-2.5 text-left outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 motion-reduce:transition-none",
                    active ? "bg-brand/10 text-foreground" : "text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-medium tabular-nums",
                      active
                        ? "border-brand/55 bg-brand/12 text-brand-light"
                        : completed
                          ? "border-success/35 bg-success/8 text-success-light"
                          : "border-ui bg-surface text-subtle",
                    )}
                    aria-hidden="true"
                  >
                    {completed && !active ? <Check className="h-3.5 w-3.5" /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{step.label}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-subtle">
                      {decision ? decisionLabel(decision, isDraft) : reviewState} / {status.label}
                    </span>
                  </span>
                  <StatusIcon className={cn("h-3.5 w-3.5 shrink-0", status.iconClassName)} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </Card>
  );
}

function ContextItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-subtle">{label}</p>
      <p className="mt-1 break-words text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

function decisionLabel(decision: LinkedInCoachStepDecision, isDraft: boolean): string {
  if (decision === "add_to_checklist") return "Added to checklist";
  if (decision === "keep_current") return isDraft ? "No draft change" : "Keep current";
  return isDraft ? "Confirmed as context" : "Confirmed finding";
}

function coachQuestion(step: LinkedInCoachStep, isDraft: boolean): string {
  if (step.status === "pass") {
    return isDraft
      ? "Does this proposal match the professional story you want to verify?"
      : "Does this still match what is currently on your LinkedIn profile?";
  }
  if (step.status === "warning") {
    return "Would you like to add this improvement to your checklist or keep the profile as it is?";
  }
  return isDraft
    ? "Should this proposal stay as context, or do you want to review it later?"
    : "Should this finding stay on your review checklist or remain as currently recorded?";
}

function ReportField({ label, emphasized = false, children }: { label: string; emphasized?: boolean; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 break-words", emphasized && "border border-ui bg-surface-raised p-4")}>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-subtle">{label}</p>
      {children}
    </div>
  );
}

function MediaPreview({
  stepId,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
}: {
  stepId: string;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
}) {
  const isPhoto = stepId === "profile-photo";
  const previewUrl = isPhoto ? profilePhotoPreviewUrl : stepId === "banner" ? bannerPreviewUrl : null;
  if (!previewUrl) return null;

  return (
    <figure className="border border-ui bg-surface-raised p-3">
      <div className={cn("relative overflow-hidden border border-ui bg-background", isPhoto ? "h-36 w-36 rounded-full" : "aspect-[4/1] w-full rounded-md")}>
        <Image
          src={previewUrl}
          alt={isPhoto ? "Locally selected LinkedIn profile photo preview" : "Locally selected LinkedIn banner preview"}
          fill
          sizes={isPhoto ? "144px" : "(max-width: 1024px) 100vw, 720px"}
          className="object-cover"
          unoptimized
        />
      </div>
      <figcaption className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted">
        <ImageIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />
        Local preview only. Visual review checks file presence, dimensions, aspect ratio, and upload compatibility—not identity, age, attractiveness, personality, emotion, or any protected trait.
      </figcaption>
    </figure>
  );
}
