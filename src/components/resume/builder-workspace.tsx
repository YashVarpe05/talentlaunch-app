"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/form";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileClock,
  FileText,
  Gauge,
  GripVertical,
  History,
  LoaderCircle,
  MoveDown,
  MoveUp,
  PenLine,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { DocumentEditor, type DocumentFocusRequest, type DocumentPageMetrics, type EditorAiPreset } from "./document-editor";
import { ResumeTemplatePreview } from "./resume-template-preview";
import { ResumeImprovementStudio } from "./resume-improvement-studio";
import { StructuredContentPanel, type StructuredContentSection } from "./structured-content-panel";
import { RoleDiscoveryPanel } from "./role-discovery-panel";
import { ResumeTailoringQueue } from "./resume-tailoring-queue";
import { DEFAULT_BUILDER_SETTINGS, RESUME_TEMPLATES, getResumeTemplate, normalizeBuilderSettings, type ResumeBuilderSettings } from "@/lib/resume-templates";
import { builderDocumentToMarkdown } from "@/lib/resume-builder-document";
import { buildResumeTemplateModel, type ResumeTemplateModel } from "@/lib/resume-template-model";
import { atsSafeBuilderSettings, estimateScorePath, evaluateAtsFormat, orderResumeSectionsForAts } from "@/lib/resume-builder-quality";
import { joinResumeMarkdown, resumeVariantFreshnessMessages, splitResumeMarkdown, type ResumeMarkdownSection, type ResumeVariantFreshness, type ResumeVariantRebaseChoice, type ResumeVariantRebaseConflict } from "@/lib/resume-variants";
import {
  applyResumeImprovementSuggestion,
  applyResumeImprovementSuggestionToDocument,
  buildResumeImprovementFocusTarget,
  improvementKindForRecommendation,
  selectResumeImprovementTarget,
  type ResumeImprovementSuggestion,
} from "@/lib/resume-improvement";
import { buildResumeImprovementPlan, type ResumeBuilderEvidenceContext, type ResumeImprovementPlan, type ResumeImprovementPlanItem } from "@/lib/resume-improvement-plan";
import type { IntelligenceRecommendation, ResumeIntelligenceReport } from "@/lib/resume-intelligence-types";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import type { ResumeExportVerification, ResumeExportVerificationBundle } from "@/lib/resume-export-verification";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import type { BuilderJobTarget } from "@/lib/role-discovery-contract";
import type { JobMatchIntelligence } from "@/lib/resume-job-intelligence";

type Variant = {
  id: string;
  name: string;
  type: string;
  targetRole: string | null;
  company: string | null;
  baseVersionId: string;
  applicationId: string | null;
  status: string;
  resumeQualityScore: number | null;
  jobFitScore: number | null;
  exportCertified: boolean;
  verified90Plus: boolean;
  freshness: ResumeVariantFreshness;
  updatedAt: string;
};
type Version = { id: string; versionNumber: number; creationReason: string; createdAt: string; readyAt: string | null; contentHash: string };
type BuilderState = {
  baseResumeId: string;
  baseVersionId: string;
  baseVersionNumber: number;
  baseMarkdown: string;
  baseDocument: CanonicalResumeDocument;
  baseContentHash: string;
  draft: { id: string; title: string; markdown: string; document: CanonicalResumeDocument; settings: ResumeBuilderSettings; hiddenSections: Record<string, string>; revision: number; activeVariantId: string | null; targetRole: string | null; updatedAt: string } | null;
  staleDraft: boolean;
  variants: Variant[];
  versions: Version[];
  profileSuggestions: { id: string; status: "pending" | "approved" | "rejected"; whatChanged: string; why: string; expectedImprovement: string; confidence: number }[];
  evidenceContext: ResumeBuilderEvidenceContext | null;
  jobTargets: BuilderJobTarget[];
  revision: number;
  targetRole: string | null;
};

type BuilderAnalysis = Pick<ResumeIntelligenceReport, "overallScore" | "categoryScores" | "sectionScores" | "recommendations"> & {
  confidence: number;
  analyzedAt: string;
  jobMatch: JobMatchIntelligence | null;
  tailoringRecommendations?: IntelligenceRecommendation[];
};

type ApiEnvelope<T> = { data?: T; detail?: string; error?: string };
type SavedBuilderDraft = { id: string; title: string; markdown: string; document: CanonicalResumeDocument; settings: ResumeBuilderSettings; hiddenSections: Record<string, string>; revision: number; activeVariantId: string | null; targetRole: string | null; updatedAt: string };
type AppliedImprovementSnapshot = {
  document: CanonicalResumeDocument;
  markdown: string;
  source: "document" | "markdown";
  recommendationTitle: string;
  scoreScope: "resume_quality" | "job_fit";
  scoreBefore: number | null;
  scoreAfter: number | null;
  pdfScore: number | null;
  docxScore: number | null;
};

function scoreLabel(score: number | null): string {
  return score == null ? "score unavailable" : `${Math.round(score)}/100`;
}

function draftFingerprint(input: {
  baseVersionId: string;
  markdown: string;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  title: string;
  targetRole: string;
  activeVariantId: string | null;
}): string {
  return JSON.stringify(input);
}

function jobTargetIdForVariant(variant: Variant | undefined, targets: BuilderJobTarget[]): string | null {
  if (!variant) return null;
  if (variant.applicationId) return `application:${variant.applicationId}`;
  return targets.find((target) => target.source === "practice" && target.roleTitle === variant.targetRole && target.company === variant.company)?.id ?? null;
}

async function downloadResponse(response: Response, fallbackFilename: string): Promise<void> {
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallbackFilename;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const SECTION_TYPES = ["Summary", "Experience", "Projects", "Education", "Skills", "Certificates", "Awards", "Volunteer", "Research", "Leadership", "Languages", "References", "Custom Section"];
const AI_PRESETS: EditorAiPreset[] = [
  { label: "Rewrite summary", kind: "summary", technique: "direct" },
  { label: "Improve bullet", kind: "bullet", technique: "direct" },
  { label: "STAR bullet", kind: "experience", technique: "star" },
  { label: "XYZ bullet", kind: "achievement", technique: "xyz" },
  { label: "Rewrite project", kind: "project", technique: "direct" },
  { label: "Improve grammar", kind: "grammar", technique: "grammar" },
  { label: "Improve ATS", kind: "ats_keywords", technique: "direct" },
  { label: "Improve keywords", kind: "ats_keywords", technique: "direct" },
  { label: "Improve readability", kind: "tone", technique: "tone" },
];

const INSPECTOR_PANELS = [
  { id: "review", label: "Review", icon: Gauge },
  { id: "content", label: "Content", icon: FileText },
  { id: "design", label: "Design", icon: Settings2 },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "versions", label: "Versions", icon: History },
] as const;

const MOBILE_SURFACES = [
  { id: "outline", label: "Outline", icon: GripVertical },
  { id: "document", label: "Resume", icon: FileText },
  { id: "tools", label: "Tools", icon: Settings2 },
] as const;

export function BuilderWorkspace({ initialState, canAi, canExport, focusedVariantId = null }: { initialState: BuilderState; canAi: boolean; canExport: boolean; focusedVariantId?: string | null }) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const initialActiveVariantId = initialState.draft?.activeVariantId ?? null;
  const initialActiveVariant = initialState.variants.find((variant) => variant.id === initialActiveVariantId);
  const initialJobTargetId = jobTargetIdForVariant(initialActiveVariant, initialState.jobTargets);
  const [baseVersionId, setBaseVersionId] = useState(initialState.baseVersionId);
  const [baseVersionNumber, setBaseVersionNumber] = useState(initialState.baseVersionNumber);
  const [baseMarkdown, setBaseMarkdown] = useState(initialState.baseMarkdown);
  const [markdown, setMarkdown] = useState(initialState.draft?.markdown ?? initialState.baseMarkdown);
  const [resumeDocument, setResumeDocument] = useState(initialState.draft?.document ?? initialState.baseDocument);
  const [settings, setSettings] = useState(() => normalizeBuilderSettings(initialState.draft?.settings ?? DEFAULT_BUILDER_SETTINGS));
  const [hiddenSections, setHiddenSections] = useState<Record<string, string>>(initialState.draft?.hiddenSections ?? {});
  const [title, setTitle] = useState(initialState.draft?.title ?? "Master Resume Draft");
  const [variants, setVariants] = useState(initialState.variants);
  const [versions, setVersions] = useState(initialState.versions);
  const [activePanel, setActivePanel] = useState<"review" | "content" | "design" | "ai" | "versions">(focusedVariantId ? "versions" : "review");
  const [contentSection, setContentSection] = useState<StructuredContentSection>("basics");
  const [versionView, setVersionView] = useState<"variants" | "history">("variants");
  const [editorRevision, setEditorRevision] = useState(0);
  const [draftRevision, setDraftRevision] = useState(initialState.revision);
  const [draftId, setDraftId] = useState(initialState.draft?.id ?? null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [message, setMessage] = useState(initialState.staleDraft ? "A draft from an older Base Resume was not reopened." : "");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addSection, setAddSection] = useState("Summary");
  const [draggedSection, setDraggedSection] = useState<string | null>(null);
  const [aiPreset, setAiPreset] = useState<EditorAiPreset>(AI_PRESETS[1]);
  const [zoom, setZoom] = useState<"fit" | "100">("fit");
  const [canvasView, setCanvasView] = useState<"preview" | "edit">("preview");
  const [variantName, setVariantName] = useState("Role-specific Resume");
  const [variantType, setVariantType] = useState("custom");
  const [variantDetail, setVariantDetail] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [creatingVariant, setCreatingVariant] = useState(false);
  const [mobileSurface, setMobileSurface] = useState<"outline" | "document" | "tools">("document");
  const [pageMetrics, setPageMetrics] = useState<DocumentPageMetrics | null>(null);
  const [analysis, setAnalysis] = useState<BuilderAnalysis | null>(null);
  const [analysisState, setAnalysisState] = useState<"waiting" | "analyzing" | "ready" | "error">("waiting");
  const [analysisError, setAnalysisError] = useState("");
  const [exportVerification, setExportVerification] = useState<{ fingerprint: string; data: ResumeExportVerificationBundle } | null>(null);
  const [exportVerificationState, setExportVerificationState] = useState<"idle" | "verifying" | "ready" | "error">("idle");
  const [selectedRecommendation, setSelectedRecommendation] = useState<IntelligenceRecommendation | null>(null);
  const [lastAppliedImprovement, setLastAppliedImprovement] = useState<AppliedImprovementSnapshot | null>(null);
  const [focusRequest, setFocusRequest] = useState<DocumentFocusRequest | null>(null);
  const [targetRole, setTargetRole] = useState(initialState.targetRole ?? initialState.baseDocument.basics.headline ?? "");
  const [activeVariantId, setActiveVariantId] = useState<string | null>(initialActiveVariantId);
  const [activeJobTargetId, setActiveJobTargetId] = useState<string | null>(initialJobTargetId);
  const [lastSavedAt, setLastSavedAt] = useState(initialState.draft?.updatedAt ?? null);
  const [contentSource, setContentSource] = useState<"document" | "markdown">("document");
  const [confirmAction, setConfirmAction] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null);
  const [textAction, setTextAction] = useState<{ title: string; label: string; value: string; apply: (value: string) => void } | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const latestSave = useRef(draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title, targetRole, activeVariantId }));
  const draftRevisionRef = useRef(draftRevision);
  const draftIdRef = useRef(draftId);
  const resumeDocumentRef = useRef(resumeDocument);
  const contentSourceRef = useRef<"document" | "markdown">("document");
  const saveStateRef = useRef(saveState);
  const autoVerifyAfterAnalysisRef = useRef<"accepted_change" | "undo" | null>(null);
  const settingsRef = useRef(settings);
  const targetRoleRef = useRef(targetRole);
  const queueDraftSaveRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const focusedVariantHandledRef = useRef(false);
  const workingFingerprint = useMemo(() => draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title, targetRole, activeVariantId }), [activeVariantId, baseVersionId, hiddenSections, markdown, settings, targetRole, title]);
  const workingFingerprintRef = useRef(workingFingerprint);
  const sections = useMemo(() => splitResumeMarkdown(markdown).sections, [markdown]);
  const wordCount = useMemo(() => markdown.replace(/[#*_`>|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);
  const hasDraftChanges = saveState !== "saved";
  const allRecommendations = useMemo(() => analysis
    ? [...analysis.recommendations, ...(analysis.tailoringRecommendations ?? [])]
    : [], [analysis]);
  const improvementPlan = useMemo(() => analysis ? buildResumeImprovementPlan({
    document: resumeDocument,
    recommendations: allRecommendations,
    evidenceContext: initialState.evidenceContext?.resumeVersionId === baseVersionId ? initialState.evidenceContext : null,
  }) : null, [allRecommendations, analysis, baseVersionId, initialState.evidenceContext, resumeDocument]);
  const activeJobTarget = useMemo(() => initialState.jobTargets.find((target) => target.id === activeJobTargetId) ?? null, [activeJobTargetId, initialState.jobTargets]);
  const jobDescription = activeJobTarget?.jobDescription ?? "";

  useEffect(() => {
    if (!focusedVariantId || focusedVariantHandledRef.current) return;
    focusedVariantHandledRef.current = true;
    let active = true;
    authenticatedFetch(`/api/v1/resume-variants/${focusedVariantId}`).then(async (response) => {
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<Record<string, unknown>>;
      if (!active) return;
      if (response.ok && payload.data) setVariantDetail(payload.data);
      else setMessage(payload.detail ?? payload.error ?? "Variant could not be loaded.");
    }).catch(() => { if (active) setMessage("Variant could not be loaded."); });
    return () => { active = false; };
  }, [authenticatedFetch, focusedVariantId]);

  useEffect(() => {
    saveStateRef.current = saveState;
  }, [saveState]);

  useEffect(() => {
    workingFingerprintRef.current = workingFingerprint;
    settingsRef.current = settings;
    targetRoleRef.current = targetRole;
  }, [settings, targetRole, workingFingerprint]);

  useEffect(() => {
    function warnBeforeUnsavedExit(event: BeforeUnloadEvent) {
      if (saveStateRef.current === "saved") return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeUnsavedExit);
    return () => window.removeEventListener("beforeunload", warnBeforeUnsavedExit);
  }, []);

  const persistDraft = useCallback(async (source: "document" | "markdown") => {
    const requestFingerprint = draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title, targetRole, activeVariantId });
    const response = await authenticatedFetch("/api/v1/resume-builder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseVersionId, title, markdown, document: resumeDocument, source, expectedRevision: draftRevisionRef.current, activeVariantId, targetRole, settings, hiddenSections }),
    });
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<SavedBuilderDraft>;
    if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "Save failed.");
    if (!payload.data) throw new Error("The draft save returned no canonical document.");
    draftRevisionRef.current = payload.data.revision;
    setDraftRevision(payload.data.revision);
    draftIdRef.current = payload.data.id;
    setDraftId(payload.data.id);
    setLastSavedAt(payload.data.updatedAt);
    if (workingFingerprintRef.current === requestFingerprint) {
      const authoritativeMarkdown = payload.data.markdown.trim();
      setMarkdown(authoritativeMarkdown);
      if (authoritativeMarkdown !== markdown) setEditorRevision((value) => value + 1);
      setResumeDocument(payload.data.document);
      resumeDocumentRef.current = payload.data.document;
      setActiveVariantId(payload.data.activeVariantId);
      latestSave.current = draftFingerprint({ baseVersionId, markdown: authoritativeMarkdown, settings, hiddenSections, title, targetRole, activeVariantId: payload.data.activeVariantId });
      workingFingerprintRef.current = latestSave.current;
    } else {
      latestSave.current = requestFingerprint;
    }
  }, [activeVariantId, authenticatedFetch, baseVersionId, hiddenSections, markdown, resumeDocument, settings, targetRole, title]);

  const queueDraftSave = useCallback(() => {
    const source = contentSourceRef.current;
    const queued = saveQueue.current.then(() => persistDraft(source), () => persistDraft(source));
    saveQueue.current = queued.then(() => undefined, () => undefined);
    return queued;
  }, [persistDraft]);

  useEffect(() => {
    queueDraftSaveRef.current = queueDraftSave;
  }, [queueDraftSave]);

  const verifyCurrentExport = useCallback(async (source: "manual" | "accepted_change" | "undo" = "manual") => {
    setExportVerificationState("verifying");
    if (source === "manual") setMessage("");
    try {
      if (saveStateRef.current !== "saved") await queueDraftSaveRef.current();
      const fingerprint = workingFingerprintRef.current;
      const response = await authenticatedFetch("/api/v1/resume-builder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "verify_exports", document: resumeDocumentRef.current, settings: settingsRef.current, targetRole: targetRoleRef.current || null }),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<ResumeExportVerificationBundle>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Export verification failed.");
      setExportVerification({ fingerprint, data: payload.data });
      setExportVerificationState("ready");
      if (source === "accepted_change") {
        setLastAppliedImprovement((current) => current ? { ...current, pdfScore: payload.data?.pdf.score ?? null, docxScore: payload.data?.docx.score ?? null } : current);
        setMessage(`Suggestion applied and re-analyzed. PDF ${scoreLabel(payload.data.pdf.score)}; DOCX ${scoreLabel(payload.data.docx.score)}.`);
      } else if (source === "undo") {
        setMessage(`Last suggestion undone and re-analyzed. PDF ${scoreLabel(payload.data.pdf.score)}; DOCX ${scoreLabel(payload.data.docx.score)}.`);
      }
    } catch (error) {
      setExportVerificationState("error");
      setMessage(source === "accepted_change"
        ? "The suggestion was applied and re-analyzed, but export verification could not complete. Run Verify exports when ready."
        : source === "undo"
          ? "The suggestion was undone and re-analyzed, but export verification could not complete. Run Verify exports when ready."
          : error instanceof Error ? error.message : "Export verification failed.");
    }
  }, [authenticatedFetch]);

  useEffect(() => {
    const fingerprint = draftFingerprint({ baseVersionId, markdown, settings, hiddenSections, title, targetRole, activeVariantId });
    if (fingerprint === latestSave.current) return;
    setSaveState("unsaved");
    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        await queueDraftSave();
        setSaveState("saved");
        setMessage("");
      } catch (error) {
        setSaveState("error");
        setMessage(error instanceof Error ? error.message : "Autosave failed.");
      }
    }, 1_200);
    return () => window.clearTimeout(timer);
  }, [activeVariantId, baseVersionId, hiddenSections, markdown, queueDraftSave, settings, targetRole, title]);

  useEffect(() => {
    if (markdown.trim().length < 50) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAnalysisState("analyzing");
      setAnalysisError("");
      try {
        const response = await authenticatedFetch("/api/v1/resume-builder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markdown, targetRole: targetRole || null, jobDescription: jobDescription || null }),
          signal: controller.signal,
        });
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<BuilderAnalysis>;
        if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Draft analysis failed.");
        setAnalysis(payload.data);
        setSelectedRecommendation((current) => current
          ? [...(payload.data?.recommendations ?? []), ...(payload.data?.tailoringRecommendations ?? [])]
            .find((item) => item.recommendationId === current.recommendationId) ?? null
          : null);
        setLastAppliedImprovement((current) => current && current.scoreAfter == null
          ? {
            ...current,
            scoreAfter: current.scoreScope === "job_fit"
              ? payload.data?.jobMatch?.score ?? null
              : payload.data?.overallScore.value ?? null,
          }
          : current);
        setAnalysisState("ready");
        const verificationSource = autoVerifyAfterAnalysisRef.current;
        if (verificationSource) {
          autoVerifyAfterAnalysisRef.current = null;
          void verifyCurrentExport(verificationSource);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setAnalysisState("error");
        setAnalysisError(error instanceof Error ? error.message : "Draft analysis failed.");
      }
    }, 1_000);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [authenticatedFetch, jobDescription, markdown, targetRole, verifyCurrentExport]);

  function replaceMarkdown(next: string, note?: string) {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    contentSourceRef.current = "markdown";
    setContentSource("markdown");
    setMarkdown(next);
    setEditorRevision((value) => value + 1);
    if (note) setMessage(note);
  }

  function replaceDocument(next: CanonicalResumeDocument) {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    contentSourceRef.current = "document";
    setContentSource("document");
    setResumeDocument(next);
    resumeDocumentRef.current = next;
    setMarkdown(builderDocumentToMarkdown(next).trim());
    setEditorRevision((value) => value + 1);
  }

  function handleCanvasChange(next: string) {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    contentSourceRef.current = "markdown";
    setContentSource("markdown");
    setMarkdown(next);
  }

  function locateRecommendation(recommendation: IntelligenceRecommendation) {
    const target = selectResumeImprovementTarget(markdown, recommendation, improvementKindForRecommendation(recommendation), resumeDocumentRef.current);
    const focus = buildResumeImprovementFocusTarget(resumeDocumentRef.current, target);
    if (focus) setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, ...focus }));
    else setMessage("This recommendation applies to the overall Resume structure rather than one exact line.");
    setCanvasView("edit");
    setMobileSurface("document");
  }

  function reviewRecommendation(recommendation: IntelligenceRecommendation) {
    locateRecommendation(recommendation);
    setSelectedRecommendation(recommendation);
    window.setTimeout(() => document.getElementById("resume-improvement-studio")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function acceptImprovement(suggestion: ResumeImprovementSuggestion) {
    const scoreScope: AppliedImprovementSnapshot["scoreScope"] = selectedRecommendation?.categoryId === "job_match_keywords" ? "job_fit" : "resume_quality";
    const snapshot: Omit<AppliedImprovementSnapshot, "source"> = {
      document: resumeDocumentRef.current,
      markdown,
      recommendationTitle: selectedRecommendation?.title ?? suggestion.problem,
      scoreScope,
      scoreBefore: scoreScope === "job_fit" ? analysis?.jobMatch?.score ?? null : analysis?.overallScore.value ?? null,
      scoreAfter: null,
      pdfScore: null,
      docxScore: null,
    };
    const documentMatchesDraft = builderDocumentToMarkdown(resumeDocumentRef.current).trim() === markdown.trim();
    const canonical = documentMatchesDraft ? applyResumeImprovementSuggestionToDocument(resumeDocumentRef.current, suggestion) : null;
    if (canonical?.changed) {
      setExportVerificationState("idle");
      replaceDocument(canonical.document);
      autoVerifyAfterAnalysisRef.current = "accepted_change";
      setLastAppliedImprovement({ ...snapshot, source: "document" });
      setMessage(canonical.message);
      setCanvasView("edit");
      setMobileSurface("document");
      if (canonical.focusText) {
        const focus = buildResumeImprovementFocusTarget(canonical.document, {
          currentContent: canonical.focusText,
          canonicalPath: suggestion.canonicalPath,
          itemId: suggestion.itemId,
          section: suggestion.section,
        });
        if (focus) setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, ...focus }));
      }
      return canonical;
    }
    const result = applyResumeImprovementSuggestion(markdown, suggestion);
    if (result.changed) {
      setExportVerificationState("idle");
      replaceMarkdown(result.markdown, "AI suggestion applied to the matched Resume line. The canonical target will be reconciled on save.");
      autoVerifyAfterAnalysisRef.current = "accepted_change";
      setLastAppliedImprovement({ ...snapshot, source: "markdown" });
      setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, text: suggestion.suggestedContent }));
      setCanvasView("edit");
      setMobileSurface("document");
    }
    return result;
  }

  function undoLastImprovement() {
    const snapshot = lastAppliedImprovement;
    if (!snapshot) return;
    setExportVerificationState("idle");
    if (snapshot.source === "document") replaceDocument(snapshot.document);
    else replaceMarkdown(snapshot.markdown);
    autoVerifyAfterAnalysisRef.current = "undo";
    setSelectedRecommendation(null);
    setMessage(`Undid ${snapshot.recommendationTitle}. Re-analyzing the restored draft.`);
  }

  function updateSections(next: ResumeMarkdownSection[], note: string) {
    replaceMarkdown(joinResumeMarkdown({ header: splitResumeMarkdown(markdown).header, sections: next }), note);
  }

  function moveSection(key: string, direction: -1 | 1) {
    const index = sections.findIndex((section) => section.key === key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    updateSections(next, "Section order updated.");
  }

  function hideSection(section: ResumeMarkdownSection) {
    setHiddenSections((current) => ({ ...current, [section.key]: section.markdown }));
    updateSections(sections.filter((item) => item.key !== section.key), `${section.heading} hidden.`);
  }

  function showSection(key: string) {
    const stored = hiddenSections[key];
    if (!stored) return;
    const restored = splitResumeMarkdown(`# Resume\n\n${stored}`).sections[0];
    if (!restored) return;
    setHiddenSections((current) => Object.fromEntries(Object.entries(current).filter(([item]) => item !== key)));
    updateSections([...sections, { ...restored, key }], `${restored.heading} restored.`);
  }

  function duplicateSection(section: ResumeMarkdownSection) {
    const heading = `${section.heading} Copy`;
    const markdownCopy = section.markdown.replace(/^##\s+.+$/m, `## ${heading}`);
    const parsed = splitResumeMarkdown(`# Resume\n\n${markdownCopy}`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${section.heading} duplicated.`);
  }

  function renameSection(section: ResumeMarkdownSection) {
    setTextAction({ title: "Rename section", label: "Section name", value: section.heading, apply: (value) => {
      const heading = value.replace(/\s+/g, " ").trim().slice(0, 80);
      if (heading) updateSections(sections.map((item) => item.key === section.key ? { ...item, heading, markdown: item.markdown.replace(/^##\s+.+$/m, `## ${heading}`) } : item), "Section renamed.");
    } });
  }

  function openContentSection(heading: string) {
    const normalized = heading.toLowerCase();
    const next: StructuredContentSection = /summary|objective|profile/.test(normalized) ? "summary"
      : /volunteer/.test(normalized) ? "credentials"
      : /experience|employment|work/.test(normalized) ? "experience"
      : /project/.test(normalized) ? "projects"
      : /education|academic/.test(normalized) ? "education"
      : /skill|technology|competenc/.test(normalized) ? "skills"
      : /certif|award|publication|language|leadership|research|additional/.test(normalized) ? "credentials"
      : "credentials";
    setContentSection(next);
    setActivePanel("content");
    setMobileSurface("tools");
  }

  function removeSection(section: ResumeMarkdownSection) {
    setConfirmAction({ title: `Remove ${section.heading}`, description: "Remove this section from the working draft? Hidden sections are safer when you may want the content later.", label: "Remove section", run: () => updateSections(sections.filter((item) => item.key !== section.key), `${section.heading} deleted.`) });
  }

  function addSectionHeading(value: string) {
    const heading = value.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!heading) return;
    const existing = new Set(sections.map((section) => section.heading.toLowerCase()));
    if (existing.has(heading.toLowerCase())) { setMessage(`${heading} already exists.`); return; }
    const parsed = splitResumeMarkdown(`# Resume\n\n## ${heading}\n\nAdd details here.`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${heading} added.`);
  }

  function addNewSection() {
    if (addSection === "Custom Section") {
      setTextAction({ title: "Add custom section", label: "Section name", value: "Additional Information", apply: addSectionHeading });
      return;
    }
    addSectionHeading(addSection);
  }

  const saveNow = useCallback(async () => {
    setBusy(true);
    setSaveState("saving");
    try {
      await queueDraftSave();
      setSaveState("saved");
      setMessage("Draft saved.");
    } catch (error) { setSaveState("error"); setMessage(error instanceof Error ? error.message : "Save failed."); }
    finally { setBusy(false); }
  }, [queueDraftSave]);

  useEffect(() => {
    function handleKeyboardSave(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveNow();
      }
    }
    window.addEventListener("keydown", handleKeyboardSave);
    return () => window.removeEventListener("keydown", handleKeyboardSave);
  }, [saveNow]);

  function discardDraft() {
    setConfirmAction({ title: "Discard working draft", description: "Return to the current Base Resume and remove all unsaved Builder changes?", label: "Discard draft", run: () => { void executeDiscardDraft(); } });
  }

  async function executeDiscardDraft() {
    setBusy(true);
    try {
      const response = await authenticatedFetch("/api/v1/resume-builder", { method: "DELETE" });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
      if (!response.ok) throw new Error(payload.detail ?? payload.error ?? "Draft could not be discarded.");
      setMarkdown(baseMarkdown); setResumeDocument(initialState.baseDocument); resumeDocumentRef.current = initialState.baseDocument; setSettings(DEFAULT_BUILDER_SETTINGS); setHiddenSections({}); setEditorRevision((value) => value + 1);
      draftRevisionRef.current = 0; setDraftRevision(0); draftIdRef.current = null; setDraftId(null); setLastSavedAt(null);
      setActiveVariantId(null);
      latestSave.current = draftFingerprint({ baseVersionId, markdown: baseMarkdown, settings: DEFAULT_BUILDER_SETTINGS, hiddenSections: {}, title, targetRole, activeVariantId: null });
      setSaveState("saved"); setMessage("Draft discarded. You are back on the current Base Resume.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft could not be discarded.");
    } finally {
      setBusy(false);
    }
  }

  async function publishVersion() {
    setBusy(true); setMessage("");
    try {
      if (saveState !== "saved" || !draftIdRef.current) await queueDraftSave();
      const response = await authenticatedFetch("/api/resume/check/create-version", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ builderDraftId: draftIdRef.current, builderRevision: draftRevisionRef.current, builderMarkdown: markdown, builderDocument: resumeDocumentRef.current, targetRole: targetRole || null }) });
      const payload = await response.json() as ApiEnvelope<{ versionId: string; versionNumber: number; createdAt: string }>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? "Version creation failed.");
      setBaseVersionId(payload.data.versionId); setBaseVersionNumber(payload.data.versionNumber); setBaseMarkdown(markdown);
      setVersions((current) => [{ id: payload.data!.versionId, versionNumber: payload.data!.versionNumber, creationReason: "builder_publish", createdAt: payload.data!.createdAt, readyAt: payload.data!.createdAt, contentHash: "" }, ...current]);
      setMessage(`Base Resume Version ${payload.data.versionNumber} created.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Version creation failed."); }
    finally { setBusy(false); }
  }

  async function createVariant() {
    setCreatingVariant(true);
    setBusy(true); setMessage("");
    try {
      const activeVariant = variants.find((variant) => variant.id === activeVariantId);
      const response = await authenticatedFetch(activeVariant ? `/api/v1/resume-variants/${activeVariant.id}` : "/api/v1/resume-variants", { method: activeVariant ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        expectedUpdatedAt: activeVariant?.updatedAt,
        name: variantName,
        type: variantType,
        targetRole: targetRole || null,
        company: activeJobTarget?.company ?? null,
        applicationId: activeJobTarget?.applicationId ?? null,
        jobTargetSource: activeJobTarget?.source ?? "manual",
        jobDescription: activeJobTarget?.jobDescription ?? null,
        markdown,
        settings,
      }) });
      const payload = await response.json() as ApiEnvelope<Variant>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? `Variant ${activeVariant ? "update" : "creation"} failed.`);
      setVariants((current) => activeVariant
        ? current.map((variant) => variant.id === payload.data!.id ? payload.data! : variant)
        : [payload.data!, ...current]);
      setActiveVariantId(payload.data.id);
      setMessage(payload.data.status === "ready"
        ? `${payload.data.name} ${activeVariant ? "updated" : "created"} and both export formats passed certification.`
        : `${payload.data.name} was ${activeVariant ? "updated" : "saved"} as a draft because an export needs review.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Variant save failed."); }
    finally { setCreatingVariant(false); setBusy(false); }
  }

  async function inspectVariant(id: string) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}`);
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<Record<string, unknown>>;
      if (response.ok && payload.data) setVariantDetail(payload.data);
      else setMessage(payload.detail ?? payload.error ?? "Variant could not be loaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant could not be loaded.");
    }
  }

  async function restoreVariant(id: string, rebase = false, resolutions: Record<string, ResumeVariantRebaseChoice> = {}) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}/restore`, {
        method: "POST",
        ...(rebase ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rebase: true, resolutions }) } : {}),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<SavedBuilderDraft>;
      if (!response.ok || !payload.data) { setMessage(payload.detail ?? payload.error ?? "Variant restore failed."); return; }
      const restored = payload.data;
      const variant = variants.find((item) => item.id === id);
      contentSourceRef.current = "markdown";
      setMarkdown(restored.markdown);
      setResumeDocument(restored.document);
      resumeDocumentRef.current = restored.document;
      setSettings(normalizeBuilderSettings(restored.settings));
      setHiddenSections(restored.hiddenSections);
      setTitle(restored.title);
      setTargetRole(restored.targetRole ?? "");
      setActiveVariantId(restored.activeVariantId);
      setActiveJobTargetId(jobTargetIdForVariant(variant, initialState.jobTargets));
      setVariantName(variant?.name ?? restored.title.replace(/ Draft$/, ""));
      setVariantType(variant?.type ?? "custom");
      draftRevisionRef.current = restored.revision;
      setDraftRevision(restored.revision);
      draftIdRef.current = restored.id;
      setDraftId(restored.id);
      setLastSavedAt(restored.updatedAt);
      setEditorRevision((value) => value + 1);
      const fingerprint = draftFingerprint({ baseVersionId, markdown: restored.markdown, settings: normalizeBuilderSettings(restored.settings), hiddenSections: restored.hiddenSections, title: restored.title, targetRole: restored.targetRole ?? "", activeVariantId: restored.activeVariantId });
      latestSave.current = fingerprint;
      workingFingerprintRef.current = fingerprint;
      setSaveState("saved");
      setVariantDetail(null);
      setMessage(`${variant?.name ?? "Variant"} ${rebase ? "rebased into the current Base Resume" : "opened"} as the active working draft. Verify it before export.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant restore failed.");
    }
  }

  function archiveVariant(id: string) {
    setConfirmAction({ title: "Archive resume variant", description: "Remove this variant from the active list? Its Base Resume versions remain unchanged.", label: "Archive variant", run: () => { void executeArchiveVariant(id); } });
  }

  async function executeArchiveVariant(id: string) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}`, { method: "DELETE" });
      if (response.ok) {
        setVariants((current) => current.filter((variant) => variant.id !== id));
        if (activeVariantId === id) setActiveVariantId(null);
      }
      else {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        setMessage(payload.detail ?? payload.error ?? "Variant could not be archived.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Variant could not be archived.");
    }
  }

  function restoreVersion(versionId: string) {
    setConfirmAction({ title: "Restore Resume version", description: "Create a new Base Resume version from this historical version? Existing history will be preserved.", label: "Restore version", run: () => { void executeRestoreVersion(versionId); } });
  }

  async function executeRestoreVersion(versionId: string) {
    try {
      const response = await authenticatedFetch(`/api/v1/resume-versions/${versionId}/restore`, { method: "POST", headers: { "Idempotency-Key": crypto.randomUUID() } });
      if (response.ok) window.location.reload();
      else {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        setMessage(payload.detail ?? payload.error ?? "Version restore failed.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Version restore failed.");
    }
  }

  async function exportResume(format: "pdf" | "docx" | "md" | "json" | "txt") {
    if (!canExport) { setMessage("Resume export is available on a configured paid plan."); return; }
    setBusy(true);
    try {
      const response = await authenticatedFetch(`/api/resume/export?format=${format}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ markdown, document: resumeDocument, filename: title || "resume", options: settings }) });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        throw new Error(payload.detail ?? payload.error ?? "Export failed.");
      }
      await downloadResponse(response, `${(title || "resume").replace(/[^\w.-]+/g, "_")}.${format}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Export failed."); }
    finally { setBusy(false); }
  }

  async function exportVariant(id: string, format: "pdf" | "docx") {
    if (!canExport) { setMessage("Resume export is available on a configured paid plan."); return; }
    setBusy(true);
    try {
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}/export?format=${format}`, { method: "POST" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
        throw new Error(payload.detail ?? payload.error ?? "Certified variant export failed.");
      }
      const variant = variants.find((item) => item.id === id);
      await downloadResponse(response, `${(variant?.name ?? "resume").replace(/[^\w.-]+/g, "_")}.${format}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Certified variant export failed.");
    } finally {
      setBusy(false);
    }
  }

  function applyTemplate(templateId: ResumeBuilderSettings["templateId"]) {
    const preset = getResumeTemplate(templateId);
    setSettings(normalizeBuilderSettings({ ...preset, accentColor: preset.accent }));
    setCanvasView("preview");
  }

  function printResume() {
    if (!canExport) return;
    setCanvasView("preview");
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  }

  function applyAtsSafeLayout() {
    setSettings(atsSafeBuilderSettings());
    const ordered = orderResumeSectionsForAts(markdown);
    if (ordered !== markdown) replaceMarkdown(ordered, "ATS-safe layout and section order applied. Review the live score after analysis updates.");
    else setMessage("ATS-safe formatting applied. Review the live score after analysis updates.");
  }

  function useJobTarget(target: BuilderJobTarget) {
    setActiveVariantId(null);
    setActiveJobTargetId(target.id);
    setTargetRole(target.roleTitle);
    setVariantName(`${target.roleTitle} - ${target.company}`);
    setVariantType(target.applicationId ? "company" : "role");
    setMessage(`Using ${target.roleTitle} at ${target.company} for fit analysis and suggestions.`);
  }

  return (
    <div className="min-w-0" data-testid="standalone-resume-builder">
      <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-y border-ui bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:px-0" aria-label="Resume builder actions">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input aria-label="Draft title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} className="h-9 min-w-36 max-w-64 flex-1 border-b border-ui bg-transparent px-1 text-sm font-medium outline-none focus:border-brand" />
          <span className="hidden shrink-0 text-xs text-muted sm:inline">Base v{baseVersionNumber}</span>
          <SaveStatus state={saveState} revision={draftRevision} savedAt={lastSavedAt} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={printResume} disabled={!canExport} className="icon-command" title={canExport ? "Print preview" : "Upgrade to enable printing"} aria-label="Print preview"><Printer className="h-4 w-4" /></button>
          <button type="button" onClick={discardDraft} className="icon-command" title="Discard draft" aria-label="Discard draft"><Undo2 className="h-4 w-4" /></button>
          <button type="button" onClick={() => exportResume("pdf")} disabled={busy || !canExport} className="inline-flex h-9 items-center gap-2 rounded-lg border border-ui px-3 text-xs font-medium transition-colors hover:bg-surface-hover" title={canExport ? "Download PDF" : "Upgrade to enable downloads"}><Download className="h-4 w-4" /><span className="hidden sm:inline">PDF</span></button>
          <button type="button" onClick={saveNow} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-ui px-3 text-xs font-medium transition-colors hover:bg-surface-hover"><Save className="h-4 w-4" /><span className="hidden sm:inline">Save</span></button>
          <button type="button" onClick={publishVersion} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3 text-xs font-medium text-white transition-colors hover:bg-brand-strong"><FileClock className="h-4 w-4" /><span className="hidden sm:inline">Create version</span><span className="sm:hidden">Version</span></button>
        </div>
      </div>
      {(message || lastAppliedImprovement) && <div className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${saveState === "error" ? "border-danger/30 bg-danger/10 text-danger-light" : "border-ui bg-surface text-muted"}`}>
        <div className="min-w-0">
          {message && <p role={saveState === "error" ? "alert" : "status"} aria-atomic="true">{message}</p>}
          {lastAppliedImprovement && <p className="mt-1 text-[10px] text-subtle">
            Measured {lastAppliedImprovement.scoreScope === "job_fit" ? "job fit" : "resume quality"}: {lastAppliedImprovement.scoreBefore == null ? "--" : Math.round(lastAppliedImprovement.scoreBefore)}
            {lastAppliedImprovement.scoreAfter == null ? " -> analyzing" : ` -> ${Math.round(lastAppliedImprovement.scoreAfter)}`}
            {lastAppliedImprovement.pdfScore == null ? "" : ` | Export quality: PDF ${Math.round(lastAppliedImprovement.pdfScore)}`}
            {lastAppliedImprovement.docxScore == null ? "" : `, DOCX ${Math.round(lastAppliedImprovement.docxScore)}`}
          </p>}
        </div>
        {lastAppliedImprovement && <button type="button" onClick={undoLastImprovement} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-ui px-2.5 font-medium text-foreground hover:bg-surface-hover"><Undo2 className="h-3.5 w-3.5" />Undo last fix</button>}
      </div>}

      <nav className="mt-4 grid grid-cols-3 border-y border-ui xl:hidden" aria-label="Builder workspace views">
        {MOBILE_SURFACES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setMobileSurface(id)} aria-pressed={mobileSurface === id} className={`flex h-11 items-center justify-center gap-2 border-b-2 text-xs font-medium transition-colors ${mobileSurface === id ? "border-brand text-brand-light" : "border-transparent text-muted hover:text-foreground"}`}>
            <Icon className="h-4 w-4" aria-hidden="true" />{label}
          </button>
        ))}
      </nav>

      <div className="mt-4 grid min-w-0 gap-4 xl:grid-cols-[250px_minmax(520px,1fr)_310px]">
        <aside className={`${mobileSurface === "outline" ? "block" : "hidden"} min-w-0 xl:block xl:max-h-[calc(100vh-150px)] xl:overflow-y-auto xl:border-r xl:border-ui xl:pr-4`} aria-label="Resume outline">
          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Outline</h2><span className="text-[10px] text-foreground/35">{sections.length} sections</span></div>
          <div className="mt-3 space-y-1">
            {sections.map((section, index) => <div key={section.key} draggable onDragStart={() => setDraggedSection(section.key)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (!draggedSection || draggedSection === section.key) return; const source = sections.findIndex((item) => item.key === draggedSection); const target = sections.findIndex((item) => item.key === section.key); const next = [...sections]; const [moved] = next.splice(source, 1); next.splice(target, 0, moved); updateSections(next, "Section order updated."); setDraggedSection(null); }} className="rounded-md border border-white/10 bg-white/[0.02] p-2">
              <div className="flex items-center gap-1"><GripVertical className="h-3.5 w-3.5 cursor-grab text-foreground/30" /><button type="button" onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(section.key)) next.delete(section.key); else next.add(section.key); return next; })} className="icon-command h-7 w-7" aria-label={`${collapsed.has(section.key) ? "Expand" : "Collapse"} ${section.heading}`}>{collapsed.has(section.key) ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}</button><button type="button" onClick={() => openContentSection(section.heading)} className="min-w-0 flex-1 truncate text-left text-xs font-medium">{section.heading}</button><button type="button" onClick={() => renameSection(section)} className="icon-command h-7 w-7" aria-label={`Rename ${section.heading}`}><Pencil className="h-3.5 w-3.5" /></button><span className="text-[9px] text-foreground/30">{index + 1}</span></div>
              {!collapsed.has(section.key) && <><p className="mt-1 line-clamp-2 pl-9 text-[10px] leading-4 text-foreground/35">{section.markdown.replace(/^##\s+.+/m, "").replace(/[#*_`-]/g, " ").replace(/\s+/g, " ").trim() || "Empty section"}</p><div className="mt-2 flex justify-end gap-1"><button type="button" onClick={() => moveSection(section.key, -1)} disabled={index === 0} className="icon-command h-7 w-7" aria-label={`Move ${section.heading} up`}><MoveUp className="h-3.5 w-3.5" /></button><button type="button" onClick={() => moveSection(section.key, 1)} disabled={index === sections.length - 1} className="icon-command h-7 w-7" aria-label={`Move ${section.heading} down`}><MoveDown className="h-3.5 w-3.5" /></button><button type="button" onClick={() => duplicateSection(section)} className="icon-command h-7 w-7" aria-label={`Duplicate ${section.heading}`}><Copy className="h-3.5 w-3.5" /></button><button type="button" onClick={() => hideSection(section)} className="icon-command h-7 w-7" aria-label={`Hide ${section.heading}`}><EyeOff className="h-3.5 w-3.5" /></button><button type="button" onClick={() => removeSection(section)} className="icon-command h-7 w-7 text-rose-300" aria-label={`Delete ${section.heading}`}><Trash2 className="h-3.5 w-3.5" /></button></div></>}
            </div>)}
          </div>
          <div className="mt-3 flex gap-2"><select value={addSection} onChange={(event) => setAddSection(event.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-white/10 bg-background px-2 text-xs">{SECTION_TYPES.map((section) => <option key={section}>{section}</option>)}</select><button type="button" onClick={addNewSection} className="icon-command" aria-label="Add section"><Plus className="h-4 w-4" /></button></div>
          {Object.keys(hiddenSections).length > 0 && <div className="mt-5 border-t border-white/10 pt-4"><h3 className="text-xs font-medium text-foreground/50">Hidden</h3>{Object.entries(hiddenSections).map(([key, content]) => <button type="button" key={key} onClick={() => showSection(key)} className="mt-2 flex w-full items-center justify-between rounded-md border border-white/10 px-2 py-2 text-left text-xs"><span className="truncate">{content.match(/^##\s+(.+)$/m)?.[1] ?? key}</span><Plus className="h-3.5 w-3.5" /></button>)}</div>}
        </aside>

        <main className={`${mobileSurface === "document" ? "block" : "hidden"} min-w-0 xl:block`} aria-label="Resume canvas"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><div className="flex items-center gap-1 rounded-lg border border-ui bg-control p-1" aria-label="Canvas mode"><button type="button" onClick={() => setCanvasView("preview")} aria-pressed={canvasView === "preview"} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${canvasView === "preview" ? "bg-surface-raised text-foreground" : "text-muted"}`}><Eye className="h-3.5 w-3.5" />Preview</button><button type="button" onClick={() => setCanvasView("edit")} aria-pressed={canvasView === "edit"} className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs ${canvasView === "edit" ? "bg-surface-raised text-foreground" : "text-muted"}`}><PenLine className="h-3.5 w-3.5" />Edit</button></div><div className="flex items-center gap-1 rounded-lg border border-ui bg-control p-1"><button type="button" onClick={() => setZoom("fit")} aria-pressed={zoom === "fit"} className={`rounded-md px-3 py-1.5 text-xs ${zoom === "fit" ? "bg-surface-raised text-foreground" : "text-muted"}`}>Fit</button><button type="button" onClick={() => setZoom("100")} aria-pressed={zoom === "100"} className={`rounded-md px-3 py-1.5 text-xs ${zoom === "100" ? "bg-surface-raised text-foreground" : "text-muted"}`}>100%</button></div></div><div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-muted"><span>{wordCount.toLocaleString()} words</span><span>{sections.length} sections</span><PageFitStatus metrics={pageMetrics} /><span>{canvasView === "edit" ? "Editing" : getResumeTemplate(settings.templateId).label}</span></div></div><div className="relative" onCopy={(event) => { if (!canExport) event.preventDefault(); }}>{canvasView === "edit" ? <DocumentEditor markdown={markdown} onChange={handleCanvasChange} jdText={jobDescription} targetRole={targetRole} canAi={canAi} onError={setMessage} revision={editorRevision} density={settings.density} font={settings.font} fontSize={settings.fontSize} contactAlignment={settings.contactAlignment} bulletStyle={settings.bulletStyle} margin={settings.margin} lineHeight={settings.lineHeight} headingCase={settings.headingCase} headingStyle={settings.headingStyle} rulePosition={settings.rulePosition} canvasZoom={zoom} accentColor={settings.accentColor} aiPreset={aiPreset} onPageMetrics={setPageMetrics} focusRequest={focusRequest} /> : <ResumeTemplatePreview document={resumeDocument} settings={settings} canvasZoom={zoom} onPageMetrics={setPageMetrics} />}{!canExport && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"><span className="rotate-[-24deg] select-none whitespace-nowrap text-4xl font-semibold text-black/10 sm:text-6xl">TALENT LAUNCH PREVIEW</span></div>}</div></main>

        <aside className={`${mobileSurface === "tools" ? "block" : "hidden"} min-w-0 xl:block xl:max-h-[calc(100vh-150px)] xl:overflow-y-auto xl:border-l xl:border-ui xl:pl-4`} aria-label="Resume tools">
          <div className="grid grid-cols-5 border-b border-ui" aria-label="Resume tool panels">{INSPECTOR_PANELS.map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => setActivePanel(id)} aria-label={label} aria-pressed={activePanel === id} className={`flex h-12 min-w-0 flex-col items-center justify-center gap-1 border-b-2 text-[10px] font-medium transition-colors ${activePanel === id ? "border-brand text-brand-light" : "border-transparent text-muted hover:text-foreground"}`}><Icon className="h-4 w-4" aria-hidden="true" /><span>{label}</span></button>)}</div>
          {activePanel === "review" && <BuilderReviewPanel analysis={markdown.trim().length >= 50 ? analysis : null} improvementPlan={improvementPlan} state={markdown.trim().length >= 50 ? analysisState : "waiting"} error={analysisError} targetRole={targetRole} jobTargets={initialState.jobTargets} activeJobTargetId={activeJobTargetId} markdown={markdown} settings={settings} pages={pageMetrics?.pages ?? null} exportVerification={exportVerification} exportVerificationState={exportVerificationState} currentFingerprint={workingFingerprint} creatingVariant={creatingVariant} onTargetRole={setTargetRole} onUseJobTarget={useJobTarget} onClearJobTarget={() => { setActiveJobTargetId(null); setActiveVariantId(null); setMessage("Job description context cleared. Target-role guidance remains active."); }} onApplyAtsLayout={applyAtsSafeLayout} onVerifyExport={() => { void verifyCurrentExport(); }} onCreateVariant={() => { void createVariant(); }} onLocate={locateRecommendation} onReview={reviewRecommendation} />}
          {activePanel === "content" && <StructuredContentPanel key={contentSection} document={resumeDocument} syncing={contentSource === "markdown" && saveState !== "saved"} selectedSection={contentSection} onChange={replaceDocument} />}
          {activePanel === "design" && <DesignPanel document={resumeDocument} settings={settings} setSettings={setSettings} onTemplate={applyTemplate} />}
          {activePanel === "ai" && <div className="py-4"><h2 className="text-sm font-semibold">AI actions</h2><div className="mt-3 grid gap-2">{AI_PRESETS.map((preset) => <button type="button" key={preset.label} onClick={() => setAiPreset(preset)} aria-pressed={aiPreset.label === preset.label} className={`rounded-md border px-3 py-2 text-left text-xs ${aiPreset.label === preset.label ? "border-brand bg-brand/10 text-brand-light" : "border-white/10 text-foreground/55"}`}>{preset.label}</button>)}</div>{!canAi && <Link href="/dashboard/billing" className="mt-4 block text-xs text-brand-light">Enable AI optimization</Link>}<div className="mt-5 border-t border-white/10 pt-4"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-medium">Profile sync suggestions</h3><Link href="/dashboard/career" className="text-[10px] text-brand-light">Review</Link></div><div className="mt-2 divide-y divide-white/10">{initialState.profileSuggestions.slice(0, 6).map((suggestion) => <div key={suggestion.id} className="py-3"><div className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${suggestion.status === "approved" ? "bg-emerald-400" : "bg-amber-300"}`} /><p className="text-xs font-medium">{suggestion.whatChanged}</p></div><p className="mt-1 text-[10px] leading-4 text-foreground/45">{suggestion.why}</p><p className="mt-1 text-[10px] text-foreground/35">{Math.round(suggestion.confidence * 100)}% confidence | {suggestion.status}</p></div>)}{!initialState.profileSuggestions.length && <p className="py-3 text-[10px] text-foreground/35">No current Resume merge suggestions.</p>}</div></div></div>}
          {activePanel === "versions" && <BuilderVersionsPanel versionView={versionView} onVersionView={setVersionView} variantName={variantName} onVariantName={setVariantName} variantType={variantType} onVariantType={setVariantType} variants={variants} versions={versions} baseVersionId={baseVersionId} activeVariantId={activeVariantId} busy={busy} creatingVariant={creatingVariant} activeJobTarget={activeJobTarget} variantDetail={variantDetail} canExport={canExport} onCreate={() => { void createVariant(); }} onInspect={(id) => { void inspectVariant(id); }} onRestore={(id, rebase, resolutions) => { void restoreVariant(id, rebase, resolutions); }} onExport={(id, format) => { void exportVariant(id, format); }} onArchive={archiveVariant} onRestoreVersion={restoreVersion} onCloseDetail={() => setVariantDetail(null)} />}
        </aside>
      </div>

      {selectedRecommendation && analysis && (
        <div className="mt-6 scroll-mt-24">
          <ResumeImprovementStudio
            key={selectedRecommendation.recommendationId}
            recommendations={allRecommendations}
            selectedRecommendation={selectedRecommendation}
            markdown={markdown}
            document={resumeDocument}
            targetRole={targetRole}
            jobDescription={jobDescription}
            planItem={improvementPlan?.items.find((item) => item.recommendationId === selectedRecommendation.recommendationId) ?? null}
            evidenceContext={initialState.evidenceContext?.resumeVersionId === baseVersionId ? initialState.evidenceContext : null}
            resumeVersionId={baseVersionId}
            saving={saveState === "saving"}
            versioning={busy}
            hasDraftChanges={hasDraftChanges}
            onSelectRecommendation={(recommendation) => { setSelectedRecommendation(recommendation); locateRecommendation(recommendation); }}
            onAccept={acceptImprovement}
            onSaveDraft={() => { void saveNow(); }}
            onCreateVersion={() => { void publishVersion(); }}
            onDiscard={() => { void discardDraft(); }}
          />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4"><span className="mr-2 text-xs text-foreground/40">Export</span>{(["pdf", "docx", "md", "json", "txt"] as const).map((format) => <button type="button" key={format} onClick={() => exportResume(format)} disabled={busy || !canExport} className="inline-flex h-9 items-center gap-2 rounded-md border border-white/10 px-3 text-xs uppercase"><Download className="h-3.5 w-3.5" />{format}</button>)}{!canExport && <Link href="/dashboard/billing" className="ml-auto text-xs text-brand-light">Unlock downloads</Link>}</div>
      <Dialog open={Boolean(confirmAction)} onClose={() => setConfirmAction(null)} title={confirmAction?.title ?? "Confirm action"} description={confirmAction?.description} footer={<><Button variant="ghost" onClick={() => setConfirmAction(null)}>Cancel</Button><Button variant="danger" onClick={() => { const action = confirmAction; setConfirmAction(null); action?.run(); }}>{confirmAction?.label ?? "Confirm"}</Button></>}><p className="text-sm leading-6 text-muted">This action affects only the working draft unless the dialog says a new Base Resume version will be created.</p></Dialog>
      <Dialog open={Boolean(textAction)} onClose={() => setTextAction(null)} title={textAction?.title ?? "Edit value"} footer={<><Button variant="ghost" onClick={() => setTextAction(null)}>Cancel</Button><Button variant="primary" onClick={() => { const action = textAction; if (!action?.value.trim()) return; setTextAction(null); action.apply(action.value); }}>Save</Button></>}><label><span className="mb-1.5 block text-xs font-medium text-muted">{textAction?.label}</span><Input autoFocus value={textAction?.value ?? ""} maxLength={80} onChange={(event) => setTextAction((current) => current ? { ...current, value: event.target.value } : null)} /></label></Dialog>
    </div>
  );
}

function BuilderReviewPanel({ analysis, improvementPlan, state, error, targetRole, jobTargets, activeJobTargetId, markdown, settings, pages, exportVerification, exportVerificationState, currentFingerprint, creatingVariant, onTargetRole, onUseJobTarget, onClearJobTarget, onApplyAtsLayout, onVerifyExport, onCreateVariant, onLocate, onReview }: {
  analysis: BuilderAnalysis | null;
  improvementPlan: ResumeImprovementPlan | null;
  state: "waiting" | "analyzing" | "ready" | "error";
  error: string;
  targetRole: string;
  jobTargets: BuilderJobTarget[];
  activeJobTargetId: string | null;
  markdown: string;
  settings: ResumeBuilderSettings;
  pages: number | null;
  exportVerification: { fingerprint: string; data: ResumeExportVerificationBundle } | null;
  exportVerificationState: "idle" | "verifying" | "ready" | "error";
  currentFingerprint: string;
  creatingVariant: boolean;
  onTargetRole: (value: string) => void;
  onUseJobTarget: (target: BuilderJobTarget) => void;
  onClearJobTarget: () => void;
  onApplyAtsLayout: () => void;
  onVerifyExport: () => void;
  onCreateVariant: () => void;
  onLocate: (recommendation: IntelligenceRecommendation) => void;
  onReview: (recommendation: IntelligenceRecommendation) => void;
}) {
  const roleTargets = <RoleDiscoveryPanel targets={jobTargets} activeTargetId={activeJobTargetId} liveMatch={analysis?.jobMatch ?? null} onUse={onUseJobTarget} onClear={onClearJobTarget} />;
  if (!analysis && state !== "error") {
    return <>{roleTargets}<div className="py-5" aria-live="polite"><div className="flex items-center gap-2 text-sm font-medium"><LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" />Analyzing the current draft</div><div className="mt-4 space-y-2" aria-hidden="true"><span className="block h-2 w-full animate-pulse rounded bg-white/8" /><span className="block h-2 w-4/5 animate-pulse rounded bg-white/8" /><span className="block h-16 w-full animate-pulse rounded-md bg-white/[0.04]" /></div></div></>;
  }
  if (!analysis) return <>{roleTargets}<div className="py-5"><p className="text-sm font-medium text-danger-light">Analysis unavailable</p><p className="mt-2 text-xs leading-5 text-muted">{error || "Keep editing and Talent Launch will retry after the next change."}</p></div></>;

  const score = analysis.overallScore.value;
  const scorePath = estimateScorePath(score, analysis.recommendations);
  const formatChecks = evaluateAtsFormat(markdown, settings, pages);
  const passedFormatChecks = formatChecks.filter((check) => check.passed).length;
  const verificationIsCurrent = exportVerification?.fingerprint === currentFingerprint;
  const recommendationById = new Map(analysis.recommendations.map((recommendation) => [recommendation.recommendationId, recommendation]));
  const generalPlanItems = improvementPlan?.items.filter((item) => recommendationById.has(item.recommendationId)) ?? [];
  const generalSummary = summarizePlanItems(generalPlanItems);
  const queue = generalPlanItems.map((item) => ({ item, recommendation: recommendationById.get(item.recommendationId) })).filter((entry): entry is { item: ResumeImprovementPlanItem; recommendation: IntelligenceRecommendation } => Boolean(entry.recommendation))
    ?? analysis.recommendations.map((recommendation) => ({ recommendation, item: null }));
  const nextQueueEntry = queue.find(({ item }) => !item || item.status === "ready" || item.status === "needs_user_fact") ?? queue[0] ?? null;
  return (
    <div className="py-4" data-testid="builder-live-review" aria-busy={state === "analyzing"}>
      <p role="status" aria-atomic="true" className="sr-only">{state === "analyzing" ? "Resume analysis is updating." : `Resume analysis updated. Current score ${score == null ? "unavailable" : Math.round(score)} out of 100.`}</p>
      {roleTargets}
      <label className="mb-4 block"><span className="text-[11px] font-medium text-muted">Target role</span><input value={targetRole} maxLength={160} onChange={(event) => onTargetRole(event.target.value)} placeholder="General resume quality" className="mt-1.5 h-9 w-full rounded-md border border-ui bg-control px-3 text-xs outline-none focus:border-brand" /></label>
      {analysis.jobMatch && <ResumeTailoringQueue jobMatch={analysis.jobMatch} recommendations={analysis.tailoringRecommendations ?? []} plan={improvementPlan} onLocate={onLocate} onReview={onReview} onCreateVariant={onCreateVariant} creatingVariant={creatingVariant} />}
      <div className="flex items-start justify-between gap-4 border-b border-ui pb-4">
        <div><p className="text-xs font-medium text-muted">Resume quality</p><p className="mt-1 text-3xl font-semibold tabular-nums">{score == null ? "--" : Math.round(score)}<span className="ml-1 text-sm font-normal text-subtle">/100</span></p></div>
        <div className="text-right"><p className="text-xs font-medium capitalize">{analysis.overallScore.status}</p><p className="mt-1 text-[10px] text-muted">{Math.round(analysis.confidence * 100)}% confidence</p>{state === "analyzing" && <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-brand-light"><LoaderCircle className="h-3 w-3 animate-spin motion-reduce:animate-none" />Updating</p>}</div>
      </div>
      <p className="mt-3 text-[10px] leading-4 text-subtle">This score is optimization guidance, not a score employers receive. Improve the evidence behind it instead of chasing the number.</p>

      <section className="mt-4 border-y border-ui py-4" aria-labelledby="builder-quality-target">
        <div className="flex items-start justify-between gap-3">
          <div><h2 id="builder-quality-target" className="text-sm font-semibold">90+ quality target</h2><p className="mt-1 text-[10px] leading-4 text-muted">A readiness target based on visible evidence, not a hiring guarantee.</p></div>
          <span className={`shrink-0 text-xs font-semibold ${scorePath.targetReached ? "text-success-light" : "text-brand-light"}`}>{scorePath.targetReached ? "Target met" : `${scorePath.gap ?? "--"} pts left`}</span>
        </div>
        <div className="relative mt-3 h-2 overflow-hidden rounded bg-white/8" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score == null ? undefined : Math.round(score)} aria-valuetext={score == null ? "Quality score unavailable" : `Quality score ${Math.round(score)} out of 100; target 90`}>
          <span className="block h-full rounded bg-brand transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }} />
          <span className="absolute inset-y-0 left-[90%] w-px bg-white" aria-hidden="true" />
        </div>
        {scorePath.projectedScore != null && !scorePath.targetReached && <p className="mt-2 text-[10px] leading-4 text-muted">Current recommendations indicate a possible score near {scorePath.projectedScore}. Impacts can overlap, so re-analyze after every accepted change.</p>}
        <div className="mt-4 flex items-center justify-between gap-3"><div><p className="text-xs font-medium">ATS-safe format</p><p className="mt-0.5 text-[10px] text-muted">{passedFormatChecks}/{formatChecks.length} checks passed</p></div><Button size="sm" variant="secondary" onClick={onApplyAtsLayout}>Apply safe layout</Button></div>
        <div className="mt-3 space-y-2">{formatChecks.map((check) => <div key={check.id} className="flex items-start gap-2 text-[10px]"><span className={`mt-0.5 ${check.passed ? "text-success-light" : "text-warning-light"}`}>{check.passed ? <CheckCircle2 className="h-3.5 w-3.5" aria-label="Passed" /> : <CircleAlert className="h-3.5 w-3.5" aria-label="Needs attention" />}</span><span><span className="font-medium text-foreground/70">{check.label}</span>{!check.passed && <span className="mt-0.5 block leading-4 text-muted">{check.guidance}</span>}</span></div>)}</div>
        <div className="mt-4 border-t border-ui pt-3">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-xs font-medium">Export certification</p><p className="mt-0.5 text-[10px] leading-4 text-muted">Render PDF and DOCX, extract both files, and score what a parser can read.</p></div>
            <Button size="sm" variant="secondary" onClick={onVerifyExport} disabled={exportVerificationState === "verifying"}><ScanSearch className={`h-3.5 w-3.5 ${exportVerificationState === "verifying" ? "animate-pulse motion-reduce:animate-none" : ""}`} />{exportVerificationState === "verifying" ? "Verifying" : "Verify exports"}</Button>
          </div>
          {exportVerification && verificationIsCurrent && <ExportVerificationResult verification={exportVerification.data} />}
          {exportVerification && !verificationIsCurrent && <p className="mt-2 rounded-md border border-warning/20 bg-warning/5 px-2.5 py-2 text-[10px] leading-4 text-warning-light">The draft or template changed after the last export verification. Verify again before relying on that result.</p>}
          {exportVerificationState === "error" && <p className="mt-2 text-[10px] leading-4 text-danger-light">The exported files could not be verified. Your draft was not changed.</p>}
          <p className="mt-2 text-[9px] leading-4 text-subtle">This verifies Talent Launch parsing and quality methodology. Employer systems can interpret files differently.</p>
        </div>
      </section>

      <div className="mt-4 space-y-3" aria-label="Resume quality categories">
        {analysis.categoryScores.map((category) => (
          <div key={category.categoryId}>
            <div className="flex items-center justify-between gap-3 text-[11px]"><span className="truncate text-muted">{category.name}</span><span className="shrink-0 tabular-nums">{category.score == null ? "N/A" : Math.round(category.score)}</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-white/8"><span className="block h-full rounded bg-brand transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, category.score ?? 0))}%` }} /></div>
          </div>
        ))}
      </div>

      <div className="mt-5 border-t border-ui pt-4">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">90+ improvement queue</h2><p className="mt-0.5 text-[10px] text-muted">Evidence first, then one reviewable change.</p></div><span className="text-[10px] text-muted">{analysis.recommendations.length} open</span></div>
        {improvementPlan && <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]"><QueueCount label="Ready" value={generalSummary.ready} tone="text-success-light" /><QueueCount label="Needs details" value={generalSummary.needs_user_fact} tone="text-warning-light" /><QueueCount label="Needs evidence" value={generalSummary.needs_external_evidence} tone="text-muted" /><QueueCount label="Conflicts" value={generalSummary.conflict} tone="text-danger-light" /></div>}
        <div className="mt-2 divide-y divide-ui">
          {queue.map(({ recommendation, item }) => {
            const isNext = recommendation.recommendationId === nextQueueEntry?.recommendation.recommendationId;
            return <article key={recommendation.recommendationId} className={`py-3 ${isNext ? "my-2 rounded-md border border-brand/25 bg-brand/5 px-2.5" : ""}`} data-testid="builder-recommendation" data-priority={isNext ? "next" : undefined}>
              <div className="flex items-start justify-between gap-3"><div className="min-w-0">{isNext && <p className="mb-0.5 text-[9px] font-semibold text-brand-light">Best next step</p>}<h3 className="text-xs font-medium leading-5">{recommendation.title}</h3>{item && <p className={`mt-0.5 text-[9px] font-semibold uppercase ${queueTone(item.status)}`}>{queueLabel(item.status)}</p>}</div><span className="shrink-0 text-[10px] font-medium text-brand-light">+{recommendation.expectedMechanicalDelta.min}-{recommendation.expectedMechanicalDelta.max}</span></div>
              <p className="mt-1 text-[10px] leading-4 text-muted">{recommendation.action}</p>
              {recommendation.evidenceTarget?.quote && <p className="mt-2 line-clamp-2 border-l border-ui pl-2 text-[10px] leading-4 text-subtle">{recommendation.evidenceTarget.quote}</p>}
              {item?.evidence[0] && <p className="mt-2 text-[10px] leading-4 text-foreground/55"><span className="font-medium text-foreground/70">Evidence:</span> {item.evidence[0].explanation}</p>}
              {item?.question && <p className="mt-2 rounded-md border border-warning/20 bg-warning/5 px-2 py-1.5 text-[10px] leading-4 text-warning-light">{item.question}</p>}
              <details className="mt-2 text-[10px] text-muted"><summary className="cursor-pointer font-medium text-foreground/60">Why and expected improvement</summary><p className="mt-1 leading-4">{recommendation.expectedUserValue}</p><p className="mt-1 leading-4">Evidence confidence: {Math.round(recommendation.confidence * 100)}%. Re-run analysis after applying the fix to verify the impact.</p></details>
              <div className="mt-2 flex justify-end gap-2">{recommendation.evidenceTarget?.quote && <button type="button" onClick={() => onLocate(recommendation)} className="h-7 rounded-md border border-ui px-2 text-[10px] hover:bg-surface-hover">Locate</button>}<button type="button" onClick={() => onReview(recommendation)} className="h-7 rounded-md bg-brand px-2.5 text-[10px] font-medium text-white hover:bg-brand-strong">{isNext ? "Start fix" : "Review fix"}</button></div>
            </article>;
          })}
          {!analysis.recommendations.length && <p className="py-5 text-xs leading-5 text-success-light">No priority issues remain under the current methodology.</p>}
        </div>
      </div>
      {state === "error" && <p role="status" className="mt-3 text-[10px] leading-4 text-warning-light">The last update failed. Showing the most recent successful analysis.</p>}
    </div>
  );
}

function ExportVerificationResult({ verification }: { verification: ResumeExportVerificationBundle }) {
  const artifactsCertified = verification.pdf.certified && verification.docx.certified;
  const tone = verification.verified90Plus ? "text-success-light" : artifactsCertified ? "text-warning-light" : "text-danger-light";
  return <div className="mt-3 rounded-md border border-ui bg-control px-3 py-2.5" data-testid="builder-export-verification">
    <div className="flex items-center justify-between gap-3">
      <span className={`text-xs font-semibold ${tone}`}>{verification.verified90Plus ? "90+ verified in draft and exports" : artifactsCertified ? "Template parsing certified" : "Export needs review"}</span>
      <ShieldCheck className={`h-4 w-4 ${tone}`} aria-hidden="true" />
    </div>
    <div className="mt-2 grid grid-cols-3 gap-1.5" aria-label="Draft and export scores">
      <ExportScore label="Draft" score={verification.draft.score} status={verification.draft.score == null ? "review" : "scored"} />
      <ExportScore label="PDF" score={verification.pdf.score} status={verification.pdf.certified ? "verified" : "review"} />
      <ExportScore label="DOCX" score={verification.docx.score} status={verification.docx.certified ? "verified" : "review"} />
    </div>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <ArtifactVerification verification={verification.pdf} />
      <ArtifactVerification verification={verification.docx} />
    </div>
    {(verification.pdf.warnings[0] || verification.docx.warnings[0]) && <p className="mt-2 text-[10px] leading-4 text-warning-light">{verification.pdf.warnings[0] ?? verification.docx.warnings[0]}</p>}
  </div>;
}

function ExportScore({ label, score, status }: { label: string; score: number | null; status: "scored" | "verified" | "review" }) {
  return <div className="rounded border border-ui px-2 py-1.5 text-center"><p className="text-[9px] text-muted">{label}</p><p className="mt-0.5 text-sm font-semibold tabular-nums">{score == null ? "--" : Math.round(score)}</p><p className={`text-[8px] ${status === "review" ? "text-warning-light" : "text-success-light"}`}>{status}</p></div>;
}

function ArtifactVerification({ verification }: { verification: ResumeExportVerification }) {
  return <dl className="rounded border border-ui px-2 py-1.5 text-[9px]">
    <div className="mb-1 flex items-center justify-between gap-2"><dt className="font-semibold uppercase">{verification.format}</dt><dd className={verification.certified ? "text-success-light" : "text-warning-light"}>{verification.certified ? "Certified" : "Review"}</dd></div>
    <div className="flex justify-between gap-2"><dt className="text-muted">Text</dt><dd>{verification.textRetention}%</dd></div>
    <div className="flex justify-between gap-2"><dt className="text-muted">Sections</dt><dd>{verification.sections.retained}/{verification.sections.total}</dd></div>
    <div className="flex justify-between gap-2"><dt className="text-muted">Contacts</dt><dd>{verification.contacts.retained}/{verification.contacts.total}</dd></div>
    <div className="flex justify-between gap-2"><dt className="text-muted">Links</dt><dd>{verification.links.retained}/{verification.links.total}</dd></div>
    <div className="flex justify-between gap-2"><dt className="text-muted">Pages</dt><dd>{verification.pages ?? "Word reflow"}</dd></div>
  </dl>;
}

function QueueCount({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="flex items-center justify-between rounded-md border border-ui px-2 py-1.5"><span className="text-muted">{label}</span><span className={`font-semibold tabular-nums ${tone}`}>{value}</span></div>;
}

function summarizePlanItems(items: ResumeImprovementPlanItem[]): ResumeImprovementPlan["summary"] {
  const summary: ResumeImprovementPlan["summary"] = { ready: 0, needs_user_fact: 0, needs_external_evidence: 0, conflict: 0 };
  for (const item of items) summary[item.status] += 1;
  return summary;
}

function queueLabel(status: ResumeImprovementPlanItem["status"]): string {
  return status === "ready" ? "Ready to improve" : status === "needs_user_fact" ? "Needs your details" : status === "needs_external_evidence" ? "Build evidence first" : "Resolve conflict first";
}

function queueTone(status: ResumeImprovementPlanItem["status"]): string {
  return status === "ready" ? "text-success-light" : status === "needs_user_fact" ? "text-warning-light" : status === "conflict" ? "text-danger-light" : "text-muted";
}

function SaveStatus({ state, revision, savedAt }: { state: "saved" | "saving" | "unsaved" | "error"; revision: number; savedAt: string | null }) {
  const savedTime = savedAt ? new Date(savedAt).toISOString().slice(11, 16) : null;
  const label = state === "saved" ? "Saved" : state === "saving" ? "Saving" : state === "unsaved" ? "Unsaved changes" : "Save failed";
  const Icon = state === "saved" ? CheckCircle2 : state === "saving" ? LoaderCircle : state === "error" ? CircleAlert : Save;
  const detail = savedTime ? `${label} / draft r${revision} / ${savedTime} UTC` : label;
  return (
    <span role="status" aria-live="polite" aria-label={detail} title={detail} data-save-state={state} className={`flex shrink-0 items-center gap-1.5 text-xs ${state === "saved" ? "text-success-light" : state === "error" ? "text-danger-light" : "text-muted"}`}>
      <Icon className={`h-3.5 w-3.5 ${state === "saving" ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
      <span className="hidden md:inline" aria-hidden="true">{label}</span>
    </span>
  );
}

function PageFitStatus({ metrics }: { metrics: DocumentPageMetrics | null }) {
  if (!metrics) return <span className="text-muted">Measuring page</span>;
  const label = `${metrics.pages} ${metrics.pages === 1 ? "page" : "pages"} | ${metrics.utilization}% of final page`;
  return <span title={label} className={metrics.pages > 2 ? "font-medium text-danger-light" : "text-success-light"}>{metrics.pages} {metrics.pages === 1 ? "page" : "pages"} | {metrics.utilization}% filled</span>;
}

function BuilderVersionsPanel({ versionView, onVersionView, variantName, onVariantName, variantType, onVariantType, variants, versions, baseVersionId, activeVariantId, busy, creatingVariant, activeJobTarget, variantDetail, canExport, onCreate, onInspect, onRestore, onExport, onArchive, onRestoreVersion, onCloseDetail }: {
  versionView: "variants" | "history";
  onVersionView: (view: "variants" | "history") => void;
  variantName: string;
  onVariantName: (value: string) => void;
  variantType: string;
  onVariantType: (value: string) => void;
  variants: Variant[];
  versions: Version[];
  baseVersionId: string;
  activeVariantId: string | null;
  busy: boolean;
  creatingVariant: boolean;
  activeJobTarget: BuilderJobTarget | null;
  variantDetail: Record<string, unknown> | null;
  canExport: boolean;
  onCreate: () => void;
  onInspect: (id: string) => void;
  onRestore: (id: string, rebase?: boolean, resolutions?: Record<string, ResumeVariantRebaseChoice>) => void;
  onExport: (id: string, format: "pdf" | "docx") => void;
  onArchive: (id: string) => void;
  onRestoreVersion: (id: string) => void;
  onCloseDetail: () => void;
}) {
  return (
    <div className="py-4">
      <div className="grid grid-cols-2 rounded-md border border-ui bg-control p-0.5">
        <button type="button" onClick={() => onVersionView("variants")} aria-pressed={versionView === "variants"} className={`h-7 rounded text-[11px] ${versionView === "variants" ? "bg-surface-raised text-foreground" : "text-muted"}`}>Variants</button>
        <button type="button" onClick={() => onVersionView("history")} aria-pressed={versionView === "history"} className={`h-7 rounded text-[11px] ${versionView === "history" ? "bg-surface-raised text-foreground" : "text-muted"}`}>History</button>
      </div>

      {versionView === "variants" ? (
        <>
          <div className="mt-4 flex items-start justify-between gap-3">
            <div><h2 className="text-sm font-semibold">Resume variants</h2>{activeJobTarget && <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-muted">{activeJobTarget.roleTitle} | {activeJobTarget.company}</p>}</div>
            {activeJobTarget?.applicationId && <span className="rounded border border-brand/25 px-1.5 py-0.5 text-[9px] font-medium text-brand-light">Application</span>}
          </div>
          <Input aria-label="Variant name" value={variantName} onChange={(event) => onVariantName(event.target.value)} maxLength={100} className="mt-3" />
          <select aria-label="Variant type" value={variantType} onChange={(event) => onVariantType(event.target.value)} className="mt-2 h-9 w-full rounded-md border border-ui bg-control px-3 text-xs">
            {["master", "frontend", "backend", "ai", "internship", "research", "company", "role", "custom"].map((type) => <option key={type}>{type}</option>)}
          </select>
          <Button type="button" onClick={onCreate} disabled={busy || variantName.trim().length < 2} className="mt-2 w-full">
            {creatingVariant ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <ShieldCheck className="h-4 w-4" />}
            {creatingVariant ? "Verifying variant..." : activeVariantId ? "Verify and update variant" : "Verify and create variant"}
          </Button>

          <div className="mt-4 space-y-2">
            {variants.map((variant) => {
              const isCurrent = variant.freshness.status === "current";
              const canDownload = isCurrent && variant.exportCertified;
              return <article key={variant.id} className={`rounded-md border p-3 ${variant.id === activeVariantId ? "border-brand/50 bg-brand/5" : "border-ui"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate text-xs font-medium">{variant.name}</p><p className="mt-1 truncate text-[10px] text-muted">{variant.targetRole ?? variant.type}{variant.company ? ` | ${variant.company}` : ""}</p></div>
                  <div className="flex shrink-0 flex-col items-end gap-1">{variant.id === activeVariantId && <span className="text-[9px] font-medium text-brand-light">Editing</span>}<span className={`rounded border px-1.5 py-0.5 text-[9px] font-medium ${canDownload ? "border-success/25 text-success-light" : "border-warning/25 text-warning-light"}`}>{!isCurrent ? "Update required" : variant.verified90Plus ? "90+ verified" : variant.exportCertified ? "Export verified" : "Needs review"}</span></div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[10px]"><VariantScore label="Resume quality" value={variant.resumeQualityScore} /><VariantScore label="Job fit" value={variant.jobFitScore} /></div>
                {!isCurrent && <p className="mt-2 text-[10px] leading-4 text-warning-light">{resumeVariantFreshnessMessages(variant.freshness)[0]}</p>}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[9px] text-subtle">{new Date(variant.updatedAt).toLocaleDateString()}</span><div className="flex flex-wrap justify-end gap-1">{canDownload && <><button type="button" onClick={() => onExport(variant.id, "pdf")} disabled={busy || !canExport} title={canExport ? "Download certified PDF" : "Upgrade to download"} className="inline-flex h-7 items-center gap-1 rounded border border-ui px-2 text-[10px] hover:bg-surface-hover disabled:opacity-40"><Download className="h-3 w-3" />PDF</button><button type="button" onClick={() => onExport(variant.id, "docx")} disabled={busy || !canExport} title={canExport ? "Download certified DOCX" : "Upgrade to download"} className="inline-flex h-7 items-center gap-1 rounded border border-ui px-2 text-[10px] hover:bg-surface-hover disabled:opacity-40"><Download className="h-3 w-3" />DOCX</button></>}<button type="button" onClick={() => onInspect(variant.id)} className="h-7 rounded border border-ui px-2 text-[10px] hover:bg-surface-hover">{isCurrent ? "Compare" : "Review update"}</button>{isCurrent && <button type="button" onClick={() => onRestore(variant.id)} className="h-7 rounded border border-ui px-2 text-[10px] hover:bg-surface-hover">Open draft</button>}<button type="button" onClick={() => onArchive(variant.id)} className="icon-command h-7 w-7" aria-label={`Archive ${variant.name}`}><Archive className="h-3.5 w-3.5" /></button></div></div>
              </article>
            })}
            {!variants.length && <p className="py-3 text-xs text-muted">No variants yet.</p>}
          </div>
          {variantDetail && <VariantComparison key={String(variantDetail.id ?? "variant")} detail={variantDetail} busy={busy} onRebase={(id, resolutions) => onRestore(id, true, resolutions)} onClose={onCloseDetail} />}
        </>
      ) : (
        <><h2 className="mt-4 text-sm font-semibold">Version timeline</h2><div className="mt-3 space-y-2">{versions.map((version) => <div key={version.id} className="rounded-md border border-ui p-3"><div className="flex items-center justify-between"><p className="text-xs font-medium">Version {version.versionNumber}</p>{version.id === baseVersionId && <span className="text-[9px] uppercase text-success-light">Current</span>}</div><p className="mt-1 text-[10px] text-muted">{version.creationReason.replaceAll("_", " ")} | {new Date(version.readyAt ?? version.createdAt).toLocaleString()}</p>{version.id !== baseVersionId && <button type="button" onClick={() => onRestoreVersion(version.id)} className="mt-2 h-7 rounded border border-ui px-2 text-[10px] hover:bg-surface-hover">Restore as new version</button>}</div>)}</div></>
      )}
    </div>
  );
}

function VariantScore({ label, value }: { label: string; value: number | null }) {
  return <div className="flex items-center justify-between border-t border-ui pt-1.5"><span className="text-muted">{label}</span><span className="font-semibold tabular-nums">{value == null ? "--" : Math.round(value)}</span></div>;
}

const ACCENT_SWATCHES = ["#1f5fa8", "#0f766e", "#334155", "#7c3aed", "#be185d", "#b45309"];

function DesignPanel({ document, settings, setSettings, onTemplate }: { document: CanonicalResumeDocument; settings: ResumeBuilderSettings; setSettings: (settings: ResumeBuilderSettings) => void; onTemplate: (id: ResumeBuilderSettings["templateId"]) => void }) {
  const update = <K extends keyof ResumeBuilderSettings>(key: K, value: ResumeBuilderSettings[K]) => setSettings({ ...settings, [key]: value });
  const selectedTemplate = getResumeTemplate(settings.templateId);
  const previewModel = useMemo(() => buildResumeTemplateModel(document), [document]);
  const resetTemplate = () => setSettings(normalizeBuilderSettings({ ...selectedTemplate, accentColor: selectedTemplate.accent }));
  const swatches = [...new Set([selectedTemplate.accent, ...ACCENT_SWATCHES])];
  return (
    <div className="py-4">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Templates</h2><p className="mt-1 text-xs text-muted">{selectedTemplate.label} | {selectedTemplate.group}</p></div><button type="button" onClick={resetTemplate} className="icon-command h-8 w-8" title="Reset style changes" aria-label="Reset style changes"><RotateCcw className="h-3.5 w-3.5" /></button></div>
      <p className="mt-2 text-[10px] leading-4 text-muted">{selectedTemplate.description}</p>
      <div className="mt-3 border-y border-ui py-2.5 text-[10px] leading-4">
        <p className="flex items-center gap-1.5 font-medium text-foreground"><ShieldCheck className="h-3.5 w-3.5 text-success-light" aria-hidden="true" />{selectedTemplate.atsProfile === "strict" ? "Strict ATS preset" : "ATS-compatible preset"}</p>
        <p className="mt-1 text-muted"><span className="text-foreground/70">Best for:</span> {selectedTemplate.bestFor}</p>
        <p className="mt-1 text-muted">{selectedTemplate.atsNote}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {RESUME_TEMPLATES.map((template) => (
          <button type="button" key={template.templateId} onClick={() => onTemplate(template.templateId)} aria-pressed={settings.templateId === template.templateId} title={template.description} className={`min-w-0 rounded-lg border p-2 text-left transition-colors ${settings.templateId === template.templateId ? "border-brand bg-brand/10" : "border-ui bg-control hover:border-ui-strong"}`}>
            <TemplateThumbnail template={template} model={previewModel} />
            <span className="mt-2 flex min-w-0 items-center justify-between gap-1"><span className="truncate text-[11px] font-medium">{template.label}</span>{settings.templateId === template.templateId && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-brand-light" aria-hidden="true" />}</span>
            <span className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-muted"><span className="truncate">{template.group}</span><span className={template.atsProfile === "strict" ? "text-success-light" : "text-muted"}>{template.atsProfile === "strict" ? "Strict" : "Standard"}</span></span>
          </button>
        ))}
      </div>
      <h3 className="mt-5 text-xs font-medium text-foreground">Layout</h3>
      <div className="mt-3 grid gap-3">
        <ChoiceGroup label="Text size" value={settings.fontSize} options={[{ value: "small", label: "S" }, { value: "normal", label: "M" }, { value: "large", label: "L" }]} onChange={(value) => update("fontSize", value as ResumeBuilderSettings["fontSize"])} />
        <ChoiceGroup label="Density" value={settings.density} options={[{ value: "compact", label: "Compact" }, { value: "comfortable", label: "Balanced" }, { value: "spacious", label: "Open" }]} onChange={(value) => update("density", value as ResumeBuilderSettings["density"])} />
        <ChoiceGroup label="Header" value={settings.contactAlignment} options={[{ value: "left", label: "Left", icon: <AlignLeft className="h-3.5 w-3.5" /> }, { value: "center", label: "Center", icon: <AlignCenter className="h-3.5 w-3.5" /> }, { value: "right", label: "Right", icon: <AlignRight className="h-3.5 w-3.5" /> }]} onChange={(value) => update("contactAlignment", value as ResumeBuilderSettings["contactAlignment"])} />
        <Field label="Font"><select value={settings.font} onChange={(event) => update("font", event.target.value as ResumeBuilderSettings["font"])} className="property-input"><option value="droid">Droid Sans</option><option value="roboto">Roboto</option><option value="verdanaSans">Verdana</option><option value="verdanaSerif">Serif</option></select></Field>
        <Field label="Margins"><select value={settings.margin} onChange={(event) => update("margin", event.target.value as ResumeBuilderSettings["margin"])} className="property-input"><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></select></Field>
        <Field label="Spacing"><select value={settings.lineHeight} onChange={(event) => update("lineHeight", event.target.value as ResumeBuilderSettings["lineHeight"])} className="property-input"><option value="tight">Tight</option><option value="normal">Normal</option><option value="relaxed">Relaxed</option></select></Field>
        <Field label="Bullets"><select value={settings.bulletStyle} onChange={(event) => update("bulletStyle", event.target.value as ResumeBuilderSettings["bulletStyle"])} className="property-input"><option value="dot">Dot</option><option value="dash">Dash</option><option value="square">Square</option><option value="circle">Circle</option><option value="decimal">Decimal</option></select></Field>
        <Field label="Sections"><select value={settings.headingStyle} onChange={(event) => update("headingStyle", event.target.value as ResumeBuilderSettings["headingStyle"])} className="property-input"><option value="ruled">Ruled</option><option value="shaded">Shaded</option></select></Field>
        <Field label="Heading"><select value={settings.headingCase} onChange={(event) => update("headingCase", event.target.value as ResumeBuilderSettings["headingCase"])} className="property-input"><option value="normal">Title case</option><option value="uppercase">Uppercase</option></select></Field>
        <Field label="Divider"><select value={settings.rulePosition} onChange={(event) => update("rulePosition", event.target.value as ResumeBuilderSettings["rulePosition"])} className="property-input"><option value="below">Below</option><option value="above">Above</option></select></Field>
        <Field label="Accent"><div className="flex flex-wrap items-center gap-1.5">{swatches.map((color) => <button key={color} type="button" onClick={() => update("accentColor", color)} aria-label={`Use accent ${color}`} aria-pressed={(settings.accentColor ?? selectedTemplate.accent).toLowerCase() === color.toLowerCase()} className={`h-6 w-6 rounded border-2 transition-transform hover:scale-105 ${(settings.accentColor ?? selectedTemplate.accent).toLowerCase() === color.toLowerCase() ? "border-white" : "border-transparent"}`} style={{ backgroundColor: color }} />)}<label className="relative grid h-6 w-6 cursor-pointer place-items-center rounded border border-ui bg-control" title="Custom accent"><span className="text-xs" aria-hidden="true">+</span><input aria-label="Custom accent color" type="color" value={settings.accentColor ?? selectedTemplate.accent} onChange={(event) => update("accentColor", event.target.value)} className="absolute inset-0 cursor-pointer opacity-0" /></label></div></Field>
      </div>
    </div>
  );
}

function TemplateThumbnail({ template, model }: { template: (typeof RESUME_TEMPLATES)[number]; model: ResumeTemplateModel }) {
  const textAlign = template.contactAlignment;
  const fontFamily = template.font === "verdanaSerif" ? "Georgia, serif" : template.font === "roboto" ? "Roboto, Arial, sans-serif" : template.font === "droid" ? "Droid Sans, Arial, sans-serif" : "Verdana, Arial, sans-serif";
  return (
    <div aria-hidden="true" className="mx-auto aspect-[210/297] h-32 overflow-hidden rounded-sm border border-slate-200 bg-white px-2.5 py-2 text-slate-800 shadow-sm" style={{ fontFamily }}>
      <div className={template.pdfTemplate === "modern" ? "border-b-2 pb-1" : "border-b pb-1"} style={{ borderColor: template.pdfTemplate === "modern" ? template.accent : "#475569", textAlign }}>
        <p className="truncate text-[6px] font-bold leading-none" style={{ color: template.pdfTemplate === "modern" ? template.accent : "#111827" }}>{model.name}</p>
        {model.headline && <p className="mt-0.5 truncate text-[3.5px] font-medium leading-none">{model.headline}</p>}
        <p className="mt-0.5 truncate text-[3px] leading-none text-slate-500">{model.contact.slice(0, 3).join(" | ")}</p>
      </div>
      <div className="mt-1 space-y-1">
        {model.sections.slice(0, 4).map((section) => (
          <div key={section.id}>
            <p className={`truncate text-[3.5px] font-bold leading-[6px] ${template.headingStyle === "shaded" ? "px-0.5 text-slate-800" : "border-b"}`} style={template.headingStyle === "shaded" ? { backgroundColor: "#e9edf2" } : { borderColor: template.accent, color: template.accent }}>{template.headingCase === "uppercase" ? section.heading.toUpperCase() : section.heading}</p>
            {section.entries.slice(0, 2).map((entry) => <div key={entry.id} className="mt-0.5"><p className="truncate text-[3.25px] font-semibold leading-[5px]">{entry.primary ?? entry.detail}</p>{entry.bullets.slice(0, 2).map((bullet, index) => <p key={index} className="truncate text-[2.75px] leading-[4px] text-slate-500">{template.bulletStyle === "dash" ? "-" : "•"} {bullet}</p>)}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid grid-cols-[75px_1fr] items-center gap-2 text-xs text-muted"><span>{label}</span>{children}</label>; }

function ChoiceGroup({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string; icon?: React.ReactNode }[]; onChange: (value: string) => void }) {
  return <div className="grid grid-cols-[75px_1fr] items-center gap-2 text-xs text-muted"><span>{label}</span><div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-md border border-ui bg-control p-0.5">{options.map((option) => <button key={option.value} type="button" onClick={() => onChange(option.value)} aria-pressed={value === option.value} title={option.label} className={`flex h-7 min-w-0 items-center justify-center gap-1 rounded px-1.5 text-[11px] font-medium transition-colors ${value === option.value ? "bg-surface-raised text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}>{option.icon}{option.icon ? <span className="sr-only">{option.label}</span> : option.label}</button>)}</div></div>;
}

function VariantComparison({ detail, busy, onRebase, onClose }: { detail: Record<string, unknown>; busy: boolean; onRebase: (id: string, resolutions: Record<string, ResumeVariantRebaseChoice>) => void; onClose: () => void }) {
  const comparison = detail.comparison && typeof detail.comparison === "object" ? detail.comparison as Record<string, unknown> : {};
  const values = [...(Array.isArray(comparison.changedSections) ? comparison.changedSections : []), ...(Array.isArray(comparison.addedSections) ? comparison.addedSections : []), ...(Array.isArray(comparison.removedSections) ? comparison.removedSections : [])];
  const report = detail.tailoringReport && typeof detail.tailoringReport === "object" ? detail.tailoringReport as Record<string, unknown> : {};
  const quality = report.resumeQuality && typeof report.resumeQuality === "object" ? report.resumeQuality as Record<string, unknown> : {};
  const jobMatch = report.jobMatch && typeof report.jobMatch === "object" ? report.jobMatch as Record<string, unknown> : {};
  const readiness = report.readiness && typeof report.readiness === "object" ? report.readiness as Record<string, unknown> : {};
  const blockers = Array.isArray(readiness.blockers) ? readiness.blockers.filter((item): item is string => typeof item === "string") : [];
  const warnings = Array.isArray(readiness.warnings) ? readiness.warnings.filter((item): item is string => typeof item === "string") : [];
  const numeric = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
  const qualityScore = numeric(quality.score);
  const jobFitScore = numeric(jobMatch.score);
  const freshness = detail.freshness && typeof detail.freshness === "object" ? detail.freshness as ResumeVariantFreshness : { status: "unknown", reasons: ["verification_context_missing"] } satisfies ResumeVariantFreshness;
  const rebase = detail.rebasePreview && typeof detail.rebasePreview === "object" ? detail.rebasePreview as Record<string, unknown> : {};
  const conflicts = Array.isArray(rebase.conflicts) ? rebase.conflicts.filter((item): item is ResumeVariantRebaseConflict => Boolean(item && typeof item === "object" && typeof (item as ResumeVariantRebaseConflict).key === "string" && typeof (item as ResumeVariantRebaseConflict).label === "string")) : [];
  const variantId = typeof detail.id === "string" ? detail.id : null;
  const [resolutions, setResolutions] = useState<Record<string, ResumeVariantRebaseChoice>>({});
  const unresolved = conflicts.filter((conflict) => !resolutions[conflict.key]).length;
  return <div className="mt-4 border-t border-ui pt-3"><div className="flex items-center justify-between"><p className="text-xs font-medium">Comparison</p><button type="button" onClick={onClose} className="text-[10px] text-muted hover:text-foreground">Close</button></div><p className="mt-2 text-[10px] leading-4 text-muted">{comparison.changedHeader ? "Header changed. " : ""}{comparison.reordered ? "Sections reordered. " : ""}{values.length ? `${values.join(", ")} changed.` : "No content differences."}</p>{freshness.status !== "current" && <div className="mt-3 rounded-md border border-warning/25 bg-warning/5 p-3"><p className="text-[10px] font-medium text-warning-light">Review before rebasing</p><ul className="mt-1.5 space-y-1 text-[10px] leading-4 text-muted">{resumeVariantFreshnessMessages(freshness).map((message) => <li key={message}>{message}</li>)}</ul>{conflicts.length > 0 && <div className="mt-3 space-y-3 border-t border-warning/20 pt-3">{conflicts.map((conflict) => <ResumeRebaseConflict key={conflict.key} conflict={conflict} choice={resolutions[conflict.key]} onChoice={(choice) => setResolutions((current) => ({ ...current, [conflict.key]: choice }))} />)}</div>}{variantId && <Button type="button" size="sm" className="mt-3 w-full" disabled={busy || unresolved > 0} onClick={() => onRebase(variantId, resolutions)}>{busy ? <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RefreshCw className="h-4 w-4" />}{unresolved ? `Choose ${unresolved} change${unresolved === 1 ? "" : "s"}` : "Rebase into current draft"}</Button>}<p className="mt-2 text-[9px] leading-4 text-subtle">Non-overlapping edits merge automatically. Nothing is published until you review and verify the new draft.</p></div>}{(qualityScore != null || jobFitScore != null) && <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]"><VariantScore label="Resume quality" value={qualityScore} /><VariantScore label="Job fit" value={jobFitScore} /></div>}{[...blockers, ...warnings].length > 0 && <ul className="mt-3 space-y-1 border-t border-ui pt-2 text-[10px] leading-4 text-muted">{[...blockers, ...warnings].slice(0, 4).map((item) => <li key={item} className="flex gap-1.5"><CircleAlert className="mt-0.5 h-3 w-3 shrink-0 text-warning-light" aria-hidden="true" /><span>{item}</span></li>)}</ul>}</div>;
}

function ResumeRebaseConflict({ conflict, choice, onChoice }: { conflict: ResumeVariantRebaseConflict; choice?: ResumeVariantRebaseChoice; onChoice: (choice: ResumeVariantRebaseChoice) => void }) {
  const preview = (value: string | null) => value?.trim() || "Removed in this version";
  return <fieldset><legend className="text-[10px] font-medium text-foreground">{conflict.label}</legend><details className="mt-1.5 text-[9px] text-subtle"><summary className="cursor-pointer hover:text-muted">View original Base content</summary><pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap rounded border border-ui bg-control p-2 font-sans leading-4">{preview(conflict.oldBase)}</pre></details><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => onChoice("current")} aria-pressed={choice === "current"} className={`min-w-0 rounded border p-2 text-left ${choice === "current" ? "border-brand bg-brand/10" : "border-ui bg-control hover:border-ui-strong"}`}><span className="text-[9px] font-medium text-foreground">Current Base</span><span className="mt-1 block max-h-24 overflow-auto whitespace-pre-wrap break-words text-[9px] leading-4 text-muted">{preview(conflict.currentBase)}</span></button><button type="button" onClick={() => onChoice("variant")} aria-pressed={choice === "variant"} className={`min-w-0 rounded border p-2 text-left ${choice === "variant" ? "border-brand bg-brand/10" : "border-ui bg-control hover:border-ui-strong"}`}><span className="text-[9px] font-medium text-foreground">Tailored variant</span><span className="mt-1 block max-h-24 overflow-auto whitespace-pre-wrap break-words text-[9px] leading-4 text-muted">{preview(conflict.variant)}</span></button></div></fieldset>;
}
