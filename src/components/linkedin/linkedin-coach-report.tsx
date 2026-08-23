"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useEffect,
  useMemo,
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
import type {
  LinkedInCoachExperienceEntry,
  LinkedInCoachPresentation,
  LinkedInCoachReasoning,
  LinkedInCoachSkillEvidenceItem,
  LinkedInCoachStep,
  LinkedInImportSource,
} from "@/lib/linkedin-intelligence";
import {
  initialLinkedInCoachStepIndex,
  type LinkedInCoachStepDecision,
  type LinkedInCoachStepProgress,
  type LinkedInCoachStepSelection,
} from "@/lib/linkedin-coach-progress";
import {
  LinkedInCoachTurn,
  LinkedInMemberTurn,
} from "@/components/linkedin/linkedin-coach-conversation";
import { LinkedInCoachActionPlan } from "@/components/linkedin/linkedin-coach-action-plan";
import { useLinkedInCoachScrollSpy } from "@/components/linkedin/use-linkedin-coach-scroll-spy";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { canAddLinkedInCoachStepToChecklist } from "@/lib/linkedin-coach-action-plan";
import { textHasSkill } from "@/lib/skill-match";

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
  readOnlyReason?: string | null;
  emailDelivery?: {
    status: "processing" | "delivered" | "failed" | "skipped";
    attemptedAt: string;
    sentAt: string | null;
    recipient?: string | null;
    requiresReconciliation?: boolean;
    retryAvailableAt?: string | null;
  };
  onDecision?: (
    stepId: string,
    decision: LinkedInCoachStepDecision,
    selection?: LinkedInCoachStepSelection,
  ) => Promise<void>;
  onSendChecklistEmail?: () => Promise<{ email: string; sentAt: string | null; alreadySent: boolean }>;
  onReanalyze?: () => void;
};

type LinkedInCoachProgressItem = NonNullable<LinkedInCoachStepProgress[string]>;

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
  readOnlyReason = null,
  emailDelivery,
  onDecision,
  onSendChecklistEmail,
  onReanalyze,
}: LinkedInCoachReportProps) {
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const [activeStepIndex, setActiveStepIndex] = useState(() =>
    initialLinkedInCoachStepIndex(steps.map((step) => step.id), stepProgress));
  const [savingDecision, setSavingDecision] = useState<LinkedInCoachStepDecision | null>(null);
  const [decisionError, setDecisionError] = useState("");
  const [draftSelections, setDraftSelections] = useState<Record<string, LinkedInCoachStepSelection>>({});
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
  const pendingScrollIndexRef = useRef<number | null>(null);
  const isDraft = source === "base_resume_draft";
  const visibleCompetencies = competencies.filter(Boolean);
  const activeIndex = steps.length ? Math.min(activeStepIndex, steps.length - 1) : 0;
  const activeStep = steps[activeIndex] ?? null;
  const activeProgress = activeStep ? stepProgress[activeStep.id] : undefined;
  const activeSelection = activeStep
    ? draftSelections[activeStep.id]
      ?? (activeProgress ? activeProgress.selection ?? {} : defaultCoachStepSelection(activeStep))
    : {};
  const decisionsLocked = Boolean(readOnlyReason)
    || emailDelivery?.status === "processing"
    || emailStatus === "sending"
    || emailStatus === "sent"
    || emailStatus === "locked";
  const reviewedCount = steps.filter((step) => Boolean(stepProgress[step.id])).length;
  const reviewComplete = steps.length > 0 && reviewedCount === steps.length;
  const stepAnchors = useMemo(() => steps.map(stepAnchor), [steps]);
  const { visibleIndex, setVisibleIndex } = useLinkedInCoachScrollSpy(
    stepAnchors,
    activeIndex,
    `${reviewedCount}:${activeIndex}`,
  );
  const copiedStep = copiedStepId
    ? steps.find((step) => step.id === copiedStepId) ?? null
    : null;

  useEffect(() => {
    const focusTarget = pendingFocusRef.current;
    if (!focusTarget) return;
    pendingFocusRef.current = null;
    if (focusTarget === "completion") {
      completionStatusRef.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      completionStatusRef.current?.focus();
    } else {
      const scrollIndex = pendingScrollIndexRef.current ?? activeIndex;
      pendingScrollIndexRef.current = null;
      document.getElementById(stepAnchors[scrollIndex])?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      if (focusTarget === "rail") railButtonRefs.current[activeIndex]?.focus({ preventScroll: true });
      else findingHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [activeIndex, reviewComplete, savingDecision, stepAnchors, stepProgress]);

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

  useEffect(() => {
    const button = railButtonRefs.current[visibleIndex];
    const navigation = button?.closest("nav");
    if (!button || !navigation) return;
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      button.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "nearest",
        inline: "center",
      });
      return;
    }
    const buttonBounds = button.getBoundingClientRect();
    const navigationBounds = navigation.getBoundingClientRect();
    if (buttonBounds.top < navigationBounds.top) {
      navigation.scrollTop -= navigationBounds.top - buttonBounds.top;
    } else if (buttonBounds.bottom > navigationBounds.bottom) {
      navigation.scrollTop += buttonBounds.bottom - navigationBounds.bottom;
    }
  }, [visibleIndex]);

  function activateStep(nextIndex: number, focusTarget: "finding" | "rail") {
    if (!steps.length) return;
    const boundedIndex = Math.max(0, Math.min(nextIndex, steps.length - 1));
    setVisibleIndex(boundedIndex);
    const target = document.getElementById(stepAnchors[boundedIndex]);
    if (boundedIndex === activeIndex) {
      target?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      if (focusTarget === "rail") railButtonRefs.current[activeIndex]?.focus({ preventScroll: true });
      else findingHeadingRef.current?.focus({ preventScroll: true });
      return;
    }
    setCopiedStepId(null);
    setDecisionError("");
    pendingFocusRef.current = focusTarget;
    pendingScrollIndexRef.current = boundedIndex;
    setActiveStepIndex(boundedIndex);
  }

  async function saveDecision(decision: LinkedInCoachStepDecision) {
    if (!activeStep || !onDecision || savingDecision) return;
    setSavingDecision(decision);
    setDecisionError("");
    try {
      await onDecision(
        activeStep.id,
        decision,
        decision === "add_to_checklist" ? activeSelection : undefined,
      );
      if (decision !== "add_to_checklist") {
        setDraftSelections((current) => {
          const next = { ...current };
          delete next[activeStep.id];
          return next;
        });
      }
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
          pendingScrollIndexRef.current = nextIndex;
          setVisibleIndex(nextIndex);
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

  async function copySuggestion(step: LinkedInCoachStep, value = step.suggestion) {
    if (!value || readOnlyReason) return;
    try {
      await navigator.clipboard.writeText(value);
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
            <p className="text-xs font-medium text-brand-light">
              {isDraft ? "Starter suggestions" : "Your profile review"}
            </p>
            <h2 id="linkedin-coach-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">
              {isDraft ? "Review ideas from your saved Resume" : "Improve your profile one step at a time"}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
              {isDraft
                ? "These ideas may help you build your profile, but they have not been compared with what is currently on LinkedIn."
                : "Review each suggestion, see what it is based on, and save only the actions you want to take."}
            </p>
          </div>
        </div>

        {steps.length > 0 && (
          <div className="mt-5 border-y border-ui py-4" aria-label="Coach review progress">
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-semibold text-foreground">{reviewedCount} of {steps.length} suggestions reviewed</p>
              <p className="text-xs text-subtle">{reviewComplete ? "Review complete" : "Your choices save as you go"}</p>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-raised" role="progressbar" aria-label="LinkedIn coach completion" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={reviewedCount}>
              <span
                className="block h-full w-full origin-left rounded-full bg-brand transition-transform duration-200 motion-reduce:transition-none"
                style={{ transform: `scaleX(${steps.length ? reviewedCount / steps.length : 0})` }}
              />
            </div>
          </div>
        )}

      </header>

      {steps.length === 0 ? (
        <Card role="status" className="p-6 text-center">
          <CircleHelp className="mx-auto h-6 w-6 text-subtle" aria-hidden="true" />
          <h3 className="mt-3 text-sm font-semibold text-foreground">No suggestions yet</h3>
          <p className="mt-1 text-sm leading-6 text-muted">Share your current profile text to receive a guided review.</p>
        </Card>
      ) : (
        <>
          <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <CoachRail
              steps={steps}
              activeIndex={activeIndex}
              visibleIndex={visibleIndex}
              stepProgress={stepProgress}
              isDraft={isDraft}
              buttonRefs={railButtonRefs}
              onSelect={(index) => activateStep(index, "rail")}
              onKeyDown={handleRailKeyDown}
            />
            <div
              data-testid="linkedin-coach-conversation-timeline"
              className="min-w-0 space-y-6"
              aria-label="LinkedIn coach conversation"
            >
              <CoachIntroduction
                isDraft={isDraft}
                targetPosition={targetPosition}
                competencies={visibleCompetencies}
              />
              {steps.map((step, index) => {
                const progressItem = stepProgress[step.id];
                if (index === activeIndex) {
                  return (
                    <CoachFinding
                      key={`${step.id}-${index}`}
                      step={step}
                      index={index}
                      total={steps.length}
                      copied={copiedStepId === step.id}
                      reviewComplete={reviewComplete}
                      decision={stepProgress[step.id]?.decision ?? null}
                      selection={draftSelections[step.id]
                        ?? (progressItem ? progressItem.selection ?? {} : defaultCoachStepSelection(step))}
                      savingDecision={savingDecision}
                      decisionError={decisionError}
                      canSaveDecision={Boolean(onDecision) && !decisionsLocked}
                      decisionsLocked={decisionsLocked}
                      readOnlyReason={readOnlyReason}
                      isDraft={isDraft}
                      headingRef={findingHeadingRef}
                      profilePhotoPreviewUrl={profilePhotoPreviewUrl}
                      bannerPreviewUrl={bannerPreviewUrl}
                      onCopy={copySuggestion}
                      onSelectionChange={(selection) => {
                        setDraftSelections((current) => ({ ...current, [step.id]: selection }));
                      }}
                      onDecision={saveDecision}
                      onPrevious={() => activateStep(activeIndex - 1, "finding")}
                      onNext={() => activateStep(activeIndex + 1, "finding")}
                    />
                  );
                }
                return progressItem ? (
                  <ReviewedCoachExchange
                    key={`${step.id}-${index}`}
                    step={step}
                    index={index}
                    progress={progressItem}
                    isDraft={isDraft}
                    profilePhotoPreviewUrl={profilePhotoPreviewUrl}
                    bannerPreviewUrl={bannerPreviewUrl}
                    onOpen={() => activateStep(index, "finding")}
                  />
                ) : null;
              })}
              {reviewComplete && (
                <CoachCompletionConversation
                  completionStatusRef={completionStatusRef}
                  total={steps.length}
                  isDraft={isDraft}
                />
              )}
              {(reviewComplete || !onDecision) && (
                <div className="space-y-5">
                  <LinkedInCoachActionPlan
                    steps={steps}
                    stepProgress={stepProgress}
                    isDraft={isDraft}
                    readOnly={Boolean(readOnlyReason)}
                  />
                  <CoachEmailAction
                    email={emailRecipient}
                    status={emailStatus}
                    error={emailError}
                    sentAt={emailSentAt}
                    canSend={Boolean(onSendChecklistEmail)}
                    isDraft={isDraft}
                    resumeReviewHref={resumeReviewHref}
                    blockedReason={readOnlyReason}
                    onReanalyze={onReanalyze}
                    onSend={sendChecklistEmail}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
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
  blockedReason,
  onReanalyze,
  onSend,
}: {
  email?: string | null;
  status: "idle" | "sending" | "sent" | "error" | "locked";
  error: string;
  sentAt: string | null;
  canSend: boolean;
  isDraft: boolean;
  resumeReviewHref: string;
  blockedReason?: string | null;
  onReanalyze?: () => void;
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
        <p className="mt-4 text-xs font-medium text-brand-light">Optional delivery</p>
        <h3 id="linkedin-coach-email-heading" className="mt-1 text-lg font-semibold text-foreground">
          {isDraft ? "Email your LinkedIn planning checklist" : "Email your LinkedIn optimization checklist"}
        </h3>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          {isDraft
            ? "The email keeps every selected action labeled as a Resume-derived proposal to verify against your live LinkedIn profile."
            : "The email includes the actions you explicitly added, the skill actions you selected with their evidence labels, and review reminders from this analysis."}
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
        ) : blockedReason ? (
          <div role="status" className="text-warning-light">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold">Fresh analysis required</p>
            <p className="mt-1 text-xs leading-5 text-muted">{blockedReason}</p>
            {onReanalyze && (
              <Button type="button" variant="primary" size="sm" className="mt-4 w-full" onClick={onReanalyze}>
                Re-analyze profile
              </Button>
            )}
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
        {!blockedReason && <div className="mt-5 border-t border-ui pt-4">
          <p className="text-xs font-medium text-foreground">Resume evidence stays in Resume Builder</p>
          <p className="mt-1 text-[11px] leading-4 text-muted">Open the review queue to improve supporting Resume evidence. LinkedIn suggestions are never copied into your Resume automatically.</p>
          <Link href={resumeReviewHref} className={buttonStyles({ variant: "secondary", size: "sm", className: "mt-3 w-full" })}>
            <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
            Review Resume evidence
          </Link>
        </div>}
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
  selection,
  savingDecision,
  decisionError,
  canSaveDecision,
  decisionsLocked,
  readOnlyReason,
  isDraft,
  headingRef,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  onCopy,
  onSelectionChange,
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
  selection: LinkedInCoachStepSelection;
  savingDecision: LinkedInCoachStepDecision | null;
  decisionError: string;
  canSaveDecision: boolean;
  decisionsLocked: boolean;
  readOnlyReason?: string | null;
  isDraft: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  onCopy: (step: LinkedInCoachStep, value?: string | null) => Promise<void>;
  onSelectionChange: (selection: LinkedInCoachStepSelection) => void;
  onDecision: (decision: LinkedInCoachStepDecision) => Promise<void>;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const status = statusPresentation[step.status];
  const StatusIcon = status.icon;
  const anchor = stepAnchor(step, index);
  const progress = (index + 1) / total;
  const experiencePresentation = step.presentation?.kind === "experience-entries"
    && step.presentation.decisionMode === "role-reminders"
    ? step.presentation
    : null;
  const roleReminderMode = Boolean(experiencePresentation);
  const canAddToChecklist = canAddLinkedInCoachStepToChecklist(step, selection);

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
            Suggestion {index + 1} of {total}
          </p>
          <p className="mt-0.5 text-xs text-muted">Review this suggestion, save your choice, and continue.</p>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised sm:w-44"
          role="progressbar"
          aria-label="LinkedIn suggestion review position"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={index + 1}
          aria-valuetext={`Suggestion ${index + 1} of ${total}`}
        >
          <span
            className="block h-full w-full origin-left rounded-full bg-brand transition-transform duration-200 motion-reduce:transition-none"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      </div>

      <article
        id={anchor}
        data-testid="linkedin-coach-active-finding"
        data-linkedin-coach-transcript-index={index}
        className="scroll-mt-24 overflow-hidden break-words border-y border-ui bg-surface"
        aria-labelledby={`${anchor}-title`}
      >
        <div className="flex flex-col gap-3 border-b border-ui bg-surface-raised p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand/40 bg-brand/10 text-xs font-medium tabular-nums text-brand-light" aria-hidden="true">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-subtle">{step.label}</p>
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
              Here&apos;s what we found for {step.label.toLowerCase()}.
            </p>
            <p className="mt-1 text-sm leading-6 text-muted">{step.summary}</p>
          </LinkedInCoachTurn>

          <CoachReasoningSummary
            reasoning={step.reasoning}
            idPrefix={`${anchor}-reasoning`}
          />

          <CoachStepPresentation
            step={step}
            idPrefix={`${anchor}-detail`}
            selection={selection}
            profilePhotoPreviewUrl={profilePhotoPreviewUrl}
            bannerPreviewUrl={bannerPreviewUrl}
            onSelectionChange={onSelectionChange}
            readOnly={Boolean(readOnlyReason)}
          />

          {!roleReminderMode && (
            <ReportField label="What we checked">
              <EvidenceList evidence={step.evidence} />
            </ReportField>
          )}

          {!step.presentation && step.findings && step.findings.length > 0 && (
            <CoachFindingBreakdown findings={step.findings} idPrefix={`${anchor}-finding`} />
          )}

          <ReportField label="Why this helps">
            <p className="text-sm leading-6 text-muted">{step.why}</p>
          </ReportField>

          {!roleReminderMode && (
            <LinkedInCoachTurn>
              <p className="text-sm font-semibold text-foreground">Recommended next step</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <ReportField label="Recommended change" emphasized>
                  <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                    {selectedCoachCopy(step, selection) ?? (step.status === "pass"
                      ? "No change is needed based on the current evidence."
                      : "No wording change is suggested until stronger evidence is available.")}
                  </p>
                  {step.suggestion && step.presentation?.kind !== "rewrite-pairs" && !readOnlyReason && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-3"
                      onClick={() => onCopy(step, selectedCoachCopy(step, selection))}
                    >
                      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
                      {copied ? "Copied" : "Copy suggestion"}
                    </Button>
                  )}
                </ReportField>
                <ReportField label="What to do" emphasized>
                  <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                    {step.action ?? (step.status === "pass"
                      ? "No action is required for this check. Re-run it after a meaningful profile change."
                      : "Keep this item under review and verify it with updated member-provided evidence.")}
                  </p>
                </ReportField>
              </div>
            </LinkedInCoachTurn>
          )}

          <section
            className="border-t border-ui pt-5"
            aria-labelledby={`${anchor}-decision-heading`}
          >
            <LinkedInCoachTurn>
              <p className="text-xs font-medium text-brand-light">Your choice</p>
              <h4
                id={`${anchor}-decision-heading`}
                data-testid="linkedin-coach-question"
                className="mt-1 text-sm font-semibold text-foreground"
              >
                {coachQuestion(step, isDraft)}
              </h4>
              <p className="mt-1 text-xs leading-5 text-muted">
                {isDraft
                  ? "Save how you want to handle this idea. This still does not confirm what is currently on LinkedIn."
                  : "Saving a choice does not change LinkedIn. It only builds your personal action list."}
              </p>
            </LinkedInCoachTurn>
            {readOnlyReason ? (
              <div className="mt-3 border-y border-warning/30 bg-warning/8 px-4 py-3 text-xs leading-5 text-muted sm:ml-11">
                <p className="font-semibold text-warning-light">Saved decisions are read-only</p>
                <p className="mt-1">{readOnlyReason}</p>
              </div>
            ) : <div className="mt-3 rounded-lg border border-ui bg-surface-raised p-3 sm:ml-11">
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
                  disabled={!canSaveDecision || !canAddToChecklist || Boolean(savingDecision)}
                  onClick={() => onDecision("add_to_checklist")}
                >
                  {addDecisionLabel(step)}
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
                  {keepDecisionLabel(step, isDraft)}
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
                    {isDraft ? "This looks right" : "This is correct"}
                  </Button>
                )}
              </div>
              {!canAddToChecklist && (
                <p className="mt-2 text-xs leading-5 text-warning-light">
                  {roleReminderMode
                    ? "Select at least one role reminder or clarification before adding this section."
                    : step.presentation?.kind === "copy-comparison" && step.presentation.options.length
                      ? "Choose the exact wording you want before adding this suggestion."
                      : step.presentation?.kind === "skills-evidence" && step.presentation.suggested.length
                        ? "Select at least one skill before adding this suggestion."
                        : step.presentation?.kind === "rewrite-pairs" && step.presentation.items.length
                          ? "Select at least one rewrite or clarification before adding this suggestion."
                          : "This suggestion has no profile change to add. Confirm it or keep the current profile instead."}
                </p>
              )}
            </div>}
            {decision && !savingDecision && (
              <div role="status" aria-live="polite">
                <LinkedInMemberTurn label="Your decision" className="mt-3">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-light" aria-hidden="true" />
                    {decisionLabel(decision, isDraft)}
                  </span>
                  <span className="mt-1 block text-xs text-muted">
                    {readOnlyReason
                      ? "This saved decision belongs to a read-only report."
                      : decisionsLocked ? "Checklist delivery has locked this decision." : "You can change this answer before sending."}
                  </span>
                </LinkedInMemberTurn>
              </div>
            )}
            {!canSaveDecision && !readOnlyReason && (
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
              ? "Your choice is saved. You can change it before finishing the review."
              : "Choose an option before moving to the next suggestion."}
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
                Next suggestion
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </article>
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
        <h4 id={headingId} className="mt-1 text-sm font-semibold text-foreground">Role-by-role checks</h4>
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
                    {finding.action ?? "No action is required for this role."}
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
  visibleIndex,
  stepProgress,
  isDraft,
  buttonRefs,
  onSelect,
  onKeyDown,
}: {
  steps: LinkedInCoachStep[];
  activeIndex: number;
  visibleIndex: number;
  stepProgress: LinkedInCoachStepProgress;
  isDraft: boolean;
  buttonRefs: MutableRefObject<Array<HTMLButtonElement | null>>;
  onSelect: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
}) {
  const reviewedCount = steps.filter((step) => Boolean(stepProgress[step.id])).length;
  return (
    <Card
      as="aside"
      className="overflow-hidden lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100dvh-7rem)] lg:flex-col"
      aria-label="LinkedIn coach progress"
    >
      <div className="border-b border-ui px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground">Review checklist</p>
        <p className="mt-1 text-xs text-muted">{reviewedCount} reviewed · {steps.length} total</p>
      </div>
      <nav className="overflow-x-auto overscroll-contain lg:min-h-0 lg:overflow-x-hidden lg:overflow-y-auto" aria-label="Choose a profile suggestion">
        <ol className="flex min-w-max lg:block lg:min-w-0">
          {steps.map((step, index) => {
            const status = statusPresentation[step.status];
            const StatusIcon = status.icon;
            const active = index === activeIndex;
            const visible = index === visibleIndex;
            const decision = stepProgress[step.id]?.decision ?? null;
            const completed = Boolean(decision);
            const reviewState = active
              ? completed ? "Open and reviewed" : "Open suggestion"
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
                  aria-current={visible ? "step" : undefined}
                  aria-label={`${index + 1}. ${step.label}: ${reviewState}; ${status.label}`}
                  onClick={() => onSelect(index)}
                  onKeyDown={(event) => onKeyDown(event, index)}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-2.5 px-3 py-2.5 text-left outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 motion-reduce:transition-none",
                    visible ? "bg-brand/10 text-foreground" : "text-muted",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-medium tabular-nums",
                      visible
                        ? "border-brand/55 bg-brand/12 text-brand-light"
                        : completed
                          ? "border-success/35 bg-success/8 text-success-light"
                          : "border-ui bg-surface text-subtle",
                    )}
                    aria-hidden="true"
                  >
                    {completed && !visible ? <Check className="h-3.5 w-3.5" /> : index + 1}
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

function CoachIntroduction({
  isDraft,
  targetPosition,
  competencies,
}: {
  isDraft: boolean;
  targetPosition?: string | null;
  competencies: string[];
}) {
  return (
    <section data-testid="linkedin-coach-introduction" className="space-y-3" aria-label="Coach introduction">
      <LinkedInCoachTurn>
        <h3 className="text-base font-semibold text-foreground">Hi, let&apos;s optimize your LinkedIn profile.</h3>
        <p className="mt-1 text-sm leading-6 text-muted">
          {isDraft
            ? "I built this planning conversation from your approved Base Resume. I will separate proposals from facts that were actually imported from LinkedIn."
            : "I reviewed the profile evidence you supplied and organized the results into one decision at a time."}
        </p>
      </LinkedInCoachTurn>
      <LinkedInMemberTurn label="Target position">
        {targetPosition?.trim() || "No target position supplied"}
      </LinkedInMemberTurn>
      <LinkedInMemberTurn label="Priority competencies">
        {competencies.length ? competencies.join(", ") : "No priority competencies supplied"}
      </LinkedInMemberTurn>
      <details className="border-y border-ui py-3 sm:ml-11">
        <summary className="cursor-pointer text-xs font-medium text-muted">How this analysis uses your evidence</summary>
        <p className="mt-2 flex max-w-3xl items-start gap-2 text-xs leading-5 text-subtle">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />
          Target details guide relevance but never count as proof. Profile structure and wording come from the LinkedIn evidence you supplied; supported-skill checks can also use separately connected, inspectable GitHub, Project Library, or analyzed portfolio artifacts.
        </p>
      </details>
    </section>
  );
}

function ReviewedCoachExchange({
  step,
  index,
  progress,
  isDraft,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  onOpen,
}: {
  step: LinkedInCoachStep;
  index: number;
  progress: LinkedInCoachProgressItem;
  isDraft: boolean;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  onOpen: () => void;
}) {
  const status = statusPresentation[step.status];
  const StatusIcon = status.icon;
  const roleReminderMode = step.presentation?.kind === "experience-entries"
    && step.presentation.decisionMode === "role-reminders";
  return (
    <section
      id={stepAnchor(step, index)}
      data-testid={`linkedin-coach-reviewed-turn-${index + 1}`}
      data-linkedin-coach-transcript-index={index}
      className="scroll-mt-24 space-y-3"
      aria-label={`${step.label} reviewed conversation`}
    >
      <LinkedInCoachTurn>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-subtle">{step.label}</p>
            <h3 className="mt-1 text-sm font-semibold text-foreground">{step.title}</h3>
          </div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", status.className)}>
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {status.label}
          </span>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">{step.summary}</p>
        <div className="mt-4 space-y-4 border-t border-ui pt-4">
          <CoachReasoningSummary
            reasoning={step.reasoning}
            idPrefix={`linkedin-coach-reviewed-${index + 1}-reasoning`}
          />
          <CoachStepPresentation
            step={step}
            idPrefix={`linkedin-coach-reviewed-${index + 1}`}
            selection={progress.selection ?? {}}
            profilePhotoPreviewUrl={profilePhotoPreviewUrl}
            bannerPreviewUrl={bannerPreviewUrl}
            readOnly
            onSelectionChange={() => undefined}
          />
          {!roleReminderMode && (
            <ReportField label="What we checked">
              <EvidenceList evidence={step.evidence} />
            </ReportField>
          )}
          {!step.presentation && step.findings && step.findings.length > 0 && (
            <CoachFindingBreakdown findings={step.findings} idPrefix={`linkedin-coach-reviewed-${index + 1}-finding`} />
          )}
          <ReportField label="Why this helps">
            <p className="text-sm leading-6 text-muted">{step.why}</p>
          </ReportField>
          {!roleReminderMode && (
            <div className="grid gap-3 md:grid-cols-2">
              <ReportField label="Recommended change" emphasized>
                <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                  {selectedCoachCopy(step, progress.selection ?? {})
                    ?? (step.status === "pass"
                      ? "No change is needed based on the current evidence."
                      : "No wording change is suggested until stronger evidence is available.")}
                </p>
              </ReportField>
              <ReportField label="Recommended next step" emphasized>
                <p className="whitespace-pre-line text-sm leading-6 text-foreground">
                  {step.action ?? (step.status === "pass"
                    ? "No action is required for this check. Re-run it after a meaningful profile change."
                    : "Keep this item under review and verify it with updated member-provided evidence.")}
                </p>
              </ReportField>
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={onOpen}>
            Change this answer
          </Button>
        </div>
      </LinkedInCoachTurn>
      <LinkedInMemberTurn label="Your saved answer">
        {savedDecisionReply(step, progress, isDraft)}
      </LinkedInMemberTurn>
    </section>
  );
}

function CoachCompletionConversation({
  completionStatusRef,
  total,
  isDraft,
}: {
  completionStatusRef: RefObject<HTMLDivElement | null>;
  total: number;
  isDraft: boolean;
}) {
  return (
    <section className="scroll-mt-24 space-y-3" aria-label="Coach review complete">
      <div
        ref={completionStatusRef}
        data-testid="linkedin-coach-completion"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        tabIndex={-1}
        className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-success/55"
      >
        <LinkedInCoachTurn>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">All {total} suggestions reviewed</h3>
              <p className="mt-1 text-sm leading-6 text-muted">
                I saved your answers and prepared the exact actions you selected below.
              </p>
              <p className="mt-2 text-xs leading-5 text-subtle">
                {isDraft
                  ? "No live profile fields were fetched or changed; a connected photo may have received technical crop and quality checks."
                  : "No LinkedIn recommendation or profile change was applied."}
              </p>
            </div>
          </div>
        </LinkedInCoachTurn>
      </div>
    </section>
  );
}

function savedDecisionReply(
  step: LinkedInCoachStep,
  progress: LinkedInCoachProgressItem,
  isDraft: boolean,
): string {
  if (progress.decision === "confirmed") {
    return isDraft
      ? "Use this as planning context."
      : "This suggestion matches the information I provided.";
  }
  if (progress.decision === "keep_current") {
    return isDraft
      ? "Keep this part of the draft unchanged."
      : `I will keep my current ${step.label.toLowerCase()}.`;
  }
  if (step.presentation?.kind === "copy-comparison") {
    const selected = selectedCoachCopy(step, progress.selection ?? {});
    if (selected) return selected;
  }
  if (step.presentation?.kind === "skills-evidence") {
    const skills = progress.selection?.skillIds ?? [];
    if (skills.length) return `Add these skills: ${skills.join(", ")}.`;
  }
  if (step.presentation?.kind === "rewrite-pairs") {
    const rewriteCount = progress.selection?.rewriteIds?.length ?? 0;
    const clarificationCount = progress.selection?.clarificationIds?.length ?? 0;
    if (rewriteCount && clarificationCount) {
      return `Use ${rewriteCount} grounded rewrite${rewriteCount === 1 ? "" : "s"}; verify evidence for ${clarificationCount} more.`;
    }
    if (rewriteCount) return `Use ${rewriteCount} grounded rewrite${rewriteCount === 1 ? "" : "s"}.`;
    if (clarificationCount) return `Keep ${clarificationCount} rewrite${clarificationCount === 1 ? "" : "s"} on the checklist until the missing evidence is verified.`;
  }
  if (
    step.presentation?.kind === "experience-entries"
    && step.presentation.decisionMode === "role-reminders"
  ) {
    const actionCount = progress.selection?.experienceActionIds?.length ?? 0;
    const clarificationCount = progress.selection?.experienceClarificationIds?.length ?? 0;
    if (actionCount && clarificationCount) {
      return `Add ${actionCount} role reminder${actionCount === 1 ? "" : "s"}; verify ${clarificationCount} role${clarificationCount === 1 ? "" : "s"} before editing.`;
    }
    if (actionCount) return `Add ${actionCount} experience reminder${actionCount === 1 ? "" : "s"} to my checklist.`;
    if (clarificationCount) return `Verify ${clarificationCount} experience entr${clarificationCount === 1 ? "y" : "ies"} before editing.`;
  }
  return "Add this improvement to my final LinkedIn checklist.";
}

function defaultCoachStepSelection(step: LinkedInCoachStep): LinkedInCoachStepSelection {
  const presentation = step.presentation;
  if (presentation?.kind === "copy-comparison") {
    const option = presentation.options?.find((item) => item.recommended)
      ?? presentation.options?.[0];
    return option ? { optionId: option.id } : {};
  }
  if (presentation?.kind === "skills-evidence" && presentation.suggested.length) {
    return { skillIds: [] };
  }
  if (presentation?.kind === "rewrite-pairs" && presentation.items.length) {
    return {
      rewriteIds: presentation.items
        .filter((item) => !item.requiresClarification)
        .map((item) => item.id)
        .slice(0, 3),
      clarificationIds: presentation.items
        .filter((item) => item.requiresClarification)
        .map((item) => item.id)
        .slice(0, 3),
    };
  }
  if (
    presentation?.kind === "experience-entries"
    && presentation.decisionMode === "role-reminders"
    && presentation.entries.length
  ) {
    const reminderEntries = presentation.entries
      .filter((entry) => entry.status === "warning")
      .slice(0, 12);
    return {
      experienceActionIds: reminderEntries
        .filter((entry) => !entry.requiresClarification)
        .map((entry) => entry.id)
        .slice(0, 12),
      experienceClarificationIds: reminderEntries
        .filter((entry) => entry.requiresClarification)
        .map((entry) => entry.id)
        .slice(0, 12),
    };
  }
  return {};
}

function selectedCoachCopy(
  step: LinkedInCoachStep,
  selection: LinkedInCoachStepSelection,
): string | null {
  const presentation = step.presentation;
  if (presentation?.kind === "rewrite-pairs") {
    const selected = presentation.items.filter((item) => selection.rewriteIds?.includes(item.id));
    const clarificationCount = presentation.items.filter((item) => selection.clarificationIds?.includes(item.id)).length;
    if (!selected.length && !clarificationCount) return "Choose which role-scoped rewrites belong in your final checklist.";
    return [
      ...selected.map((item) => item.after),
      ...(clarificationCount ? [`${clarificationCount} rewrite${clarificationCount === 1 ? "" : "s"} still need verified evidence.`] : []),
    ].join("\n");
  }
  if (presentation?.kind === "experience-entries" && presentation.decisionMode === "role-reminders") {
    const actionCount = presentation.entries.filter((entry) => selection.experienceActionIds?.includes(entry.id)).length;
    const clarificationCount = presentation.entries.filter((entry) => selection.experienceClarificationIds?.includes(entry.id)).length;
    if (!actionCount && !clarificationCount) return "Choose which role reminders belong in your final checklist.";
    return [
      ...(actionCount ? [`${actionCount} role reminder${actionCount === 1 ? "" : "s"} selected.`] : []),
      ...(clarificationCount ? [`${clarificationCount} role${clarificationCount === 1 ? " needs" : "s need"} fact verification.`] : []),
    ].join("\n");
  }
  if (presentation?.kind !== "copy-comparison") return step.suggestion;
  return presentation.options?.find((option) => option.id === selection.optionId)?.text
    ?? presentation.suggested
    ?? step.suggestion;
}

function decisionLabel(decision: LinkedInCoachStepDecision, isDraft: boolean): string {
  if (decision === "add_to_checklist") return "Added to checklist";
  if (decision === "keep_current") return isDraft ? "Kept as is" : "Kept current";
  return isDraft ? "Confirmed as a useful idea" : "Confirmed as correct";
}

function addDecisionLabel(step: LinkedInCoachStep): string {
  if (step.presentation?.kind === "experience-entries" && step.presentation.decisionMode === "role-reminders") {
    return "Add selected reminders";
  }
  if (step.presentation?.kind === "skills-evidence" && step.presentation.suggested.length) return "Add selected skill actions";
  return "Add to checklist";
}

function keepDecisionLabel(step: LinkedInCoachStep, isDraft: boolean): string {
  if (isDraft) return "Keep this as is";
  if (step.presentation?.kind === "experience-entries" && step.presentation.decisionMode === "role-reminders") {
    return "Keep experience as is";
  }
  return "Keep current";
}

function coachQuestion(step: LinkedInCoachStep, isDraft: boolean): string {
  if (step.presentation?.kind === "experience-entries" && step.presentation.decisionMode === "role-reminders") {
    return step.status === "pass"
      ? "Do these experience entries still match your current profile?"
      : "Which experience reminders should be included in your final checklist?";
  }
  if (step.presentation?.kind === "skills-evidence" && step.presentation.suggested.length) {
    return "Which supported skills or claims to verify should be included in your final checklist?";
  }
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
    : "Should this suggestion stay on your review checklist or remain as currently recorded?";
}

function EvidenceList({ evidence }: { evidence: string[] }) {
  if (!evidence.length) {
    return <p className="text-sm leading-6 text-muted">The supplied profile evidence could not verify this signal.</p>;
  }
  return (
    <ul className="space-y-2" role="list">
      {evidence.map((item, index) => (
        <li key={`${item}-${index}`} className="flex items-start gap-2 text-sm leading-6 text-muted">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
          <span className="min-w-0 break-words">{item}</span>
        </li>
      ))}
    </ul>
  );
}

const reasoningRoleLabels: Record<LinkedInCoachReasoning["sources"][number]["role"], string> = {
  profile_observation: "Profile observation — authored, not proof",
  authored_context: "Authored comparison — not proof",
  inspectable_support: "Inspectable support",
  relevance_context: "Relevance only — not proof",
  technical_evidence: "Technical metadata only",
};

const reasoningStatusLabels: Record<LinkedInCoachReasoning["sources"][number]["status"], string> = {
  found: "Used",
  not_found: "No match",
  not_connected: "Not connected",
  unavailable: "Unavailable",
};

function CoachReasoningSummary({
  reasoning,
  idPrefix,
}: {
  reasoning?: LinkedInCoachReasoning;
  idPrefix: string;
}) {
  return (
    <section
      data-testid="linkedin-coach-source-reasoning"
      className="border-y border-ui py-4"
      aria-labelledby={`${idPrefix}-title`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
        <div className="min-w-0">
          <h4 id={`${idPrefix}-title`} className="text-sm font-semibold text-foreground">Why this result</h4>
          <p className="mt-1 text-sm leading-6 text-muted">
            {reasoning?.conclusion
              ?? "This saved analysis predates source labels. Re-analyze the profile to see which evidence produced each recommendation."}
          </p>
        </div>
      </div>

      {reasoning?.sources.length ? (
        <div className="mt-4 sm:pl-6">
          <p className="text-xs font-medium uppercase tracking-wide text-subtle">Sources used</p>
          <ul className="mt-2 divide-y divide-ui border-y border-ui" role="list">
            {reasoning.sources.map((source) => (
              <li
                key={`${source.source}-${source.role}`}
                className="grid min-w-0 gap-1.5 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{source.label}</span>
                    <span className="rounded-full border border-ui bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-muted">
                      {reasoningStatusLabels[source.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-subtle">{reasoningRoleLabels[source.role]}</p>
                </div>
                <p className="min-w-0 break-words text-xs leading-5 text-muted">{source.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

type PresentationRendererProps = {
  presentation: LinkedInCoachPresentation;
  idPrefix: string;
  selection: LinkedInCoachStepSelection;
  readOnly?: boolean;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  onSelectionChange: (selection: LinkedInCoachStepSelection) => void;
};

type PresentationKind = LinkedInCoachPresentation["kind"];

const coachPresentationRenderers: Record<
  PresentationKind,
  (props: PresentationRendererProps) => ReactNode
> = {
  "profile-value": ProfileValuePresentation,
  "context-tags": ContextTagsPresentation,
  "copy-comparison": CopyComparisonPresentation,
  "media-diagnostic": MediaDiagnosticPresentation,
  "rewrite-pairs": RewritePairsPresentation,
  "writing-issues": WritingIssuesPresentation,
  "resume-comparison": ResumeComparisonPresentation,
  "experience-entries": ExperienceEntriesPresentation,
  "skills-evidence": SkillsEvidencePresentation,
  "recommendation-templates": RecommendationTemplatesPresentation,
  "age-proxy-checks": AgeProxyChecksPresentation,
};

function CoachStepPresentation({
  step,
  idPrefix,
  selection,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  readOnly = false,
  onSelectionChange,
}: {
  step: LinkedInCoachStep;
  idPrefix: string;
  selection: LinkedInCoachStepSelection;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  readOnly?: boolean;
  onSelectionChange: (selection: LinkedInCoachStepSelection) => void;
}) {
  if (!step.presentation) return null;
  const Renderer = coachPresentationRenderers[step.presentation.kind];
  return (
    <section aria-label={`${step.label} analysis`} data-testid={`linkedin-coach-presentation-${step.presentation.kind}`}>
      <Renderer
        presentation={step.presentation}
        idPrefix={idPrefix}
        selection={selection}
        readOnly={readOnly}
        profilePhotoPreviewUrl={profilePhotoPreviewUrl}
        bannerPreviewUrl={bannerPreviewUrl}
        onSelectionChange={onSelectionChange}
      />
    </section>
  );
}

function ProfileValuePresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "profile-value") return null;
  return (
    <div className="border border-ui bg-surface-raised p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">{presentation.label}</p>
      <p className="mt-2 break-all text-sm font-medium text-foreground">
        {presentation.value ?? "Not available in the supplied evidence"}
      </p>
    </div>
  );
}

function ContextTagsPresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "context-tags") return null;
  return (
    <div className="border border-ui bg-surface-raised p-4">
      {presentation.values.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Saved review context">
          {presentation.values.map((value) => (
            <li key={value} className="rounded-md border border-brand/30 bg-brand/8 px-3 py-1.5 text-xs font-medium text-brand-light">
              {value}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{presentation.emptyLabel}</p>
      )}
    </div>
  );
}

function CopyComparisonPresentation({
  presentation,
  selection,
  readOnly,
  onSelectionChange,
}: PresentationRendererProps) {
  if (presentation.kind !== "copy-comparison") return null;
  const options = presentation.options?.length
    ? presentation.options
    : presentation.suggested
      ? [{
          id: "legacy-recommended",
          label: presentation.suggestedLabel,
          text: presentation.suggested,
          recommended: true,
        }]
      : [];
  const selectedOptionId = selection.optionId
    ?? options.find((option) => option.recommended)?.id
    ?? options[0]?.id;
  return (
    <div className="grid border border-ui md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <ComparisonCopy label={presentation.currentLabel} value={presentation.current} />
      <div className="border-t border-ui bg-surface p-4 md:border-l md:border-t-0">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-light">
            {readOnly ? "Saved suggested wording" : "Choose suggested wording"}
          </p>
          <span className="text-[11px] text-subtle">
            {readOnly ? "Read-only review" : "Saved with your checklist decision"}
          </span>
        </div>
        {options.length ? (
          <div className="mt-3 space-y-2" role="group" aria-label={`Options for ${presentation.suggestedLabel}`}>
            {options.map((option) => {
              const selected = option.id === selectedOptionId;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={readOnly}
                  onClick={() => onSelectionChange({ ...selection, optionId: option.id })}
                  className={cn(
                    "w-full border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55 disabled:cursor-default motion-reduce:transition-none",
                    selected
                      ? "border-brand/55 bg-brand/10"
                      : "border-ui bg-surface-raised hover:bg-surface-hover",
                  )}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-foreground">{option.label}</span>
                    <span className={cn("text-[11px] font-medium", selected ? "text-brand-light" : "text-subtle")}>
                      {selected ? "Selected" : option.recommended ? "Recommended" : "Choose"}
                    </span>
                  </span>
                  <span className="mt-2 block whitespace-pre-line text-sm leading-6 text-foreground">{option.text}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted">No grounded wording alternative is available for this evidence yet.</p>
        )}
      </div>
    </div>
  );
}

function ComparisonCopy({
  label,
  value,
  recommended = false,
}: {
  label: string;
  value: string | null;
  recommended?: boolean;
}) {
  return (
    <div className={cn("min-w-0 p-4", recommended ? "bg-brand/7" : "bg-surface-raised")}>
      <p className={cn("text-xs font-semibold uppercase tracking-wide", recommended ? "text-brand-light" : "text-subtle")}>{label}</p>
      <p className="mt-3 whitespace-pre-line break-words text-sm leading-6 text-foreground">
        {value ?? "No text was available in the supplied evidence."}
      </p>
    </div>
  );
}

function MediaDiagnosticPresentation({
  presentation,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
}: PresentationRendererProps) {
  if (presentation.kind !== "media-diagnostic") return null;
  const stepId = presentation.media === "profile_photo" ? "profile-photo" : "banner";
  return (
    <div className="space-y-3">
      <MediaPreview
        stepId={stepId}
        profilePhotoPreviewUrl={profilePhotoPreviewUrl}
        bannerPreviewUrl={bannerPreviewUrl}
      />
      <div className="border border-ui bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Technical inspection</p>
          <span className="text-xs text-muted">
            {presentation.source === "official_api"
              ? "Member-authorized LinkedIn rendition"
              : presentation.source === "user_upload"
                ? "User-provided file"
                : `Image ${presentation.importedSignal === "present" ? "reported, not inspectable" : "not available"}`}
          </span>
        </div>
        {presentation.findings.length ? (
          <ul className="mt-3 divide-y divide-ui">
            {presentation.findings.map((finding) => (
              <li key={finding.id} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
                <div>
                  <p className="text-sm font-medium text-foreground">{finding.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{finding.evidence}</p>
                </div>
                <span className={cn("text-xs font-medium", finding.status === "pass" ? "text-success-light" : "text-warning-light")}>
                  {finding.status === "pass" ? "Passed" : "Review"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm leading-6 text-muted">No image file was available, so TalentLaunch did not guess what the photo or banner contains.</p>
        )}
      </div>
    </div>
  );
}

function RewritePairsPresentation({
  presentation,
  selection,
  readOnly,
  onSelectionChange,
}: PresentationRendererProps) {
  if (presentation.kind !== "rewrite-pairs") return null;
  if (!presentation.items.length) {
    return <PresentationEmptyState message="No exact profile line was safe to rewrite automatically. Add or import the current wording to receive a grounded before-and-after suggestion." />;
  }

  const selectionRecorded = selection.rewriteIds != null || selection.clarificationIds != null;
  const selectedRewriteIds = selectionRecorded
    ? selection.rewriteIds ?? []
    : presentation.items.filter((item) => !item.requiresClarification).map((item) => item.id);
  const selectedClarificationIds = selectionRecorded
    ? selection.clarificationIds ?? []
    : presentation.items.filter((item) => item.requiresClarification).map((item) => item.id);
  const setItemDecision = (itemId: string, decision: "rewrite" | "keep" | "clarify") => {
    const rewriteIds = selectedRewriteIds.filter((id) => id !== itemId);
    const clarificationIds = selectedClarificationIds.filter((id) => id !== itemId);
    if (decision === "rewrite") rewriteIds.push(itemId);
    if (decision === "clarify") clarificationIds.push(itemId);
    onSelectionChange({
      ...selection,
      rewriteIds: rewriteIds.slice(0, 3),
      clarificationIds: clarificationIds.slice(0, 3),
    });
  };

  return (
    <ol className="space-y-4" aria-label="Role-scoped achievement rewrites">
      {presentation.items.map((item, index) => (
        <li
          key={item.id}
          data-testid={`linkedin-coach-rewrite-${item.id}`}
          className="overflow-hidden border border-ui bg-surface-raised"
        >
          <div className="flex flex-col gap-2 border-b border-ui px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Rewrite {index + 1}</p>
              <p className="mt-1 text-sm font-semibold text-foreground">
                {item.roleLabel ?? "Role scope needs confirmation"}
              </p>
              {item.dateRange && <p className="mt-0.5 text-xs text-muted">{item.dateRange}</p>}
            </div>
            <span className={cn(
              "inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
              item.requiresClarification
                ? "border-warning/30 bg-warning/8 text-warning-light"
                : "border-success/30 bg-success/8 text-success-light",
            )}>
              {item.requiresClarification
                ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                : <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              {item.requiresClarification ? "Evidence needed" : "Grounded to this role"}
            </span>
          </div>
          <div className="grid md:grid-cols-2">
            <ComparisonCopy label="Current wording" value={item.before} />
            <div className="border-t border-ui md:border-l md:border-t-0">
              <ComparisonCopy label="Suggested wording" value={item.after} recommended />
            </div>
          </div>
          <p className="border-t border-ui px-4 py-3 text-xs leading-5 text-muted"><span className="font-semibold text-foreground">Why:</span> {item.reason}</p>
          {item.clarification && (
            <div className="flex items-start gap-2 border-t border-warning/25 bg-warning/8 px-4 py-3 text-xs leading-5 text-warning-light">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <p><span className="font-semibold">Verify before pasting:</span> {item.clarification}</p>
            </div>
          )}
          <fieldset className="border-t border-ui px-4 py-3" disabled={readOnly}>
            <legend className="sr-only">Decision for rewrite {index + 1}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              <Button
                type="button"
                variant={selectedRewriteIds.includes(item.id) ? "primary" : "secondary"}
                size="sm"
                className="w-full"
                aria-pressed={selectedRewriteIds.includes(item.id)}
                disabled={readOnly || item.requiresClarification}
                onClick={() => setItemDecision(item.id, "rewrite")}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Use this rewrite
              </Button>
              <Button
                type="button"
                variant={!selectedRewriteIds.includes(item.id) && !selectedClarificationIds.includes(item.id) ? "primary" : "secondary"}
                size="sm"
                className="w-full"
                aria-pressed={!selectedRewriteIds.includes(item.id) && !selectedClarificationIds.includes(item.id)}
                disabled={readOnly}
                onClick={() => setItemDecision(item.id, "keep")}
              >
                Keep current
              </Button>
              <Button
                type="button"
                variant={selectedClarificationIds.includes(item.id) ? "primary" : "secondary"}
                size="sm"
                className="w-full"
                aria-pressed={selectedClarificationIds.includes(item.id)}
                disabled={readOnly}
                onClick={() => setItemDecision(item.id, "clarify")}
              >
                <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
                Needs evidence
              </Button>
            </div>
          </fieldset>
        </li>
      ))}
    </ol>
  );
}

function WritingIssuesPresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "writing-issues") return null;
  if (!presentation.items.length) {
    return <PresentationEmptyState positive message="No repeated words, common typos, spacing, or punctuation patterns were detected by the deterministic scan." />;
  }
  return (
    <ol className="divide-y divide-ui border border-ui bg-surface-raised">
      {presentation.items.map((item, index) => (
        <li key={item.id} className="grid gap-3 p-4 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)]">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-warning/30 bg-warning/8 text-xs font-semibold text-warning-light" aria-hidden="true">{index + 1}</span>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-subtle">Detected</p><p className="mt-1 text-sm leading-6 text-foreground">{item.evidence}</p></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-brand-light">Correction</p><p className="mt-1 text-sm leading-6 text-foreground">{item.suggestion}</p></div>
        </li>
      ))}
    </ol>
  );
}

function ResumeComparisonPresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "resume-comparison") return null;
  if (!presentation.comparisonAvailable) {
    return <PresentationEmptyState message="Connect or create a Base Resume to compare exact roles, organizations, dates, projects, credentials, skills, and profile links." />;
  }
  if (!presentation.items.length) {
    return <PresentationEmptyState positive message="No deterministic difference was found between the supplied LinkedIn evidence and your Base Resume." />;
  }
  return (
    <ol className="space-y-3">
      {presentation.items.map((item, index) => (
        <li key={`${item.id}-${index}`} className="border border-ui bg-surface-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold capitalize text-foreground">{item.kind.replaceAll("_", " ")}</p>
            <span className={cn("text-xs font-semibold uppercase tracking-wide", item.severity === "high" ? "text-danger-light" : item.severity === "medium" ? "text-warning-light" : "text-muted")}>{item.severity}</span>
          </div>
          <dl className="mt-3 grid gap-3 border-y border-ui py-3 sm:grid-cols-2">
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-subtle">Base Resume</dt><dd className="mt-1 text-sm leading-6 text-foreground">{item.resumeValue}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-subtle">LinkedIn evidence</dt><dd className="mt-1 text-sm leading-6 text-foreground">{item.linkedinValue ?? "Not detected"}</dd></div>
          </dl>
          <p className="mt-3 text-xs leading-5 text-muted">{item.explanation}</p>
        </li>
      ))}
    </ol>
  );
}

function ExperienceEntriesPresentation({
  presentation,
  idPrefix,
  selection,
  readOnly,
  onSelectionChange,
}: PresentationRendererProps) {
  if (presentation.kind !== "experience-entries") return null;
  if (!presentation.entries.length) {
    return <PresentationEmptyState message="No dated role entry could be separated from the supplied profile evidence." />;
  }
  if (presentation.decisionMode !== "role-reminders") {
    return <CoachFindingBreakdown findings={presentation.entries} idPrefix={`${idPrefix}-experience`} />;
  }

  const actionIds = selection.experienceActionIds ?? [];
  const clarificationIds = selection.experienceClarificationIds ?? [];
  const warningEntryCount = presentation.entries.filter((entry) => entry.status === "warning").length;
  const selectedEntryCount = actionIds.length + clarificationIds.length;
  const selectionCapReached = selectedEntryCount >= 12;
  const setEntryDecision = (entryId: string, decision: "action" | "clarification" | "keep") => {
    const nextActionIds = actionIds.filter((id) => id !== entryId);
    const nextClarificationIds = clarificationIds.filter((id) => id !== entryId);
    if (decision !== "keep" && nextActionIds.length + nextClarificationIds.length >= 12) return;
    if (decision === "action") nextActionIds.push(entryId);
    if (decision === "clarification") nextClarificationIds.push(entryId);
    onSelectionChange({
      ...selection,
      experienceActionIds: nextActionIds.slice(0, 12),
      experienceClarificationIds: nextClarificationIds.slice(0, 12),
    });
  };

  return (
    <section aria-label="Experience role review" className="space-y-4">
      <div className="flex flex-col gap-2 border-y border-ui bg-surface-raised px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-semibold text-foreground">
          {presentation.entries.length} role{presentation.entries.length === 1 ? "" : "s"} reviewed
        </p>
        <p className="text-xs text-muted" role="status" aria-live="polite">
          {actionIds.length} reminder{actionIds.length === 1 ? "" : "s"} selected
          {clarificationIds.length ? ` · ${clarificationIds.length} need${clarificationIds.length === 1 ? "s" : ""} clarification` : ""}
        </p>
      </div>
      {warningEntryCount > 12 && (
        <p className="border border-warning/30 bg-warning/8 px-4 py-3 text-xs leading-5 text-warning-light" role="note">
          The final checklist supports up to 12 experience items.
          {selectionCapReached && !readOnly
            ? " The limit is reached; choose Keep this role on a selected item before adding another."
            : ` ${selectedEntryCount} of 12 are currently selected.`}
        </p>
      )}
      <ol className="space-y-3">
        {presentation.entries.map((entry, index) => {
          const status = statusPresentation[entry.status];
          const StatusIcon = status.icon;
          const roleLabel = experienceRoleLabel(entry);
          const dateRange = entry.dateRange?.trim() || experienceDateFromLegacyTitle(entry.title);
          const selectedAction = actionIds.includes(entry.id);
          const selectedClarification = clarificationIds.includes(entry.id);
          const selectionLimitReached = selectionCapReached
            && !selectedAction
            && !selectedClarification;
          const issues = entry.issueCodes ?? [];
          const entryHeadingId = `${idPrefix}-experience-${index + 1}`;

          return (
            <li
              key={entry.id}
              data-testid={`linkedin-coach-experience-${entry.id}`}
              className={cn(
                "overflow-hidden border bg-surface-raised",
                entry.status === "warning"
                  ? "border-warning/35"
                  : entry.status === "pass"
                    ? "border-success/25"
                    : "border-ui",
              )}
            >
              <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-subtle">Role {index + 1}</p>
                  <h5 id={entryHeadingId} className="mt-1 text-sm font-semibold text-foreground">{roleLabel}</h5>
                  <p className="mt-1 text-xs text-muted">{dateRange || "Dates not resolved"}</p>
                </div>
                <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", status.className)}>
                  <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {issues.length ? experienceIssueSummary(issues) : "Details present"}
                </span>
              </div>

              <div className="border-t border-ui px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Current description</p>
                {entry.currentDescription?.trim() ? (
                  <p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-foreground">{entry.currentDescription}</p>
                ) : (
                  <p className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-warning-light">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Missing description
                  </p>
                )}
              </div>

              {entry.action && (
                <div className="border-t border-ui px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-light">
                    {entry.requiresClarification ? "Verify before editing" : "What to update"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted">{entry.action}</p>
                </div>
              )}

              {entry.status === "warning" && (
                <fieldset className="border-t border-ui px-4 py-3" disabled={readOnly}>
                  <legend className="sr-only">Decision for {roleLabel}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {entry.requiresClarification ? (
                      <Button
                        type="button"
                        variant={selectedClarification ? "primary" : "secondary"}
                        size="sm"
                        className="w-full"
                        aria-pressed={selectedClarification}
                        disabled={readOnly || selectionLimitReached}
                        onClick={() => setEntryDecision(entry.id, "clarification")}
                      >
                        <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
                        Needs clarification
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant={selectedAction ? "primary" : "secondary"}
                        size="sm"
                        className="w-full"
                        aria-pressed={selectedAction}
                        disabled={readOnly || selectionLimitReached}
                        onClick={() => setEntryDecision(entry.id, "action")}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Add role reminder
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant={!selectedAction && !selectedClarification ? "primary" : "secondary"}
                      size="sm"
                      className="w-full"
                      aria-pressed={!selectedAction && !selectedClarification}
                      disabled={readOnly}
                      onClick={() => setEntryDecision(entry.id, "keep")}
                    >
                      Keep this role
                    </Button>
                  </div>
                </fieldset>
              )}
            </li>
          );
        })}
      </ol>
      <p className="flex items-start gap-2 text-xs leading-5 text-subtle">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />
        TalentLaunch keeps each reminder tied to this exact role and never invents a missing description, employer, date, or result.
      </p>
    </section>
  );
}

function experienceRoleLabel(entry: LinkedInCoachExperienceEntry): string {
  const direct = entry.roleLabel?.trim();
  if (direct) return direct;
  return entry.title.split(/\s+[·•]\s+/)[0]?.trim() || "Role/company needs confirmation";
}

function experienceDateFromLegacyTitle(title: string): string {
  return title.split(/\s+[·•]\s+/).slice(1).join(" · ").trim();
}

function experienceIssueSummary(issues: NonNullable<LinkedInCoachExperienceEntry["issueCodes"]>): string {
  if (issues.includes("missing_role_scope")) return "Role scope missing";
  if (issues.includes("date_mismatch")) return "Dates need verification";
  if (issues.includes("missing_description")) return "Description missing";
  return "Needs attention";
}

function SkillsEvidencePresentation({
  presentation,
  selection,
  readOnly,
  onSelectionChange,
}: PresentationRendererProps) {
  if (presentation.kind !== "skills-evidence") return null;
  const selectedSkills = selection.skillIds ?? [];
  const evidenceItems = presentation.items ?? [];
  const selectionLimit = Math.min(12, presentation.suggested.length);
  const itemFor = (skill: string) => evidenceItems.find(
    (item) => samePresentedSkill(item.claim, skill),
  );
  const supportedOnProfile = presentation.current.filter((skill) => {
    const item = itemFor(skill);
    return item?.status === "verified" || item?.status === "supported";
  }).length;
  const resumeAligned = presentation.current.filter((skill) =>
    itemFor(skill)?.sources.some(
      (source) => source.source === "resume" && source.status === "found",
    )).length;

  return (
    <section
      data-testid="linkedin-skills-evidence"
      className="overflow-hidden border border-ui bg-surface-raised"
      aria-label="LinkedIn skill evidence review"
    >
      <div className="grid divide-y divide-ui sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <SkillMetric label="On LinkedIn" value={presentation.current.length} />
        <SkillMetric label="With inspectable proof" value={supportedOnProfile} positive />
        <SkillMetric label="Resume aligned" value={resumeAligned} />
      </div>

      <div className="border-t border-ui p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-light">
              {readOnly ? "Saved skill actions" : "Choose supported skills or claims to verify"}
            </p>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">
              GitHub, real project records, and analyzed portfolio artifacts can provide inspectable proof. Resume matches are authored claims that still require your confirmation.
            </p>
          </div>
          <span className="rounded-full border border-ui bg-surface px-2.5 py-1 text-[11px] tabular-nums text-subtle">
            {selectedSkills.length} of {selectionLimit} selected
          </span>
        </div>

        {presentation.suggested.length ? (
          <ul
            className="mt-4 grid gap-2 lg:grid-cols-2"
            role="group"
            aria-label="Supported skills or claims to verify"
          >
            {presentation.suggested.map((skill) => {
              const active = selectedSkills.includes(skill);
              return (
                <li key={skill}>
                  <SkillEvidenceOption
                    skill={skill}
                    item={itemFor(skill)}
                    active={active}
                    readOnly={readOnly}
                    onToggle={() => {
                      const next = active
                        ? selectedSkills.filter((item) => item !== skill)
                        : [...selectedSkills, skill].slice(0, selectionLimit);
                      onSelectionChange({ ...selection, skillIds: next });
                    }}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-4 flex items-start gap-3 border border-success/25 bg-success/8 p-4">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">No evidence-linked additions found</p>
              <p className="mt-1 text-xs leading-5 text-muted">
                TalentLaunch did not turn target-role keywords or unsupported profile terms into skill recommendations.
              </p>
            </div>
          </div>
        )}
      </div>

      <details className="group border-t border-ui">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-foreground outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span>Review current profile skills and evidence</span>
          <span className="text-xs font-normal tabular-nums text-subtle">
            {presentation.current.length} detected
          </span>
        </summary>
        <div className="border-t border-ui px-4 py-4 sm:px-5">
          {presentation.current.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Current LinkedIn skills">
              {presentation.current.map((skill) => {
                const item = itemFor(skill);
                const status = skillEvidenceStatus(item, true);
                return (
                  <li
                    key={skill}
                    title={item?.explanation}
                    className="inline-flex items-center gap-1.5 rounded-md border border-ui bg-surface px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", status.dotClassName)} aria-hidden="true" />
                    {skill}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs leading-5 text-muted">No current LinkedIn skills were detected in the supplied evidence.</p>
          )}
        </div>
      </details>

      <p className="flex items-start gap-2 border-t border-ui bg-surface px-4 py-3 text-xs leading-5 text-subtle sm:px-5">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />
        Selecting a skill adds it only to your checklist. TalentLaunch never edits LinkedIn or promotes a target keyword into a fact.
      </p>
    </section>
  );
}

function SkillMetric({
  label,
  value,
  positive = false,
}: {
  label: string;
  value: number;
  positive?: boolean;
}) {
  return (
    <div className="px-4 py-3 sm:px-5">
      <p className={cn("text-lg font-semibold tabular-nums", positive ? "text-success-light" : "text-foreground")}>{value}</p>
      <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wide text-subtle">{label}</p>
    </div>
  );
}

function SkillEvidenceOption({
  skill,
  item,
  active,
  readOnly = false,
  onToggle,
}: {
  skill: string;
  item?: LinkedInCoachSkillEvidenceItem;
  active: boolean;
  readOnly?: boolean;
  onToggle: () => void;
}) {
  const status = skillEvidenceStatus(item, false);
  const foundSources = item?.sources.filter((source) => source.status === "found") ?? [];
  const evidence = [...foundSources]
    .sort((left, right) => skillSourceRank(left.source) - skillSourceRank(right.source))[0];

  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={readOnly}
      onClick={onToggle}
      className={cn(
        "flex h-full w-full items-start gap-3 border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60 disabled:cursor-default motion-reduce:transition-none",
        active
          ? "border-brand/50 bg-brand/10"
          : "border-ui bg-surface hover:border-ui-strong hover:bg-surface-hover",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border",
          active
            ? "border-brand bg-brand text-white"
            : "border-ui-strong bg-surface-raised text-transparent",
        )}
        aria-hidden="true"
      >
        <Check className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">{skill}</span>
          <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", status.className)}>
            {status.label}
          </span>
        </span>
        {foundSources.length > 0 && (
          <span className="mt-2 flex flex-wrap gap-1.5">
            {foundSources.map((source) => (
              <span
                key={`${skill}-${source.source}`}
                className={cn(
                  "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                  skillSourceClassName(source.source),
                )}
              >
                {skillSourceLabel(source.source)}
              </span>
            ))}
          </span>
        )}
        <span className="mt-2 block text-xs leading-5 text-muted">
          {evidence?.summary
            ?? item?.explanation
            ?? "Source-level evidence is unavailable for this older saved report."}
        </span>
      </span>
    </button>
  );
}

function skillEvidenceStatus(
  item: LinkedInCoachSkillEvidenceItem | undefined,
  onProfile: boolean,
): { label: string; className: string; dotClassName: string } {
  if (item?.status === "verified") {
    return {
      label: "Verified proof",
      className: "border-success/30 bg-success/8 text-success-light",
      dotClassName: "bg-success-light",
    };
  }
  if (item?.status === "supported") {
    return {
      label: "Proof found",
      className: "border-success/30 bg-success/8 text-success-light",
      dotClassName: "bg-success-light",
    };
  }
  return {
    label: onProfile ? "Needs proof" : "Confirm claim",
    className: "border-warning/30 bg-warning/8 text-warning-light",
    dotClassName: "bg-warning-light",
  };
}

function samePresentedSkill(left: string, right: string): boolean {
  return textHasSkill(left, right) || textHasSkill(right, left);
}

function skillSourceRank(source: LinkedInCoachSkillEvidenceItem["sources"][number]["source"]): number {
  return source === "github" || source === "project_library" || source === "portfolio"
    ? 0
    : source === "resume"
      ? 1
      : source === "linkedin"
        ? 2
        : 3;
}

function skillSourceLabel(source: LinkedInCoachSkillEvidenceItem["sources"][number]["source"]): string {
  const labels: Record<LinkedInCoachSkillEvidenceItem["sources"][number]["source"], string> = {
    resume: "Resume claim",
    github: "GitHub proof",
    linkedin: "On LinkedIn",
    project_library: "Project proof",
    portfolio: "Portfolio proof",
    applications: "Role demand",
  };
  return labels[source];
}

function skillSourceClassName(source: LinkedInCoachSkillEvidenceItem["sources"][number]["source"]): string {
  if (source === "github" || source === "project_library" || source === "portfolio") {
    return "border-success/25 bg-success/8 text-success-light";
  }
  if (source === "resume") return "border-brand/30 bg-brand/8 text-brand-light";
  return "border-ui bg-surface-raised text-muted";
}

function RecommendationTemplatesPresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "recommendation-templates") return null;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {presentation.templates.map((template) => (
        <article key={template.relationship} className="border border-ui bg-surface-raised p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-light">{template.relationship}</p>
          <p className="mt-3 text-sm leading-6 text-foreground">{template.message}</p>
        </article>
      ))}
    </div>
  );
}

function AgeProxyChecksPresentation({ presentation }: PresentationRendererProps) {
  if (presentation.kind !== "age-proxy-checks") return null;
  if (!presentation.items.length) {
    return <PresentationEmptyState positive message="No explicit 20+ year tenure claim or profile date older than the review threshold was detected. TalentLaunch did not infer the member’s age." />;
  }
  return (
    <ul className="space-y-2">
      {presentation.items.map((item) => (
        <li key={item} className="flex items-start gap-3 border border-warning/30 bg-warning/8 p-4 text-sm leading-6 text-foreground">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-warning-light" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function PresentationEmptyState({ message, positive = false }: { message: string; positive?: boolean }) {
  const Icon = positive ? CheckCircle2 : CircleHelp;
  return (
    <div className={cn("flex items-start gap-3 border p-4", positive ? "border-success/30 bg-success/8" : "border-ui bg-surface-raised")}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", positive ? "text-success-light" : "text-subtle")} aria-hidden="true" />
      <p className="text-sm leading-6 text-muted">{message}</p>
    </div>
  );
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
