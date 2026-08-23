"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog, Dialog } from "@/components/ui/dialog";
import { ProcessingState } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Archive,
  ArrowLeft,
  CheckCircle2,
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
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  UserRound,
  WifiOff,
  X,
} from "lucide-react";
import { DocumentEditor, type DocumentEditorChange, type DocumentEditorCommand, type DocumentEditorHistoryState, type DocumentFocusRequest, type DocumentPageMetrics, type EditorAiPreset } from "./document-editor";
import { ResumeTemplatePreview } from "./resume-template-preview";
import { ResumeTemplateGallery } from "./resume-template-gallery";
import { ResumeImprovementStudio, type ResumeImprovementReviewDecision } from "./resume-improvement-studio";
import {
  StructuredContentPanel,
  structuredContentSectionForHeading,
  structuredContentSectionLabel,
  type StructuredContentSection,
} from "./structured-content-panel";
import { RoleDiscoveryPanel } from "./role-discovery-panel";
import { ResumeTailoringQueue } from "./resume-tailoring-queue";
import { DEFAULT_BUILDER_SETTINGS, RESUME_TEMPLATES, getResumeTemplate, normalizeBuilderSettings, recommendResumeTemplateId, type ResumeBuilderSettings } from "@/lib/resume-templates";
import { builderDocumentToMarkdown, validateBuilderDocument } from "@/lib/resume-builder-document";
import { atsSafeBuilderSettings, buildResumeDocumentQualityMarkers, estimateScorePath, evaluateAtsFormat, orderResumeSectionsForAts } from "@/lib/resume-builder-quality";
import { joinResumeMarkdown, resumeVariantFreshnessMessages, splitResumeMarkdown, type ResumeMarkdownSection, type ResumeVariantFreshness, type ResumeVariantRebaseChoice, type ResumeVariantRebaseConflict } from "@/lib/resume-variants";
import {
  applyResumeImprovementSuggestion,
  applyResumeImprovementSuggestionToDocument,
  buildResumeImprovementFocusTarget,
  improvementKindForRecommendation,
  selectResumeImprovementTarget,
  type ResumeImprovementSuggestion,
} from "@/lib/resume-improvement";
import { buildResumeImprovementPlan, type ResumeImprovementPlan, type ResumeImprovementPlanItem } from "@/lib/resume-improvement-plan";
import type { IntelligenceRecommendation, ResumeIntelligenceReport } from "@/lib/resume-intelligence-types";
import type { CanonicalResumeDocument } from "@/lib/resume-foundation";
import type { ResumeExportVerification, ResumeExportVerificationBundle } from "@/lib/resume-export-verification";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";
import type { BuilderJobTarget } from "@/lib/role-discovery-contract";
import type { JobMatchIntelligence } from "@/lib/resume-job-intelligence";
import { MAX_RESUME_BUILDER_HIDDEN_SECTIONS, resolveResumeBuilderJourneyRecommendation, type GithubResumeReviewDecision, type LinkedInResumeReviewContext, type ResumeBuilderDraft, type ResumeBuilderIdentitySection, type ResumeBuilderIdentitySnapshot, type ResumeBuilderJourneyContext, type ResumeBuilderProfileSuggestionSummary, type ResumeBuilderState, type ResumeBuilderVersionSummary as Version, type ResumeVariantSummary as Variant } from "@/lib/resume-builder-contract";
import { createResumeBuilderEditorState, createResumeBuilderTransaction, resumeBuilderEditorReducer, shouldRedoBuilderStructure, shouldUndoBuilderStructure, type ResumeBuilderCommand, type ResumeBuilderContentReason, type ResumeBuilderInspector, type ResumeBuilderSelection } from "@/lib/resume-builder-state";
import { createResumeEditorIdentitySnapshot } from "@/lib/resume-editor-doc";
import {
  isResumeBuilderDraftDirtyState,
  parseResumeBuilderRecoveryContext,
  resumeBuilderRetryDelayMs,
  shouldRetryResumeBuilderSave,
  summarizeResumeBuilderConflict,
  type ResumeBuilderRecoveryContext,
  type ResumeBuilderSaveState,
} from "@/lib/resume-builder-autosave";
import { summarizeTailoringReview, type TailoringReviewDecision, type TailoringReviewProgress } from "@/lib/application-tailoring-review-contract";

type BuilderAnalysis = Pick<ResumeIntelligenceReport, "overallScore" | "categoryScores" | "sectionScores" | "recommendations"> & {
  confidence: number;
  analyzedAt: string;
  jobMatch: JobMatchIntelligence | null;
  tailoringRecommendations?: IntelligenceRecommendation[];
};

type ApiEnvelope<T> = { data?: T; detail?: string; error?: string; code?: string; retryable?: boolean; status?: number };
type DraftSaveSnapshot = {
  generation: number;
  fingerprint: string;
  source: "document" | "markdown";
  baseVersionId: string;
  title: string;
  markdown: string;
  document: CanonicalResumeDocument;
  identitySnapshot: ResumeBuilderIdentitySnapshot;
  expectedRevision: number;
  activeVariantId: string | null;
  targetRole: string;
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
};
type BuilderDraftConflict = {
  local: DraftSaveSnapshot;
  remoteState: ResumeBuilderState | null;
  loading: boolean;
  loadError: string | null;
};
type DraftSaveFailure = Error & { code: string; status: number | null; retryable: boolean };
type AppliedImprovementSnapshot = {
  document: CanonicalResumeDocument;
  markdown: string;
  source: "document" | "markdown";
  recommendationId: string | null;
  recommendationTitle: string;
  suggestion: ResumeImprovementSuggestion;
  scoreScope: "resume_quality" | "job_fit";
  scoreBefore: number | null;
  scoreAfter: number | null;
  pdfScore: number | null;
  docxScore: number | null;
};

type BuilderMarkdownSection = ResumeMarkdownSection & { id: string; itemIds: string[] };
type HiddenSectionPayload = { version: "1.0"; markdown: string; identity: ResumeBuilderIdentitySection };

function encodeHiddenSection(markdown: string, identity: ResumeBuilderIdentitySection): string {
  return JSON.stringify({ version: "1.0", markdown, identity } satisfies HiddenSectionPayload);
}

function decodeHiddenSection(value: string, fallbackId: string): HiddenSectionPayload {
  try {
    const parsed = JSON.parse(value) as Partial<HiddenSectionPayload>;
    if (parsed.version === "1.0" && typeof parsed.markdown === "string" && parsed.identity && typeof parsed.identity.id === "string" && Array.isArray(parsed.identity.itemIds)) {
      return { version: "1.0", markdown: parsed.markdown, identity: parsed.identity };
    }
  } catch {
    // Older drafts stored the section Markdown directly.
  }
  return {
    version: "1.0",
    markdown: value,
    identity: { id: fallbackId, heading: value.match(/^##\s+(.+)$/m)?.[1] ?? "Section", itemIds: [] },
  };
}

function scoreLabel(score: number | null): string {
  return score == null ? "score unavailable" : `${Math.round(score)}/100`;
}

function resumeSectionStatus(section: ResumeMarkdownSection): { label: string; tone: string } {
  const content = section.markdown
    .replace(/^##\s+.+$/m, "")
    .replace(/[#*_`>|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!content || /^add details here\.?$/i.test(content)) return { label: "Empty", tone: "text-danger-light" };
  if (content.length < 80) return { label: "Needs detail", tone: "text-warning-light" };
  return { label: "Ready", tone: "text-success-light" };
}

function draftFingerprint(input: {
  baseVersionId: string;
  markdown: string;
  document: CanonicalResumeDocument;
  identitySnapshot: ResumeBuilderIdentitySnapshot;
  source: "document" | "markdown";
  settings: ResumeBuilderSettings;
  hiddenSections: Record<string, string>;
  title: string;
  targetRole: string;
  activeVariantId: string | null;
}): string {
  return JSON.stringify(input);
}

function draftSaveFailure(message: string, code: string, status: number | null, retryable = false): DraftSaveFailure {
  return Object.assign(new Error(message), { code, status, retryable });
}

function isDraftSaveFailure(error: unknown): error is DraftSaveFailure {
  return error instanceof Error && "code" in error && "status" in error && "retryable" in error;
}

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

function builderRecoveryKey(baseResumeId: string): string {
  return `talentlaunch.builder.context.${baseResumeId}`;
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
  { id: "document", label: "Document", icon: FileText },
  { id: "review", label: "Review", icon: Gauge },
  { id: "design", label: "Design", icon: Settings2 },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "versions", label: "Versions", icon: History },
] as const;

const MOBILE_SURFACES = [
  { id: "outline", label: "Outline", icon: GripVertical },
  { id: "document", label: "Resume", icon: FileText },
  { id: "tools", label: "Inspector", icon: Settings2 },
] as const;

export function BuilderWorkspace({
  initialState,
  canAi,
  canExport,
  focusedVariantId = null,
  journeyContext = null,
  linkedinReviewContext = null,
  initialInspector = "document",
  arrivalSource = null,
}: {
  initialState: ResumeBuilderState;
  canAi: boolean;
  canExport: boolean;
  focusedVariantId?: string | null;
  journeyContext?: ResumeBuilderJourneyContext | null;
  linkedinReviewContext?: LinkedInResumeReviewContext | null;
  initialInspector?: Exclude<ResumeBuilderInspector, "content">;
  arrivalSource?: "linkedin" | null;
}) {
  const { authenticatedFetch } = useAuthenticatedFetch();
  const initialActiveVariantId = initialState.draft?.activeVariantId ?? null;
  const initialActiveVariant = initialState.variants.find((variant) => variant.id === initialActiveVariantId);
  const initialJobTargetId = jobTargetIdForVariant(initialActiveVariant, initialState.jobTargets);
  const [baseVersionId, setBaseVersionId] = useState(initialState.baseVersionId);
  const [baseVersionNumber, setBaseVersionNumber] = useState(initialState.baseVersionNumber);
  const [baseMarkdown, setBaseMarkdown] = useState(initialState.baseMarkdown);
  const [baseDocument, setBaseDocument] = useState(initialState.baseDocument);
  const [builderState, dispatchBuilder] = useReducer(
    resumeBuilderEditorReducer,
    initialState,
    (state) => {
      const editorState = createResumeBuilderEditorState(state);
      const activeInspector = focusedVariantId ? "versions" as const : initialInspector;
      return { ...editorState, selection: { ...editorState.selection, activeInspector } };
    },
  );
  const { markdown, document: resumeDocument, settings, hiddenSections, title, targetRole, activeVariantId, contentSource, identitySnapshot, selection, structuralHistory } = builderState;
  const activePanel = selection.activeInspector;
  const dispatchTransaction = useCallback((command: ResumeBuilderCommand) => {
    dispatchBuilder(createResumeBuilderTransaction(command));
  }, []);
  const setSettings = useCallback((next: ResumeBuilderSettings) => dispatchTransaction({ type: "UPDATE_SETTINGS", settings: next }), [dispatchTransaction]);
  const setTitle = useCallback((next: string) => dispatchTransaction({ type: "UPDATE_TITLE", title: next }), [dispatchTransaction]);
  const setTargetRole = useCallback((next: string) => dispatchTransaction({ type: "UPDATE_TARGET_ROLE", targetRole: next }), [dispatchTransaction]);
  const setActiveVariantId = useCallback((next: string | null) => dispatchTransaction({ type: "SELECT_VARIANT", variantId: next }), [dispatchTransaction]);
  const [variants, setVariants] = useState(initialState.variants);
  const [versions, setVersions] = useState(initialState.versions);
  const [contentSection, setContentSection] = useState<StructuredContentSection>("basics");
  const [versionView, setVersionView] = useState<"variants" | "history">("variants");
  const [editorRevision, setEditorRevision] = useState(0);
  const [draftRevision, setDraftRevision] = useState(initialState.revision);
  const [draftId, setDraftId] = useState(initialState.draft?.id ?? null);
  const [saveState, setSaveState] = useState<ResumeBuilderSaveState>("saved");
  const [message, setMessage] = useState([
    initialState.staleDraft ? "A draft from an older Base Resume was not reopened." : "",
    arrivalSource === "linkedin"
      ? "Opened from LinkedIn Coach. Review the Resume evidence here; no LinkedIn finding changes your Resume automatically."
      : "",
  ].filter(Boolean).join(" "));
  const [addSection, setAddSection] = useState("Summary");
  const [draggedSection, setDraggedSection] = useState<string | null>(null);
  const [aiPreset, setAiPreset] = useState<EditorAiPreset>(AI_PRESETS[1]);
  const [zoom, setZoom] = useState<"fit" | "100">("fit");
  const [canvasView, setCanvasView] = useState<"preview" | "edit">(initialInspector === "design" ? "preview" : "edit");
  const [variantName, setVariantName] = useState("Role-specific Resume");
  const [variantType, setVariantType] = useState("custom");
  const [variantDetail, setVariantDetail] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [creatingVariant, setCreatingVariant] = useState(false);
  const [mobileSurface, setMobileSurface] = useState<"outline" | "document" | "tools">(initialInspector === "document" && !focusedVariantId ? "document" : "tools");
  const [pageMetrics, setPageMetrics] = useState<DocumentPageMetrics | null>(null);
  const [analysis, setAnalysis] = useState<BuilderAnalysis | null>(null);
  const [analysisState, setAnalysisState] = useState<"waiting" | "analyzing" | "ready" | "error">("waiting");
  const [analysisError, setAnalysisError] = useState("");
  const [exportVerification, setExportVerification] = useState<{ fingerprint: string; data: ResumeExportVerificationBundle } | null>(null);
  const [exportVerificationState, setExportVerificationState] = useState<"idle" | "verifying" | "ready" | "error">("idle");
  const [selectedRecommendation, setSelectedRecommendation] = useState<IntelligenceRecommendation | null>(null);
  const [journeyDismissed, setJourneyDismissed] = useState(false);
  const [tailoringDecisions, setTailoringDecisions] = useState<TailoringReviewDecision[]>(journeyContext?.tailoring?.decisions ?? []);
  const [activeTailoringRecommendationId, setActiveTailoringRecommendationId] = useState(journeyContext?.tailoring ? journeyContext.recommendation.recommendationId : null);
  const [githubDecision, setGithubDecision] = useState<GithubResumeReviewDecision | null>(journeyContext?.github?.decision ?? null);
  const [lastAppliedImprovement, setLastAppliedImprovement] = useState<AppliedImprovementSnapshot | null>(null);
  const [lastTemplateChange, setLastTemplateChange] = useState<{ from: ResumeBuilderSettings; to: ResumeBuilderSettings } | null>(null);
  const [focusRequest, setFocusRequest] = useState<DocumentFocusRequest | null>(null);
  const [activeJobTargetId, setActiveJobTargetId] = useState<string | null>(initialJobTargetId);
  const [lastSavedAt, setLastSavedAt] = useState(initialState.draft?.updatedAt ?? null);
  const [editorCommand, setEditorCommand] = useState<DocumentEditorCommand | null>(null);
  const [editorHistory, setEditorHistory] = useState<DocumentEditorHistoryState>({ canUndo: false, canRedo: false, undoDepth: 0, redoDepth: 0 });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [draftConflict, setDraftConflict] = useState<BuilderDraftConflict | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [conflictAction, setConflictAction] = useState<"reload" | "copy" | "retry" | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null);
  const [textAction, setTextAction] = useState<{ title: string; label: string; value: string; apply: (value: string) => void } | null>(null);
  const pendingSaveRef = useRef<DraftSaveSnapshot | null>(null);
  const activeSaveRef = useRef<Promise<void> | null>(null);
  const autosavePausedRef = useRef(false);
  const isOnlineRef = useRef(true);
  const builderStateRef = useRef(builderState);
  const baseVersionIdRef = useRef(baseVersionId);
  const savedJustNowTimerRef = useRef(0);
  const recoveryFrameRef = useRef(0);
  const recoveryRestoreFrameRef = useRef(0);
  const recoveryRestoredRef = useRef(false);
  const canvasScrollRef = useRef({ top: 0, left: 0 });
  const initialDraftFingerprint = draftFingerprint({ baseVersionId, markdown, document: resumeDocument, identitySnapshot, source: contentSource, settings, hiddenSections, title, targetRole, activeVariantId });
  const latestSave = useRef(initialDraftFingerprint);
  const observedFingerprintRef = useRef(initialDraftFingerprint);
  const [lastSavedFingerprint, setLastSavedFingerprint] = useState(initialDraftFingerprint);
  const currentGenerationRef = useRef(0);
  const acknowledgedGenerationRef = useRef(0);
  const draftRevisionRef = useRef(draftRevision);
  const draftIdRef = useRef(draftId);
  const resumeDocumentRef = useRef(resumeDocument);
  const identitySnapshotRef = useRef(identitySnapshot);
  const saveStateRef = useRef(saveState);
  const updateSaveState = useCallback((next: ResumeBuilderSaveState) => {
    saveStateRef.current = next;
    setSaveState(next);
  }, []);
  const autoVerifyAfterAnalysisRef = useRef<"accepted_change" | "undo" | null>(null);
  const settingsRef = useRef(settings);
  const targetRoleRef = useRef(targetRole);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const inspectorScrollRef = useRef<HTMLDivElement>(null);
  const queueDraftSaveRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const focusedVariantHandledRef = useRef(false);
  const journeyHandledRef = useRef(false);
  const staleFocusHandledRef = useRef(false);
  const recoveryContextRef = useRef<Omit<ResumeBuilderRecoveryContext, "version" | "documentId" | "savedAt">>({
    selection,
    mobileSurface,
    contentSection,
    versionView,
    canvasView,
    zoom,
    canvasScrollTop: 0,
    canvasScrollLeft: 0,
  });
  const workingFingerprint = useMemo(() => draftFingerprint({ baseVersionId, markdown, document: resumeDocument, identitySnapshot, source: contentSource, settings, hiddenSections, title, targetRole, activeVariantId }), [activeVariantId, baseVersionId, contentSource, hiddenSections, identitySnapshot, markdown, resumeDocument, settings, targetRole, title]);
  const workingFingerprintRef = useRef(workingFingerprint);
  const sections = useMemo(() => splitResumeMarkdown(markdown).sections, [markdown]);
  const editorSections = useMemo<BuilderMarkdownSection[]>(() => sections.map((section, index) => ({
    ...section,
    id: identitySnapshot.sections[index]?.id ?? `section:${section.key}`,
    itemIds: identitySnapshot.sections[index]?.itemIds ?? [],
  })), [identitySnapshot.sections, sections]);
  const visibleSections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return editorSections;
    return editorSections.filter((section) => section.markdown.toLowerCase().includes(query));
  }, [editorSections, searchQuery]);
  const selectedSection = useMemo(() => editorSections.find((section) => section.id === selection.sectionId) ?? null, [editorSections, selection.sectionId]);
  const wordCount = useMemo(() => markdown.replace(/[#*_`>|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);
  const draftDiffersFromBase = useMemo(() => {
    const baseSettings = normalizeBuilderSettings(baseDocument.presentation ?? DEFAULT_BUILDER_SETTINGS);
    return markdown.trim() !== baseMarkdown.trim()
      || JSON.stringify(settings) !== JSON.stringify(baseSettings)
      || Object.keys(hiddenSections).length > 0;
  }, [baseDocument.presentation, baseMarkdown, hiddenSections, markdown, settings]);
  const allRecommendations = useMemo(() => {
    const current = analysis
      ? [...analysis.recommendations, ...(analysis.tailoringRecommendations ?? [])]
      : [];
    const githubRecommendation = journeyContext?.source === "github"
      ? journeyContext.recommendation
      : null;
    if (!githubRecommendation || current.some((item) => item.recommendationId === githubRecommendation.recommendationId)) {
      return current;
    }
    return [...current, githubRecommendation];
  }, [analysis, journeyContext]);
  const tailoringProgress = useMemo(() => journeyContext?.tailoring
    ? summarizeTailoringReview(journeyContext.tailoring.plan, tailoringDecisions)
    : null, [journeyContext, tailoringDecisions]);
  const activeTailoringItem = useMemo(() => {
    if (!journeyContext?.tailoring || !tailoringProgress) return null;
    const decided = new Set(tailoringDecisions.map((decision) => decision.recommendationId));
    const requested = journeyContext.tailoring.plan.items.find((item) => item.recommendation.recommendationId === activeTailoringRecommendationId);
    return requested && !decided.has(requested.recommendation.recommendationId) ? requested : tailoringProgress.nextItem;
  }, [activeTailoringRecommendationId, journeyContext, tailoringDecisions, tailoringProgress]);
  const activeJourneyContext = useMemo(() => {
    const context = journeyContext && activeTailoringItem
      ? { ...journeyContext, recommendation: activeTailoringItem.recommendation }
      : journeyContext;
    return context?.source === "github" && context.github
      ? { ...context, github: { ...context.github, decision: githubDecision } }
      : context;
  }, [activeTailoringItem, githubDecision, journeyContext]);
  const journeyVersionMismatch = Boolean(activeJourneyContext?.baseVersionId && activeJourneyContext.baseVersionId !== baseVersionId);
  const githubReviewComplete = Boolean(activeJourneyContext?.source === "github" && activeJourneyContext.github?.decision);
  const journeyRecommendation = useMemo(
    () => activeJourneyContext && !journeyVersionMismatch && !githubReviewComplete && (!tailoringProgress || tailoringProgress.remaining > 0)
      ? resolveResumeBuilderJourneyRecommendation(activeJourneyContext, allRecommendations)
      : null,
    [activeJourneyContext, allRecommendations, githubReviewComplete, journeyVersionMismatch, tailoringProgress],
  );
  const improvementPlan = useMemo(() => allRecommendations.length ? buildResumeImprovementPlan({
    document: resumeDocument,
    recommendations: allRecommendations,
    evidenceContext: initialState.evidenceContext?.resumeVersionId === baseVersionId ? initialState.evidenceContext : null,
  }) : null, [allRecommendations, baseVersionId, initialState.evidenceContext, resumeDocument]);
  const openReviewCount = improvementPlan?.items.length ?? allRecommendations.length;
  const documentQualityMarkers = useMemo(() => buildResumeDocumentQualityMarkers(analysis), [analysis]);
  const activeJobTarget = useMemo(() => initialState.jobTargets.find((target) => target.id === activeJobTargetId) ?? null, [activeJobTargetId, initialState.jobTargets]);
  const jobDescription = activeJobTarget?.jobDescription ?? "";
  const hasPendingDraftWork = useCallback(() => workingFingerprintRef.current !== latestSave.current
    || Boolean(pendingSaveRef.current)
    || Boolean(activeSaveRef.current), []);
  const hasPendingChanges = workingFingerprint !== lastSavedFingerprint;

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
    if (!activeJourneyContext?.targetRole || targetRole.trim()) return;
    setTargetRole(activeJourneyContext.targetRole);
  }, [activeJourneyContext, setTargetRole, targetRole]);

  useEffect(() => {
    journeyHandledRef.current = false;
  }, [activeJourneyContext?.recommendation.recommendationId]);

  useEffect(() => {
    if (journeyDismissed || journeyHandledRef.current || journeyVersionMismatch || !journeyRecommendation) return;
    const target = selectResumeImprovementTarget(markdown, journeyRecommendation, improvementKindForRecommendation(journeyRecommendation), resumeDocument);
    const focus = buildResumeImprovementFocusTarget(resumeDocument, target);
    const frame = window.requestAnimationFrame(() => {
      journeyHandledRef.current = true;
      if (focus) setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, ...focus }));
      setSelectedRecommendation(journeyRecommendation);
      setCanvasView("edit");
      setMobileSurface("document");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [journeyDismissed, journeyRecommendation, journeyVersionMismatch, markdown, resumeDocument]);

  // When the report was generated against an older Base Resume version we skip
  // the normal journey focus (the fix might no longer apply cleanly). But
  // dropping the user at the top of the builder with only a "stale" banner
  // reads as "Fix this in Builder just opened the default page." So on a
  // version mismatch, best-effort locate the fix on the *current* resume and
  // jump to it anyway. This is purely navigational — no content is changed —
  // and it is a no-op if the target can't be matched.
  useEffect(() => {
    staleFocusHandledRef.current = false;
  }, [activeJourneyContext?.recommendation.recommendationId]);

  useEffect(() => {
    if (!journeyVersionMismatch || journeyDismissed || staleFocusHandledRef.current) return;
    const recommendation = activeJourneyContext?.recommendation;
    if (!recommendation) return;
    const target = selectResumeImprovementTarget(markdown, recommendation, improvementKindForRecommendation(recommendation), resumeDocument);
    const focus = buildResumeImprovementFocusTarget(resumeDocument, target);
    const frame = window.requestAnimationFrame(() => {
      staleFocusHandledRef.current = true;
      if (!focus) return;
      setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, ...focus }));
      setCanvasView("edit");
      setMobileSurface("document");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeJourneyContext, journeyDismissed, journeyVersionMismatch, markdown, resumeDocument]);

  useEffect(() => {
    const updateConnection = () => {
      const online = window.navigator.onLine;
      const wasOnline = isOnlineRef.current;
      isOnlineRef.current = online;
      setIsOnline(online);
      if (!online) {
        if (saveStateRef.current !== "conflict") updateSaveState("offline");
        return;
      }
      const dirty = hasPendingDraftWork();
      if (!wasOnline && dirty && !autosavePausedRef.current) {
        updateSaveState("sync_pending");
        void queueDraftSaveRef.current().catch(() => undefined);
      } else if (!dirty && saveStateRef.current === "offline") {
        updateSaveState("saved");
      }
    };
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, [hasPendingDraftWork, updateSaveState]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    inspectorScrollRef.current?.scrollTo({ top: 0 });
  }, [activePanel, selectedRecommendation?.recommendationId]);

  useEffect(() => {
    const handleBuilderShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (event.key === "Escape" && searchOpen) {
        setSearchOpen(false);
        setSearchQuery("");
      }
    };
    window.addEventListener("keydown", handleBuilderShortcut);
    return () => window.removeEventListener("keydown", handleBuilderShortcut);
  }, [searchOpen]);

  useEffect(() => {
    workingFingerprintRef.current = workingFingerprint;
    builderStateRef.current = builderState;
    baseVersionIdRef.current = baseVersionId;
    settingsRef.current = settings;
    targetRoleRef.current = targetRole;
    identitySnapshotRef.current = identitySnapshot;
    resumeDocumentRef.current = resumeDocument;
  }, [baseVersionId, builderState, identitySnapshot, resumeDocument, settings, targetRole, workingFingerprint]);

  const writeRecoveryContext = useCallback(() => {
    try {
      const context: ResumeBuilderRecoveryContext = {
        version: "1.0",
        documentId: resumeDocument.documentId,
        ...recoveryContextRef.current,
        savedAt: new Date().toISOString(),
      };
      window.sessionStorage.setItem(builderRecoveryKey(initialState.baseResumeId), JSON.stringify(context));
    } catch {
      // Storage may be unavailable in private browsing or a locked-down browser.
    }
  }, [initialState.baseResumeId, resumeDocument.documentId]);

  const scheduleRecoveryContextSave = useCallback(() => {
    window.cancelAnimationFrame(recoveryFrameRef.current);
    recoveryFrameRef.current = window.requestAnimationFrame(writeRecoveryContext);
  }, [writeRecoveryContext]);

  useEffect(() => {
    if (recoveryRestoredRef.current) return;
    recoveryRestoredRef.current = true;
    let recovered: ResumeBuilderRecoveryContext | null = null;
    try {
      const key = builderRecoveryKey(initialState.baseResumeId);
      recovered = parseResumeBuilderRecoveryContext(window.sessionStorage.getItem(key), resumeDocument.documentId);
      if (!recovered) window.sessionStorage.removeItem(key);
    } catch {
      return;
    }
    if (!recovered) return;
    const context = recovered;
    recoveryContextRef.current = {
      selection: context.selection,
      mobileSurface: context.mobileSurface,
      contentSection: context.contentSection,
      versionView: context.versionView,
      canvasView: context.canvasView,
      zoom: context.zoom,
      canvasScrollTop: context.canvasScrollTop,
      canvasScrollLeft: context.canvasScrollLeft,
    };
    canvasScrollRef.current = { top: context.canvasScrollTop, left: context.canvasScrollLeft };
    recoveryRestoreFrameRef.current = window.requestAnimationFrame(() => {
      dispatchTransaction({ type: "UPDATE_SELECTION", selection: context.selection });
      setMobileSurface(context.mobileSurface);
      setContentSection(context.contentSection);
      setVersionView(context.versionView);
      setCanvasView(context.canvasView);
      setZoom(context.zoom);
      setEditorRevision((value) => value + 1);
      recoveryRestoreFrameRef.current = window.requestAnimationFrame(() => {
        const canvas = document.querySelector<HTMLElement>('[data-testid="builder-resume-canvas"]');
        if (!canvas) return;
        canvas.scrollTop = context.canvasScrollTop;
        canvas.scrollLeft = context.canvasScrollLeft;
      });
    });
    return () => window.cancelAnimationFrame(recoveryRestoreFrameRef.current);
  }, [dispatchTransaction, initialState.baseResumeId, resumeDocument.documentId]);

  useEffect(() => {
    recoveryContextRef.current = {
      selection,
      mobileSurface,
      contentSection,
      versionView,
      canvasView,
      zoom,
      canvasScrollTop: canvasScrollRef.current.top,
      canvasScrollLeft: canvasScrollRef.current.left,
    };
    if (recoveryRestoredRef.current) scheduleRecoveryContextSave();
  }, [canvasView, contentSection, mobileSurface, scheduleRecoveryContextSave, selection, versionView, zoom]);

  const handleCanvasScroll = useCallback((event: React.UIEvent<HTMLElement>) => {
    canvasScrollRef.current = { top: event.currentTarget.scrollTop, left: event.currentTarget.scrollLeft };
    recoveryContextRef.current = {
      ...recoveryContextRef.current,
      canvasScrollTop: event.currentTarget.scrollTop,
      canvasScrollLeft: event.currentTarget.scrollLeft,
    };
    scheduleRecoveryContextSave();
  }, [scheduleRecoveryContextSave]);

  useEffect(() => {
    function warnBeforeUnsavedExit(event: BeforeUnloadEvent) {
      if (workingFingerprintRef.current === latestSave.current && !pendingSaveRef.current && !activeSaveRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeUnsavedExit);
    return () => window.removeEventListener("beforeunload", warnBeforeUnsavedExit);
  }, []);

  useEffect(() => () => {
    window.clearTimeout(savedJustNowTimerRef.current);
    window.cancelAnimationFrame(recoveryFrameRef.current);
    window.cancelAnimationFrame(recoveryRestoreFrameRef.current);
  }, []);

  const createSaveSnapshot = useCallback((): DraftSaveSnapshot => {
    const state = builderStateRef.current;
    const fingerprint = draftFingerprint({
      baseVersionId: baseVersionIdRef.current,
      markdown: state.markdown,
      document: state.document,
      identitySnapshot: state.identitySnapshot,
      source: state.contentSource,
      settings: state.settings,
      hiddenSections: state.hiddenSections,
      title: state.title,
      targetRole: state.targetRole,
      activeVariantId: state.activeVariantId,
    });
    if (observedFingerprintRef.current !== fingerprint) {
      observedFingerprintRef.current = fingerprint;
      currentGenerationRef.current += 1;
    }
    return {
      generation: currentGenerationRef.current,
      fingerprint,
      source: state.contentSource,
      baseVersionId: baseVersionIdRef.current,
      title: state.title,
      markdown: state.markdown,
      document: state.document,
      identitySnapshot: state.identitySnapshot,
      expectedRevision: draftRevisionRef.current,
      activeVariantId: state.activeVariantId,
      targetRole: state.targetRole,
      settings: state.settings,
      hiddenSections: state.hiddenSections,
    };
  }, []);

  const fetchLatestBuilderState = useCallback(async (): Promise<ResumeBuilderState> => {
    const response = await authenticatedFetch("/api/v1/resume-builder");
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<ResumeBuilderState>;
    if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The latest draft could not be loaded.");
    return payload.data;
  }, [authenticatedFetch]);

  const presentDraftConflict = useCallback(async (notice: string) => {
    const local = createSaveSnapshot();
    pendingSaveRef.current = local;
    autosavePausedRef.current = true;
    updateSaveState("conflict");
    setMessage(notice);
    setDraftConflict({ local, remoteState: null, loading: true, loadError: null });
    setConflictDialogOpen(true);
    try {
      const remoteState = await fetchLatestBuilderState();
      setDraftConflict((current) => current
        ? { ...current, remoteState, loading: false, loadError: null }
        : { local: createSaveSnapshot(), remoteState, loading: false, loadError: null });
    } catch (error) {
      const loadError = error instanceof Error ? error.message : "The latest server draft could not be loaded.";
      setDraftConflict((current) => current
        ? { ...current, loading: false, loadError }
        : { local: createSaveSnapshot(), remoteState: null, loading: false, loadError });
    }
  }, [createSaveSnapshot, fetchLatestBuilderState, updateSaveState]);

  const markSavedJustNow = useCallback(() => {
    window.clearTimeout(savedJustNowTimerRef.current);
    updateSaveState("saved_just_now");
    savedJustNowTimerRef.current = window.setTimeout(() => {
      if (workingFingerprintRef.current === latestSave.current && !pendingSaveRef.current && !activeSaveRef.current && isOnlineRef.current && !autosavePausedRef.current) {
        updateSaveState("saved");
      }
    }, 4_000);
  }, [updateSaveState]);

  const persistDraft = useCallback(async (snapshot: DraftSaveSnapshot) => {
    dispatchTransaction({ type: "AUTOSAVE_STARTED" });
    const request = { ...snapshot, expectedRevision: draftRevisionRef.current };
    const body = JSON.stringify({
      baseVersionId: request.baseVersionId,
      title: request.title,
      markdown: request.markdown,
      document: request.document,
      identitySnapshot: request.identitySnapshot,
      source: request.source,
      expectedRevision: request.expectedRevision,
      activeVariantId: request.activeVariantId,
      targetRole: request.targetRole,
      settings: request.settings,
      hiddenSections: request.hiddenSections,
    });
    const keepalive = new TextEncoder().encode(body).byteLength <= 60_000;
    let saved: ResumeBuilderDraft | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!isOnlineRef.current) throw draftSaveFailure("Your changes are waiting for a connection.", "OFFLINE", null, true);
      let response: Response;
      try {
        response = await authenticatedFetch("/api/v1/resume-builder", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive,
        });
      } catch (error) {
        if (!isOnlineRef.current) throw draftSaveFailure("Your changes are waiting for a connection.", "OFFLINE", null, true);
        if (attempt < 2) {
          await wait(resumeBuilderRetryDelayMs(attempt));
          continue;
        }
        throw draftSaveFailure(error instanceof Error ? error.message : "The draft could not reach the server.", "NETWORK_ERROR", null, true);
      }
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<ResumeBuilderDraft>;
      if (response.ok && payload.data) {
        saved = payload.data;
        break;
      }
      const failure = draftSaveFailure(payload.detail ?? payload.error ?? "The draft could not be saved.", payload.code ?? "SAVE_FAILED", response.status, payload.retryable === true);
      if (response.status === 409) {
        dispatchTransaction({ type: "CONFLICT_DETECTED" });
        throw failure;
      }
      if (attempt < 2 && shouldRetryResumeBuilderSave(response.status, payload.retryable)) {
        await wait(resumeBuilderRetryDelayMs(attempt, response.headers.get("Retry-After")));
        continue;
      }
      throw failure;
    }
    if (!saved) throw draftSaveFailure("The draft save returned no canonical document.", "SAVE_FAILED", null, true);

    draftRevisionRef.current = saved.revision;
    setDraftRevision(saved.revision);
    draftIdRef.current = saved.id;
    setDraftId(saved.id);
    setLastSavedAt(saved.updatedAt);
    acknowledgedGenerationRef.current = Math.max(acknowledgedGenerationRef.current, snapshot.generation);
    if (currentGenerationRef.current === snapshot.generation && workingFingerprintRef.current === snapshot.fingerprint) {
      const authoritativeMarkdown = saved.markdown.trim();
      const authoritativeIdentity = createResumeEditorIdentitySnapshot(authoritativeMarkdown, saved.document, snapshot.identitySnapshot).identity;
      const authoritativeFingerprint = draftFingerprint({
        baseVersionId: saved.baseVersionId,
        markdown: authoritativeMarkdown,
        document: saved.document,
        identitySnapshot: authoritativeIdentity,
        source: "document",
        settings: saved.settings,
        hiddenSections: saved.hiddenSections,
        title: saved.title,
        targetRole: saved.targetRole ?? "",
        activeVariantId: saved.activeVariantId,
      });
      identitySnapshotRef.current = authoritativeIdentity;
      resumeDocumentRef.current = saved.document;
      latestSave.current = authoritativeFingerprint;
      setLastSavedFingerprint(authoritativeFingerprint);
      observedFingerprintRef.current = authoritativeFingerprint;
      workingFingerprintRef.current = authoritativeFingerprint;
      builderStateRef.current = {
        ...builderStateRef.current,
        markdown: authoritativeMarkdown,
        document: saved.document,
        contentSource: "document",
        settings: saved.settings,
        hiddenSections: saved.hiddenSections,
        title: saved.title,
        targetRole: saved.targetRole ?? "",
        activeVariantId: saved.activeVariantId,
        identitySnapshot: authoritativeIdentity,
      };
      settingsRef.current = saved.settings;
      targetRoleRef.current = saved.targetRole ?? "";
      if (authoritativeFingerprint !== snapshot.fingerprint) setEditorRevision((value) => value + 1);
      dispatchTransaction({
        type: "HYDRATE_DRAFT",
        reason: "save",
        draft: {
          markdown: authoritativeMarkdown,
          document: saved.document,
          contentSource: "document",
          settings: saved.settings,
          hiddenSections: saved.hiddenSections,
          title: saved.title,
          targetRole: saved.targetRole ?? "",
          activeVariantId: saved.activeVariantId,
          identitySnapshot: authoritativeIdentity,
        },
      });
    } else {
      latestSave.current = snapshot.fingerprint;
      setLastSavedFingerprint(snapshot.fingerprint);
    }
    dispatchTransaction({ type: "AUTOSAVE_COMPLETED" });
  }, [authenticatedFetch, dispatchTransaction]);

  const queueDraftSave = useCallback(async () => {
    const latest = createSaveSnapshot();
    if (latest.fingerprint !== latestSave.current) pendingSaveRef.current = latest;
    if (autosavePausedRef.current) throw draftSaveFailure("Resolve the draft conflict before saving again.", "DRAFT_CONFLICT", 409);
    if (!isOnlineRef.current) {
      updateSaveState("offline");
      throw draftSaveFailure("Your changes are waiting for a connection.", "OFFLINE", null, true);
    }
    const validationErrors = latest.source === "document"
      ? validateBuilderDocument(latest.document)
      : [];
    if (validationErrors.length > 0) {
      updateSaveState("unsaved");
      throw draftSaveFailure(
        `Finish the incomplete Resume entry before saving. ${validationErrors[0]}`,
        "INVALID_DRAFT",
        422,
      );
    }
    if (!pendingSaveRef.current && latest.fingerprint === latestSave.current) {
      acknowledgedGenerationRef.current = currentGenerationRef.current;
      if (saveStateRef.current !== "saved" && saveStateRef.current !== "saved_just_now") updateSaveState("saved");
      return;
    }
    if (activeSaveRef.current) {
      await activeSaveRef.current;
      return;
    }

    const runner = (async () => {
      while (pendingSaveRef.current && isOnlineRef.current && !autosavePausedRef.current) {
        const snapshot = pendingSaveRef.current;
        pendingSaveRef.current = null;
        if (snapshot.fingerprint === latestSave.current) {
          acknowledgedGenerationRef.current = Math.max(acknowledgedGenerationRef.current, snapshot.generation);
          continue;
        }
        updateSaveState("saving");
        try {
          await persistDraft(snapshot);
        } catch (error) {
          const retained = createSaveSnapshot();
          pendingSaveRef.current = retained;
          if (isDraftSaveFailure(error) && error.status === 409) {
            await presentDraftConflict("This draft changed in another tab. Review both versions before continuing.");
          } else if (!isOnlineRef.current || (isDraftSaveFailure(error) && error.code === "OFFLINE")) {
            updateSaveState("offline");
            setMessage("Editing continues locally in this tab. Your latest changes will sync when the connection returns.");
          } else {
            updateSaveState("save_failed");
            setMessage(error instanceof Error ? error.message : "Autosave failed. Your changes remain in this tab.");
          }
          throw error;
        }
      }
      if (workingFingerprintRef.current === latestSave.current
        && acknowledgedGenerationRef.current === currentGenerationRef.current
        && !pendingSaveRef.current) markSavedJustNow();
      else if (!autosavePausedRef.current) updateSaveState(isOnlineRef.current ? "sync_pending" : "offline");
    })();
    activeSaveRef.current = runner;
    try {
      await runner;
    } finally {
      activeSaveRef.current = null;
    }
  }, [createSaveSnapshot, markSavedJustNow, persistDraft, presentDraftConflict, updateSaveState]);

  const flushDraftSave = useCallback(async () => {
    for (let cycle = 0; cycle < 12; cycle += 1) {
      await queueDraftSave();
      const latest = createSaveSnapshot();
      const clean = latest.fingerprint === latestSave.current
        && !pendingSaveRef.current
        && !activeSaveRef.current
        && acknowledgedGenerationRef.current === currentGenerationRef.current;
      if (clean) return;
      pendingSaveRef.current = latest;
    }
    throw draftSaveFailure("The draft kept changing while it was being saved. Pause editing and retry.", "SAVE_DID_NOT_SETTLE", null);
  }, [createSaveSnapshot, queueDraftSave]);

  useEffect(() => {
    queueDraftSaveRef.current = flushDraftSave;
  }, [flushDraftSave]);

  useEffect(() => {
    const persistAndFlush = () => {
      writeRecoveryContext();
      const dirty = workingFingerprintRef.current !== latestSave.current
        || Boolean(pendingSaveRef.current)
        || Boolean(activeSaveRef.current);
      if (!dirty || !isOnlineRef.current || autosavePausedRef.current) return;
      void queueDraftSaveRef.current().catch(() => undefined);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") persistAndFlush();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", persistAndFlush);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", persistAndFlush);
    };
  }, [writeRecoveryContext]);

  const verifyCurrentExport = useCallback(async (source: "manual" | "accepted_change" | "undo" = "manual") => {
    setExportVerificationState("verifying");
    if (source === "manual") setMessage("");
    try {
      if (hasPendingDraftWork()) await queueDraftSaveRef.current();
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
  }, [authenticatedFetch, hasPendingDraftWork]);

  useEffect(() => {
    const snapshot = createSaveSnapshot();
    if (snapshot.fingerprint === latestSave.current) {
      if (!activeSaveRef.current) pendingSaveRef.current = null;
      acknowledgedGenerationRef.current = currentGenerationRef.current;
      if (isOnlineRef.current && !autosavePausedRef.current) updateSaveState("saved");
      return;
    }
    pendingSaveRef.current = snapshot;
    if (autosavePausedRef.current) {
      setDraftConflict((current) => current ? { ...current, local: snapshot } : current);
      updateSaveState("conflict");
      return;
    }
    if (!isOnlineRef.current) {
      updateSaveState("offline");
      return;
    }
    updateSaveState(activeSaveRef.current ? "sync_pending" : "unsaved");
    const timer = window.setTimeout(() => {
      void queueDraftSave().catch(() => undefined);
    }, 1_200);
    return () => window.clearTimeout(timer);
  }, [createSaveSnapshot, queueDraftSave, updateSaveState, workingFingerprint]);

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
        setSelectedRecommendation((current) => {
          if (!current) return null;
          const refreshed = [...(payload.data?.recommendations ?? []), ...(payload.data?.tailoringRecommendations ?? [])]
            .find((item) => item.recommendationId === current.recommendationId);
          if (refreshed) return refreshed;
          return journeyContext?.source === "github" && journeyContext.recommendation.recommendationId === current.recommendationId
            ? journeyContext.recommendation
            : null;
        });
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
  }, [authenticatedFetch, jobDescription, journeyContext, markdown, targetRole, verifyCurrentExport]);

  function replaceMarkdown(next: string, note?: string, reason: ResumeBuilderContentReason = "structured_edit", sectionId?: string) {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    const nextIdentity = createResumeEditorIdentitySnapshot(next, resumeDocumentRef.current, identitySnapshotRef.current).identity;
    identitySnapshotRef.current = nextIdentity;
    dispatchTransaction({ type: "UPDATE_MARKDOWN", markdown: next, reason, identitySnapshot: nextIdentity, sectionId, textUndoDepth: editorHistory.undoDepth });
    setEditorRevision((value) => value + 1);
    if (note) setMessage(note);
  }

  function replaceDocument(next: CanonicalResumeDocument, reason: ResumeBuilderContentReason = "structured_edit") {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    resumeDocumentRef.current = next;
    const nextMarkdown = builderDocumentToMarkdown(next).trim();
    const nextIdentity = createResumeEditorIdentitySnapshot(nextMarkdown, next, identitySnapshotRef.current).identity;
    identitySnapshotRef.current = nextIdentity;
    dispatchTransaction({ type: "REPLACE_DOCUMENT", document: next, markdown: nextMarkdown, reason, identitySnapshot: nextIdentity, textUndoDepth: editorHistory.undoDepth });
    setEditorRevision((value) => value + 1);
  }

  function handleCanvasChange(next: string, change?: DocumentEditorChange) {
    autoVerifyAfterAnalysisRef.current = null;
    setLastAppliedImprovement(null);
    if (change?.identitySnapshot) identitySnapshotRef.current = change.identitySnapshot;
    dispatchTransaction({ type: "UPDATE_MARKDOWN", markdown: next, reason: "typing", identitySnapshot: change?.identitySnapshot, selection: change?.selection });
  }

  function handleCanvasSelection(next: ResumeBuilderSelection) {
    dispatchTransaction({ type: "UPDATE_SELECTION", selection: { ...next, activeInspector: activePanel } });
  }

  function handleCanvasHover(blockId: string | null) {
    dispatchTransaction({ type: "UPDATE_HOVER", blockId });
  }

  function handleCanvasFocus(blockId: string | null) {
    dispatchTransaction({ type: "UPDATE_FOCUS", blockId });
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
    openInspectorPanel("review");
    setMobileSurface("tools");
  }

  function acceptImprovement(suggestion: ResumeImprovementSuggestion) {
    const scoreScope: AppliedImprovementSnapshot["scoreScope"] = selectedRecommendation?.categoryId === "job_match_keywords" ? "job_fit" : "resume_quality";
    const snapshot: Omit<AppliedImprovementSnapshot, "source"> = {
      document: resumeDocumentRef.current,
      markdown,
      recommendationId: selectedRecommendation?.recommendationId ?? null,
      recommendationTitle: selectedRecommendation?.title ?? suggestion.problem,
      suggestion,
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
      replaceDocument(canonical.document, "suggestion");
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
      replaceMarkdown(result.markdown, "AI suggestion applied to the matched Resume line. The canonical target will be reconciled on save.", "suggestion");
      autoVerifyAfterAnalysisRef.current = "accepted_change";
      setLastAppliedImprovement({ ...snapshot, source: "markdown" });
      setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, text: suggestion.suggestedContent }));
      setCanvasView("edit");
      setMobileSurface("document");
    }
    return result;
  }

  async function recordTailoringDecision(decision: ResumeImprovementReviewDecision): Promise<boolean> {
    const tailoring = activeJourneyContext?.tailoring;
    const recommendation = activeTailoringItem?.recommendation;
    if (!tailoring || !recommendation || activeVariantId !== tailoring.variantId) {
      setMessage("The application review context changed. Reopen the tailoring plan before deciding.");
      return false;
    }
    try {
      if (decision.outcome === "accepted" || decision.outcome === "edited") {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        await queueDraftSaveRef.current();
      }
      const response = await authenticatedFetch(`/api/applications/${tailoring.applicationId}/tailoring-review/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: tailoring.variantId,
          planFingerprint: tailoring.planFingerprint,
          recommendationId: recommendation.recommendationId,
          suggestionId: decision.suggestion?.id ?? null,
          outcome: decision.outcome,
          reasonCode: decision.reasonCode,
          expectedDraftRevision: draftRevisionRef.current,
        }),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<TailoringReviewDecision>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The tailoring decision could not be saved.");
      const nextDecisions = [...tailoringDecisions.filter((item) => item.recommendationId !== payload.data?.recommendationId), payload.data];
      const nextProgress = summarizeTailoringReview(tailoring.plan, nextDecisions);
      setTailoringDecisions(nextDecisions);
      setActiveTailoringRecommendationId(nextProgress.nextItem?.recommendation.recommendationId ?? null);
      journeyHandledRef.current = false;
      setSelectedRecommendation(null);
      if (payload.data.jobFitScore != null) {
        setLastAppliedImprovement((current) => current ? { ...current, scoreAfter: payload.data?.jobFitScore ?? null } : current);
      }
      const outcomeLabel = decision.outcome === "accepted" ? "accepted" : decision.outcome === "edited" ? "edited and accepted" : decision.outcome === "rejected" ? "rejected" : "skipped";
      setMessage(nextProgress.remaining
        ? `${recommendation.title} ${outcomeLabel}. Next: ${nextProgress.nextItem?.recommendation.title ?? "review the remaining plan"}.`
        : `Tailoring review complete. ${nextProgress.accepted} change${nextProgress.accepted === 1 ? "" : "s"} accepted; the Base Resume was not changed.`);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The tailoring decision could not be saved.");
      return false;
    }
  }

  async function recordGithubDecision(decision: ResumeImprovementReviewDecision): Promise<boolean> {
    const github = activeJourneyContext?.source === "github" ? activeJourneyContext.github : null;
    const recommendation = activeJourneyContext?.source === "github" ? activeJourneyContext.recommendation : null;
    if (!github || !recommendation || !activeJourneyContext?.baseVersionId) {
      setMessage("The GitHub evidence context changed. Reopen the latest review before deciding.");
      return false;
    }
    try {
      if (decision.outcome === "accepted" || decision.outcome === "edited") {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        await queueDraftSaveRef.current();
      }
      const response = await authenticatedFetch("/api/github/resume-review/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseVersionId: activeJourneyContext.baseVersionId,
          profileVersionId: github.profileVersionId,
          recommendationId: recommendation.recommendationId,
          suggestionId: decision.suggestion?.id ?? null,
          outcome: decision.outcome,
          reasonCode: decision.reasonCode,
          expectedDraftRevision: draftRevisionRef.current,
        }),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<GithubResumeReviewDecision>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "The GitHub evidence decision could not be saved.");
      setGithubDecision(payload.data);
      setSelectedRecommendation(null);
      journeyHandledRef.current = true;
      if (payload.data.resumeQualityScore != null) {
        setLastAppliedImprovement((current) => current ? { ...current, scoreAfter: payload.data?.resumeQualityScore ?? null } : current);
      }
      const outcomeLabel = decision.outcome === "accepted"
        ? "applied"
        : decision.outcome === "edited"
          ? "edited and applied"
          : decision.outcome === "rejected"
            ? "rejected"
            : "skipped";
      setMessage(payload.data.resumeQualityScore == null
        ? `${recommendation.title} ${outcomeLabel}. The decision is saved; your Base Resume was not changed.`
        : `${recommendation.title} ${outcomeLabel}. Measured Resume Quality: ${Math.round(payload.data.resumeQualityScore)}/100. Your Base Resume was not changed.`);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The GitHub evidence decision could not be saved.");
      return false;
    }
  }

  function undoLastImprovement() {
    const snapshot = lastAppliedImprovement;
    if (!snapshot) return;
    setExportVerificationState("idle");
    if (snapshot.source === "document") replaceDocument(snapshot.document, "undo");
    else replaceMarkdown(snapshot.markdown, undefined, "undo");
    autoVerifyAfterAnalysisRef.current = "undo";
    setSelectedRecommendation(null);
    setMessage(`Undid ${snapshot.recommendationTitle}. Re-analyzing the restored draft.`);
  }

  function updateSections(next: ResumeMarkdownSection[], note: string, reason: ResumeBuilderContentReason = "section_reordered", sectionId?: string) {
    replaceMarkdown(joinResumeMarkdown({ header: splitResumeMarkdown(markdown).header, sections: next }), note, reason, sectionId);
  }

  function moveSection(key: string, direction: -1 | 1) {
    const index = sections.findIndex((section) => section.key === key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[index], next[target]] = [next[target], next[index]];
    updateSections(next, "Section order updated.", "section_reordered", editorSections[index]?.id);
  }

  function hideSection(section: BuilderMarkdownSection) {
    if (Object.keys(hiddenSections).length >= MAX_RESUME_BUILDER_HIDDEN_SECTIONS) {
      setMessage(`Restore or remove a hidden section before hiding another. A draft can keep up to ${MAX_RESUME_BUILDER_HIDDEN_SECTIONS} hidden sections.`);
      return;
    }
    const nextMarkdown = joinResumeMarkdown({ header: splitResumeMarkdown(markdown).header, sections: sections.filter((item) => item.key !== section.key) });
    const sectionIdentity = identitySnapshotRef.current.sections.find((entry) => entry.id === section.id)
      ?? { id: section.id, heading: section.heading, itemIds: section.itemIds };
    const identityWithoutSection = {
      ...identitySnapshotRef.current,
      sections: identitySnapshotRef.current.sections.filter((entry) => entry.id !== section.id),
    };
    const nextIdentity = createResumeEditorIdentitySnapshot(nextMarkdown, resumeDocumentRef.current, identityWithoutSection).identity;
    identitySnapshotRef.current = nextIdentity;
    dispatchTransaction({ type: "HIDE_SECTION", key: section.id, sectionId: section.id, sectionMarkdown: encodeHiddenSection(section.markdown, sectionIdentity), markdown: nextMarkdown, identitySnapshot: nextIdentity, textUndoDepth: editorHistory.undoDepth });
    setEditorRevision((value) => value + 1);
    setMessage(`${section.heading} hidden.`);
  }

  function showSection(key: string) {
    const stored = hiddenSections[key];
    if (!stored) return;
    const payload = decodeHiddenSection(stored, key);
    const restored = splitResumeMarkdown(`# Resume\n\n${payload.markdown}`).sections[0];
    if (!restored) return;
    const nextMarkdown = joinResumeMarkdown({ header: splitResumeMarkdown(markdown).header, sections: [...sections, { ...restored, key }] });
    const priorWithRestored = { ...identitySnapshotRef.current, sections: [...identitySnapshotRef.current.sections, payload.identity] };
    const nextIdentity = createResumeEditorIdentitySnapshot(nextMarkdown, resumeDocumentRef.current, priorWithRestored).identity;
    identitySnapshotRef.current = nextIdentity;
    dispatchTransaction({ type: "RESTORE_SECTION", key, sectionId: payload.identity.id, markdown: nextMarkdown, identitySnapshot: nextIdentity, textUndoDepth: editorHistory.undoDepth });
    setEditorRevision((value) => value + 1);
    setMessage(`${restored.heading} restored.`);
  }

  function duplicateSection(section: BuilderMarkdownSection) {
    const heading = `${section.heading} Copy`;
    const markdownCopy = section.markdown.replace(/^##\s+.+$/m, `## ${heading}`);
    const parsed = splitResumeMarkdown(`# Resume\n\n${markdownCopy}`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${section.heading} duplicated.`, "section_duplicated");
  }

  function renameSection(section: BuilderMarkdownSection) {
    setTextAction({ title: "Rename section", label: "Section name", value: section.heading, apply: (value) => {
      const heading = value.replace(/\s+/g, " ").trim().slice(0, 80);
      if (heading) updateSections(sections.map((item) => item.key === section.key ? { ...item, heading, markdown: item.markdown.replace(/^##\s+.+$/m, `## ${heading}`) } : item), "Section renamed.", "section_renamed");
    } });
  }

  function openContentSection(section: BuilderMarkdownSection) {
    const next = structuredContentSectionForHeading(section.heading);
    dispatchTransaction({ type: "UPDATE_SELECTION", selection: { ...selection, sectionId: section.id, blockId: section.id, anchorBlockId: section.id, headBlockId: section.id, selectedIds: [section.id], activeInspector: "content" } });
    setCanvasView("edit");
    setFocusRequest((current) => ({ id: (current?.id ?? 0) + 1, text: section.heading }));
    setContentSection(next);
    setMobileSurface("tools");
  }

  function selectStructuredContentSection(next: StructuredContentSection) {
    const matchingSection = editorSections.find(
      (section) => structuredContentSectionForHeading(section.heading) === next,
    );
    dispatchTransaction({
      type: "UPDATE_SELECTION",
      selection: matchingSection
        ? {
          ...selection,
          sectionId: matchingSection.id,
          blockId: matchingSection.id,
          anchorBlockId: matchingSection.id,
          headBlockId: matchingSection.id,
          selectedIds: [matchingSection.id],
          activeInspector: "content",
        }
        : {
          ...selection,
          sectionId: null,
          blockId: null,
          anchorBlockId: null,
          headBlockId: null,
          selectedIds: [],
          activeInspector: "content",
        },
    });
    if (matchingSection) {
      setFocusRequest((current) => ({
        id: (current?.id ?? 0) + 1,
        text: matchingSection.heading,
      }));
    }
    setContentSection(next);
    setCanvasView("edit");
    setMobileSurface("tools");
  }

  function openDocumentInspector() {
    dispatchTransaction({ type: "UPDATE_SELECTION", selection: { ...selection, sectionId: null, blockId: null, anchorBlockId: null, headBlockId: null, selectedIds: [], activeInspector: "document" } });
    setMobileSurface("tools");
  }

  function openInspectorPanel(panel: Exclude<ResumeBuilderInspector, "content">) {
    const nextSelection = panel === "ai"
      ? { ...selection, activeInspector: panel }
      : { ...selection, sectionId: null, blockId: null, anchorBlockId: null, headBlockId: null, selectedIds: [], activeInspector: panel };
    dispatchTransaction({ type: "UPDATE_SELECTION", selection: nextSelection });
    if (panel === "design") void changeCanvasView("preview");
  }

  function runEditorCommand(type: DocumentEditorCommand["type"]) {
    setCanvasView("edit");
    setMobileSurface("document");
    if (type === "undo" && shouldUndoBuilderStructure(structuralHistory, editorHistory.undoDepth)) {
      dispatchTransaction({ type: "UNDO_STRUCTURAL" });
      setEditorRevision((value) => value + 1);
      return;
    }
    if (type === "redo" && shouldRedoBuilderStructure(structuralHistory, editorHistory.redoDepth)) {
      dispatchTransaction({ type: "REDO_STRUCTURAL" });
      setEditorRevision((value) => value + 1);
      return;
    }
    setEditorCommand((current) => ({ id: (current?.id ?? 0) + 1, type }));
  }

  function selectFirstSearchResult() {
    const first = visibleSections[0];
    if (!first) return;
    openContentSection(first);
    setSearchOpen(false);
  }

  function removeSection(section: BuilderMarkdownSection) {
    setConfirmAction({ title: `Remove ${section.heading}`, description: "Remove this section from the working draft? Hidden sections are safer when you may want the content later.", label: "Remove section", run: () => {
      updateSections(sections.filter((item) => item.key !== section.key), `${section.heading} deleted.`, "section_removed");
      if (selection.sectionId === section.id) {
        dispatchTransaction({ type: "UPDATE_SELECTION", selection: { ...selection, sectionId: null, blockId: null, anchorBlockId: null, headBlockId: null, selectedIds: [], activeInspector: "document" } });
      }
    } });
  }

  function addSectionHeading(value: string) {
    const heading = value.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!heading) return;
    const existing = new Set(sections.map((section) => section.heading.toLowerCase()));
    if (existing.has(heading.toLowerCase())) { setMessage(`${heading} already exists.`); return; }
    const parsed = splitResumeMarkdown(`# Resume\n\n## ${heading}\n\nAdd details here.`).sections[0];
    if (parsed) updateSections([...sections, parsed], `${heading} added.`, "section_added");
  }

  function addNewSection() {
    if (addSection === "Custom Section") {
      setTextAction({ title: "Add custom section", label: "Section name", value: "Additional Information", apply: addSectionHeading });
      return;
    }
    addSectionHeading(addSection);
  }

  async function settleActiveSave() {
    const active = activeSaveRef.current;
    if (!active) return;
    try { await active; } catch { /* The recovery action handles the retained snapshot. */ }
  }

  function adoptRemoteBuilderState(remote: ResumeBuilderState) {
    if (remote.baseVersionId !== baseVersionIdRef.current) {
      window.location.reload();
      return;
    }
    const authoritative = remote.draft;
    const nextDocument = authoritative?.document ?? remote.baseDocument;
    const nextMarkdown = (authoritative?.markdown ?? remote.baseMarkdown).trim();
    const nextSettings = normalizeBuilderSettings(authoritative?.settings ?? remote.baseDocument.presentation ?? DEFAULT_BUILDER_SETTINGS);
    const nextHiddenSections = authoritative?.hiddenSections ?? {};
    const nextTitle = authoritative?.title ?? "Master Resume Draft";
    const nextTargetRole = authoritative?.targetRole ?? remote.targetRole ?? nextDocument.basics.headline ?? "";
    const nextActiveVariantId = authoritative?.activeVariantId ?? null;
    const nextIdentity = createResumeEditorIdentitySnapshot(nextMarkdown, nextDocument, identitySnapshotRef.current).identity;
    const nextFingerprint = draftFingerprint({
      baseVersionId: remote.baseVersionId,
      markdown: nextMarkdown,
      document: nextDocument,
      identitySnapshot: nextIdentity,
      source: "document",
      settings: nextSettings,
      hiddenSections: nextHiddenSections,
      title: nextTitle,
      targetRole: nextTargetRole,
      activeVariantId: nextActiveVariantId,
    });

    pendingSaveRef.current = null;
    autosavePausedRef.current = false;
    currentGenerationRef.current += 1;
    acknowledgedGenerationRef.current = currentGenerationRef.current;
    latestSave.current = nextFingerprint;
    setLastSavedFingerprint(nextFingerprint);
    observedFingerprintRef.current = nextFingerprint;
    workingFingerprintRef.current = nextFingerprint;
    draftRevisionRef.current = authoritative?.revision ?? 0;
    draftIdRef.current = authoritative?.id ?? null;
    resumeDocumentRef.current = nextDocument;
    identitySnapshotRef.current = nextIdentity;
    builderStateRef.current = {
      ...builderStateRef.current,
      markdown: nextMarkdown,
      document: nextDocument,
      contentSource: "document",
      settings: nextSettings,
      hiddenSections: nextHiddenSections,
      title: nextTitle,
      targetRole: nextTargetRole,
      activeVariantId: nextActiveVariantId,
      identitySnapshot: nextIdentity,
    };
    dispatchTransaction({
      type: "HYDRATE_DRAFT",
      reason: "save",
      draft: {
        markdown: nextMarkdown,
        document: nextDocument,
        contentSource: "document",
        settings: nextSettings,
        hiddenSections: nextHiddenSections,
        title: nextTitle,
        targetRole: nextTargetRole,
        activeVariantId: nextActiveVariantId,
        identitySnapshot: nextIdentity,
      },
    });
    setBaseVersionId(remote.baseVersionId);
    setBaseVersionNumber(remote.baseVersionNumber);
    setBaseMarkdown(remote.baseMarkdown);
    setBaseDocument(remote.baseDocument);
    setVariants(remote.variants);
    setVersions(remote.versions);
    setDraftRevision(authoritative?.revision ?? 0);
    setDraftId(authoritative?.id ?? null);
    setLastSavedAt(authoritative?.updatedAt ?? null);
    setEditorRevision((value) => value + 1);
    setDraftConflict(null);
    setConflictDialogOpen(false);
    updateSaveState("saved");
  }

  async function reloadLatestDraft() {
    setConflictAction("reload");
    try {
      await settleActiveSave();
      const remote = await fetchLatestBuilderState();
      adoptRemoteBuilderState(remote);
      if (remote.baseVersionId === baseVersionIdRef.current) setMessage("Loaded the latest saved draft from the server.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The latest draft could not be loaded.");
      setConflictDialogOpen(true);
    } finally {
      setConflictAction(null);
    }
  }

  async function saveConflictAsCopy() {
    if (!isOnlineRef.current) {
      updateSaveState("offline");
      setMessage("Reconnect before saving this draft as a copy.");
      return;
    }
    setConflictAction("copy");
    try {
      await settleActiveSave();
      const local = createSaveSnapshot();
      const copyName = `${local.title.replace(/\s+Draft$/i, "").trim() || "Resume"} Recovery Copy`.slice(0, 100);
      const response = await authenticatedFetch("/api/v1/resume-variants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: copyName,
          type: "custom",
          targetRole: local.targetRole || null,
          markdown: local.markdown,
          settings: local.settings,
          hiddenSections: local.hiddenSections,
          activateDraft: false,
        }),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<Variant>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? payload.error ?? "Your draft copy could not be saved.");
      setVariants((current) => current.some((variant) => variant.id === payload.data!.id) ? current : [payload.data!, ...current]);
      try {
        const remote = await fetchLatestBuilderState();
        adoptRemoteBuilderState(remote);
        setMessage(`${payload.data.name} was saved in Versions. The latest server draft is now open.`);
      } catch (refreshError) {
        const detail = refreshError instanceof Error ? refreshError.message : "The latest server draft could not be loaded.";
        setMessage(`${payload.data.name} was saved in Versions. ${detail} Reload the latest draft when you are ready.`);
        setConflictDialogOpen(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your draft copy could not be saved.");
      setConflictDialogOpen(true);
    } finally {
      setConflictAction(null);
    }
  }

  async function retryConflictSave() {
    if (!isOnlineRef.current) {
      updateSaveState("offline");
      setMessage("Reconnect before retrying this save.");
      return;
    }
    setConflictAction("retry");
    try {
      await settleActiveSave();
      const remote = draftConflict?.remoteState ?? await fetchLatestBuilderState();
      if (remote.baseVersionId !== baseVersionIdRef.current) {
        throw new Error("The Base Resume changed. Save your work as a copy or reload the latest version.");
      }
      const remoteRevision = remote.draft?.revision ?? 0;
      draftRevisionRef.current = remoteRevision;
      setDraftRevision(remoteRevision);
      autosavePausedRef.current = false;
      pendingSaveRef.current = createSaveSnapshot();
      updateSaveState("sync_pending");
      await flushDraftSave();
      setDraftConflict(null);
      setConflictDialogOpen(false);
      setMessage("Your draft is synchronized.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The draft still conflicts with the server copy.");
      setConflictDialogOpen(true);
    } finally {
      setConflictAction(null);
    }
  }

  const saveNow = useCallback(async () => {
    setBusy(true);
    try {
      await flushDraftSave();
      setMessage("Draft saved.");
    } catch (error) {
      if (saveStateRef.current !== "conflict" && saveStateRef.current !== "offline") updateSaveState("save_failed");
      setMessage(error instanceof Error ? error.message : "Save failed.");
    }
    finally { setBusy(false); }
  }, [flushDraftSave, updateSaveState]);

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
    if (!isOnlineRef.current) {
      updateSaveState("offline");
      setMessage("Reconnect before discarding the working draft.");
      return;
    }
    setBusy(true);
    try {
      await settleActiveSave();
      const expectedRevision = draftRevisionRef.current;
      const response = await authenticatedFetch(`/api/v1/resume-builder?expectedRevision=${expectedRevision}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<unknown>;
      if (!response.ok) {
        if (response.status === 409) {
          await presentDraftConflict("The draft changed before it could be discarded. Review both versions before continuing.");
          return;
        }
        throw new Error(payload.detail ?? payload.error ?? "Draft could not be discarded.");
      }
      const baseTargetRole = baseDocument.basics.headline ?? initialState.targetRole ?? "";
      const baseIdentity = createResumeEditorIdentitySnapshot(baseMarkdown, baseDocument).identity;
      const baseTitle = "Master Resume Draft";
      const baseSettings = normalizeBuilderSettings(baseDocument.presentation ?? DEFAULT_BUILDER_SETTINGS);
      const baseFingerprint = draftFingerprint({ baseVersionId, markdown: baseMarkdown, document: baseDocument, identitySnapshot: baseIdentity, source: "document", settings: baseSettings, hiddenSections: {}, title: baseTitle, targetRole: baseTargetRole, activeVariantId: null });
      pendingSaveRef.current = null;
      autosavePausedRef.current = false;
      currentGenerationRef.current += 1;
      acknowledgedGenerationRef.current = currentGenerationRef.current;
      latestSave.current = baseFingerprint;
      setLastSavedFingerprint(baseFingerprint);
      observedFingerprintRef.current = baseFingerprint;
      workingFingerprintRef.current = baseFingerprint;
      builderStateRef.current = { ...builderStateRef.current, markdown: baseMarkdown, document: baseDocument, contentSource: "document", settings: baseSettings, hiddenSections: {}, title: baseTitle, targetRole: baseTargetRole, activeVariantId: null, identitySnapshot: baseIdentity };
      dispatchTransaction({ type: "HYDRATE_DRAFT", reason: "save", draft: { markdown: baseMarkdown, document: baseDocument, contentSource: "document", settings: baseSettings, hiddenSections: {}, title: baseTitle, targetRole: baseTargetRole, activeVariantId: null, identitySnapshot: baseIdentity } });
      resumeDocumentRef.current = baseDocument;
      identitySnapshotRef.current = baseIdentity;
      setEditorRevision((value) => value + 1);
      draftRevisionRef.current = 0; setDraftRevision(0); draftIdRef.current = null; setDraftId(null); setLastSavedAt(null);
      setDraftConflict(null);
      setConflictDialogOpen(false);
      updateSaveState("saved"); setMessage("Draft discarded. You are back on the current Base Resume.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Draft could not be discarded.");
    } finally {
      setBusy(false);
    }
  }

  async function publishVersion() {
    setBusy(true); setMessage("");
    try {
      if (hasPendingDraftWork() || !draftIdRef.current) await flushDraftSave();
      const savedState = builderStateRef.current;
      const response = await authenticatedFetch("/api/resume/check/create-version", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ builderDraftId: draftIdRef.current, builderRevision: draftRevisionRef.current, builderMarkdown: savedState.markdown, builderDocument: savedState.document, targetRole: savedState.targetRole || null }) });
      const payload = await response.json() as ApiEnvelope<{ versionId: string; versionNumber: number; createdAt: string }>;
      if (!response.ok || !payload.data) throw new Error(payload.detail ?? "Version creation failed.");
      setBaseVersionId(payload.data.versionId); setBaseVersionNumber(payload.data.versionNumber); setBaseMarkdown(savedState.markdown); setBaseDocument(savedState.document);
      setVersions((current) => [{ id: payload.data!.versionId, versionNumber: payload.data!.versionNumber, creationReason: "builder_publish", createdAt: payload.data!.createdAt, readyAt: payload.data!.createdAt, contentHash: "" }, ...current]);
      setMessage(`Base Resume Version ${payload.data.versionNumber} created.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Version creation failed."); }
    finally { setBusy(false); }
  }

  async function createVariant() {
    if (!isOnlineRef.current) { updateSaveState("offline"); setMessage("Reconnect before saving a Resume variant."); return; }
    setCreatingVariant(true);
    setBusy(true); setMessage("");
    try {
      const activeVariant = variants.find((variant) => variant.id === activeVariantId);
      const currentDraft = builderStateRef.current;
      const response = await authenticatedFetch(activeVariant ? `/api/v1/resume-variants/${activeVariant.id}` : "/api/v1/resume-variants", { method: activeVariant ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        expectedUpdatedAt: activeVariant?.updatedAt,
        name: variantName,
        type: variantType,
        targetRole: currentDraft.targetRole || null,
        company: activeJobTarget?.company ?? null,
        applicationId: activeJobTarget?.applicationId ?? null,
        jobTargetSource: activeJobTarget?.source ?? "manual",
        jobDescription: activeJobTarget?.jobDescription ?? null,
        markdown: currentDraft.markdown,
        settings: currentDraft.settings,
        hiddenSections: currentDraft.hiddenSections,
        activateDraft: false,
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
    if (!isOnlineRef.current) { updateSaveState("offline"); setMessage("Reconnect before opening a Resume variant."); return; }
    try {
      if (hasPendingDraftWork()) await flushDraftSave();
      const restoreGeneration = currentGenerationRef.current;
      const restoreFingerprint = workingFingerprintRef.current;
      const response = await authenticatedFetch(`/api/v1/resume-variants/${id}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rebase, resolutions, expectedRevision: draftRevisionRef.current }),
      });
      const payload = await response.json().catch(() => ({})) as ApiEnvelope<ResumeBuilderDraft>;
      if (!response.ok || !payload.data) {
        if (response.status === 409) {
          await presentDraftConflict("The draft changed before this variant could open. Review both versions before continuing.");
        }
        setMessage(payload.detail ?? payload.error ?? "Variant restore failed.");
        return;
      }
      if (currentGenerationRef.current !== restoreGeneration || workingFingerprintRef.current !== restoreFingerprint) {
        await presentDraftConflict("You edited the Resume while the variant was opening. Review your edits against the opened variant before continuing.");
        return;
      }
      const restored = payload.data;
      const variant = variants.find((item) => item.id === id);
      const restoredIdentity = createResumeEditorIdentitySnapshot(restored.markdown, restored.document, identitySnapshotRef.current).identity;
      identitySnapshotRef.current = restoredIdentity;
      dispatchTransaction({
        type: "HYDRATE_DRAFT",
        reason: "variant_restore",
        draft: {
          markdown: restored.markdown,
          document: restored.document,
          contentSource: "markdown",
          settings: normalizeBuilderSettings(restored.settings),
          hiddenSections: restored.hiddenSections,
          title: restored.title,
          targetRole: restored.targetRole ?? "",
          activeVariantId: restored.activeVariantId,
          identitySnapshot: restoredIdentity,
        },
      });
      resumeDocumentRef.current = restored.document;
      setActiveJobTargetId(jobTargetIdForVariant(variant, initialState.jobTargets));
      setVariantName(variant?.name ?? restored.title.replace(/ Draft$/, ""));
      setVariantType(variant?.type ?? "custom");
      draftRevisionRef.current = restored.revision;
      setDraftRevision(restored.revision);
      draftIdRef.current = restored.id;
      setDraftId(restored.id);
      setLastSavedAt(restored.updatedAt);
      setEditorRevision((value) => value + 1);
      const normalizedSettings = normalizeBuilderSettings(restored.settings);
      const fingerprint = draftFingerprint({ baseVersionId: restored.baseVersionId, markdown: restored.markdown, document: restored.document, identitySnapshot: restoredIdentity, source: "markdown", settings: normalizedSettings, hiddenSections: restored.hiddenSections, title: restored.title, targetRole: restored.targetRole ?? "", activeVariantId: restored.activeVariantId });
      pendingSaveRef.current = null;
      autosavePausedRef.current = false;
      currentGenerationRef.current += 1;
      acknowledgedGenerationRef.current = currentGenerationRef.current;
      latestSave.current = fingerprint;
      setLastSavedFingerprint(fingerprint);
      observedFingerprintRef.current = fingerprint;
      workingFingerprintRef.current = fingerprint;
      builderStateRef.current = { ...builderStateRef.current, markdown: restored.markdown, document: restored.document, contentSource: "markdown", settings: normalizedSettings, hiddenSections: restored.hiddenSections, title: restored.title, targetRole: restored.targetRole ?? "", activeVariantId: restored.activeVariantId, identitySnapshot: restoredIdentity };
      setDraftConflict(null);
      setConflictDialogOpen(false);
      updateSaveState("saved");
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
      if (hasPendingDraftWork()) await queueDraftSaveRef.current();
      const exportDocument = resumeDocumentRef.current;
      const exportMarkdown = builderDocumentToMarkdown(exportDocument).trim();
      const response = await authenticatedFetch(`/api/resume/export?format=${format}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ markdown: exportMarkdown, document: exportDocument, filename: title || "resume", options: settings }) });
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
    const next = normalizeBuilderSettings({ ...preset, accentColor: preset.accent });
    if (JSON.stringify(next) === JSON.stringify(settingsRef.current)) {
      setMobileSurface("document");
      void changeCanvasView("preview");
      return;
    }
    setLastTemplateChange({ from: settingsRef.current, to: next });
    setSettings(next);
    setExportVerificationState("idle");
    setMessage(`${preset.label} template applied. Resume content stayed unchanged while page fit is measured.`);
    setMobileSurface("document");
    void changeCanvasView("preview");
  }

  function undoTemplateChange() {
    if (!lastTemplateChange) return;
    setSettings(lastTemplateChange.from);
    setExportVerificationState("idle");
    setLastTemplateChange(null);
    setMessage("Previous template settings restored. Resume content stayed unchanged.");
    void changeCanvasView("preview");
  }

  async function changeCanvasView(view: "preview" | "edit") {
    if (view === "preview" && hasPendingDraftWork()) {
      try {
        await queueDraftSaveRef.current();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Save the current edit before opening preview.");
        return;
      }
    }
    setCanvasView(view);
  }

  async function printResume() {
    if (!canExport) return;
    await changeCanvasView("preview");
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  }

  function applyAtsSafeLayout() {
    setSettings(atsSafeBuilderSettings());
    const ordered = orderResumeSectionsForAts(markdown);
    if (ordered !== markdown) replaceMarkdown(ordered, "ATS-safe layout and section order applied. Review the live score after analysis updates.", "ats_layout");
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

  function focusJourneyRecommendation() {
    if (journeyRecommendation) {
      locateRecommendation(journeyRecommendation);
      return;
    }
    openInspectorPanel("review");
    setMobileSurface("tools");
  }

  function reviewJourneyRecommendation() {
    if (journeyRecommendation) {
      reviewRecommendation(journeyRecommendation);
      return;
    }
    openInspectorPanel("review");
    setMobileSurface("tools");
  }

  const journeyApplied = Boolean(
    activeJourneyContext
    && lastAppliedImprovement?.recommendationTitle === activeJourneyContext.recommendation.title,
  );
  const journeyComplete = githubReviewComplete || Boolean(tailoringProgress && tailoringProgress.total > 0 && tailoringProgress.remaining === 0);
  const journeyBackHref = activeJourneyContext?.source === "job_tailoring"
    ? "/dashboard/applications"
    : activeJourneyContext?.source === "github"
      ? "/dashboard/github"
      : "/dashboard/checker";
  const journeyBackLabel = activeJourneyContext?.source === "job_tailoring"
    ? "Back to Applications"
    : activeJourneyContext?.source === "github"
      ? "Back to GitHub Evidence"
      : "Back to Resume Check";

  return (
    <div className="min-w-0" data-testid="standalone-resume-builder" data-private data-resume-editor>
      <section className="builder-shell" aria-label="Resume Builder workspace">
        <header className="builder-command-bar" aria-label="Resume Builder command bar">
          <div className="builder-command-identity flex min-w-0 flex-1 items-center gap-1.5">
            <Link href={journeyContext ? journeyBackHref : "/dashboard/applications"} className="icon-command builder-command-icon" title={journeyContext ? journeyBackLabel : "Back to Applications"} aria-label={journeyContext ? journeyBackLabel : "Back to Applications"}><ArrowLeft className="h-4 w-4" /></Link>
            <span className="builder-command-divider" aria-hidden="true" />
            <input aria-label="Resume name" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} className="builder-title-input" />
            <SaveStatus state={saveState} isOnline={isOnline} hasPendingChanges={hasPendingChanges} revision={draftRevision} savedAt={lastSavedAt} onReviewConflict={() => setConflictDialogOpen(true)} />
          </div>

          <div className="builder-command-actions flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => runEditorCommand("undo")} disabled={(!editorHistory.canUndo && structuralHistory.past.length === 0) || canvasView !== "edit"} className="icon-command builder-command-icon" title="Undo" aria-label="Undo"><Undo2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => runEditorCommand("redo")} disabled={(!editorHistory.canRedo && structuralHistory.future.length === 0) || canvasView !== "edit"} className="icon-command builder-command-icon" title="Redo" aria-label="Redo"><Redo2 className="h-4 w-4" /></button>
            <div className="builder-search" data-open={searchOpen}>
              {searchOpen && <input ref={searchInputRef} type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") selectFirstSearchResult(); }} aria-label="Search resume sections" placeholder="Search resume" className="builder-search-input" />}
              <button type="button" onClick={() => { if (searchOpen) { setSearchOpen(false); setSearchQuery(""); } else setSearchOpen(true); }} className="icon-command builder-command-icon" title="Search resume (Ctrl+F)" aria-label={searchOpen ? "Close resume search" : "Search resume"}>{searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}</button>
            </div>
            <button
              type="button"
              onClick={() => { setSelectedRecommendation(null); openInspectorPanel("review"); setMobileSurface("tools"); }}
              className="builder-command-action"
              data-testid="builder-review-command"
              title={`${openReviewCount} Resume improvement${openReviewCount === 1 ? "" : "s"} ready to review`}
            >
              <Gauge className="h-4 w-4" />
              <span>Review</span>
              {openReviewCount > 0 && <span className="builder-command-count" aria-label={`${openReviewCount} open improvements`}>{Math.min(openReviewCount, 99)}</span>}
            </button>
            <button type="button" onClick={() => exportResume("pdf")} disabled={busy || !canExport} className="builder-command-action" title={canExport ? "Export PDF" : "Upgrade to enable export"}><Download className="h-4 w-4" /><span>Export</span></button>
            <button type="button" onClick={publishVersion} disabled={busy || !draftDiffersFromBase} className="builder-command-action" title={draftDiffersFromBase ? "Publish an immutable Base Resume version" : "The working draft matches the current Base Resume"}><FileClock className="h-4 w-4" /><span>Publish</span></button>
            <Link href="/dashboard/settings" className="icon-command builder-command-icon" title="Profile settings" aria-label="Profile settings"><UserRound className="h-4 w-4" /></Link>
          </div>
        </header>

        {activeJourneyContext && !journeyDismissed && (
          <BuilderJourneyBanner
            context={activeJourneyContext}
            recommendation={journeyRecommendation}
            state={journeyComplete ? "complete" : journeyVersionMismatch || ((analysisState === "ready" || analysisState === "error") && !journeyRecommendation) ? "stale" : journeyApplied ? "applied" : journeyRecommendation ? "ready" : "matching"}
            measuredBeforeScore={journeyApplied ? lastAppliedImprovement?.scoreBefore ?? null : null}
            measuredScore={journeyApplied ? lastAppliedImprovement?.scoreAfter ?? null : null}
            currentMeasuredScore={activeJourneyContext.source === "github"
              ? analysis?.overallScore.value ?? null
              : analysis?.jobMatch?.score ?? null}
            progress={tailoringProgress}
            onFocus={focusJourneyRecommendation}
            onReview={reviewJourneyRecommendation}
            onDismiss={() => setJourneyDismissed(true)}
          />
        )}

        {(message || lastAppliedImprovement) && <div className={`builder-notice ${saveState === "save_failed" || saveState === "conflict" ? "builder-notice-error" : ""}`}>
          <div className="min-w-0">
            {message && <p role={saveState === "save_failed" || saveState === "conflict" ? "alert" : "status"} aria-atomic="true">{message}</p>}
            {lastAppliedImprovement && <p className="mt-1 text-[11px] text-muted">
              Measured {lastAppliedImprovement.scoreScope === "job_fit" ? "job fit" : "resume quality"}: {lastAppliedImprovement.scoreBefore == null ? "--" : Math.round(lastAppliedImprovement.scoreBefore)}
              {lastAppliedImprovement.scoreAfter == null ? " -> analyzing" : ` -> ${Math.round(lastAppliedImprovement.scoreAfter)}`}
              {lastAppliedImprovement.pdfScore == null ? "" : ` | Export quality: PDF ${Math.round(lastAppliedImprovement.pdfScore)}`}
              {lastAppliedImprovement.docxScore == null ? "" : `, DOCX ${Math.round(lastAppliedImprovement.docxScore)}`}
            </p>}
          </div>
          {lastAppliedImprovement && <button type="button" onClick={undoLastImprovement} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-ui px-2.5 font-medium text-foreground hover:bg-surface-hover"><Undo2 className="h-3.5 w-3.5" />Undo last fix</button>}
        </div>}

        <nav className="builder-mobile-tabs" aria-label="Builder workspace views">
          {MOBILE_SURFACES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setMobileSurface(id)} aria-pressed={mobileSurface === id}>
              <Icon className="h-4 w-4" aria-hidden="true" />{label}
            </button>
          ))}
        </nav>

        <div className="builder-workspace-grid" data-mobile-surface={mobileSurface} data-review-active={activePanel === "review" && Boolean(selectedRecommendation)} data-design-active={activePanel === "design"} data-content-active={activePanel === "content"}>
          {mobileSurface !== "document" && <button type="button" className="builder-drawer-scrim" onClick={() => setMobileSurface("document")} aria-label="Close Builder panel" />}

          <aside className="builder-outline-region" data-open={mobileSurface === "outline"} aria-label="Resume outline">
            <div className="builder-panel-heading">
              <div><h2>Outline</h2><p>{sections.length} sections</p></div>
              <button type="button" onClick={openDocumentInspector} className="icon-command h-8 w-8" aria-label="Open document settings" title="Document settings"><Settings2 className="h-3.5 w-3.5" /></button>
            </div>
            <div className="builder-outline-list" role="list" aria-label="Resume sections">
              {visibleSections.map((section) => {
                const status = resumeSectionStatus(section);
                const selected = selection.sectionId === section.id;
                return <div key={section.id} role="listitem" draggable onDragStart={() => setDraggedSection(section.id)} onDragEnd={() => setDraggedSection(null)} onDragOver={(event) => event.preventDefault()} onDrop={() => { if (!draggedSection || draggedSection === section.id) return; const source = editorSections.findIndex((item) => item.id === draggedSection); const target = editorSections.findIndex((item) => item.id === section.id); const next = [...editorSections]; const [moved] = next.splice(source, 1); next.splice(target, 0, moved); updateSections(next, "Section order updated.", "section_reordered", moved.id); setDraggedSection(null); }} className="builder-outline-item" data-selected={selected} data-hovered={selection.hoveredBlockId === section.id}>
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-subtle" aria-hidden="true" />
                  <button type="button" onClick={() => openContentSection(section)} onKeyDown={(event) => { if (!event.altKey) return; if (event.key === "ArrowUp") { event.preventDefault(); moveSection(section.key, -1); } else if (event.key === "ArrowDown") { event.preventDefault(); moveSection(section.key, 1); } }} className="min-w-0 flex-1 text-left" aria-current={selected ? "true" : undefined} aria-label={`${section.heading}, ${status.label}. Alt plus arrow keys reorder.`}>
                    <span className="block truncate text-xs font-medium">{section.heading}</span>
                    <span className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${status.tone}`}><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{status.label}</span>
                  </button>
                  <button type="button" onClick={() => hideSection(section)} className="icon-command h-8 w-8 shrink-0 border-transparent" aria-label={`Hide ${section.heading}`} title="Hide section"><Eye className="h-3.5 w-3.5" /></button>
                </div>;
              })}
              {visibleSections.length === 0 && <p className="px-3 py-8 text-center text-xs leading-5 text-muted">No sections match “{searchQuery}”.</p>}
            </div>
            <div className="builder-outline-footer">
              <select value={addSection} onChange={(event) => setAddSection(event.target.value)} aria-label="Section type to add" className="property-input">{SECTION_TYPES.map((section) => <option key={section}>{section}</option>)}</select>
              <button type="button" onClick={addNewSection} className="icon-command shrink-0" aria-label="Add section" title="Add section"><Plus className="h-4 w-4" /></button>
            </div>
            {Object.keys(hiddenSections).length > 0 && <div className="border-t border-ui px-3 py-3"><h3 className="text-[11px] font-medium text-muted">Hidden sections</h3>{Object.entries(hiddenSections).map(([key, content]) => { const hidden = decodeHiddenSection(content, key); return <button type="button" key={key} onClick={() => showSection(key)} className="mt-1.5 flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-muted hover:bg-surface-hover hover:text-foreground"><EyeOff className="h-3.5 w-3.5" /><span className="truncate">{hidden.identity.heading}</span></button>; })}</div>}
          </aside>

          <main className="builder-canvas-region" data-open={mobileSurface === "document"} aria-label="Resume canvas" data-testid="builder-resume-canvas" onScroll={handleCanvasScroll}>
            <div className="builder-canvas-surface" onCopy={(event) => { if (!canExport) event.preventDefault(); }}>
              {canvasView === "edit"
                ? <DocumentEditor markdown={markdown} document={resumeDocument} identitySnapshot={identitySnapshot} selection={selection} onChange={handleCanvasChange} onSelectionChange={handleCanvasSelection} onHoverChange={handleCanvasHover} onFocusChange={handleCanvasFocus} jdText={jobDescription} targetRole={targetRole} canAi={canAi} onError={setMessage} revision={editorRevision} density={settings.density} font={settings.font} fontSize={settings.fontSize} contactAlignment={settings.contactAlignment} bulletStyle={settings.bulletStyle} margin={settings.margin} lineHeight={settings.lineHeight} headingCase={settings.headingCase} headingStyle={settings.headingStyle} rulePosition={settings.rulePosition} canvasZoom={zoom} accentColor={settings.accentColor} aiPreset={aiPreset} aiActions={AI_PRESETS} onAiPresetChange={setAiPreset} qualityMarkers={documentQualityMarkers} qualityState={analysisState} onQualityMarkerActivate={(recommendationId) => { const recommendation = allRecommendations.find((item) => item.recommendationId === recommendationId); if (recommendation) reviewRecommendation(recommendation); }} onPageMetrics={setPageMetrics} focusRequest={focusRequest} commandRequest={editorCommand} onHistoryStateChange={setEditorHistory} />
                : <ResumeTemplatePreview document={resumeDocument} settings={settings} canvasZoom={zoom} onPageMetrics={setPageMetrics} />}
              {!canExport && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"><span className="rotate-[-24deg] select-none whitespace-nowrap text-4xl font-semibold text-black/10 sm:text-6xl">TALENT LAUNCH PREVIEW</span></div>}
            </div>
          </main>

          <aside className="builder-inspector-region" data-open={mobileSurface === "tools"} aria-label="Resume inspector" data-testid="builder-contextual-inspector">
            <div className="builder-panel-heading">
              <div className="min-w-0"><p>Inspector</p><h2 className="truncate">{activePanel === "review" && selectedRecommendation ? "Review change" : activePanel === "content" ? structuredContentSectionLabel(contentSection) : activePanel === "ai" && selectedSection ? selectedSection.heading : INSPECTOR_PANELS.find((panel) => panel.id === activePanel)?.label ?? "Document"}</h2></div>
              <button type="button" onClick={() => setMobileSurface("document")} className="icon-command builder-panel-close h-8 w-8" aria-label="Close inspector"><X className="h-3.5 w-3.5" /></button>
            </div>
            <div className="builder-inspector-tabs" aria-label="Inspector modes">
              {INSPECTOR_PANELS.map(({ id, label, icon: Icon }) => <button type="button" key={id} onClick={() => openInspectorPanel(id)} aria-label={label} aria-pressed={activePanel === id}><Icon className="h-4 w-4" aria-hidden="true" /><span>{label}</span></button>)}
            </div>
            <div ref={inspectorScrollRef} className="builder-inspector-scroll" data-review-detail={activePanel === "review" && Boolean(selectedRecommendation)}>
              {activePanel === "document" && <BuilderDocumentInspector canvasView={canvasView} zoom={zoom} templateLabel={getResumeTemplate(settings.templateId).label} wordCount={wordCount} sectionCount={sections.length} metrics={pageMetrics} canPrint={canExport} onCanvasView={(view) => { void changeCanvasView(view); }} onZoom={setZoom} onPrint={() => { void printResume(); }} />}
              {activePanel === "review" && (selectedRecommendation ? (
                <ResumeImprovementStudio
                  key={selectedRecommendation.recommendationId}
                  recommendations={activeTailoringItem && journeyRecommendation ? [journeyRecommendation] : allRecommendations}
                  selectedRecommendation={selectedRecommendation}
                  markdown={markdown}
                  document={resumeDocument}
                  targetRole={targetRole}
                  jobDescription={jobDescription}
                  planItem={activeTailoringItem?.recommendation.recommendationId === selectedRecommendation.recommendationId
                    ? activeTailoringItem.review
                    : improvementPlan?.items.find((item) => item.recommendationId === selectedRecommendation.recommendationId) ?? null}
                  evidenceContext={initialState.evidenceContext?.resumeVersionId === baseVersionId ? initialState.evidenceContext : null}
                  resumeVersionId={baseVersionId}
                  appliedSuggestion={lastAppliedImprovement?.recommendationId === selectedRecommendation.recommendationId
                    ? lastAppliedImprovement.suggestion
                    : null}
                  saveMode={activeTailoringItem?.recommendation.recommendationId === selectedRecommendation.recommendationId || activeJourneyContext?.source === "github" ? "external" : "automatic"}
                  saving={saveState === "saving" || saveState === "sync_pending"}
                  versioning={busy}
                  hasDraftChanges={draftDiffersFromBase}
                  presentation="inspector"
                  onClose={() => setSelectedRecommendation(null)}
                  onSelectRecommendation={reviewRecommendation}
                  onAccept={acceptImprovement}
                  onSaveDraft={() => { void saveNow(); }}
                  onCreateVersion={() => { void publishVersion(); }}
                  onDiscard={() => { void discardDraft(); }}
                  onReviewDecision={activeTailoringItem?.recommendation.recommendationId === selectedRecommendation.recommendationId
                    ? recordTailoringDecision
                    : activeJourneyContext?.source === "github" && activeJourneyContext.recommendation.recommendationId === selectedRecommendation.recommendationId
                      ? recordGithubDecision
                      : undefined}
                />
              ) : <BuilderReviewPanel analysis={markdown.trim().length >= 50 ? analysis : null} improvementPlan={improvementPlan} state={markdown.trim().length >= 50 ? analysisState : "waiting"} error={analysisError} targetRole={targetRole} jobTargets={initialState.jobTargets} activeJobTargetId={activeJobTargetId} linkedinReviewContext={linkedinReviewContext} markdown={markdown} settings={settings} pages={pageMetrics?.pages ?? null} exportVerification={exportVerification} exportVerificationState={exportVerificationState} currentFingerprint={workingFingerprint} creatingVariant={creatingVariant} onTargetRole={setTargetRole} onUseJobTarget={useJobTarget} onClearJobTarget={() => { setActiveJobTargetId(null); setActiveVariantId(null); setMessage("Job description context cleared. Target-role guidance remains active."); }} onApplyAtsLayout={applyAtsSafeLayout} onVerifyExport={() => { void verifyCurrentExport(); }} onCreateVariant={() => { void createVariant(); }} onLocate={locateRecommendation} onReview={reviewRecommendation} />)}
              {activePanel === "content" && <>{contentSection !== "credentials" && selectedSection && structuredContentSectionForHeading(selectedSection.heading) === contentSection && <BuilderSectionActions section={selectedSection} index={editorSections.findIndex((section) => section.id === selectedSection.id)} count={editorSections.length} onDocument={openDocumentInspector} onMove={moveSection} onRename={renameSection} onDuplicate={duplicateSection} onHide={hideSection} onRemove={removeSection} />}<StructuredContentPanel document={resumeDocument} syncing={contentSource === "markdown" && isResumeBuilderDraftDirtyState(saveState)} selectedSection={contentSection} onSectionChange={selectStructuredContentSection} onChange={replaceDocument} /></>}
              {activePanel === "design" && <DesignPanel document={resumeDocument} settings={settings} targetRole={targetRole} wordCount={wordCount} metrics={pageMetrics} lastTemplateChange={lastTemplateChange} setSettings={setSettings} onTemplate={applyTemplate} onUndoTemplate={undoTemplateChange} />}
              {activePanel === "ai" && <BuilderAiWorkspace canAi={canAi} aiPreset={aiPreset} onPreset={setAiPreset} selection={selection} selectedSection={selectedSection} analysis={markdown.trim().length >= 50 ? analysis : null} analysisState={markdown.trim().length >= 50 ? analysisState : "waiting"} improvementPlan={improvementPlan} profileSuggestions={initialState.profileSuggestions} onImprove={() => runEditorCommand("improve")} onLocate={locateRecommendation} onReview={reviewRecommendation} />}
              {activePanel === "versions" && <BuilderVersionsPanel versionView={versionView} onVersionView={setVersionView} variantName={variantName} onVariantName={setVariantName} variantType={variantType} onVariantType={setVariantType} variants={variants} versions={versions} baseVersionId={baseVersionId} baseVersionNumber={baseVersionNumber} draftRevision={draftRevision} draftDiffersFromBase={draftDiffersFromBase} lastAppliedTitle={lastAppliedImprovement?.recommendationTitle ?? null} activeVariantId={activeVariantId} busy={busy} creatingVariant={creatingVariant} activeJobTarget={activeJobTarget} variantDetail={variantDetail} canExport={canExport} onPublish={() => { void publishVersion(); }} onCreate={() => { void createVariant(); }} onInspect={(id) => { void inspectVariant(id); }} onRestore={(id, rebase, resolutions) => { void restoreVariant(id, rebase, resolutions); }} onExport={(id, format) => { void exportVariant(id, format); }} onArchive={archiveVariant} onRestoreVersion={restoreVersion} onCloseDetail={() => setVariantDetail(null)} />}
            </div>
          </aside>
        </div>

        <BuilderStatusBar isOnline={isOnline} hasPendingChanges={hasPendingChanges} saveState={saveState} baseVersionNumber={baseVersionNumber} wordCount={wordCount} sectionCount={sections.length} metrics={pageMetrics} qualityScore={analysis?.overallScore.value ?? null} onReviewConflict={() => setConflictDialogOpen(true)} />
      </section>

      <div className="builder-export-bar"><span className="builder-export-label">Export</span>{(["pdf", "docx", "md", "json", "txt"] as const).map((format) => <button type="button" key={format} onClick={() => exportResume(format)} disabled={busy || !canExport} className="builder-export-action"><Download className="h-3.5 w-3.5" />{format}</button>)}{!canExport && <Link href="/dashboard/billing" className="builder-export-upgrade">Unlock downloads</Link>}</div>
      <BuilderConflictDialog
        open={conflictDialogOpen && Boolean(draftConflict)}
        conflict={draftConflict}
        action={conflictAction}
        onClose={() => { if (!conflictAction) setConflictDialogOpen(false); }}
        onReload={() => { void reloadLatestDraft(); }}
        onSaveCopy={() => { void saveConflictAsCopy(); }}
        onRetry={() => { void retryConflictSave(); }}
      />
      <ConfirmationDialog
        open={Boolean(confirmAction)}
        privacy="resume-editor"
        onClose={() => setConfirmAction(null)}
        onConfirm={() => { const action = confirmAction; setConfirmAction(null); action?.run(); }}
        title={confirmAction?.title ?? "Confirm action"}
        description={confirmAction?.description}
        confirmLabel={confirmAction?.label ?? "Confirm"}
      >
        <p className="text-sm leading-6 text-muted">This action affects only the working draft unless the dialog says a new Base Resume version will be created.</p>
      </ConfirmationDialog>
      <Dialog open={Boolean(textAction)} onClose={() => setTextAction(null)} title={textAction?.title ?? "Edit value"} privacy="resume-editor" footer={<><Button variant="ghost" onClick={() => setTextAction(null)}>Cancel</Button><Button variant="primary" onClick={() => { const action = textAction; if (!action?.value.trim()) return; setTextAction(null); action.apply(action.value); }}>Save</Button></>}><label><span className="mb-1.5 block text-xs font-medium text-muted">{textAction?.label}</span><Input autoFocus value={textAction?.value ?? ""} maxLength={80} onChange={(event) => setTextAction((current) => current ? { ...current, value: event.target.value } : null)} /></label></Dialog>
    </div>
  );
}

function BuilderJourneyBanner({ context, recommendation, state, measuredBeforeScore, measuredScore, currentMeasuredScore, progress, onFocus, onReview, onDismiss }: {
  context: ResumeBuilderJourneyContext;
  recommendation: IntelligenceRecommendation | null;
  state: "matching" | "ready" | "applied" | "stale" | "complete";
  measuredBeforeScore: number | null;
  measuredScore: number | null;
  currentMeasuredScore: number | null;
  progress: TailoringReviewProgress | null;
  onFocus: () => void;
  onReview: () => void;
  onDismiss: () => void;
}) {
  const source = context.recommendation;
  const active = recommendation ?? source;
  const tailoring = context.tailoring;
  const github = context.source === "github";
  const githubDecision = context.github?.decision ?? null;
  const githubChanged = githubDecision?.outcome === "accepted" || githubDecision?.outcome === "edited";
  const baseline = state === "applied" && measuredBeforeScore != null ? measuredBeforeScore : context.scoreBefore;
  const scoreBefore = baseline == null ? null : Math.round(baseline);
  const scoreAfter = measuredScore == null ? null : Math.round(measuredScore);
  const status = state === "matching"
    ? tailoring ? "Matching plan to application draft" : github ? "Matching GitHub evidence to draft" : "Matching report to draft"
    : state === "stale"
      ? tailoring ? "Tailoring context changed" : github ? "GitHub evidence changed" : "Report context changed"
    : state === "complete"
        ? github ? "Decision saved and measured" : "All plan items reviewed"
      : state === "applied" && scoreAfter == null
        ? "Measuring accepted change"
        : state === "applied"
          ? "Change measured"
          : "Exact section ready";
  const currentPlanItem = tailoring?.plan.items.find((item) => item.recommendation.recommendationId === active.recommendationId) ?? null;
  const progressPercent = progress?.total ? Math.round((progress.reviewed / progress.total) * 100) : 0;
  const measuredCurrent = githubDecision
    ? githubChanged ? githubDecision.resumeQualityScore : null
    : currentMeasuredScore == null ? scoreAfter : Math.round(currentMeasuredScore);
  const githubOutcome = githubDecision?.outcome === "accepted"
    ? "Applied to working draft"
    : githubDecision?.outcome === "edited"
      ? "Edited and applied"
      : githubDecision?.outcome === "rejected"
        ? "Rejected"
        : "Skipped";
  const nextLabel = currentPlanItem
    ? `Review change: +${currentPlanItem.recommendation.expectedMechanicalDelta.min}-${currentPlanItem.recommendation.expectedMechanicalDelta.max} Job Fit, ${currentPlanItem.time.label.toLowerCase()}`
    : "Review change";

  return (
    <section className={`border-b px-3 py-3 transition-colors duration-200 motion-reduce:transition-none sm:px-4 ${state === "complete" ? "border-success/25 bg-success/[0.055]" : "border-brand/20 bg-brand/[0.055]"}`} data-testid="builder-journey" data-state={state} aria-labelledby="builder-journey-title">
      {progress && <div className="mb-3 grid gap-2 border-b border-brand/15 pb-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" data-testid="tailoring-review-progress">
        <div>
          <div className="flex items-center justify-between gap-3 text-[10px]"><span className="font-medium text-foreground">Career progress: {progress.reviewed} of {progress.total} decisions</span><span className="text-muted">{progress.remaining ? `${progress.remaining} remaining` : "Review complete"}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-control" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.reviewed} aria-label="Tailoring recommendations reviewed"><span className="block h-full w-full origin-left rounded-full bg-brand transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${progressPercent / 100})` }} /></div>
        </div>
        <div className="flex gap-4 text-[10px] text-muted"><span><strong className="block text-xs text-success-light">{progress.accepted}</strong>Accepted</span><span><strong className="block text-xs text-foreground">{progress.remainingMinutes} min</strong>Work remaining</span><span aria-live="polite"><strong key={measuredCurrent ?? "unknown"} className="journey-score-pop block text-xs text-foreground">{measuredCurrent == null ? "--" : `${measuredCurrent}%`}</strong>Measured Job Fit</span></div>
      </div>}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase ${state === "complete" ? "text-success-light" : "text-brand-light"}`}>{state === "complete" ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}{tailoring ? "AI Review Workspace" : github ? "From GitHub Evidence" : "From Resume Check"}</span>
            <span className="text-[10px] text-muted" role="status" aria-live="polite">{status}</span>
            {tailoring ? <span className="truncate text-[10px] text-subtle">{tailoring.roleTitle} at {tailoring.company}</span> : context.targetRole && <span className="truncate text-[10px] text-subtle">Target: {context.targetRole}</span>}
          </div>
          <h2 id="builder-journey-title" className="mt-1 text-sm font-semibold text-foreground">{state === "complete" ? github ? "GitHub evidence review complete" : "Application draft review complete" : state === "stale" ? "Review the latest Builder guidance" : active.title}</h2>
          <p className="mt-1 max-w-4xl text-xs leading-5 text-muted">
            {state === "complete"
              ? github
                ? githubChanged
                  ? `${githubOutcome}. ${measuredCurrent == null ? "The decision is saved." : `Measured Resume Quality is ${Math.round(measuredCurrent)}/100.`} The edit remains in the working draft; your Base Resume is unchanged.`
                  : `${githubOutcome}. No Resume content changed, and your Base Resume remains unchanged.`
                : `${progress?.reviewed ?? 0} recommendations reviewed and ${progress?.accepted ?? 0} accepted. The application draft is saved; your Base Resume remains unchanged.`
              : state === "stale"
              ? github
                ? "The Base Resume or repository evidence changed, so TalentLaunch will not edit a possibly incorrect line. Return to GitHub Evidence and refresh the review."
                : "The Base Resume or recommendation changed after this report, so TalentLaunch will not edit a possibly incorrect line. Open the current review queue instead."
              : active.action}
          </p>
          {state !== "stale" && state !== "complete" && active.evidenceTarget?.quote && <p className="mt-1 truncate text-[10px] text-subtle">{github ? "Resume target" : "Evidence"}: {active.evidenceTarget.quote}</p>}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2 xl:justify-end">
          {(state !== "complete" || github) && (github ? (
            <div className="flex items-center gap-3 border-r border-ui pr-3 text-[10px] text-muted">
              <span><strong className="block text-xs text-foreground">{Math.round(active.confidence * 100)}%</strong>Evidence confidence</span>
              <span><strong className="block text-xs text-success-light">{state === "complete" && !githubChanged ? "No change" : (state === "applied" || state === "complete") && measuredCurrent != null ? Math.round(measuredCurrent) : "After review"}</strong>Resume quality</span>
              <span><strong className="block text-xs text-foreground">Under 5 min</strong>Estimated effort</span>
            </div>
          ) : (
            <div className="flex items-center gap-3 border-r border-ui pr-3 text-[10px] text-muted">
              <span><strong className="block text-xs text-foreground">{scoreBefore ?? "--"}</strong>Report score</span>
              <span><strong className="block text-xs text-success-light">{state === "applied" && scoreAfter != null ? `${scoreBefore ?? "--"} to ${scoreAfter}` : `+${active.expectedMechanicalDelta.min}-${active.expectedMechanicalDelta.max}`}</strong>{state === "applied" && scoreAfter != null ? "Measured" : "Estimated gain"}</span>
              <span><strong className="block text-xs text-foreground">{Math.round(active.confidence * 100)}%</strong>Confidence</span>
            </div>
          ))}
          {state === "complete" ? (
            <Link href={github ? "/dashboard/github" : "/dashboard/applications"} className="builder-command-action bg-success text-white hover:bg-success/90 hover:text-white"><CheckCircle2 className="h-3.5 w-3.5" />{github ? "Review next evidence" : "Back to application"}</Link>
          ) : state === "stale" ? (
            <button type="button" onClick={onReview} className="builder-command-action bg-brand text-white hover:bg-brand-strong hover:text-white">Open current review</button>
          ) : (
            <>
              <button type="button" onClick={onFocus} disabled={state === "matching"} className="builder-command-action"><ScanSearch className="h-3.5 w-3.5" />Focus in Resume</button>
              <button type="button" onClick={onReview} disabled={state === "matching"} className="builder-command-action bg-brand text-white hover:bg-brand-strong hover:text-white" data-testid="builder-journey-review">{tailoring ? nextLabel : "Review change"}</button>
            </>
          )}
          <button type="button" onClick={onDismiss} className="icon-command h-8 w-8" aria-label="Dismiss review guidance" title="Dismiss guidance"><X className="h-3.5 w-3.5" /></button>
        </div>
      </div>
      {state !== "complete" && <p className="mt-2 text-[10px] text-subtle">AI proposes. You decide. Nothing changes until you review and accept the suggestion.</p>}
    </section>
  );
}

function BuilderAiWorkspace({ canAi, aiPreset, onPreset, selection, selectedSection, analysis, analysisState, improvementPlan, profileSuggestions, onImprove, onLocate, onReview }: {
  canAi: boolean;
  aiPreset: EditorAiPreset;
  onPreset: (preset: EditorAiPreset) => void;
  selection: ResumeBuilderSelection;
  selectedSection: BuilderMarkdownSection | null;
  analysis: BuilderAnalysis | null;
  analysisState: "waiting" | "analyzing" | "ready" | "error";
  improvementPlan: ResumeImprovementPlan | null;
  profileSuggestions: ResumeBuilderProfileSuggestionSummary[];
  onImprove: () => void;
  onLocate: (recommendation: IntelligenceRecommendation) => void;
  onReview: (recommendation: IntelligenceRecommendation) => void;
}) {
  const recommendations = analysis ? [...analysis.recommendations, ...(analysis.tailoringRecommendations ?? [])] : [];
  const recommendationById = new Map(recommendations.map((recommendation) => [recommendation.recommendationId, recommendation]));
  const planned = (improvementPlan?.items ?? [])
    .map((item) => ({ item, recommendation: recommendationById.get(item.recommendationId) }))
    .filter((entry): entry is { item: ResumeImprovementPlanItem; recommendation: IntelligenceRecommendation } => Boolean(entry.recommendation));
  const sectionText = selectedSection?.markdown.toLowerCase() ?? "";
  const contextual = sectionText
    ? planned.find(({ recommendation }) => {
        const quote = recommendation.evidenceTarget?.quote?.trim().toLowerCase() ?? "";
        return quote.length >= 8 && sectionText.includes(quote);
      }) ?? null
    : null;
  const next = contextual ?? planned[0] ?? null;
  const hasLineSelection = Boolean(selection.blockId);
  const scope = contextual && selectedSection ? selectedSection.heading : hasLineSelection ? "Selected line" : "Resume-wide";
  const actionHint = !canAi
    ? "AI optimization is not enabled for this account."
    : hasLineSelection
      ? "A before-and-after preview opens in the document. Nothing is applied automatically."
      : "Place the cursor in a Resume line, then return here to preview a rewrite.";

  return (
    <section className="py-4" data-testid="builder-ai-workspace" aria-label="Contextual AI workspace">
      <div className="flex items-start gap-3 border-b border-ui pb-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-info/25 bg-info/10 text-info-light"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">AI workspace</h2>
          <p className="mt-1 text-[11px] leading-4 text-muted">Focused on {scope}. Suggestions stay reviewable and evidence-grounded.</p>
        </div>
      </div>

      {analysisState === "analyzing" && <div role="status" aria-live="polite" className="mt-4 flex items-center gap-2 text-[11px] text-info-light"><LoaderCircle className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />Rechecking the current draft and ranking the next action.</div>}
      {analysisState === "error" && <p role="status" className="mt-4 text-[11px] leading-4 text-warning-light">The latest analysis could not finish. Existing recommendations remain available.</p>}

      <div className="mt-4">
        <label htmlFor="builder-ai-action" className="text-xs font-medium">Writing action</label>
        <select id="builder-ai-action" value={aiPreset.label} onChange={(event) => { const preset = AI_PRESETS.find((item) => item.label === event.target.value); if (preset) onPreset(preset); }} className="property-input mt-2 w-full">
          {AI_PRESETS.map((preset) => <option key={preset.label} value={preset.label}>{preset.label}</option>)}
        </select>
        <button type="button" onClick={onImprove} disabled={!canAi || !hasLineSelection} aria-describedby="builder-ai-action-help" className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-brand px-3 text-xs font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-brand-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" />Preview on selected line</button>
        <p id="builder-ai-action-help" className="mt-2 text-[11px] leading-4 text-muted">{actionHint}</p>
        {!canAi && <Link href="/dashboard/billing" className="mt-2 inline-flex text-xs font-medium text-brand-light hover:underline">Enable AI optimization</Link>}
      </div>

      <div className="mt-5 border-t border-ui pt-4">
        <div className="flex items-center justify-between gap-3">
          <div><h3 className="text-xs font-semibold">Best next improvement</h3><p className="mt-0.5 text-[11px] text-muted">{contextual ? `Matched to ${selectedSection?.heading}.` : "Highest-value open recommendation."}</p></div>
          {next && <span className={`text-[10px] font-semibold ${queueTone(next.item.status)}`}>{queueLabel(next.item.status)}</span>}
        </div>
        {next ? <article className="mt-3 divide-y divide-ui rounded-md border border-ui bg-control px-3" data-testid="builder-ai-recommendation">
          <AiRecommendationField label="What to change" value={next.recommendation.action} />
          <AiRecommendationField label="Why it matters" value={next.recommendation.expectedUserValue} />
          <AiRecommendationField label="Evidence" value={next.recommendation.evidenceTarget?.quote ?? next.item.evidence[0]?.explanation ?? "No exact line is attached; review the Resume-wide recommendation before changing content."} />
          <div className="grid grid-cols-2 gap-3 py-3">
            <div><p className="text-[10px] font-medium text-muted">Expected improvement</p><p className="mt-1 text-xs font-semibold text-foreground">+{next.recommendation.expectedMechanicalDelta.min}-{next.recommendation.expectedMechanicalDelta.max} points</p></div>
            <div><p className="text-[10px] font-medium text-muted">Confidence</p><p className="mt-1 text-xs font-semibold text-foreground">{Math.round(next.recommendation.confidence * 100)}%</p></div>
          </div>
          <div className="flex justify-end gap-2 py-3">
            {next.recommendation.evidenceTarget?.quote && <button type="button" onClick={() => onLocate(next.recommendation)} className="h-8 rounded-md border border-ui px-3 text-[11px] font-medium text-muted hover:bg-surface-hover hover:text-foreground">Locate</button>}
            <button type="button" onClick={() => onReview(next.recommendation)} className="h-8 rounded-md bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong">Review fix</button>
          </div>
        </article> : <p className={`mt-3 rounded-md border border-ui px-3 py-4 text-[11px] leading-4 ${analysisState === "ready" ? "text-success-light" : "text-muted"}`}>{analysisState === "ready" ? "No priority improvement is available for the current draft." : "Recommendations will appear after the current draft analysis finishes."}</p>}
      </div>

      <div className="mt-5 border-t border-ui pt-4">
        <div className="flex items-center justify-between gap-3"><h3 className="text-xs font-semibold">Profile evidence</h3><Link href="/dashboard/career" className="text-[11px] font-medium text-brand-light hover:underline">Review all</Link></div>
        <div className="mt-2 divide-y divide-ui">
          {profileSuggestions.slice(0, 3).map((suggestion) => <div key={suggestion.id} className="py-3"><div className="flex items-start gap-2"><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${suggestion.status === "approved" ? "bg-success" : "bg-warning"}`} aria-hidden="true" /><div className="min-w-0"><p className="text-xs font-medium leading-5">{suggestion.whatChanged}</p><p className="mt-0.5 text-[11px] leading-4 text-muted">{suggestion.why}</p><p className="mt-1 text-[10px] text-subtle">{Math.round(suggestion.confidence * 100)}% confidence / {suggestion.status}</p></div></div></div>)}
          {!profileSuggestions.length && <p className="py-3 text-[11px] leading-4 text-muted">No profile evidence suggestions are waiting for review.</p>}
        </div>
      </div>
    </section>
  );
}

function AiRecommendationField({ label, value }: { label: string; value: string }) {
  return <div className="py-3"><p className="text-[10px] font-medium text-muted">{label}</p><p className="mt-1 text-[11px] leading-4 text-muted">{value}</p></div>;
}

function BuilderDocumentInspector({ canvasView, zoom, templateLabel, wordCount, sectionCount, metrics, canPrint, onCanvasView, onZoom, onPrint }: {
  canvasView: "preview" | "edit";
  zoom: "fit" | "100";
  templateLabel: string;
  wordCount: number;
  sectionCount: number;
  metrics: DocumentPageMetrics | null;
  canPrint: boolean;
  onCanvasView: (view: "preview" | "edit") => void;
  onZoom: (zoom: "fit" | "100") => void;
  onPrint: () => void;
}) {
  return <div className="py-4" data-testid="builder-document-inspector">
    <div><h2 className="text-sm font-semibold">Document</h2><p className="mt-1 text-[11px] leading-4 text-muted">Control how the Resume canvas is displayed. Content stays unchanged.</p></div>
    <div className="mt-5 space-y-4">
      <fieldset><legend className="mb-2 text-[10px] font-medium text-muted">Canvas mode</legend><div className="builder-segmented-control"><button type="button" onClick={() => onCanvasView("edit")} aria-pressed={canvasView === "edit"}><PenLine className="h-3.5 w-3.5" />Edit</button><button type="button" onClick={() => onCanvasView("preview")} aria-pressed={canvasView === "preview"}><Eye className="h-3.5 w-3.5" />Preview</button></div></fieldset>
      <fieldset><legend className="mb-2 text-[10px] font-medium text-muted">Zoom</legend><div className="builder-segmented-control"><button type="button" onClick={() => onZoom("fit")} aria-pressed={zoom === "fit"}>Fit width</button><button type="button" onClick={() => onZoom("100")} aria-pressed={zoom === "100"}>100%</button></div></fieldset>
    </div>
    <dl className="mt-5 divide-y divide-ui border-y border-ui text-xs">
      <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted">Template</dt><dd className="truncate font-medium">{templateLabel}</dd></div>
      <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted">Content</dt><dd className="font-medium">{wordCount.toLocaleString()} words</dd></div>
      <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted">Structure</dt><dd className="font-medium">{sectionCount} sections</dd></div>
      <div className="flex items-center justify-between gap-4 py-3"><dt className="text-muted">Page fit</dt><dd className="text-right font-medium"><PageFitStatus metrics={metrics} /></dd></div>
    </dl>
    <button type="button" onClick={onPrint} disabled={!canPrint} className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-ui text-xs font-medium text-muted hover:bg-surface-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"><Printer className="h-3.5 w-3.5" />Print preview</button>
  </div>;
}

function BuilderSectionActions({ section, index, count, onDocument, onMove, onRename, onDuplicate, onHide, onRemove }: {
  section: BuilderMarkdownSection;
  index: number;
  count: number;
  onDocument: () => void;
  onMove: (key: string, direction: -1 | 1) => void;
  onRename: (section: BuilderMarkdownSection) => void;
  onDuplicate: (section: BuilderMarkdownSection) => void;
  onHide: (section: BuilderMarkdownSection) => void;
  onRemove: (section: BuilderMarkdownSection) => void;
}) {
  return <div className="border-b border-ui pb-3 pt-3" data-testid="builder-section-actions">
    <button type="button" onClick={onDocument} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />Document</button>
    <div className="mt-3 flex items-center gap-1.5" role="toolbar" aria-label={`${section.heading} section actions`}>
      <button type="button" onClick={() => onMove(section.key, -1)} disabled={index <= 0} className="icon-command h-8 w-8" aria-label={`Move ${section.heading} up`} title="Move up"><MoveUp className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onMove(section.key, 1)} disabled={index >= count - 1} className="icon-command h-8 w-8" aria-label={`Move ${section.heading} down`} title="Move down"><MoveDown className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onRename(section)} className="icon-command h-8 w-8" aria-label={`Rename ${section.heading}`} title="Rename"><Pencil className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onDuplicate(section)} className="icon-command h-8 w-8" aria-label={`Duplicate ${section.heading}`} title="Duplicate"><Copy className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onHide(section)} className="icon-command h-8 w-8" aria-label={`Hide ${section.heading}`} title="Hide"><EyeOff className="h-3.5 w-3.5" /></button>
      <button type="button" onClick={() => onRemove(section)} className="icon-command ml-auto h-8 w-8 text-danger-light" aria-label={`Delete ${section.heading}`} title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
    </div>
  </div>;
}

function BuilderStatusBar({ isOnline, hasPendingChanges, saveState, baseVersionNumber, wordCount, sectionCount, metrics, qualityScore, onReviewConflict }: {
  isOnline: boolean;
  hasPendingChanges: boolean;
  saveState: ResumeBuilderSaveState;
  baseVersionNumber: number;
  wordCount: number;
  sectionCount: number;
  metrics: DocumentPageMetrics | null;
  qualityScore: number | null;
  onReviewConflict: () => void;
}) {
  const effectiveState = !isOnline && saveState !== "conflict" ? "offline" : saveState;
  const offlineDetail = hasPendingChanges ? "Offline, changes pending" : "Saved, offline";
  return <footer className="builder-status-bar" aria-label="Builder status">
    <SaveStateIndicator state={effectiveState} detail={effectiveState === "offline" ? offlineDetail : undefined} onReviewConflict={onReviewConflict} alwaysShowLabel />
    <span className="hidden text-muted sm:inline">Base v{baseVersionNumber}</span>
    <span className="hidden text-muted md:inline">{wordCount.toLocaleString()} words</span>
    <span className="hidden text-muted md:inline">{sectionCount} sections</span>
    <span className="text-muted">{metrics ? `${metrics.pages} ${metrics.pages === 1 ? "page" : "pages"}` : "Measuring"}</span>
    <span className="ml-auto flex items-center gap-1.5 text-muted"><span className={`h-1.5 w-1.5 rounded-full ${qualityScore == null ? "bg-subtle" : qualityScore >= 80 ? "bg-success" : qualityScore >= 60 ? "bg-warning" : "bg-danger"}`} aria-hidden="true" />{qualityScore == null ? "Quality pending" : `Quality ${Math.round(qualityScore)}`}</span>
  </footer>;
}

function BuilderConflictDialog({ open, conflict, action, onClose, onReload, onSaveCopy, onRetry }: {
  open: boolean;
  conflict: BuilderDraftConflict | null;
  action: "reload" | "copy" | "retry" | null;
  onClose: () => void;
  onReload: () => void;
  onSaveCopy: () => void;
  onRetry: () => void;
}) {
  const remoteDraft = conflict?.remoteState?.draft ?? null;
  const remoteMarkdown = remoteDraft?.markdown ?? conflict?.remoteState?.baseMarkdown ?? "";
  const summary = conflict && remoteMarkdown ? summarizeResumeBuilderConflict(conflict.local.markdown, remoteMarkdown) : null;
  const baseChanged = Boolean(conflict?.remoteState && conflict.remoteState.baseVersionId !== conflict.local.baseVersionId);
  const busy = action !== null;
  const preview = (value: string) => value.trim().slice(0, 1_500) || "No content";
  const differenceLabels = summary ? [
    ...summary.changedSections.map((section) => `${section} changed`),
    ...summary.onlyLocalSections.map((section) => `${section} only in your draft`),
    ...summary.onlyRemoteSections.map((section) => `${section} only on the server`),
    ...(summary.headerChanged ? ["Contact header changed"] : []),
  ] : [];

  return <Dialog
    open={open}
    privacy="resume-editor"
    onClose={onClose}
    title="Review draft conflict"
    description="Your local edits and the latest server draft are different. Nothing will be overwritten automatically."
    size="lg"
    footer={<div className="flex w-full flex-wrap justify-end gap-2"><Button variant="ghost" onClick={onClose} disabled={busy}>Close</Button><Button variant="secondary" onClick={onSaveCopy} pending={action === "copy"} pendingLabel="Saving copy" disabled={busy && action !== "copy"}><Copy className="h-4 w-4" />Save my work as copy</Button><Button variant="danger" onClick={onReload} pending={action === "reload"} pendingLabel="Loading latest" disabled={busy && action !== "reload"}><RotateCcw className="h-4 w-4" />Reload latest</Button><Button variant="primary" onClick={onRetry} pending={action === "retry"} pendingLabel="Retrying" disabled={baseChanged || (busy && action !== "retry")}><RefreshCw className="h-4 w-4" />Retry save</Button></div>}
  >
    {!conflict || conflict.loading ? <div className="flex min-h-32 items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" /><span className="ml-2 text-sm text-muted">Loading the latest server draft</span></div> : <div className="space-y-4">
      {conflict.loadError && <p role="alert" className="rounded-md border border-danger/30 bg-danger/8 px-3 py-2 text-sm text-danger-light">{conflict.loadError}</p>}
      {baseChanged && <p role="alert" className="rounded-md border border-warning/30 bg-warning/8 px-3 py-2 text-sm text-warning-light">The Base Resume changed. Save your work as a copy or reload the latest version before continuing.</p>}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-ui bg-ui text-sm sm:grid-cols-4">
        <div className="bg-surface-raised p-3"><dt className="text-xs text-muted">Your draft</dt><dd className="mt-1 font-medium">{summary?.localWordCount ?? 0} words</dd></div>
        <div className="bg-surface-raised p-3"><dt className="text-xs text-muted">Server copy</dt><dd className="mt-1 font-medium">{summary?.remoteWordCount ?? 0} words</dd></div>
        <div className="bg-surface-raised p-3"><dt className="text-xs text-muted">Local revision</dt><dd className="mt-1 font-medium">r{conflict.local.expectedRevision}</dd></div>
        <div className="bg-surface-raised p-3"><dt className="text-xs text-muted">Server revision</dt><dd className="mt-1 font-medium">{remoteDraft ? `r${remoteDraft.revision}` : "Base"}</dd></div>
      </dl>
      <div>
        <h3 className="text-xs font-medium text-muted">Differences</h3>
        {differenceLabels.length ? <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Changed resume areas">{differenceLabels.map((label) => <li key={label} className="rounded border border-ui bg-control px-2 py-1 text-xs text-foreground">{label}</li>)}</ul> : <p className="mt-2 text-sm text-muted">The server changed outside the visible Resume text or the latest copy is unavailable.</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <section aria-label="Your local draft preview"><h3 className="mb-2 text-xs font-medium text-muted">Your local draft</h3><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-ui bg-control p-3 font-sans text-xs leading-5 text-foreground">{preview(conflict.local.markdown)}</pre></section>
        <section aria-label="Latest server draft preview"><h3 className="mb-2 text-xs font-medium text-muted">{remoteDraft ? "Latest server draft" : "Current Base Resume"}</h3><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md border border-ui bg-control p-3 font-sans text-xs leading-5 text-foreground">{preview(remoteMarkdown)}</pre></section>
      </div>
    </div>}
  </Dialog>;
}

function LinkedInResumeEvidenceReview({ context }: { context: LinkedInResumeReviewContext }) {
  if (!context.evidenceFreshness.actionable) {
    const reason = context.evidenceFreshness.status === "historical"
      ? "A newer LinkedIn analysis exists. Open LinkedIn Evidence to review the latest report."
      : context.evidenceFreshness.status === "source_changed"
        ? "Connected Resume, GitHub, project, portfolio, or application evidence changed after this report was created."
        : context.evidenceFreshness.reason === "freshness_check_unavailable"
          ? "TalentLaunch could not verify every connected source right now. Try again later or run a fresh analysis."
          : "This report predates source-lineage tracking, so its saved comparison cannot be treated as current.";
    return (
      <section
        className="mb-4 rounded-md border border-warning/30 bg-warning/5 p-3"
        aria-labelledby="linkedin-resume-review-heading"
        data-testid="builder-linkedin-review-context"
        data-analysis-id={context.analysisId}
        data-read-only="true"
      >
        <div className="flex items-start gap-2.5">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning-light" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-warning-light">LinkedIn evidence handoff</p>
            <h2 id="linkedin-resume-review-heading" className="mt-1 text-sm font-semibold">Fresh LinkedIn analysis required</h2>
            <p className="mt-1 text-[10px] leading-4 text-muted">{reason}</p>
            <p className="mt-1 text-[10px] leading-4 text-subtle">The saved comparison is hidden here. Your Resume remains editable, but no action should be based on stale LinkedIn evidence.</p>
          </div>
        </div>
        <div className="mt-3 flex justify-end border-t border-warning/20 pt-3">
          <Link href={`/dashboard/linkedin?analysisId=${encodeURIComponent(context.analysisId)}`} className="text-[10px] font-medium text-brand-light hover:underline">Review and re-analyze</Link>
        </div>
      </section>
    );
  }
  const issues = context.issues.slice(0, 6);
  return (
    <section
      className="mb-4 rounded-md border border-brand/25 bg-brand/5 p-3"
      aria-labelledby="linkedin-resume-review-heading"
      data-testid="builder-linkedin-review-context"
      data-analysis-id={context.analysisId}
      data-read-only="false"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-light">LinkedIn evidence handoff</p>
          <h2 id="linkedin-resume-review-heading" className="mt-1 text-sm font-semibold">{context.stepTitle}</h2>
          <p className="mt-1 text-[10px] leading-4 text-muted">{context.stepSummary}</p>
          <p className="mt-1 text-[10px] leading-4 text-subtle">
            Saved {context.generatedAt.slice(0, 10)}
            {context.targetRole ? ` for ${context.targetRole}` : ""}
          </p>
        </div>
        <span className={`shrink-0 rounded border px-2 py-1 text-[10px] font-medium ${issues.length ? "border-warning/25 text-warning-light" : "border-success/25 text-success-light"}`}>
          {issues.length ? `${context.issues.length} to verify` : "Aligned"}
        </span>
      </div>
      {issues.length ? (
        <ul className="mt-3 space-y-2" aria-label="LinkedIn and Resume differences">
          {issues.map((issue) => (
            <li key={issue.id} className="rounded border border-ui bg-control px-2.5 py-2 text-[10px] leading-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold capitalize text-foreground">{issue.kind.replaceAll("_", " ")}</span>
                <span className={issue.severity === "high" ? "text-danger-light" : issue.severity === "medium" ? "text-warning-light" : "text-muted"}>{issue.severity}</span>
              </div>
              <p className="mt-1 text-muted"><span className="font-medium text-foreground">Resume:</span> {issue.resumeValue}</p>
              <p className="text-muted"><span className="font-medium text-foreground">LinkedIn:</span> {issue.linkedinValue ?? "Not found in supplied evidence"}</p>
              <p className="mt-1 text-subtle">{issue.suggestedAction}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded border border-success/20 bg-success/5 px-2.5 py-2 text-[10px] leading-4 text-success-light">No Resume difference was recorded in this saved LinkedIn analysis.</p>
      )}
      {context.issues.length > issues.length && <p className="mt-2 text-[10px] text-subtle">{context.issues.length - issues.length} more difference{context.issues.length - issues.length === 1 ? "" : "s"} remain in LinkedIn Evidence.</p>}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-brand/15 pt-3">
        <p className="text-[10px] leading-4 text-muted">Confirm the authoritative fact before editing. This handoff never changes the Resume automatically.</p>
        <Link href={`/dashboard/linkedin?analysisId=${encodeURIComponent(context.analysisId)}`} className="shrink-0 text-[10px] font-medium text-brand-light hover:underline">Open analysis</Link>
      </div>
    </section>
  );
}

function BuilderReviewPanel({ analysis, improvementPlan, state, error, targetRole, jobTargets, activeJobTargetId, linkedinReviewContext, markdown, settings, pages, exportVerification, exportVerificationState, currentFingerprint, creatingVariant, onTargetRole, onUseJobTarget, onClearJobTarget, onApplyAtsLayout, onVerifyExport, onCreateVariant, onLocate, onReview }: {
  analysis: BuilderAnalysis | null;
  improvementPlan: ResumeImprovementPlan | null;
  state: "waiting" | "analyzing" | "ready" | "error";
  error: string;
  targetRole: string;
  jobTargets: BuilderJobTarget[];
  activeJobTargetId: string | null;
  linkedinReviewContext: LinkedInResumeReviewContext | null;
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
  const linkedinReview = linkedinReviewContext
    ? <LinkedInResumeEvidenceReview context={linkedinReviewContext} />
    : null;
  if (!analysis && state !== "error") {
    return <>{linkedinReview}{roleTargets}<ProcessingState className="my-5" title="Analyzing the current draft" description="Checking ATS structure, evidence, readability, and the next reviewable improvements." detail="You can keep editing while the analysis catches up." /></>;
  }
  if (!analysis) return <>{linkedinReview}{roleTargets}<div className="py-5"><p className="text-sm font-medium text-danger-light">Analysis unavailable</p><p className="mt-2 text-xs leading-5 text-muted">{error || "Keep editing and Talent Launch will retry after the next change."}</p></div></>;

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
      {linkedinReview}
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
        <div className="relative mt-3 h-2 overflow-hidden rounded bg-surface-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score == null ? undefined : Math.round(score)} aria-valuetext={score == null ? "Quality score unavailable" : `Quality score ${Math.round(score)} out of 100; target 90`}>
          <span className="block h-full w-full origin-left rounded bg-brand transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0, Math.min(100, score ?? 0)) / 100})` }} />
          <span className="absolute inset-y-0 left-[90%] w-px bg-white" aria-hidden="true" />
        </div>
        {scorePath.projectedScore != null && !scorePath.targetReached && <p className="mt-2 text-[10px] leading-4 text-muted">Current recommendations indicate a possible score near {scorePath.projectedScore}. Impacts can overlap, so re-analyze after every accepted change.</p>}
        <div className="mt-4 flex items-center justify-between gap-3"><div><p className="text-xs font-medium">ATS-safe format</p><p className="mt-0.5 text-[10px] text-muted">{passedFormatChecks}/{formatChecks.length} checks passed</p></div><Button size="sm" variant="secondary" onClick={onApplyAtsLayout}>Apply safe layout</Button></div>
        <div className="mt-3 space-y-2">{formatChecks.map((check) => <div key={check.id} className="flex items-start gap-2 text-[10px]"><span className={`mt-0.5 ${check.passed ? "text-success-light" : "text-warning-light"}`}>{check.passed ? <CheckCircle2 className="h-3.5 w-3.5" aria-label="Passed" /> : <CircleAlert className="h-3.5 w-3.5" aria-label="Needs attention" />}</span><span><span className="font-medium text-muted">{check.label}</span>{!check.passed && <span className="mt-0.5 block leading-4 text-muted">{check.guidance}</span>}</span></div>)}</div>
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
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-control"><span className="block h-full w-full origin-left rounded bg-brand transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0, Math.min(100, category.score ?? 0)) / 100})` }} /></div>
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
              {item?.evidence[0] && <p className="mt-2 text-[10px] leading-4 text-muted"><span className="font-medium text-muted">Evidence:</span> {item.evidence[0].explanation}</p>}
              {item?.question && <p className="mt-2 rounded-md border border-warning/20 bg-warning/5 px-2 py-1.5 text-[10px] leading-4 text-warning-light">{item.question}</p>}
              <details className="mt-2 text-[10px] text-muted"><summary className="cursor-pointer font-medium text-muted">Why and expected improvement</summary><p className="mt-1 leading-4">{recommendation.expectedUserValue}</p><p className="mt-1 leading-4">Evidence confidence: {Math.round(recommendation.confidence * 100)}%. Re-run analysis after applying the fix to verify the impact.</p></details>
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

function saveStateVisual(state: ResumeBuilderSaveState) {
  if (state === "saved") return { label: "Saved", Icon: CheckCircle2, tone: "text-success-light", spinning: false };
  if (state === "saved_just_now") return { label: "Saved just now", Icon: CheckCircle2, tone: "text-success-light", spinning: false };
  if (state === "saving") return { label: "Saving", Icon: LoaderCircle, tone: "text-muted", spinning: true };
  if (state === "sync_pending") return { label: "Sync pending", Icon: RefreshCw, tone: "text-warning-light", spinning: true };
  if (state === "offline") return { label: "Offline", Icon: WifiOff, tone: "text-warning-light", spinning: false };
  if (state === "conflict") return { label: "Conflict", Icon: CircleAlert, tone: "text-danger-light", spinning: false };
  if (state === "save_failed") return { label: "Save failed", Icon: CircleAlert, tone: "text-danger-light", spinning: false };
  return { label: "Unsaved changes", Icon: Save, tone: "text-warning-light", spinning: false };
}

function SaveStateIndicator({ state, detail, onReviewConflict, alwaysShowLabel = false, announce = false }: {
  state: ResumeBuilderSaveState;
  detail?: string;
  onReviewConflict?: () => void;
  alwaysShowLabel?: boolean;
  announce?: boolean;
}) {
  const visual = saveStateVisual(state);
  const label = detail ?? visual.label;
  const content = <><visual.Icon className={`h-3.5 w-3.5 ${visual.spinning ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" /><span className={alwaysShowLabel ? "" : "hidden md:inline"} aria-hidden="true">{visual.label}</span></>;
  const className = `flex shrink-0 items-center gap-1.5 text-xs ${visual.tone}`;
  if (state === "conflict" && onReviewConflict) {
    return <><button type="button" onClick={onReviewConflict} aria-label={`${label}. Review differences.`} title={`${label}. Review differences.`} data-save-state={state} data-builder-status={state} className={`${className} rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/55`}>{content}</button>{announce && <span role="status" aria-live="assertive" className="sr-only">{visual.label}. Review the local and server drafts.</span>}</>;
  }
  return <span role={announce ? "status" : undefined} aria-live={announce ? "polite" : undefined} aria-atomic={announce ? "true" : undefined} aria-label={label} title={label} data-save-state={state} data-builder-status={state} className={className}>{content}</span>;
}

function SaveStatus({ state, isOnline, hasPendingChanges, revision, savedAt, onReviewConflict }: { state: ResumeBuilderSaveState; isOnline: boolean; hasPendingChanges: boolean; revision: number; savedAt: string | null; onReviewConflict: () => void }) {
  const savedTime = savedAt ? new Date(savedAt).toISOString().slice(11, 16) : null;
  const effectiveState = !isOnline && state !== "conflict" ? "offline" : state;
  const label = effectiveState === "offline"
    ? hasPendingChanges ? "Offline, changes pending" : "Saved, offline"
    : saveStateVisual(effectiveState).label;
  const detail = savedTime && effectiveState !== "offline" ? `${label} / draft r${revision} / ${savedTime} UTC` : label;
  return <SaveStateIndicator state={effectiveState} detail={detail} onReviewConflict={onReviewConflict} announce />;
}

function PageFitStatus({ metrics }: { metrics: DocumentPageMetrics | null }) {
  if (!metrics) return <span className="text-muted">Measuring page</span>;
  const label = `${metrics.pages} ${metrics.pages === 1 ? "page" : "pages"} | ${metrics.utilization}% of final page`;
  return <span title={label} className={metrics.pages > 2 ? "font-medium text-danger-light" : "text-success-light"}>{metrics.pages} {metrics.pages === 1 ? "page" : "pages"} | {metrics.utilization}% filled</span>;
}

function BuilderVersionsPanel({ versionView, onVersionView, variantName, onVariantName, variantType, onVariantType, variants, versions, baseVersionId, baseVersionNumber, draftRevision, draftDiffersFromBase, lastAppliedTitle, activeVariantId, busy, creatingVariant, activeJobTarget, variantDetail, canExport, onPublish, onCreate, onInspect, onRestore, onExport, onArchive, onRestoreVersion, onCloseDetail }: {
  versionView: "variants" | "history";
  onVersionView: (view: "variants" | "history") => void;
  variantName: string;
  onVariantName: (value: string) => void;
  variantType: string;
  onVariantType: (value: string) => void;
  variants: Variant[];
  versions: Version[];
  baseVersionId: string;
  baseVersionNumber: number;
  draftRevision: number;
  draftDiffersFromBase: boolean;
  lastAppliedTitle: string | null;
  activeVariantId: string | null;
  busy: boolean;
  creatingVariant: boolean;
  activeJobTarget: BuilderJobTarget | null;
  variantDetail: Record<string, unknown> | null;
  canExport: boolean;
  onPublish: () => void;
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
      <section className="mb-4 border-b border-ui pb-4" data-testid="builder-version-lineage" aria-labelledby="builder-version-lineage-heading">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wide text-brand-light">Resume lineage</p>
            <h2 id="builder-version-lineage-heading" className="mt-1 text-sm font-semibold">Base v{baseVersionNumber} → Draft r{draftRevision}</h2>
            <p className="mt-1 text-[11px] leading-4 text-muted">
              {draftDiffersFromBase
                ? "The working draft has reviewed or manual changes that are not yet part of your Base Resume."
                : "The working draft matches the current immutable Base Resume."}
            </p>
          </div>
          <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${draftDiffersFromBase ? "bg-warning" : "bg-success"}`} aria-hidden="true" />
        </div>
        {lastAppliedTitle && <p className="mt-2 border-l border-success/40 pl-2 text-[10px] leading-4 text-muted">Last reviewed change: {lastAppliedTitle}</p>}
        <Button type="button" size="sm" variant="primary" onClick={onPublish} disabled={busy || !draftDiffersFromBase} className="mt-3 w-full">
          <FileClock className="h-3.5 w-3.5" aria-hidden="true" />
          {busy ? "Publishing…" : draftDiffersFromBase ? "Publish new Base version" : "Base version is current"}
        </Button>
      </section>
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

function DesignPanel({ document, settings, targetRole, wordCount, metrics, lastTemplateChange, setSettings, onTemplate, onUndoTemplate }: {
  document: CanonicalResumeDocument;
  settings: ResumeBuilderSettings;
  targetRole: string;
  wordCount: number;
  metrics: DocumentPageMetrics | null;
  lastTemplateChange: { from: ResumeBuilderSettings; to: ResumeBuilderSettings } | null;
  setSettings: (settings: ResumeBuilderSettings) => void;
  onTemplate: (id: ResumeBuilderSettings["templateId"]) => void;
  onUndoTemplate: () => void;
}) {
  const update = <K extends keyof ResumeBuilderSettings>(key: K, value: ResumeBuilderSettings[K]) => setSettings({ ...settings, [key]: value });
  const selectedTemplate = getResumeTemplate(settings.templateId);
  const [templateFilter, setTemplateFilter] = useState<"recommended" | "strict" | "all">("recommended");
  const recommendedId = recommendResumeTemplateId({ targetRole, pageCount: metrics?.pages ?? null, wordCount });
  const recommendedTemplate = getResumeTemplate(recommendedId);
  const visibleTemplates = useMemo(() => {
    const featuredTemplateIds = new Set([recommendedId, settings.templateId, "ats-clean", "tech-modern", "compact-impact"]);
    return RESUME_TEMPLATES.filter((template) => templateFilter === "all"
      || (templateFilter === "strict" && template.atsProfile === "strict")
      || (templateFilter === "recommended" && featuredTemplateIds.has(template.templateId)));
  }, [recommendedId, settings.templateId, templateFilter]);
  const resetTemplate = () => setSettings(normalizeBuilderSettings({ ...selectedTemplate, accentColor: selectedTemplate.accent }));
  const swatches = [...new Set([selectedTemplate.accent, ...ACCENT_SWATCHES])];
  const fitMessage = !metrics
    ? "Measuring current page fit"
    : metrics.pages > 2
      ? `${metrics.pages} pages — a compact preset may reduce length`
      : metrics.pages === 2 && metrics.utilization < 30
        ? `Page 2 is only ${metrics.utilization}% filled — review spacing or content`
        : `${metrics.pages} ${metrics.pages === 1 ? "page" : "pages"} · final page ${metrics.utilization}% filled`;
  return (
    <div className="py-4">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Design & page fit</h2><p className="mt-1 text-xs text-muted">{selectedTemplate.label} | {selectedTemplate.group}</p></div><button type="button" onClick={resetTemplate} className="icon-command h-8 w-8" title="Reset style changes" aria-label="Reset style changes"><RotateCcw className="h-3.5 w-3.5" /></button></div>
      <p className="mt-2 text-[10px] leading-4 text-muted">{selectedTemplate.description}</p>
      <div className="mt-3 divide-y divide-ui border-y border-ui text-[10px] leading-4">
        <div className="grid grid-cols-2 gap-3 py-2.5">
          <div><p className="text-muted">Best match</p><p className="mt-0.5 font-medium text-foreground">{recommendedTemplate.label}</p></div>
          <div><p className="text-muted">Current fit</p><p className={`mt-0.5 font-medium ${metrics && (metrics.pages > 2 || (metrics.pages === 2 && metrics.utilization < 30)) ? "text-warning-light" : "text-success-light"}`}>{fitMessage}</p></div>
        </div>
        <div className="py-2.5">
          <p className="flex items-center gap-1.5 font-medium text-foreground"><ShieldCheck className="h-3.5 w-3.5 text-success-light" aria-hidden="true" />{selectedTemplate.atsProfile === "strict" ? "Strict ATS preset" : "ATS-compatible preset"}</p>
          <p className="mt-1 text-muted"><span className="text-muted">Best for:</span> {selectedTemplate.bestFor}</p>
          <p className="mt-1 text-muted">{selectedTemplate.atsNote}</p>
        </div>
      </div>
      {lastTemplateChange && settings.templateId === lastTemplateChange.to.templateId && (
        <div className="mt-3 flex items-start justify-between gap-3 border-l-2 border-success bg-success/5 px-3 py-2.5" role="status" data-testid="template-applied-status">
          <div><p className="text-xs font-medium text-success-light">Template applied</p><p className="mt-0.5 text-[10px] leading-4 text-muted">Content unchanged. Page fit is measured from the live export-oriented preview.</p></div>
          <button type="button" onClick={onUndoTemplate} className="shrink-0 text-[10px] font-medium text-brand-light hover:underline">Undo</button>
        </div>
      )}
      <fieldset className="mt-4">
        <legend className="text-[10px] font-medium text-muted">Show templates</legend>
        <div className="builder-segmented-control template-filter-control mt-2" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }} data-testid="template-filter">
          {(["recommended", "strict", "all"] as const).map((filter) => <button type="button" key={filter} onClick={() => setTemplateFilter(filter)} aria-pressed={templateFilter === filter} className="capitalize">{filter === "strict" ? "Strict ATS" : filter}</button>)}
        </div>
      </fieldset>
      <p className="mt-3 text-[10px] leading-4 text-subtle">Templates change presentation only. Your wording, evidence, and section data stay in the canonical Resume.</p>
      <ResumeTemplateGallery
        document={document}
        templates={visibleTemplates}
        selectedTemplateId={settings.templateId}
        recommendedTemplateId={recommendedId}
        onSelect={onTemplate}
      />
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
