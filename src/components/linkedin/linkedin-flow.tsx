"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Archive,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCopy,
  ClipboardPaste,
  ContactRound,
  FileCheck2,
  FileEdit,
  FileText,
  History,
  Link2,
  PencilLine,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  Unplug,
  X,
} from "lucide-react";
import type { LinkedInResult, LinkedInChecklistItem } from "@/lib/ai";
import type { LinkedInIntelligence, LinkedInImportSource, LinkedInRecommendation } from "@/lib/linkedin-intelligence";
import {
  areLinkedInAnalysisScoresComparable,
  LINKEDIN_EVIDENCE_SOURCES,
  type LinkedInEvidenceFreshness,
  type LinkedInEvidenceSnapshot,
  type LinkedInEvidenceSource,
} from "@/lib/linkedin-evidence-contract";
import { ScoreGauge } from "@/components/score-gauge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Progress } from "@/components/ui/feedback";
import { ProcessingSteps } from "@/components/ui/processing-steps";
import { Label, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { uploadToPrivateSignedUrl } from "@/lib/browser-signed-upload";
import {
  buildLinkedInGuidedCaptureText,
  EMPTY_LINKEDIN_GUIDED_CAPTURE,
  type LinkedInGuidedCapture,
} from "@/lib/linkedin-guided-capture";
import type {
  LinkedInCoachStepDecision,
  LinkedInCoachStepProgress,
  LinkedInCoachStepSelection,
} from "@/lib/linkedin-coach-progress";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import { LinkedInCoachIntake } from "./linkedin-coach-intake";
import { LinkedInCoachReport } from "./linkedin-coach-report";

const LinkedInContentStudio = dynamic(
  () => import("./linkedin-content-studio").then((module) => module.LinkedInContentStudio),
  { loading: () => <p className="text-sm text-muted" role="status">Loading publishing tools...</p> },
);

type Status = "idle" | "loading" | "done" | "error";
type RecommendationStatus = "pending" | "applied" | "needs_clarification" | "dismissed";
type LinkedInUploadKind = "profile";
type LinkedInSourceMode = "base_resume" | "file" | "manual";
type LinkedInManualCaptureMode = "guided" | "full_text";
type LinkedInConnectionNotice = "identity" | "publishing";

type LinkedInAnalysisResult = LinkedInResult & {
  analysisId?: string;
  analyzedAt?: string;
  evidenceSnapshot?: LinkedInEvidenceSnapshot;
  evidenceFreshness?: LinkedInEvidenceFreshness;
  recommendationProgress?: Record<string, { status: RecommendationStatus; updatedAt: string }>;
  coachStepProgress?: LinkedInCoachStepProgress;
  coachEmailDelivery?: {
    status: "processing" | "delivered" | "failed" | "skipped";
    attemptedAt: string;
    sentAt: string | null;
    recipient?: string | null;
    requiresReconciliation?: boolean;
    retryAvailableAt?: string | null;
  };
  source: LinkedInImportSource;
  targetRole?: string | null;
  targetCompetencies?: string[];
  intelligence: LinkedInIntelligence;
  sourceDetails?: {
    positions?: number;
    skills?: number;
    education?: number;
    projects?: number;
    certifications?: number;
    filesUsed?: string[];
    mediaInputs?: Array<"profile_photo" | "banner">;
  } | null;
};

type SelectedLinkedInUpload = {
  kind: LinkedInUploadKind;
  file: File;
  mimeType: string;
};

type LinkedInUploadTarget = {
  kind: LinkedInUploadKind;
  objectPath: string;
  signedUrl: string;
  expiresAt: string;
  fileName: string;
  contentType: string;
  maxBytes: number;
};

type ApiEnvelope<T> = {
  data?: T;
  detail?: string;
  error?: string;
};

const UNKNOWN_LINKEDIN_EVIDENCE_FRESHNESS: LinkedInEvidenceFreshness = {
  status: "unknown",
  changedSources: [],
  actionable: false,
  reason: "snapshot_missing",
};

function currentLinkedInEvidenceFreshness(): LinkedInEvidenceFreshness {
  return {
    status: "current",
    changedSources: [],
    actionable: true,
    reason: "current",
  };
}

function historicalLinkedInEvidenceFreshness(
  freshness: LinkedInEvidenceFreshness | undefined,
): LinkedInEvidenceFreshness {
  return {
    status: "historical",
    changedSources: freshness?.changedSources ?? [],
    actionable: false,
    reason: "newer_analysis_exists",
  };
}

const LINKEDIN_EVIDENCE_SOURCE_LABELS: Record<LinkedInEvidenceSource, string> = {
  base_resume: "Base Resume",
  github: "GitHub",
  project_library: "Project Library",
  portfolio: "Portfolio",
  applications: "saved applications",
};

function linkedInReadOnlyReason(freshness: LinkedInEvidenceFreshness): string | null {
  if (freshness.actionable) return null;
  if (freshness.status === "historical") {
    return "A newer LinkedIn analysis exists. This history item stays available for comparison, but its actions are read-only.";
  }
  if (freshness.status === "source_changed") {
    const sources = freshness.changedSources.map((source) => LINKEDIN_EVIDENCE_SOURCE_LABELS[source]);
    return `${sources.join(", ")} changed after this report was created. Re-analyze before using its actions.`;
  }
  if (freshness.reason === "freshness_check_unavailable") {
    return "TalentLaunch could not verify the current connected evidence. This report stays read-only until verification succeeds; try again later or run a fresh analysis.";
  }
  return "This older report does not contain a verifiable source snapshot. Re-analyze before using its actions.";
}

function unwrapApiPayload<T extends object>(payload: ApiEnvelope<T> | T | null): T | null {
  if (!payload) return null;
  return (payload as ApiEnvelope<T>).data ?? payload as T;
}

function apiPayloadError(payload: object | null): string | null {
  if (!payload) return null;
  const candidate = payload as { detail?: unknown; error?: unknown };
  if (typeof candidate.detail === "string") return candidate.detail;
  return typeof candidate.error === "string" ? candidate.error : null;
}

function apiPayloadEvidenceFreshness(payload: object | null): LinkedInEvidenceFreshness | null {
  if (!payload) return null;
  const unwrapped = (payload as { data?: unknown }).data ?? payload;
  if (!unwrapped || typeof unwrapped !== "object" || Array.isArray(unwrapped)) return null;
  const freshness = (unwrapped as { evidenceFreshness?: unknown }).evidenceFreshness;
  if (!freshness || typeof freshness !== "object" || Array.isArray(freshness)) return null;
  const candidate = freshness as Partial<LinkedInEvidenceFreshness>;
  const statuses: LinkedInEvidenceFreshness["status"][] = ["current", "historical", "source_changed", "unknown"];
  const reasons: LinkedInEvidenceFreshness["reason"][] = [
    "current",
    "newer_analysis_exists",
    "source_evidence_changed",
    "snapshot_missing",
    "freshness_check_unavailable",
  ];
  if (
    !candidate.status
    || !statuses.includes(candidate.status)
    || !candidate.reason
    || !reasons.includes(candidate.reason)
    || typeof candidate.actionable !== "boolean"
    || !Array.isArray(candidate.changedSources)
    || candidate.changedSources.some((source) => !LINKEDIN_EVIDENCE_SOURCES.includes(source))
  ) return null;
  return candidate as LinkedInEvidenceFreshness;
}

const MAX_INLINE_LINKEDIN_REQUEST_BYTES = 3 * 1024 * 1024;

function linkedInProfileHref(value: string): string | null {
  const normalized = value.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const match = /^(linkedin\.com\/in\/[a-z0-9][a-z0-9_%.-]{1,99})\/?(?:[?#].*)?$/i.exec(normalized);
  return match ? `https://www.${match[1]}` : null;
}

function uploadMimeType(kind: LinkedInUploadKind, file: File): string {
  const declared = file.type.trim().toLowerCase();
  if (kind === "profile") {
    return file.name.toLowerCase().endsWith(".zip") || declared === "application/x-zip-compressed"
      ? "application/zip"
      : "application/pdf";
  }
  return file.name.toLowerCase().endsWith(".png") || declared === "image/png" ? "image/png" : "image/jpeg";
}

export function LinkedInFlow({
  initialProfileUrl = "",
  initialResult = null,
  initialHistory = [],
  linkedinConnected: initialLinkedInConnected = false,
  linkedinPublishingConnected: initialLinkedInPublishingConnected = false,
  initialConnectionNotice = null,
  initialConnectionError = null,
  hasBaseResume = false,
  verifiedEmail = null,
  targetPositionSuggestions = [],
  competencySuggestions = [],
}: {
  initialProfileUrl?: string;
  initialResult?: LinkedInAnalysisResult | null;
  initialHistory?: LinkedInAnalysisResult[];
  linkedinConnected?: boolean;
  linkedinPublishingConnected?: boolean;
  initialConnectionNotice?: LinkedInConnectionNotice | null;
  initialConnectionError?: string | null;
  hasBaseResume?: boolean;
  verifiedEmail?: string | null;
  targetPositionSuggestions?: string[];
  competencySuggestions?: string[];
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [file, setFile] = useState<File | null>(null);
  const [sourceMode, setSourceMode] = useState<LinkedInSourceMode>("manual");
  const [questionnaireComplete, setQuestionnaireComplete] = useState(false);
  const [manualCaptureMode, setManualCaptureMode] = useState<LinkedInManualCaptureMode>("full_text");
  const [manualSections, setManualSections] = useState<LinkedInGuidedCapture>(() => ({ ...EMPTY_LINKEDIN_GUIDED_CAPTURE }));
  const [manualProfileText, setManualProfileText] = useState("");
  const [profileUrl, setProfileUrl] = useState(initialProfileUrl);
  const [targetPosition, setTargetPosition] = useState(
    initialResult?.targetRole ?? initialResult?.intelligence.coach?.targetPosition ?? "",
  );
  const [competencies, setCompetencies] = useState(
    (initialResult?.targetCompetencies ?? initialResult?.intelligence.coach?.competencies ?? []).join(", "),
  );
  const [status, setStatus] = useState<Status>(initialResult ? "done" : "idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<LinkedInAnalysisResult | null>(initialResult);
  const [history, setHistory] = useState<LinkedInAnalysisResult[]>(initialHistory);
  const [linkedinConnected, setLinkedinConnected] = useState(initialLinkedInConnected);
  const [linkedinPublishingConnected, setLinkedinPublishingConnected] = useState(initialLinkedInPublishingConnected);
  const [connectionNotice, setConnectionNotice] = useState<LinkedInConnectionNotice | null>(initialConnectionNotice);
  const [disconnectingLinkedIn, setDisconnectingLinkedIn] = useState(false);
  const [linkedinConnectionError, setLinkedinConnectionError] = useState(initialConnectionError ?? "");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const guidedManualProfileText = buildLinkedInGuidedCaptureText(manualSections);
  const manualEvidenceText = manualCaptureMode === "guided" ? guidedManualProfileText : manualProfileText.trim();
  const manualEvidenceLength = manualCaptureMode === "guided"
    ? Object.values(manualSections).join("").replace(/\s/g, "").length
    : manualProfileText.replace(/\s/g, "").length;
  const hasProfileEvidence = sourceMode === "base_resume"
    ? hasBaseResume
    : sourceMode === "file"
      ? Boolean(file)
      : manualEvidenceLength >= 50;
  const canSubmit = hasProfileEvidence && status !== "loading";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setStatus("loading");
    setError("");
    const form = new FormData();
    if (sourceMode === "manual") form.append("manualProfileText", manualEvidenceText);
    if (sourceMode === "base_resume") form.append("useBaseResumeDraft", "true");
    if (profileUrl.trim()) form.append("profileUrl", profileUrl.trim());
    if (targetPosition.trim()) form.append("targetPosition", targetPosition.trim());
    if (competencies.trim()) form.append("competencies", competencies.trim());
    const selectedUploads: SelectedLinkedInUpload[] = [
      ...(sourceMode === "file" && file ? [{ kind: "profile" as const, file, mimeType: uploadMimeType("profile", file) }] : []),
    ];
    const stagedUploads: Array<{ kind: LinkedInUploadKind; objectPath: string }> = [];

    try {
      if (selectedUploads.length) {
        const declarationResponse = await authenticatedFetch("/api/linkedin/uploads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            uploads: selectedUploads.map((upload) => ({
              kind: upload.kind,
              fileName: upload.file.name,
              mimeType: upload.mimeType,
              byteSize: upload.file.size,
            })),
          }),
        });
        type LinkedInUploadPlan = {
          uploadTargets?: LinkedInUploadTarget[];
          detail?: string;
          error?: string;
        };
        const declarationPayload = await declarationResponse.json().catch(() => null) as
          | ApiEnvelope<LinkedInUploadPlan>
          | LinkedInUploadPlan
          | null;
        const declaration = unwrapApiPayload(declarationPayload);
        if (declarationResponse.ok) {
          const targets = declaration?.uploadTargets ?? [];
          if (targets.length !== selectedUploads.length) {
            throw new Error("Private evidence storage returned an incomplete upload plan.");
          }
          for (const upload of selectedUploads) {
            const target = targets.find((item) => item.kind === upload.kind);
            if (!target) throw new Error(`Private storage did not prepare the ${upload.kind.replaceAll("_", " ")} upload.`);
            await uploadToPrivateSignedUrl({
              signedUrl: target.signedUrl,
              contentType: target.contentType,
              fileName: target.fileName,
              file: upload.file,
            });
            stagedUploads.push({ kind: target.kind, objectPath: target.objectPath });
          }
          form.append("stagedUploads", JSON.stringify(stagedUploads));
        } else {
          const inlineBytes = selectedUploads.reduce((sum, upload) => sum + upload.file.size, 0);
          const canUseInlineFallback = [404, 503].includes(declarationResponse.status)
            && inlineBytes <= MAX_INLINE_LINKEDIN_REQUEST_BYTES;
          if (!canUseInlineFallback) {
            throw new Error(apiPayloadError(declarationPayload) ?? "Private evidence storage is unavailable. Try again shortly.");
          }
          for (const upload of selectedUploads) {
            form.append("profile", upload.file);
          }
        }
      }

      const response = await authenticatedFetch("/api/linkedin/analyze", { method: "POST", body: form });
      const analysisPayload = await response.json().catch(() => null) as
        | ApiEnvelope<LinkedInAnalysisResult>
        | LinkedInAnalysisResult
        | null;
      const data = unwrapApiPayload(analysisPayload);
      if (!response.ok || !data) {
        setError(apiPayloadError(analysisPayload) ?? "We could not analyze this profile evidence.");
        setStatus("error");
        return;
      }
      const freshData: LinkedInAnalysisResult = data.evidenceFreshness
        ? data
        : { ...data, evidenceFreshness: currentLinkedInEvidenceFreshness() };
      setResult(freshData);
      setTargetPosition(freshData.targetRole ?? freshData.intelligence?.coach?.targetPosition ?? "");
      setCompetencies((freshData.targetCompetencies ?? freshData.intelligence?.coach?.competencies ?? []).join(", "));
      if (freshData.analysisId) {
        setHistory((current) => [
          freshData,
          ...current
            .filter((item) => item.analysisId !== freshData.analysisId)
            .map((item) => ({
              ...item,
              evidenceFreshness: historicalLinkedInEvidenceFreshness(item.evidenceFreshness),
            })),
        ].slice(0, 6));
      }
      setStatus("done");
    } catch (analysisError) {
      setError(analysisError instanceof Error ? analysisError.message : "The analysis could not reach TalentLaunch. Check your connection and try again.");
      setStatus("error");
    } finally {
      if (stagedUploads.length) {
        await authenticatedFetch("/api/linkedin/uploads", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uploads: stagedUploads }),
        }).catch(() => undefined);
      }
    }
  }

  function reset() {
    setStatus("idle");
    setResult(null);
    setError("");
    setFile(null);
    setManualCaptureMode("full_text");
    setManualSections({ ...EMPTY_LINKEDIN_GUIDED_CAPTURE });
    setManualProfileText("");
    setQuestionnaireComplete(false);
    setSourceMode("manual");
  }

  function startCurrentProfileImport() {
    setStatus("idle");
    setResult(null);
    setError("");
    setFile(null);
    setManualCaptureMode("full_text");
    setManualSections({ ...EMPTY_LINKEDIN_GUIDED_CAPTURE });
    setManualProfileText("");
    setQuestionnaireComplete(true);
    setSourceMode("manual");
  }

  async function disconnectLinkedIn() {
    setDisconnectingLinkedIn(true);
    setLinkedinConnectionError("");
    try {
      const response = await authenticatedFetch("/api/linkedin/disconnect", { method: "POST" });
      const payload = await response.json().catch(() => null) as { disconnected?: boolean } | null;
      if (!response.ok || payload?.disconnected !== true) throw new Error("Could not disconnect LinkedIn.");
      setLinkedinConnected(false);
      setLinkedinPublishingConnected(false);
      setConnectionNotice(null);
    } catch (disconnectError) {
      setLinkedinConnectionError(
        disconnectError instanceof Error ? disconnectError.message : "Could not disconnect LinkedIn.",
      );
    } finally {
      setDisconnectingLinkedIn(false);
    }
  }

  async function clearSavedAnalysis() {
    const response = await authenticatedFetch("/api/linkedin/analyze", { method: "DELETE" });
    if (!response.ok) throw new Error("Could not clear the saved LinkedIn analysis.");
    setHistory([]);
    reset();
  }

  function applyServerEvidenceFreshness(
    analysisId: string,
    evidenceFreshness: LinkedInEvidenceFreshness | null,
  ) {
    if (!evidenceFreshness) return;
    const applyFreshness = (item: LinkedInAnalysisResult) => item.analysisId === analysisId
      ? { ...item, evidenceFreshness }
      : item;
    setResult((current) => current ? applyFreshness(current) : current);
    setHistory((current) => current.map(applyFreshness));
  }

  async function updateRecommendation(recommendationId: string, recommendationStatus: RecommendationStatus) {
    if (!result?.analysisId) throw new Error("Save this analysis before updating recommendation progress.");
    const analysisId = result.analysisId;
    const response = await authenticatedFetch("/api/linkedin/analyze", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysisId, recommendationId, status: recommendationStatus }),
    });
    type RecommendationProgressResponse = {
      progress: Record<string, { status: RecommendationStatus; updatedAt: string }>;
      evidenceFreshness?: LinkedInEvidenceFreshness;
    };
    const progressPayload = await response.json().catch(() => null) as
      | ApiEnvelope<RecommendationProgressResponse>
      | RecommendationProgressResponse
      | null;
    const data = unwrapApiPayload(progressPayload);
    applyServerEvidenceFreshness(analysisId, apiPayloadEvidenceFreshness(progressPayload));
    if (!response.ok || !data) {
      throw new Error(apiPayloadError(progressPayload) ?? "Could not update recommendation progress.");
    }
    const applyProgress = (item: LinkedInAnalysisResult) => item.analysisId === analysisId
      ? { ...item, recommendationProgress: data.progress }
      : item;
    setResult((current) => current ? applyProgress(current) : current);
    setHistory((current) => current.map(applyProgress));
  }

  async function updateCoachStepDecision(
    stepId: string,
    decision: LinkedInCoachStepDecision,
    selection?: LinkedInCoachStepSelection,
  ) {
    if (!result?.analysisId) throw new Error("Save this analysis before recording coach decisions.");
    const analysisId = result.analysisId;
    const response = await authenticatedFetch("/api/linkedin/analyze", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        analysisId,
        coachStepId: stepId,
        decision,
        ...(selection && Object.keys(selection).length ? { selection } : {}),
      }),
    });
    type CoachStepProgressResponse = {
      coachStepProgress?: LinkedInCoachStepProgress;
      evidenceFreshness?: LinkedInEvidenceFreshness;
    };
    const coachStepPayload = await response.json().catch(() => null) as
      | ApiEnvelope<CoachStepProgressResponse>
      | CoachStepProgressResponse
      | null;
    const data = unwrapApiPayload(coachStepPayload);
    applyServerEvidenceFreshness(analysisId, apiPayloadEvidenceFreshness(coachStepPayload));
    if (!response.ok) {
      throw new Error(apiPayloadError(coachStepPayload) ?? "Could not save this coach decision.");
    }
    if (!data?.coachStepProgress) throw new Error("The saved coach decision could not be confirmed.");
    const applyProgress = (item: LinkedInAnalysisResult) => item.analysisId === analysisId
      ? { ...item, coachStepProgress: data.coachStepProgress }
      : item;
    setResult((current) => current ? applyProgress(current) : current);
    setHistory((current) => current.map(applyProgress));
  }

  async function sendChecklistEmail(): Promise<{ email: string; sentAt: string | null; alreadySent: boolean }> {
    if (!result?.analysisId) throw new Error("Save this analysis before emailing its checklist.");
    const analysisId = result.analysisId;
    const response = await authenticatedFetch("/api/linkedin/checklist-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysisId }),
    });
    type ChecklistEmailResponse = {
      email?: string;
      sentAt?: string | null;
      alreadySent?: boolean;
      delivery?: LinkedInAnalysisResult["coachEmailDelivery"];
      deliveryLocked?: boolean;
      evidenceFreshness?: LinkedInEvidenceFreshness;
    };
    const checklistPayload = await response.json().catch(() => null) as
      | ApiEnvelope<ChecklistEmailResponse>
      | ChecklistEmailResponse
      | null;
    const data = unwrapApiPayload(checklistPayload);
    applyServerEvidenceFreshness(analysisId, apiPayloadEvidenceFreshness(checklistPayload));
    const delivery = data?.delivery;
    if (delivery) {
      const applyDelivery = (item: LinkedInAnalysisResult) => item.analysisId === analysisId
        ? { ...item, coachEmailDelivery: delivery }
        : item;
      setResult((current) => current ? applyDelivery(current) : current);
      setHistory((current) => current.map(applyDelivery));
    }
    if (!response.ok) {
      const error = new Error(apiPayloadError(checklistPayload) ?? "Could not send your LinkedIn checklist.") as Error & {
        deliveryLocked?: boolean;
      };
      error.deliveryLocked = Boolean(data?.deliveryLocked);
      throw error;
    }
    return {
      email: data?.email ?? verifiedEmail ?? "",
      sentAt: data?.sentAt ?? delivery?.sentAt ?? null,
      alreadySent: Boolean(data?.alreadySent),
    };
  }

  function selectHistory(analysis: LinkedInAnalysisResult) {
    setResult(analysis);
    setTargetPosition(analysis.targetRole ?? analysis.intelligence.coach?.targetPosition ?? "");
    setCompetencies(
      (analysis.targetCompetencies ?? analysis.intelligence.coach?.competencies ?? []).join(", "),
    );
  }

  if (status === "done" && result) {
    return (
      <>
        <LinkedInConnectionFeedback notice={connectionNotice} error={linkedinConnectionError} />
        <Results
          result={result}
          history={history}
          onSelectHistory={selectHistory}
          onUpdateRecommendation={updateRecommendation}
          onUpdateCoachStepDecision={updateCoachStepDecision}
          onReset={reset}
          onImportCurrentProfile={startCurrentProfileImport}
          onClear={clearSavedAnalysis}
          profilePhotoPreviewUrl={null}
          bannerPreviewUrl={null}
          verifiedEmail={verifiedEmail}
          onSendChecklistEmail={sendChecklistEmail}
          onLinkedInDisconnected={() => {
            setLinkedinConnected(false);
            setLinkedinPublishingConnected(false);
            setConnectionNotice(null);
          }}
          linkedinConnected={linkedinConnected}
          linkedinPublishingConnected={linkedinPublishingConnected}
        />
      </>
    );
  }

  if (!questionnaireComplete) {
    return (
      <>
        <LinkedInConnectionFeedback notice={connectionNotice} error={linkedinConnectionError} />
        <LinkedInCoachIntake
          profileUrl={profileUrl}
          targetPosition={targetPosition}
          competencies={competencies}
          initialProfileUrl={initialProfileUrl}
          targetPositionSuggestions={targetPositionSuggestions}
          competencySuggestions={competencySuggestions}
          disabled={status === "loading"}
          onProfileUrlChange={setProfileUrl}
          onTargetPositionChange={setTargetPosition}
          onCompetenciesChange={setCompetencies}
          onComplete={() => setQuestionnaireComplete(true)}
        />
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" aria-busy={status === "loading" || undefined}>
      <LinkedInConnectionFeedback notice={connectionNotice} error={linkedinConnectionError} />
      <JourneySteps activeStep={status === "loading" ? 2 : 1} />

      {status === "loading" && (
        <ProcessingSteps
          title={sourceMode === "base_resume" ? "Creating starter suggestions" : "Checking your LinkedIn profile"}
          description={sourceMode === "base_resume"
            ? "TalentLaunch is using your saved Resume to prepare ideas. These are not a scan of your current profile."
            : "TalentLaunch is reading the profile content you provided. Nothing is posted or changed."}
          ariaLabel={sourceMode === "base_resume" ? "Creating starter suggestions" : "Checking your LinkedIn profile"}
          steps={[
            {
              label: sourceMode === "base_resume" ? "Drafting profile sections" : "Reading your profile text",
              detail: sourceMode === "base_resume"
                ? "Turning saved Resume facts into optional headline, About, experience, and skill suggestions."
                : "Separating your headline, About, experience, and skills.",
            },
            { label: "Comparing your work", detail: "Checking the profile against your saved Resume and connected work where available." },
            { label: "Preparing suggestions", detail: "Writing clear improvements for you to review before copying anything to LinkedIn." },
          ]}
        />
      )}

      <Card as="section" className="grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_20rem]" aria-labelledby="linkedin-import-heading">
        <div className="min-w-0 p-5 sm:p-6">
          <div>
            <h2 id="linkedin-import-heading" className="text-lg font-semibold text-foreground">Let&apos;s check your LinkedIn profile</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              LinkedIn does not include your headline, About, experience, or skills in the profile link. Choose one simple way to share the profile content you want reviewed.
            </p>
          </div>

          <div className="mt-5 flex flex-col gap-3 border border-success/20 bg-success/6 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-success-light">Profile link saved</p>
              <p className="mt-1 truncate text-sm font-medium text-foreground" title={profileUrl}>{profileUrl}</p>
              <p className="mt-1 text-xs leading-5 text-muted">This tells us which profile belongs to you. It does not give TalentLaunch the text shown on LinkedIn.</p>
            </div>
            {linkedInProfileHref(profileUrl) && (
              <a
                href={linkedInProfileHref(profileUrl) ?? undefined}
                target="_blank"
                rel="noreferrer"
                className={buttonStyles({ variant: "secondary", size: "sm", className: "shrink-0" })}
              >
                Open my profile
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>

          <fieldset className="mt-6">
            <legend className="text-sm font-semibold text-foreground">How would you like to share your profile?</legend>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">Paste once for the fastest check. The other choices are optional.</p>
            <div className={cn("mt-3 grid gap-2", hasBaseResume ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
              <ProfileSourceOption
                title="Paste profile text"
                description="Fastest · copy the visible profile once"
                badge="Recommended"
                icon={<ClipboardPaste className="h-4 w-4" />}
                selected={sourceMode === "manual"}
                disabled={status === "loading"}
                onClick={() => setSourceMode("manual")}
              />
              <ProfileSourceOption
                title="Upload LinkedIn export"
                description="Optional · best for complete history"
                icon={<Archive className="h-4 w-4" />}
                selected={sourceMode === "file"}
                disabled={status === "loading"}
                onClick={() => setSourceMode("file")}
              />
              {hasBaseResume && (
                <ProfileSourceOption
                  title="Create starter draft"
                  description="Uses your Resume · does not check LinkedIn"
                  icon={<FileText className="h-4 w-4" />}
                  selected={sourceMode === "base_resume"}
                  disabled={status === "loading"}
                  onClick={() => setSourceMode("base_resume")}
                />
              )}
            </div>
          </fieldset>

          <div className="mt-5 grid gap-3 border-y border-ui py-4 sm:grid-cols-3">
            <EvidenceContext label="Profile" value={profileUrl} />
            <EvidenceContext label="Target" value={targetPosition} />
            <EvidenceContext label="Competencies" value={competencies} />
          </div>

          {sourceMode === "base_resume" ? (
            <div className="mt-5 border border-brand/25 bg-brand/8 p-4">
              <p className="text-sm font-semibold text-foreground">Create suggestions before checking LinkedIn</p>
              <p className="mt-1 text-sm leading-6 text-muted">
                TalentLaunch will use your saved Resume and connected work to prepare a starter headline, About section, and skills list. These are ideas—not a scan or score of your current profile.
              </p>
              <p className="mt-2 text-xs leading-5 text-subtle">
                To check what is currently on LinkedIn, choose Paste profile text or Upload LinkedIn export.
              </p>
            </div>
          ) : sourceMode === "file" ? (
            <div className="mt-5">
              <LinkedInFileEvidenceGuide
                profileUrl={profileUrl}
                disabled={status === "loading"}
                onUseManual={() => setSourceMode("manual")}
              />
              <Label>LinkedIn profile evidence</Label>
              <div
                data-testid="linkedin-upload-dropzone"
                role="button"
                tabIndex={status === "loading" ? -1 : 0}
                aria-disabled={status === "loading"}
                aria-label="Choose LinkedIn data export or profile PDF"
                onDragOver={(event) => {
                  event.preventDefault();
                  if (status !== "loading") setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  if (status === "loading") return;
                  const nextFile = event.dataTransfer.files?.[0];
                  if (nextFile) setFile(nextFile);
                }}
                onClick={() => {
                  if (status !== "loading") inputRef.current?.click();
                }}
                onKeyDown={(event) => {
                  if (status !== "loading" && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                className={cn(
                  "flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center outline-none transition-[border-color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none",
                  dragging ? "border-brand bg-brand/8" : "border-ui-strong bg-surface-raised hover:border-brand/55 hover:bg-surface-hover",
                  status === "loading" && "cursor-not-allowed opacity-65",
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  data-testid="linkedin-upload-input"
                  accept=".zip,.pdf,application/zip,application/pdf"
                  disabled={status === "loading"}
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                {file ? (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-success/25 bg-success/8 text-success-light" aria-hidden="true">
                      <FileCheck2 className="h-5 w-5" />
                    </span>
                    <p className="mt-3 max-w-full break-all text-sm font-medium text-foreground">{file.name}</p>
                    <p className="mt-1 text-xs text-subtle">Selected. Click or drop another file to replace it.</p>
                  </>
                ) : (
                  <>
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ui bg-surface text-brand-light" aria-hidden="true">
                      <Archive className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-medium text-foreground">Drop your export or profile PDF</p>
                    <p className="mt-1 text-xs text-muted">ZIP up to 20 MB or PDF up to 5 MB</p>
                  </>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-5 text-subtle">
                Files upload directly to private staging. After analysis, the raw bytes are replaced with a tiny private blocker until the signed upload expires; scheduled cleanup removes blockers and abandoned uploads after three hours.
              </p>
            </div>
          ) : (
            <div className="mt-5">
              <div className="flex flex-col gap-3 border-b border-ui pb-4">
                <div>
                  <Label>Paste your profile once</Label>
                  <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">
                    Open your LinkedIn profile, copy the visible text, and paste it below. We will separate the sections for you. Nothing is posted back to LinkedIn.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Manual profile capture method">
                  <Button
                    type="button"
                    size="sm"
                    variant={manualCaptureMode === "guided" ? "primary" : "secondary"}
                    aria-pressed={manualCaptureMode === "guided"}
                    disabled={status === "loading"}
                    onClick={() => setManualCaptureMode("guided")}
                  >
                    Enter sections separately
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={manualCaptureMode === "full_text" ? "primary" : "secondary"}
                    aria-pressed={manualCaptureMode === "full_text"}
                    disabled={status === "loading"}
                    onClick={() => setManualCaptureMode("full_text")}
                  >
                    Paste everything
                  </Button>
                </div>
              </div>

              {manualCaptureMode === "guided" ? (
                <fieldset className="mt-4 grid gap-4 sm:grid-cols-2">
                  <legend className="sr-only">Copy your current LinkedIn sections</legend>
                  <div className="sm:col-span-2">
                    <Label htmlFor="linkedin-manual-profile-header">Profile header</Label>
                    <Textarea
                      id="linkedin-manual-profile-header"
                      value={manualSections.profileHeader}
                      onChange={(event) => setManualSections((current) => ({ ...current, profileHeader: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={1_500}
                      rows={3}
                      placeholder={"Full name\nCurrent headline\nLocation"}
                      className="resize-y"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="linkedin-manual-about">About section</Label>
                    <Textarea
                      id="linkedin-manual-about"
                      value={manualSections.about}
                      onChange={(event) => setManualSections((current) => ({ ...current, about: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={4_000}
                      rows={5}
                      placeholder="Paste the current About section exactly as it appears."
                      className="resize-y"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="linkedin-manual-experience">Experience section</Label>
                    <Textarea
                      id="linkedin-manual-experience"
                      value={manualSections.experience}
                      onChange={(event) => setManualSections((current) => ({ ...current, experience: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={8_000}
                      rows={7}
                      placeholder="Paste role, company, dates, location, and description for each position."
                      className="resize-y"
                    />
                  </div>
                  <div>
                    <Label htmlFor="linkedin-manual-education">Education</Label>
                    <Textarea
                      id="linkedin-manual-education"
                      value={manualSections.education}
                      onChange={(event) => setManualSections((current) => ({ ...current, education: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={2_500}
                      rows={5}
                      placeholder="Paste schools, degrees, fields of study, and dates."
                      className="resize-y"
                    />
                  </div>
                  <div>
                    <Label htmlFor="linkedin-manual-skills">Skills</Label>
                    <Textarea
                      id="linkedin-manual-skills"
                      value={manualSections.skills}
                      onChange={(event) => setManualSections((current) => ({ ...current, skills: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={2_500}
                      rows={5}
                      placeholder="Paste the skills currently listed on your profile."
                      className="resize-y"
                    />
                  </div>
                  <div>
                    <Label htmlFor="linkedin-manual-projects">Projects <span className="text-subtle">(optional)</span></Label>
                    <Textarea
                      id="linkedin-manual-projects"
                      value={manualSections.projects}
                      onChange={(event) => setManualSections((current) => ({ ...current, projects: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={2_500}
                      rows={4}
                      placeholder="Paste project names, descriptions, and links."
                      className="resize-y"
                    />
                  </div>
                  <div>
                    <Label htmlFor="linkedin-manual-certifications">Certifications <span className="text-subtle">(optional)</span></Label>
                    <Textarea
                      id="linkedin-manual-certifications"
                      value={manualSections.certifications}
                      onChange={(event) => setManualSections((current) => ({ ...current, certifications: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={1_500}
                      rows={4}
                      placeholder="Paste certification names and issuing organizations."
                      className="resize-y"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="linkedin-manual-recommendations">Recommendations <span className="text-subtle">(optional)</span></Label>
                    <Textarea
                      id="linkedin-manual-recommendations"
                      value={manualSections.recommendations}
                      onChange={(event) => setManualSections((current) => ({ ...current, recommendations: event.target.value }))}
                      disabled={status === "loading"}
                      maxLength={1_500}
                      rows={3}
                      placeholder="Paste recommendations received from managers, peers, or clients."
                      className="resize-y"
                    />
                  </div>
                </fieldset>
              ) : (
                <div className="mt-4">
                  <Label htmlFor="linkedin-manual-profile">Your LinkedIn profile details</Label>
                  <Textarea
                    id="linkedin-manual-profile"
                    value={manualProfileText}
                    onChange={(event) => setManualProfileText(event.target.value)}
                    disabled={status === "loading"}
                    maxLength={20_000}
                    rows={14}
                    placeholder={"Full Name\nHeadline\nLocation\n\nAbout\n...\n\nExperience\n...\n\nSkills\n...\n\nProjects\n..."}
                    className="min-h-72 resize-y"
                  />
                </div>
              )}
              <p className="mt-2 text-xs leading-5 text-subtle">
                Paste only your own current profile information. TalentLaunch records it as member-provided evidence and never treats it as independently verified or automatically fetched from the URL.
              </p>
            </div>
          )}

          <section className="mt-5 border-t border-ui pt-5" aria-labelledby="linkedin-connection-heading">
            <div className="flex flex-col gap-3 rounded-md border border-ui bg-surface-raised p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                    linkedinConnected
                      ? "border-success/25 bg-success/8 text-success-light"
                      : "border-ui bg-surface text-brand-light",
                  )}
                  aria-hidden="true"
                >
                  {linkedinConnected ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                </span>
                <div className="min-w-0">
                  <h3 id="linkedin-connection-heading" className="text-sm font-semibold text-foreground">
                    {linkedinConnected ? "LinkedIn identity connected" : "Connect your LinkedIn identity"}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {linkedinConnected
                      ? "TalentLaunch imports the authorized name and current profile photo automatically during analysis. No photo or banner upload is required."
                      : "The standard connection can authorize your name and current profile photo. It does not authorize complete profile text or banner access."}
                  </p>
                </div>
              </div>
              {!linkedinConnected ? (
                <a href="/api/linkedin/connect?intent=identity" className={buttonStyles({ variant: "secondary", size: "sm", className: "shrink-0" })}>
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  Connect LinkedIn
                </a>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  disabled={disconnectingLinkedIn}
                  onClick={disconnectLinkedIn}
                >
                  <Unplug className="h-4 w-4" aria-hidden="true" />
                  {disconnectingLinkedIn ? "Disconnecting..." : "Disconnect LinkedIn"}
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs leading-5 text-subtle">
              The profile URL identifies whose profile is being reviewed. Complete headline, About, experience, education, skills, and banner data can only come from a LinkedIn-approved profile API or evidence you explicitly provide; TalentLaunch does not silently scrape the page.
            </p>
          </section>

          {error && status === "error" && <Alert tone="danger" className="mt-5">{error}</Alert>}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!canSubmit}
              pending={status === "loading"}
              pendingLabel={sourceMode === "base_resume" ? "Creating suggestions" : "Checking profile"}
            >
              {sourceMode === "base_resume" ? "Create starter suggestions" : "Check my profile"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {!hasProfileEvidence && (
              <p className="text-xs text-subtle">
                {sourceMode === "file"
                  ? "Choose a LinkedIn data-export ZIP or a text-based profile PDF to continue."
                  : manualCaptureMode === "guided"
                    ? "Add a little information from your current profile to continue."
                    : "Paste the visible text from your profile to continue."}
              </p>
            )}
          </div>
        </div>

        <aside className="border-t border-ui bg-surface-raised p-5 lg:border-l lg:border-t-0" aria-label="What helps this LinkedIn review">
          <h3 className="text-sm font-semibold text-foreground">What helps this review</h3>
          <ol className="mt-4 divide-y divide-ui">
            <EvidenceInputRow
              icon={<ContactRound className="h-4 w-4" />}
              title={sourceMode === "base_resume" ? "Proposed LinkedIn draft" : "Your LinkedIn profile"}
              description={sourceMode === "base_resume"
                ? "A planning draft derived from your Base Resume, clearly marked unverified."
                : "The current profile evidence you provide in this session."}
            />
            <EvidenceInputRow icon={<FileText className="h-4 w-4" />} title="Base Resume" description="Canonical career facts and wording consistency." />
            <EvidenceInputRow icon={<SearchCheck className="h-4 w-4" />} title="GitHub evidence" description="Inspectable public repositories, languages, and project artifacts, when connected." />
            <EvidenceInputRow icon={<FileCheck2 className="h-4 w-4" />} title="Project Library" description="Real, non-simulated projects with inspectable artifact links." />
            <EvidenceInputRow icon={<Link2 className="h-4 w-4" />} title="Analyzed portfolio" description="Published portfolio artifacts that TalentLaunch could inspect." />
          </ol>
          <div className="mt-5 border-t border-ui pt-4">
            <p className="text-xs font-medium text-foreground">You stay in control</p>
            <p className="mt-1 text-xs leading-5 text-muted">
              TalentLaunch proposes changes for review. It does not update LinkedIn or your Base Resume automatically.
            </p>
          </div>
          <a
            href="https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data"
            target="_blank"
            rel="noreferrer"
            className={buttonStyles({ variant: "ghost", size: "sm", className: "mt-4" })}
          >
            Export instructions
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </aside>
      </Card>
    </form>
  );
}

function LinkedInConnectionFeedback({
  notice,
  error,
}: {
  notice: LinkedInConnectionNotice | null;
  error: string;
}) {
  if (!notice && !error) return null;
  return (
    <div className="space-y-3">
      {notice === "identity" && (
        <Alert tone="success" title="LinkedIn profile connected">
          Basic identity and current profile-photo access is enabled automatically. No separate image upload is required. Complete profile fields still require an approved LinkedIn API or evidence you provide.
        </Alert>
      )}
      {notice === "publishing" && (
        <Alert tone="success" title="LinkedIn publishing connected">
          Publishing permission is enabled, but it does not grant profile-reading access. Profile content still comes from an approved LinkedIn API, your data export, or a one-time paste. TalentLaunch posts only after your explicit approval.
        </Alert>
      )}
      {error && (
        <Alert tone="danger" title="LinkedIn connection failed">
          {error}
        </Alert>
      )}
    </div>
  );
}

function ProfileSourceOption({
  title,
  description,
  badge,
  icon,
  selected,
  disabled,
  onClick,
}: {
  title: string;
  description: string;
  badge?: string;
  icon: ReactNode;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={title}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-20 rounded-lg border p-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55 disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-brand/55 bg-brand/10"
          : "border-ui bg-surface-raised hover:border-brand/35 hover:bg-surface-hover",
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
          selected ? "border-brand/45 bg-brand/12 text-brand-light" : "border-ui bg-surface text-muted",
        )} aria-hidden="true">
          {icon}
        </span>
        {badge && <span className="text-[11px] font-medium text-success-light">{badge}</span>}
      </span>
      <span className="mt-2 block text-sm font-semibold text-foreground">{title}</span>
      <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
    </button>
  );
}

function JourneySteps({ activeStep }: { activeStep: 1 | 2 | 3 }) {
  const steps = ["Add your profile", "Review suggestions", "Update LinkedIn"];
  return (
    <ol className="grid border-y border-ui sm:grid-cols-3" aria-label="LinkedIn profile review steps">
      {steps.map((step, index) => {
        const number = index + 1;
        const active = number === activeStep;
        const complete = number < activeStep;
        return (
          <li key={step} className={cn("flex items-center gap-3 px-3 py-3 sm:px-4", index > 0 && "border-t border-ui sm:border-l sm:border-t-0")} aria-current={active ? "step" : undefined}>
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-medium tabular-nums", active ? "border-brand/55 bg-brand/12 text-brand-light" : complete ? "border-success/35 bg-success/8 text-success-light" : "border-ui bg-surface text-subtle")}>{complete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : number}</span>
            <span className={cn("text-xs font-medium", active ? "text-foreground" : "text-muted")}>{step}</span>
          </li>
        );
      })}
    </ol>
  );
}

function EvidenceInputRow({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-ui bg-surface text-subtle" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-xs font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted">{description}</p>
      </div>
    </li>
  );
}

function EvidenceContext({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-subtle">{label}</p>
      <p className="mt-1 truncate text-sm font-medium text-foreground" title={value}>{value}</p>
    </div>
  );
}

function LinkedInFileEvidenceGuide({
  profileUrl,
  disabled,
  onUseManual,
}: {
  profileUrl: string;
  disabled: boolean;
  onUseManual: () => void;
}) {
  const profileHref = linkedInProfileHref(profileUrl);

  return (
    <section className="mb-5 border border-ui bg-surface-raised" aria-labelledby="linkedin-evidence-guide-heading">
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-success/25 bg-success/8 text-success-light" aria-hidden="true">
            <Archive className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="linkedin-evidence-guide-heading" className="text-sm font-semibold text-foreground">LinkedIn profile-data export gives the widest coverage</h3>
              <span className="border border-ui bg-surface px-2 py-0.5 text-[0.68rem] font-medium uppercase tracking-wide text-muted">Optional</span>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">
              In “Get a copy of your data,” select only the career-profile categories you want reviewed—Profile, Positions, Education, Skills, Projects, Certifications, and Recommendations—then upload the ZIP without extracting it. Do not include Messages, Connections, or unrelated activity.
            </p>
          </div>
        </div>
        <a
          href="https://www.linkedin.com/help/linkedin/answer/a1339364/downloading-your-account-data"
          target="_blank"
          rel="noreferrer"
          className={buttonStyles({ variant: "secondary", size: "sm", className: "shrink-0" })}
        >
          Get export steps
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <details className="group border-t border-ui">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-medium text-foreground outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
          <CircleHelp className="h-4 w-4 shrink-0 text-brand-light" aria-hidden="true" />
          Prefer not to wait for an export?
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <div className="border-t border-ui px-4 py-4">
          <p className="text-xs leading-5 text-muted">
            You do not need a LinkedIn PDF. The fastest alternative is to open your own profile, expand the relevant sections, copy the visible content once, and paste it into TalentLaunch.
          </p>
          <ol className="mt-3 grid gap-3 text-xs leading-5 text-muted sm:grid-cols-2">
            <li className="border-l-2 border-brand/45 pl-3">
              <strong className="block font-medium text-foreground">1. Copy your visible profile</strong>
              Open the profile URL above, expand About, experience, education, skills, projects, and recommendations, then copy the visible text.
            </li>
            <li className="border-l-2 border-ui-strong pl-3">
              <strong className="block font-medium text-foreground">2. Paste once or by section</strong>
              Paste everything at once for speed, or switch to section-by-section capture when you want more control.
            </li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            {profileHref && (
              <a
                href={profileHref}
                target="_blank"
                rel="noreferrer"
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                Open my profile
              </a>
            )}
            <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onUseManual}>
              <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
              Paste profile instead
            </Button>
          </div>
          <p className="mt-3 text-xs leading-5 text-subtle">
            TalentLaunch does not ask for your LinkedIn password, cookies, or a browser extension and does not silently scrape your profile.
          </p>
        </div>
      </details>
    </section>
  );
}

function LinkedInFreshnessNotice({
  headingRef,
  freshness,
  analyzedAt,
  onReanalyze,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  freshness: LinkedInEvidenceFreshness;
  analyzedAt: string;
  onReanalyze: () => void;
}) {
  const isHistorical = freshness.status === "historical";
  const title = isHistorical
    ? "Viewing a historical LinkedIn analysis"
    : freshness.status === "source_changed"
      ? "Connected evidence changed"
      : freshness.reason === "freshness_check_unavailable"
        ? "Current evidence could not be verified"
        : "Refresh this saved analysis";
  const changedLabels = freshness.changedSources.map((source) => LINKEDIN_EVIDENCE_SOURCE_LABELS[source]);
  return (
    <section
      data-testid="linkedin-evidence-freshness"
      className="flex flex-col gap-4 border-y border-warning/35 bg-warning/8 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      aria-labelledby="linkedin-evidence-freshness-heading"
      aria-live="polite"
    >
      <div className="flex min-w-0 items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-light" aria-hidden="true" />
        <div className="min-w-0">
          <h2
            ref={headingRef}
            id="linkedin-evidence-freshness-heading"
            tabIndex={-1}
            className="text-base font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-brand/55"
          >
            {title}
          </h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-muted">
            {isHistorical
              ? `This report was analyzed ${formatAnalysisDate(analyzedAt)}. A newer analysis exists, so saved actions, rewrites, Builder handoff, email, and publishing are read-only here.`
              : freshness.status === "source_changed"
                ? `${changedLabels.join(", ")} changed after this report was created. Re-analyze so every suggestion uses the current evidence.`
                : freshness.reason === "freshness_check_unavailable"
                  ? "TalentLaunch could not load every connected source right now. The report remains readable, but its actions stay locked until the evidence can be verified."
                  : "This report predates source-lineage tracking, so TalentLaunch cannot prove that its suggestions still match your current evidence."}
          </p>
          {isHistorical && changedLabels.length > 0 && (
            <p className="mt-1 text-xs leading-5 text-subtle">Also changed: {changedLabels.join(", ")}.</p>
          )}
        </div>
      </div>
      <Button type="button" variant="primary" onClick={onReanalyze} className="min-h-11 w-full shrink-0 sm:w-auto">
        Re-analyze with current evidence
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      </Button>
    </section>
  );
}

function Results({
  result,
  history,
  onSelectHistory,
  onUpdateRecommendation,
  onUpdateCoachStepDecision,
  onReset,
  onImportCurrentProfile,
  onClear,
  profilePhotoPreviewUrl,
  bannerPreviewUrl,
  verifiedEmail,
  onSendChecklistEmail,
  onLinkedInDisconnected,
  linkedinConnected,
  linkedinPublishingConnected,
}: {
  result: LinkedInAnalysisResult;
  history: LinkedInAnalysisResult[];
  onSelectHistory: (analysis: LinkedInAnalysisResult) => void;
  onUpdateRecommendation: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
  onUpdateCoachStepDecision: (stepId: string, decision: LinkedInCoachStepDecision) => Promise<void>;
  onReset: () => void;
  onImportCurrentProfile: () => void;
  onClear: () => Promise<void>;
  profilePhotoPreviewUrl?: string | null;
  bannerPreviewUrl?: string | null;
  verifiedEmail?: string | null;
  onSendChecklistEmail: () => Promise<{ email: string; sentAt: string | null; alreadySent: boolean }>;
  onLinkedInDisconnected: () => void;
  linkedinConnected: boolean;
  linkedinPublishingConnected: boolean;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearError, setClearError] = useState("");
  const [detailedReportKey, setDetailedReportKey] = useState<string | null>(null);
  const [openedDraftKey, setOpenedDraftKey] = useState<string | null>(null);
  const summary = result.intelligence.reportSummary;
  const progress = result.recommendationProgress ?? {};
  const isDraft = result.source === "base_resume_draft";
  const resultKey = result.analysisId ?? result.intelligence.generatedAt;
  const evidenceFreshness = result.evidenceFreshness ?? UNKNOWN_LINKEDIN_EVIDENCE_FRESHNESS;
  const readOnlyReason = linkedInReadOnlyReason(evidenceFreshness);
  const freshnessHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousResultKeyRef = useRef(resultKey);
  const coachSteps = result.intelligence.coach?.steps ?? [];
  const reviewedCoachCount = coachSteps.filter((step) => Boolean(result.coachStepProgress?.[step.id])).length;
  const coachReviewComplete = coachSteps.length > 0 && reviewedCoachCount === coachSteps.length;
  const showOutcomeWorkspace = !result.intelligence.coach || coachReviewComplete || detailedReportKey === resultKey;
  const showCoachReport = Boolean(result.intelligence.coach)
    && (!isDraft || reviewedCoachCount > 0 || openedDraftKey === resultKey);
  const unresolvedIndex = result.intelligence.recommendations.findIndex((item) => (progress[item.id]?.status ?? "pending") === "pending");
  const primaryIndex = unresolvedIndex >= 0 ? unresolvedIndex : 0;
  const primaryRecommendation = result.intelligence.recommendations[primaryIndex] ?? null;
  const remainingRecommendations = result.intelligence.recommendations.filter((_, index) => index !== primaryIndex);
  const appliedCount = Object.values(progress).filter((item) => item.status === "applied").length;
  const resumeReviewHref = result.analysisId
    ? `/dashboard/builder?panel=review&source=linkedin&linkedinAnalysisId=${encodeURIComponent(result.analysisId)}&linkedinStep=resume-match`
    : "/dashboard/builder?panel=review&source=linkedin";

  useEffect(() => {
    if (previousResultKeyRef.current === resultKey) return;
    previousResultKeyRef.current = resultKey;
    if (!readOnlyReason) return;
    window.requestAnimationFrame(() => {
      freshnessHeadingRef.current?.focus({ preventScroll: false });
    });
  }, [readOnlyReason, resultKey]);

  function openDraftReview() {
    setOpenedDraftKey(resultKey);
    window.requestAnimationFrame(() => {
      document.getElementById("linkedin-guided-review")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    });
  }

  return (
    <div className="space-y-10">
      <JourneySteps activeStep={coachReviewComplete ? 3 : 2} />

      {readOnlyReason && (
        <LinkedInFreshnessNotice
          headingRef={freshnessHeadingRef}
          freshness={evidenceFreshness}
          analyzedAt={result.analyzedAt ?? result.intelligence.generatedAt}
          onReanalyze={onReset}
        />
      )}

      {!result.analysisId && (
        <Alert tone="warning" title="Temporary report — not saved">
          TalentLaunch completed the analysis, but report storage was unavailable. Review or copy the suggestions now, then re-analyze to save progress, email a checklist, or hand this report to Resume Builder.
        </Alert>
      )}

      {(isDraft || showOutcomeWorkspace) && (isDraft ? (
        <section
          data-testid="linkedin-result-overview"
          className="grid gap-6 border-y border-ui bg-surface py-6 lg:grid-cols-[10rem_minmax(0,1fr)_minmax(17rem,0.55fr)] lg:items-center"
          aria-labelledby="linkedin-result-heading"
        >
          <div className="flex justify-center lg:justify-start">
            <div data-testid="linkedin-unverified-score" className="flex h-32 w-32 flex-col items-center justify-center rounded-full border border-dashed border-ui-strong bg-surface-raised text-center">
              <SearchCheck className="h-6 w-6 text-brand-light" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-foreground">Not checked</p>
              <p className="mt-0.5 text-[11px] text-subtle">Profile text needed</p>
            </div>
          </div>
          <div className="min-w-0 text-center lg:text-left">
            <p className="text-xs font-medium text-brand-light">Your link is saved</p>
            <h2 id="linkedin-result-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">We haven&apos;t checked your LinkedIn profile yet</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              A profile link does not include the words, jobs, or skills shown on LinkedIn. We prepared optional starter suggestions from your saved Resume, but they are not a score or scan of your current profile.
            </p>
            <ul className="mt-4 grid gap-2 text-left text-xs text-muted sm:grid-cols-3" aria-label="LinkedIn profile check status">
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-success-light" aria-hidden="true" /> Profile link saved</li>
              <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-success-light" aria-hidden="true" /> Starter suggestions ready</li>
              <li className="flex items-center gap-2"><CircleHelp className="h-3.5 w-3.5 text-warning-light" aria-hidden="true" /> Current profile not checked</li>
            </ul>
          </div>
          <div className="border-t border-ui pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <p className="text-xs font-medium text-subtle">Recommended next step</p>
            <p className="mt-1 text-sm font-semibold text-foreground">Check what recruiters see now</p>
            <p className="mt-1 text-xs leading-5 text-muted">Paste your visible profile text once. It usually takes about two minutes and gives you a real profile review.</p>
            <Button variant="primary" onClick={onImportCurrentProfile} className="mt-4 w-full">
              Check my current profile
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" onClick={openDraftReview} className="mt-2 w-full">
              Review starter suggestions
            </Button>
          </div>
        </section>
      ) : (
        <section data-testid="linkedin-result-overview" className="grid gap-6 border-y border-ui bg-surface py-6 lg:grid-cols-[10rem_minmax(0,1fr)_minmax(17rem,0.55fr)] lg:items-center" aria-labelledby="linkedin-result-heading">
          <div className="flex justify-center lg:justify-start">
            <ScoreGauge value={result.score} />
          </div>
          <div className="min-w-0 text-center lg:text-left">
            <p className="text-xs font-medium text-brand-light">LinkedIn profile score</p>
            <h2 id="linkedin-result-heading" className="mt-1 text-xl font-semibold text-foreground sm:text-2xl">{summary?.label ?? result.verdict}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{summary?.explanation ?? "Review the grounded improvements below, starting with the highest-impact unresolved item."}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2 lg:justify-start">
              <StatusBadge tone="info">{sourceLabel(result.source)}</StatusBadge>
              <StatusBadge tone="success">Profile content checked</StatusBadge>
              {result.intelligence.corroboration && (
                <StatusBadge tone={corroborationMeasured(result.intelligence.corroboration) && result.intelligence.corroboration.score >= 0.75 ? "success" : "neutral"}>
                  {corroborationMeasured(result.intelligence.corroboration)
                    ? "Compared with connected work"
                    : "Connected work not compared"}
                </StatusBadge>
              )}
              {appliedCount > 0 && <StatusBadge tone="success">{appliedCount} marked applied</StatusBadge>}
            </div>
            <p className="mt-3 text-xs text-subtle">TalentLaunch diagnostic, not an official LinkedIn score or a guarantee of search position.</p>
          </div>
          <div className="border-t border-ui pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <p className="text-xs font-medium text-subtle">Start here</p>
            <p className="mt-1 text-sm font-semibold text-foreground">Review one suggestion at a time</p>
            <p className="mt-1 text-xs leading-5 text-muted">For each suggestion, choose whether to keep it, add it to your checklist, or ask for clarification.</p>
            <a href="#linkedin-guided-review" className={buttonStyles({ variant: "primary", className: "mt-4 w-full" })}>
              Start review
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </section>
      ))}

      {result.generation?.warning && <Alert tone="warning">{result.generation.warning}</Alert>}

      {result.intelligence.coach && showCoachReport && (
        <div id="linkedin-guided-review" className="scroll-mt-24">
          <LinkedInCoachReport
            key={result.analysisId ?? result.intelligence.generatedAt}
            steps={result.intelligence.coach.steps}
            source={result.source}
            stepProgress={result.coachStepProgress}
            targetPosition={result.intelligence.coach.targetPosition}
            competencies={result.intelligence.coach.competencies}
            profilePhotoPreviewUrl={profilePhotoPreviewUrl}
            bannerPreviewUrl={bannerPreviewUrl}
            verifiedEmail={verifiedEmail}
            emailDelivery={result.coachEmailDelivery}
            resumeReviewHref={resumeReviewHref}
            readOnlyReason={readOnlyReason}
            onReanalyze={onReset}
            onDecision={result.analysisId && evidenceFreshness.actionable ? onUpdateCoachStepDecision : undefined}
            onSendChecklistEmail={result.analysisId && evidenceFreshness.actionable ? onSendChecklistEmail : undefined}
          />
        </div>
      )}
      {!result.intelligence.coach && (
        <Card as="section" className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6" aria-labelledby="linkedin-coach-upgrade-heading">
          <div>
            <h2 id="linkedin-coach-upgrade-heading" className="text-base font-semibold text-foreground">Run a fresh guided coach review</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">This saved analysis predates the step-by-step coach. Re-analyze member-provided evidence to add target context, visual checks, and the full guided report.</p>
          </div>
          <Button variant="primary" onClick={onReset} className="w-full sm:w-auto">Start fresh review</Button>
        </Card>
      )}

      {!showOutcomeWorkspace && (!isDraft || showCoachReport) && (
        <Card as="section" className="flex flex-col gap-4 border-brand/25 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6" aria-labelledby="linkedin-details-gate-heading">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-brand-light">Keep the review focused</p>
            <h2 id="linkedin-details-gate-heading" className="mt-1 text-base font-semibold text-foreground">Finish the guided review before opening the full report</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
              You have reviewed {reviewedCoachCount} of {coachSteps.length} suggestions. The detailed score breakdown, rewrites, and supporting diagnostics stay out of the way until you finish or choose to open them now.
            </p>
          </div>
          <Button variant="secondary" onClick={() => setDetailedReportKey(resultKey)} className="w-full sm:w-auto">
            Show full report now
          </Button>
        </Card>
      )}

      {showOutcomeWorkspace && (
        <>
      <ProfileUnderstanding result={result} />

      {!isDraft && primaryRecommendation && (
        <PrimaryRecommendation
          recommendation={primaryRecommendation}
          position={primaryIndex + 1}
          status={progress[primaryRecommendation.id]?.status ?? "pending"}
          canUpdate={Boolean(result.analysisId) && evidenceFreshness.actionable}
          readOnlyReason={readOnlyReason}
          onUpdate={onUpdateRecommendation}
        />
      )}

      <RewriteWorkspace result={result} readOnly={Boolean(readOnlyReason)} />

      <section id="linkedin-verify" className="grid gap-5 border-y border-ui bg-surface py-6 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center" aria-labelledby="linkedin-verify-heading">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
          <RefreshCw className="h-5 w-5" />
        </span>
        <div>
          <h2 id="linkedin-verify-heading" className="text-base font-semibold text-foreground">{isDraft ? "Verify the plan" : "Re-measure the improvement"}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            {isDraft
              ? "Compare every selected proposal with your live LinkedIn profile before editing it. Import a fresh PDF, data export, or guided copy when you want a measured profile audit."
              : "Apply approved wording on LinkedIn yourself, then provide a fresh PDF, data export, or guided copy. The measured score changes only after fresh LinkedIn evidence confirms the improvement."}
          </p>
        </div>
        <div className={cn("grid w-full gap-2 md:w-auto md:grid-cols-1", !readOnlyReason && "sm:grid-cols-2")}>
          {!readOnlyReason && (
            <Link href={resumeReviewHref} className={buttonStyles({ variant: "secondary", className: "w-full" })}>
              <FileEdit className="h-4 w-4" aria-hidden="true" />
              Review Resume evidence
            </Link>
          )}
          <Button variant="primary" onClick={onReset} className="w-full">
            Re-analyze profile
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </section>

      {!isDraft && <section aria-labelledby="linkedin-supporting-heading">
        <div>
          <h2 id="linkedin-supporting-heading" className="text-lg font-semibold text-foreground">Supporting detail</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Open deeper diagnostics only when you need to understand or verify a recommendation.</p>
        </div>
        <div className="mt-4 border-y border-ui">
          <Disclosure title="Priority improvement roadmap" description={`${result.intelligence.recommendations.length} recommendations ranked by available score impact`}>
            {summary && (
              <ReportSummary
                summary={summary}
                confidence={result.intelligence.confidence}
                corroboration={result.intelligence.corroboration}
              />
            )}
            {summary && <PathToTarget summary={summary} currentScore={result.score} />}
            <Recommendations
              recommendations={remainingRecommendations}
              progress={progress}
              canUpdate={Boolean(result.analysisId) && evidenceFreshness.actionable}
              readOnlyReason={readOnlyReason}
              onUpdate={onUpdateRecommendation}
              startIndex={primaryIndex === 0 ? 2 : 1}
            />
          </Disclosure>

          <Disclosure title="Diagnostics and supporting evidence" description="Score dimensions, profile differences, skills, structure, and optimization checklist">
            <IntelligenceScores intelligence={result.intelligence} />
            <ProfileSignals intelligence={result.intelligence} />

            {result.intelligence.comparison.length > 0 && <ProfileDifferences intelligence={result.intelligence} />}
            <SkillVerification intelligence={result.intelligence} />
            {result.checks && result.checks.length > 0 && <ProfileStructure checks={result.checks} />}

            <section aria-labelledby="linkedin-checklist-heading">
              <h3 id="linkedin-checklist-heading" className="text-sm font-semibold text-foreground">Optimization checklist</h3>
              <div className="mt-3 divide-y divide-ui border-y border-ui">
                {result.checklist.map((item, index) => <ChecklistRow key={`${item.section}-${index}`} item={item} readOnly={Boolean(readOnlyReason)} />)}
              </div>
            </section>
          </Disclosure>

          {history.length > 0 && (
            <Disclosure title="Analysis history" description="Compare fresh imports and confirm which measured signals changed">
              <AnalysisHistory history={history} current={result} onSelect={onSelectHistory} />
            </Disclosure>
          )}

          <Disclosure lazy title="Optional publishing tools" description="Draft a professional post from evidence-backed work after the profile review is complete">
            {readOnlyReason ? (
              <p className="text-sm leading-6 text-muted">Re-analyze with current evidence before creating a post from this report.</p>
            ) : (
              <LinkedInContentStudio
                key={resultKey}
                ideas={result.post_ideas ?? []}
                identityConnected={linkedinConnected}
                initialConnected={linkedinPublishingConnected}
                onDisconnected={onLinkedInDisconnected}
                evidence={[
                  ...result.intelligence.skills.verified,
                  ...result.intelligence.skills.partiallyVerified,
                  ...result.intelligence.profile.sections.projects.evidence.slice(0, 3),
                ]}
              />
            )}
          </Disclosure>

          {history.length > 0 && (
            <Disclosure title="Saved analysis controls" description="Clear stored LinkedIn analysis history from TalentLaunch">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="danger"
                  onClick={async () => {
                    if (!confirmClear) {
                      setConfirmClear(true);
                      return;
                    }
                    try {
                      await onClear();
                    } catch (clearActionError) {
                      setClearError(clearActionError instanceof Error ? clearActionError.message : "Could not clear the saved analysis.");
                    }
                  }}
                >
                  {confirmClear ? "Confirm clear" : "Clear saved analysis"}
                </Button>
                {confirmClear && <Button variant="ghost" onClick={() => setConfirmClear(false)}>Cancel</Button>}
                <span className="sr-only" role="status" aria-live="polite">{confirmClear ? "Confirm clearing saved LinkedIn analysis or cancel." : ""}</span>
              </div>
              {clearError && <Alert tone="danger" className="mt-3">{clearError}</Alert>}
            </Disclosure>
          )}
        </div>
      </section>}

      <p className="text-xs leading-5 text-subtle">
        Sync policy: review required. TalentLaunch never overwrites your Base Resume or LinkedIn profile automatically. Recommendation progress records your review state only; it does not confirm that LinkedIn was changed.
      </p>
        </>
      )}
    </div>
  );
}

function ProfileUnderstanding({ result }: { result: LinkedInAnalysisResult }) {
  const profile = result.intelligence.profile;
  const isDraft = result.source === "base_resume_draft";
  const positions = result.sourceDetails?.positions ?? profile.sections.experience.count;
  const skills = result.sourceDetails?.skills ?? profile.skills.length;
  const projects = result.sourceDetails?.projects ?? profile.sections.projects.count;
  return (
    <section aria-labelledby="linkedin-understood-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="linkedin-understood-heading" className="text-lg font-semibold text-foreground">What TalentLaunch understood</h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            {isDraft
              ? "Confirm this Resume-derived planning draft against your current LinkedIn profile."
              : "Confirm the imported profile before relying on its recommendations."}
          </p>
        </div>
        <p className="text-xs text-subtle">Analyzed {formatAnalysisDate(result.analyzedAt ?? result.intelligence.generatedAt)}</p>
      </div>

      <Card className="mt-4 grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true"><ContactRound className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-subtle">{isDraft ? "Proposed identity" : "Imported identity"}</p>
              <p className="mt-1 truncate text-sm font-semibold text-foreground">{profile.name ?? "Name not detected"}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{profile.headline ?? "No headline detected"}</p>
            </div>
          </div>
          <div className="mt-5 border-t border-ui pt-4">
            <p className="text-xs font-medium text-subtle">About section</p>
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-muted">{profile.about ?? "No About section was detected in the imported evidence."}</p>
          </div>
        </div>
        <dl className="grid grid-cols-3 border-t border-ui bg-surface-raised lg:grid-cols-1 lg:border-l lg:border-t-0">
          <EvidenceCount label="Experience" value={positions} detail="roles detected" />
          <EvidenceCount label="Skills" value={skills} detail="skills detected" />
          <EvidenceCount label="Projects" value={projects} detail="projects detected" />
        </dl>
      </Card>
      <p className="mt-2 text-xs leading-5 text-subtle">
        Detected counts reflect available import data. Source confidence measures only how the LinkedIn evidence was supplied. Resume overlap is a consistency signal; skill support requires separately connected, inspectable GitHub, Project Library, or analyzed portfolio evidence. Neither measure certifies every profile statement.
      </p>
    </section>
  );
}

function EvidenceCount({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className="min-w-0 border-r border-ui p-4 last:border-r-0 lg:border-b lg:border-r-0 lg:last:border-b-0">
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</dd>
      <dd className="mt-0.5 text-xs text-muted">{detail}</dd>
    </div>
  );
}

function PrimaryRecommendation({
  recommendation,
  position,
  status,
  canUpdate,
  readOnlyReason,
  onUpdate,
}: {
  recommendation: LinkedInRecommendation;
  position: number;
  status: RecommendationStatus;
  canUpdate: boolean;
  readOnlyReason: string | null;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
}) {
  return (
    <section id="linkedin-primary-improvement" className="scroll-mt-24" aria-labelledby="linkedin-primary-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="linkedin-primary-heading" className="text-lg font-semibold text-foreground">Highest-impact improvement</h2>
          <p className="mt-1 text-sm leading-6 text-muted">Start here, then re-measure the result with fresh LinkedIn evidence.</p>
        </div>
        <StatusBadge tone={recommendation.priority === "high" ? "danger" : recommendation.priority === "medium" ? "warning" : "neutral"}>{recommendation.priority} priority</StatusBadge>
      </div>

      <Card as="article" className="mt-4 overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-ui p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="flex min-w-0 gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-brand/35 bg-brand/10 text-xs font-semibold tabular-nums text-brand-light">{position}</span>
            <div>
              <h3 className="text-base font-semibold text-foreground">{recommendation.title}</h3>
              <p className="mt-1 text-sm leading-6 text-muted">{recommendation.what}</p>
            </div>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="text-lg font-semibold tabular-nums text-success-light">Up to +{recommendation.scoreImpact}</p>
            <p className="text-xs text-subtle">available points</p>
          </div>
        </div>
        <dl className="grid md:grid-cols-3">
          <RecommendationDetail label="Why it matters" value={recommendation.why} />
          <RecommendationDetail label="Evidence" value={recommendation.evidence} />
          <RecommendationDetail label="How to act" value={recommendation.how} />
        </dl>
        {recommendation.requiresClarification && (
          <Alert tone="warning" className="m-5 sm:m-6">Confirm the missing fact before applying this suggestion.</Alert>
        )}
        <div className="border-t border-ui bg-surface-raised p-4 sm:px-6">
          <RecommendationActions recommendationId={recommendation.id} status={status} canUpdate={canUpdate} readOnlyReason={readOnlyReason} onUpdate={onUpdate} />
        </div>
      </Card>
    </section>
  );
}

function RecommendationDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-ui p-5 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
      <dt className="text-xs font-medium text-subtle">{label}</dt>
      <dd className="mt-2 text-sm leading-6 text-muted">{value}</dd>
    </div>
  );
}

type RewriteItem = {
  id: string;
  label: string;
  before: string;
  after: string;
  note?: string;
  limit?: number;
  multiline?: boolean;
  suggestionId?: string;
};

function RewriteWorkspace({ result, readOnly }: { result: LinkedInAnalysisResult; readOnly: boolean }) {
  const isDraft = result.source === "base_resume_draft";
  const rewrites: RewriteItem[] = [
    {
      id: "headline",
      label: "Headline",
      before: result.intelligence.profile.headline ?? "No headline detected",
      after: result.suggested_headline,
      limit: 220,
      suggestionId: result.analysisId ? `${result.analysisId}:headline` : undefined,
    },
    {
      id: "about",
      label: "About",
      before: result.intelligence.profile.about ?? "No About section detected",
      after: result.suggested_about,
      multiline: true,
      suggestionId: result.analysisId ? `${result.analysisId}:about` : undefined,
    },
    ...(result.experience_rewrites ?? []).map((item, index) => ({
      id: `experience-${index}`,
      label: `Experience ${index + 1}`,
      before: item.source,
      after: item.rewrite,
      note: item.reason,
      multiline: true,
      suggestionId: result.analysisId ? `${result.analysisId}:experience:${index}` : undefined,
    })),
  ].filter((item) => item.after.trim().length > 0);
  const [activeId, setActiveId] = useState(rewrites[0]?.id ?? "");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const active = rewrites.find((item) => item.id === activeId) ?? rewrites[0];

  if (!active) return null;

  const focusRewriteTab = (index: number) => {
    const next = rewrites[index];
    if (!next) return;
    setActiveId(next.id);
    tabRefs.current[next.id]?.focus();
  };

  const handleRewriteTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % rewrites.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + rewrites.length) % rewrites.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = rewrites.length - 1;
    if (nextIndex == null) return;
    event.preventDefault();
    focusRewriteTab(nextIndex);
  };

  return (
    <section aria-labelledby="linkedin-rewrites-heading">
      <div>
        <h2 id="linkedin-rewrites-heading" className="text-lg font-semibold text-foreground">Paste-ready profile improvements</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          {readOnly
            ? "Review the wording captured with this report. Re-analyze before editing, copying, or rating it."
            : "Review one section at a time. Edit the wording before copying it to LinkedIn."}
        </p>
      </div>

      <div className="mt-4 border-b border-ui" role="tablist" aria-label="Profile rewrite sections" aria-orientation="horizontal">
        <div className="flex gap-5 overflow-x-auto">
          {rewrites.map((item, index) => {
            const selected = item.id === active.id;
            return (
              <button
                key={item.id}
                id={`linkedin-rewrite-tab-${item.id}`}
                ref={(node) => {
                  tabRefs.current[item.id] = node;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`linkedin-rewrite-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveId(item.id)}
                onKeyDown={(event) => handleRewriteTabKeyDown(event, index)}
                className={cn("min-h-11 shrink-0 border-b-2 px-0.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none", selected ? "border-brand text-foreground" : "border-transparent text-muted hover:text-foreground")}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div id={`linkedin-rewrite-panel-${active.id}`} role="tabpanel" aria-labelledby={`linkedin-rewrite-tab-${active.id}`} className="mt-4">
        <RewriteComparison
          key={`${result.analysisId ?? result.intelligence.generatedAt}-${active.id}`}
          label={active.label}
          before={active.before}
          after={active.after}
          note={active.note}
          limit={active.limit}
          analysisId={result.analysisId}
          suggestionId={active.suggestionId}
          multiline={active.multiline}
          beforeLabel={isDraft ? "Resume-derived draft wording" : "Current LinkedIn wording"}
          readOnly={readOnly}
        />
      </div>
    </section>
  );
}

function Disclosure({ title, description, children, lazy = false }: { title: string; description: string; children: React.ReactNode; lazy?: boolean }) {
  const [hasOpened, setHasOpened] = useState(!lazy);
  return (
    <details className="group border-b border-ui last:border-b-0" onToggle={(event) => {
      if (event.currentTarget.open) setHasOpened(true);
    }}>
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/55 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-medium text-foreground">{title}</span>
          <span className="mt-1 block text-xs leading-5 text-muted">{description}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      {hasOpened && <div className="space-y-8 pb-6">{children}</div>}
    </details>
  );
}

function StatusBadge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "info" | "success" | "warning" | "danger" }) {
  const styles = {
    neutral: "border-ui bg-surface-raised text-muted",
    info: "border-info/30 bg-info/8 text-info-light",
    success: "border-success/30 bg-success/8 text-success-light",
    warning: "border-warning/30 bg-warning/8 text-warning-light",
    danger: "border-danger/30 bg-danger/8 text-danger-light",
  };
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium", styles[tone])}>{children}</span>;
}

function ReportSummary({
  summary,
  confidence,
  corroboration,
}: {
  summary: NonNullable<LinkedInIntelligence["reportSummary"]>;
  confidence: number;
  corroboration?: LinkedInIntelligence["corroboration"];
}) {
  return (
    <section aria-label="LinkedIn score summary" className="border-y border-ui py-4">
      <div className={cn("grid gap-4 sm:grid-cols-2", corroboration ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        <SummaryMetric icon={<TrendingUp className="h-4 w-4" />} label="Attainable after top fixes" value={`${summary.projectedScore}/100`} detail={`Up to +${summary.projectedGain} available points`} />
        <SummaryMetric icon={<ShieldCheck className="h-4 w-4" />} label="Scoring signals passed" value={`${summary.passedSignals}/${summary.totalSignals}`} detail="Quality checks passed" />
        <SummaryMetric icon={<SearchCheck className="h-4 w-4" />} label="Source confidence" value={`${Math.round(confidence * 100)}%`} detail="Strength of the import method only" />
        {corroboration && (
          <SummaryMetric
            icon={<FileCheck2 className="h-4 w-4" />}
            label="Cross-source skill support"
            value={corroborationMeasured(corroboration) ? `${Math.round(corroboration.score * 100)}%` : "Not measured"}
            detail={corroborationDetail(corroboration)}
          />
        )}
      </div>
      {summary.strengths.length > 0 && <p className="mt-4 text-xs text-muted">Strongest sections: <span className="text-foreground">{summary.strengths.join(", ")}</span></p>}
      <p className="mt-2 text-xs leading-5 text-subtle">{summary.methodology} {summary.disclaimer}</p>
    </section>
  );
}

function corroborationDetail(corroboration: NonNullable<LinkedInIntelligence["corroboration"]>): string {
  if (!corroboration.availableSources.length) return "No inspectable skill evidence connected";
  const labels: Record<(typeof corroboration.availableSources)[number], string> = {
    resume: "Resume",
    github: "GitHub",
    project_library: "Project Library",
    portfolio: "Portfolio",
  };
  const sourceNames = corroboration.availableSources.map((source) => labels[source]).join(" + ");
  if (!corroboration.profileSkillsCompared) return `${sourceNames} available; no profile skills to compare`;
  return `${corroboration.supportedProfileSkills}/${corroboration.profileSkillsCompared} profile skills supported by ${sourceNames}`;
}

function corroborationMeasured(corroboration: NonNullable<LinkedInIntelligence["corroboration"]>): boolean {
  return corroboration.availableSources.length > 0 && corroboration.profileSkillsCompared > 0;
}

function SummaryMetric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return (
    <div>
      <div className="flex items-center gap-2 text-xs text-muted"><span className="text-brand-light" aria-hidden="true">{icon}</span>{label}</div>
      <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>
      <p className="text-xs text-subtle">{detail}</p>
    </div>
  );
}

function PathToTarget({ summary, currentScore }: { summary: NonNullable<LinkedInIntelligence["reportSummary"]>; currentScore: number }) {
  const targetScore = summary.targetScore ?? 90;
  const pointsNeeded = summary.pointsNeeded ?? Math.max(0, targetScore - currentScore);
  const targetReached = summary.targetReached ?? currentScore >= targetScore;
  const targetPlan = summary.targetPlan ?? [];

  return (
    <section aria-labelledby="linkedin-target-heading">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h3 id="linkedin-target-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <TrendingUp className="h-4 w-4 text-success-light" aria-hidden="true" />
            Path to 90+
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-muted">The measured score changes only after a fresh LinkedIn PDF, data-export ZIP, or guided copy confirms the improvement.</p>
        </div>
        <p className="text-sm tabular-nums text-muted"><span className="font-semibold text-foreground">{currentScore}</span> / {targetScore}<span className="ml-2 text-xs text-subtle">{targetReached ? "Target reached in this import" : `${pointsNeeded} points remaining`}</span></p>
      </div>
      <Progress value={Math.min(currentScore, targetScore)} max={targetScore} ariaLabel="Progress toward a 90 point LinkedIn score" className="mt-3" />

      {targetReached ? (
        <div className="mt-4 flex items-start gap-2 text-sm text-success-light">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>90+ was measured in this import. Keep the profile current and re-analyze after meaningful career changes.</p>
        </div>
      ) : targetPlan.length ? (
        <ol className="mt-4 divide-y divide-ui border-y border-ui">
          {targetPlan.map((step, index) => (
            <li key={step.checkId} className="grid gap-3 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
              <span className="flex h-6 w-6 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs tabular-nums text-muted">{index + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{step.title}</p>
                <p className="mt-1 text-xs leading-5 text-muted">{step.action}</p>
                <p className="mt-2 text-xs text-subtle">Evidence: {step.evidence}</p>
                <p className="mt-1 text-xs text-brand-light">Verify: {step.verification}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs font-medium tabular-nums text-success-light">Up to +{step.points}</p>
                <p className="mt-1 text-xs tabular-nums text-subtle">Projects to {step.projectedScore}/100</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-muted">Run a fresh analysis to generate the shortest measured path to 90+.</p>
      )}
    </section>
  );
}

function Recommendations({
  recommendations,
  progress,
  canUpdate,
  readOnlyReason,
  onUpdate,
  startIndex,
}: {
  recommendations: LinkedInIntelligence["recommendations"];
  progress: NonNullable<LinkedInAnalysisResult["recommendationProgress"]>;
  canUpdate: boolean;
  readOnlyReason: string | null;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
  startIndex: number;
}) {
  if (!recommendations.length) return <p className="text-sm text-muted">No additional recommendations are waiting for review.</p>;
  return (
    <section aria-labelledby="linkedin-remaining-recommendations">
      <h3 id="linkedin-remaining-recommendations" className="text-sm font-semibold text-foreground">Remaining recommendations</h3>
      <p className="mt-1 text-xs leading-5 text-muted">Estimated impact updates only after a fresh analysis verifies the change.</p>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {recommendations.map((item, index) => {
          const status = progress[item.id]?.status ?? "pending";
          return (
            <article key={item.id} className="py-5">
              <div className="flex flex-wrap items-start gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md border border-ui bg-surface-raised text-xs tabular-nums text-muted">{startIndex + index}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-medium text-foreground">{item.title}</h4>
                    <StatusBadge tone={item.priority === "high" ? "danger" : item.priority === "medium" ? "warning" : "neutral"}>{item.priority}</StatusBadge>
                    {status !== "pending" && <StatusBadge tone={status === "applied" ? "success" : "neutral"}>{status.replaceAll("_", " ")}</StatusBadge>}
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted">{item.what}</p>
                </div>
                <p className="text-xs font-medium tabular-nums text-success-light">Up to +{item.scoreImpact} pts</p>
              </div>
              <dl className="mt-4 grid gap-4 text-xs sm:grid-cols-3">
                <div><dt className="font-medium text-subtle">Why</dt><dd className="mt-1 leading-5 text-muted">{item.why}</dd></div>
                <div><dt className="font-medium text-subtle">Evidence</dt><dd className="mt-1 leading-5 text-muted">{item.evidence}</dd></div>
                <div><dt className="font-medium text-subtle">How</dt><dd className="mt-1 leading-5 text-muted">{item.how}</dd></div>
              </dl>
              {item.requiresClarification && <Alert tone="warning" className="mt-4">Confirm the missing fact before applying this suggestion.</Alert>}
              <div className="mt-4 border-t border-ui pt-3"><RecommendationActions recommendationId={item.id} status={status} canUpdate={canUpdate} readOnlyReason={readOnlyReason} onUpdate={onUpdate} /></div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function RecommendationActions({ recommendationId, status, canUpdate, readOnlyReason, onUpdate }: {
  recommendationId: string;
  status: RecommendationStatus;
  canUpdate: boolean;
  readOnlyReason: string | null;
  onUpdate: (recommendationId: string, status: RecommendationStatus) => Promise<void>;
}) {
  const [updating, setUpdating] = useState<RecommendationStatus | null>(null);
  const [error, setError] = useState("");
  if (!canUpdate) return <p className="text-xs leading-5 text-subtle">{readOnlyReason ?? "Progress is available after this analysis is saved."}</p>;

  const actions = [
    ["applied", Check, "Mark applied"],
    ["needs_clarification", CircleHelp, "Needs clarification"],
    ["dismissed", X, "Dismiss"],
  ] as const;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {actions.map(([nextStatus, Icon, label]) => (
          <Button
            key={nextStatus}
            type="button"
            variant={nextStatus === "applied" ? "primary" : "secondary"}
            size="sm"
            pending={updating === nextStatus}
            aria-pressed={status === nextStatus}
            onClick={async () => {
              setUpdating(nextStatus);
              setError("");
              try {
                await onUpdate(recommendationId, status === nextStatus ? "pending" : nextStatus);
              } catch (updateError) {
                setError(updateError instanceof Error ? updateError.message : "Could not update progress.");
              } finally {
                setUpdating(null);
              }
            }}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {status === nextStatus ? `${label}: selected` : label}
          </Button>
        ))}
      </div>
      <span className="sr-only" role="status" aria-live="polite">{status === "pending" ? "" : `Recommendation status: ${status.replaceAll("_", " ")}.`}</span>
      {error && <Alert tone="danger" className="mt-3">{error}</Alert>}
    </div>
  );
}

function IntelligenceScores({ intelligence }: { intelligence: LinkedInIntelligence }) {
  return (
    <section aria-labelledby="linkedin-score-dimensions">
      <h3 id="linkedin-score-dimensions" className="text-sm font-semibold text-foreground">Score dimensions</h3>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {intelligence.scores.map((score) => (
          <article key={score.id} className="grid gap-3 py-4 sm:grid-cols-[12rem_minmax(0,1fr)_5rem] sm:items-center" title={score.why}>
            <div>
              <h3 className="text-sm font-medium text-foreground">{score.label}</h3>
              <p className="mt-1 text-xs text-subtle">{score.what}</p>
            </div>
            <div>
              <Progress value={score.score} ariaLabel={`${score.label} score`} />
              <p className="mt-2 text-xs leading-5 text-muted">Evidence: {score.evidence}</p>
              <p className="mt-1 text-xs text-success-light">{score.expectedImprovement}</p>
            </div>
            <span className="text-left text-xl font-semibold tabular-nums text-foreground sm:text-right">{score.score}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

function SkillVerification({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const groups = [
    ["Verified by 2+ work artifacts", intelligence.skills.verified, "success"],
    ["Supported by 1 work artifact", intelligence.skills.partiallyVerified, "info"],
    ["Resume claim missing from LinkedIn", intelligence.skills.resumeOnly, "warning"],
    ["LinkedIn claim needing proof", intelligence.skills.linkedinOnly, "neutral"],
  ] as const;
  return (
    <section aria-labelledby="linkedin-skill-verification">
      <h3 id="linkedin-skill-verification" className="text-sm font-semibold text-foreground">Skill verification</h3>
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        {groups.map(([label, values, tone]) => (
          <div key={label}>
            <p className="text-xs text-subtle">{label}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {values.length ? values.slice(0, 12).map((value) => <StatusBadge key={value} tone={tone}>{value}</StatusBadge>) : <span className="text-xs text-subtle">None detected</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function ProfileSignals({ intelligence }: { intelligence: LinkedInIntelligence }) {
  const profile = intelligence.profile;
  const relevantMissing = intelligence.missingSections.filter((section) => ["experience", "education", "skills", "projects", "featured", "certifications", "recommendations"].includes(section));
  const coreGapCount = [
    !profile.sections.experience.present,
    !profile.sections.education.present,
    profile.sections.skills.count < 3,
    !profile.sections.projects.present && !profile.sections.featured.present,
  ].filter(Boolean).length;
  return (
    <section aria-labelledby="linkedin-profile-signals">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="linkedin-profile-signals" className="text-sm font-semibold text-foreground">Profile completeness signals</h3>
          <p className="mt-1 text-xs leading-5 text-muted">A connected LinkedIn photo can verify current photo presence. Profile text may report other visual settings; a separate upload checks only the file and does not prove it is published on LinkedIn.</p>
        </div>
        <StatusBadge tone={coreGapCount ? "warning" : "success"}>{coreGapCount} core gap(s)</StatusBadge>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <StatusBadge tone={profile.signals.profilePicture === "present" ? "success" : profile.signals.profilePicture === "missing" ? "warning" : "neutral"}>Profile picture: {profile.signals.profilePicture}</StatusBadge>
        <StatusBadge tone={profile.signals.banner === "present" ? "success" : profile.signals.banner === "missing" ? "warning" : "neutral"}>Banner: {profile.signals.banner}</StatusBadge>
        {relevantMissing.map((section) => <StatusBadge key={section} tone="warning">Not detected: {section.replaceAll("_", " ")}</StatusBadge>)}
      </div>
      {(intelligence.targetKeywords.present.length > 0 || intelligence.targetKeywords.missing.length > 0) && (
        <div className="mt-4 border-t border-ui pt-3">
          <p className="text-xs font-medium text-subtle">Evidence-backed skill coverage</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {intelligence.targetKeywords.present.slice(0, 10).map((keyword) => <StatusBadge key={`present-${keyword}`} tone="success">{keyword}</StatusBadge>)}
            {intelligence.targetKeywords.missing.slice(0, 10).map((keyword) => <StatusBadge key={`missing-${keyword}`} tone="warning">Missing {keyword}</StatusBadge>)}
          </div>
        </div>
      )}
    </section>
  );
}

function ProfileDifferences({ intelligence }: { intelligence: LinkedInIntelligence }) {
  return (
    <section aria-labelledby="linkedin-profile-differences">
      <h3 id="linkedin-profile-differences" className="text-sm font-semibold text-foreground">Resume and LinkedIn differences</h3>
      <p className="mt-1 text-xs leading-5 text-muted">Review every difference before changing either source.</p>
      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {intelligence.comparison.slice(0, 10).map((item) => (
          <article key={item.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{comparisonLabel(item.kind)}</span>
              <StatusBadge tone={item.severity === "high" ? "danger" : item.severity === "medium" ? "warning" : "neutral"}>{item.severity}</StatusBadge>
            </div>
            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
              <div><p className="font-medium text-subtle">Base Resume</p><p className="mt-1 leading-5 text-muted">{item.resumeValue}</p></div>
              <div><p className="font-medium text-subtle">LinkedIn</p><p className="mt-1 leading-5 text-muted">{item.linkedinValue ?? "Not detected"}</p></div>
            </div>
            <p className="mt-3 text-xs leading-5 text-muted">{item.explanation}</p>
            <p className="mt-1 text-xs text-brand-light">{item.suggestedAction}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProfileStructure({ checks }: { checks: NonNullable<LinkedInAnalysisResult["checks"]> }) {
  return (
    <section aria-labelledby="linkedin-profile-structure">
      <h3 id="linkedin-profile-structure" className="text-sm font-semibold text-foreground">Profile structure</h3>
      <ul className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {checks.map((check) => (
          <li key={check.id} className="flex items-start gap-2 text-sm">
            {check.passed ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-light" aria-hidden="true" /> : <CircleHelp className="mt-0.5 h-4 w-4 shrink-0 text-warning-light" aria-hidden="true" />}
            <span className={check.passed ? "text-muted" : "text-warning-light"}>
              {check.label}
              {typeof check.earned === "number" && typeof check.max === "number" && <span className="ml-1 text-xs text-subtle">{check.earned}/{check.max} pts</span>}
              {check.evidence && <span className="mt-1 block text-xs leading-5 text-subtle">Evidence: {check.evidence}</span>}
              {check.detail && <span className="mt-1 block text-xs leading-5 text-muted">{check.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnalysisHistory({ history, current, onSelect }: { history: LinkedInAnalysisResult[]; current: LinkedInAnalysisResult; onSelect: (analysis: LinkedInAnalysisResult) => void }) {
  if (!history.length) return <p className="text-sm text-muted">No saved analyses are available yet.</p>;
  const currentIndex = current.analysisId
    ? history.findIndex((item) => item.analysisId === current.analysisId)
    : -1;
  const previous = currentIndex >= 0 ? history[currentIndex + 1] ?? null : null;
  const previousIsComparable = previous ? areLinkedInAnalysisScoresComparable(current, previous) : false;
  const previousSections = new Map((previousIsComparable ? previous?.intelligence.sectionScores ?? [] : []).map((section) => [section.section, section.score]));

  return (
    <section aria-labelledby="linkedin-analysis-history">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="linkedin-analysis-history" className="flex items-center gap-2 text-sm font-semibold text-foreground"><History className="h-4 w-4 text-brand-light" aria-hidden="true" />Analysis history</h3>
          <p className="mt-1 text-xs leading-5 text-muted">Re-analyze after editing LinkedIn to measure which section scores changed.</p>
        </div>
        {previous && previousIsComparable && <span className={cn("text-sm font-medium tabular-nums", current.score >= previous.score ? "text-success-light" : "text-danger-light")}>{formatDelta(current.score - previous.score)} points since previous</span>}
      </div>

      {previous && !previousIsComparable && (
        <p className="mt-3 text-xs leading-5 text-subtle">Score deltas are hidden because the report mode or connected evidence changed between these analyses.</p>
      )}

      {previousIsComparable && current.intelligence.sectionScores?.length ? (
        <div className="mt-4 grid gap-x-5 gap-y-2 border-y border-ui py-3 sm:grid-cols-2 lg:grid-cols-3">
          {current.intelligence.sectionScores.map((section) => {
            const oldScore = previousSections.get(section.section);
            const delta = oldScore == null ? null : section.score - oldScore;
            return (
              <div key={section.section} className="flex items-center justify-between gap-3 text-xs">
                <span className="text-muted">{section.section}</span>
                <span className="tabular-nums text-foreground">{section.score}/{section.max}{delta != null && delta !== 0 ? <span className={cn("ml-1", delta > 0 ? "text-success-light" : "text-danger-light")}>{formatDelta(delta)}</span> : null}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="mt-3 divide-y divide-ui border-y border-ui">
        {history.map((analysis, index) => {
          const older = history[index + 1];
          const delta = older && areLinkedInAnalysisScoresComparable(analysis, older)
            ? analysis.score - older.score
            : null;
          const applied = Object.values(analysis.recommendationProgress ?? {}).filter((entry) => entry.status === "applied").length;
          const selected = Boolean(current.analysisId) && analysis.analysisId === current.analysisId;
          return (
            <div
              key={analysis.analysisId ?? `${analysis.intelligence.generatedAt}-${index}`}
              className="flex flex-wrap items-center gap-3 py-3 text-xs"
              aria-current={selected ? "true" : undefined}
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">{formatAnalysisDate(analysis.analyzedAt ?? analysis.intelligence.generatedAt)}</p>
                <p className="mt-0.5 text-subtle">
                  {sourceLabel(analysis.source)}
                  {applied ? ` - ${applied} applied` : ""}
                  {analysis.evidenceFreshness && !analysis.evidenceFreshness.actionable ? ` - ${analysis.evidenceFreshness.status.replaceAll("_", " ")}` : ""}
                </p>
              </div>
              <span className="text-base font-semibold tabular-nums text-foreground">{analysis.source === "base_resume_draft" ? "Not scored" : analysis.score}</span>
              {delta != null && delta !== 0 && <span className={cn("min-w-10 tabular-nums", delta > 0 ? "text-success-light" : "text-danger-light")}>{formatDelta(delta)}</span>}
              <Button type="button" variant="secondary" size="sm" disabled={selected} aria-current={selected ? "page" : undefined} onClick={() => onSelect(analysis)}>{selected ? "Viewing" : "Open"}</Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const priorityTone: Record<LinkedInChecklistItem["priority"], "danger" | "warning" | "neutral"> = {
  high: "danger",
  medium: "warning",
  low: "neutral",
};

function ChecklistRow({ item, readOnly }: { item: LinkedInChecklistItem; readOnly: boolean }) {
  return (
    <article className="py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">{item.section}</span>
        <StatusBadge tone={priorityTone[item.priority]}>{item.priority}</StatusBadge>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted">{item.issue}</p>
      <div className="mt-3 flex flex-col gap-3 border-t border-ui pt-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm leading-6 text-foreground">{item.suggestion}</p>
        {!readOnly && <CopyButton value={item.suggestion} label="Copy checklist suggestion" />}
      </div>
    </article>
  );
}

function RewriteComparison({ label, before, after, note, limit, analysisId, suggestionId, multiline, beforeLabel = "Current LinkedIn wording", readOnly = false }: {
  label: string;
  before: string;
  after: string;
  note?: string;
  limit?: number;
  analysisId?: string;
  suggestionId?: string;
  multiline?: boolean;
  beforeLabel?: string;
  readOnly?: boolean;
}) {
  const [draft, setDraft] = useState(after);
  const [editing, setEditing] = useState(false);
  return (
    <Card as="article" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui px-4 py-3 sm:px-5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{label}</h3>
          <p className="mt-0.5 text-xs text-subtle">Reviewable wording based on imported evidence</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {limit && <span className={cn("text-xs tabular-nums", draft.length > limit ? "text-danger-light" : "text-subtle")}>{draft.length}/{limit}</span>}
          {!readOnly && (
            <>
              <Button variant="secondary" size="sm" onClick={() => setEditing((current) => !current)}>
                <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                {editing ? "Done editing" : "Edit suggestion"}
              </Button>
              <CopyButton value={draft} label={`Copy ${label} suggestion`} />
            </>
          )}
        </div>
      </div>

      <div className="grid items-stretch md:grid-cols-[1fr_auto_1fr]">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-subtle">{beforeLabel}</p>
          <p className={cn("mt-2 text-sm text-muted", multiline && "leading-6")}>{before}</p>
        </div>
        <div className="flex items-center justify-center border-y border-ui px-3 py-2 md:border-x md:border-y-0" aria-hidden="true">
          <ArrowRight className="h-4 w-4 rotate-90 text-subtle md:rotate-0" />
        </div>
        <div className="bg-brand/5 p-4 sm:p-5">
          <p className="text-xs font-medium text-brand-light">Suggested wording</p>
          {editing ? (
            <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={multiline ? 10 : 4} maxLength={limit} className="mt-2 resize-y bg-control" aria-label={`Edit ${label} suggestion`} />
          ) : (
            <p className={cn("mt-2 text-sm text-foreground", multiline && "whitespace-pre-line leading-6")}>{draft}</p>
          )}
        </div>
      </div>

      <div className="border-t border-ui bg-surface-raised px-4 py-3 sm:px-5">
        {note && <p className="text-xs leading-5 text-muted">Why this is stronger: {note}</p>}
        <p className={cn("text-xs leading-5 text-subtle", note && "mt-1")}>Copying does not publish or change LinkedIn. Review the final wording in LinkedIn before saving it there.</p>
        {analysisId && suggestionId && !readOnly && <RewriteFeedback analysisId={analysisId} suggestionId={suggestionId} label={label} />}
        {readOnly && <p className="mt-1 text-xs leading-5 text-warning-light">Historical wording is read-only. Re-analyze with current evidence before using it.</p>}
      </div>
    </Card>
  );
}

function RewriteFeedback({ analysisId, suggestionId, label }: { analysisId: string; suggestionId: string; label: string }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [outcome, setOutcome] = useState<"accepted" | "rejected" | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(next: "accepted" | "rejected") {
    setSaving(true);
    const response = await authenticatedFetch("/api/v1/ai/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        feature: "linkedin_analyze",
        promptId: "linkedin.analyze",
        suggestionId,
        outcome: next,
        metadata: { analysisId, suggestionType: label.toLowerCase().replaceAll(" ", "_") },
      }),
    }).catch(() => null);
    if (response?.ok) setOutcome(next);
    setSaving(false);
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-subtle">
      <span role="status" aria-live="polite">{outcome ? "Feedback saved" : "Was this rewrite useful?"}</span>
      <Button type="button" variant="ghost" size="icon" aria-label={`Mark ${label} rewrite helpful`} aria-pressed={outcome === "accepted"} disabled={saving} onClick={() => submit("accepted")} className={outcome === "accepted" ? "text-success-light" : undefined}><ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /></Button>
      <Button type="button" variant="ghost" size="icon" aria-label={`Mark ${label} rewrite not useful`} aria-pressed={outcome === "rejected"} disabled={saving} onClick={() => submit("rejected")} className={outcome === "rejected" ? "text-danger-light" : undefined}><ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" /></Button>
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        }}
        aria-label={label}
      >
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <span className="sr-only" role="status" aria-live="polite">{copied ? `${label} copied.` : ""}</span>
    </>
  );
}

function formatAnalysisDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Saved analysis"
    : new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short",
      }).format(date);
}

function formatDelta(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function sourceLabel(source: LinkedInImportSource): string {
  return source === "data_export"
    ? "LinkedIn export imported"
    : source === "pdf"
      ? "Profile PDF imported"
      : source === "manual"
        ? "Profile text provided"
        : source === "base_resume_draft"
          ? "Starter Resume draft"
          : "LinkedIn connection";
}

function comparisonLabel(kind: LinkedInIntelligence["comparison"][number]["kind"]): string {
  return kind.split("_").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}
