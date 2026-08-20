import Link from "next/link";
import { FileEdit } from "lucide-react";
import { BuilderWorkspace } from "@/components/resume/builder-workspace";
import { BuilderOnboarding } from "@/components/resume/builder-onboarding";
import { getResumeBuilderState, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { getResumeBuilderSourceContext } from "@/lib/resume-builder-sources";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { loadApplicationTailoringJourney } from "@/lib/application-tailoring-review";
import { loadGithubResumeBuilderJourney } from "@/lib/github-resume-review-service";
import { getLatestLinkedInCoachAnalysisId, getLinkedInAnalysisById } from "@/lib/linkedin-repository";
import { withLinkedInEvidenceFreshness } from "@/lib/linkedin-evidence-freshness";
import { loadCurrentLinkedInEvidenceSnapshot } from "@/lib/linkedin-evidence-sources";
import type { LinkedInResumeReviewContext, ResumeBuilderJourneyContext } from "@/lib/resume-builder-contract";
import { getAuthUserId } from "@/lib/server-auth";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isResumeUuid } from "@/lib/resume-api";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";

export const metadata = { title: "Resume Builder", description: "Edit, version, tailor, and export the Base Resume." };

const STRUCTURED_BUILDER_PLAYWRIGHT_USER_ID = "test_playwright_structured_builder";

type BuilderSearchParams = {
  variantId?: string | string[];
  reportId?: string | string[];
  recommendationId?: string | string[];
  applicationId?: string | string[];
  planFingerprint?: string | string[];
  githubRecommendationId?: string | string[];
  linkedinAnalysisId?: string | string[];
  linkedinStep?: string | string[];
  panel?: string | string[];
  source?: string | string[];
};

const BUILDER_PANELS = ["document", "review", "design", "ai", "versions"] as const;

function singleParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

export default async function BuilderPage({ searchParams }: { searchParams: Promise<BuilderSearchParams> }) {
  const params = await searchParams;
  const requestedVariantId = params.variantId;
  const focusedVariantId = typeof requestedVariantId === "string" && isResumeUuid(requestedVariantId) ? requestedVariantId : null;
  const requestedReportId = singleParam(params.reportId);
  const requestedRecommendationId = singleParam(params.recommendationId);
  const reportId = isResumeUuid(requestedReportId) ? requestedReportId : null;
  const recommendationId = /^[a-z0-9:+#._-]{3,180}$/i.test(requestedRecommendationId) ? requestedRecommendationId : null;
  const requestedApplicationId = singleParam(params.applicationId);
  const applicationId = isResumeUuid(requestedApplicationId) ? requestedApplicationId : null;
  const planFingerprint = singleParam(params.planFingerprint);
  const requestedGithubRecommendationId = singleParam(params.githubRecommendationId);
  const githubRecommendationId = /^[a-z0-9:+#._-]{3,180}$/i.test(requestedGithubRecommendationId)
    ? requestedGithubRecommendationId
    : null;
  const requestedLinkedInAnalysisId = singleParam(params.linkedinAnalysisId);
  const linkedinAnalysisId = isResumeUuid(requestedLinkedInAnalysisId) ? requestedLinkedInAnalysisId : null;
  const linkedinStep = singleParam(params.linkedinStep) === "resume-match" ? "resume-match" as const : null;
  const requestedPanel = singleParam(params.panel);
  const initialInspector = BUILDER_PANELS.find((panel) => panel === requestedPanel) ?? "document";
  const arrivalSource = singleParam(params.source) === "linkedin" ? "linkedin" as const : null;
  const [userId, user] = await Promise.all([getAuthUserId(), ensureAppUser()]);
  if (!userId) return null;
  const [canAi, canExport] = await Promise.all([appUserAllowsConfiguredFeature(user, "resume_optimize"), appUserAllowsConfiguredFeature(user, "resume_export")]);
  let state: Awaited<ReturnType<typeof getResumeBuilderState>> | null = null;
  let loadError: unknown = null;
  if (
    isLocalPlaywrightRuntime()
    && userId === STRUCTURED_BUILDER_PLAYWRIGHT_USER_ID
  ) {
    const { createStructuredBuilderPlaywrightState } = await import(
      "@/lib/resume-builder-playwright-fixture"
    );
    state = createStructuredBuilderPlaywrightState();
  } else {
    try { state = await getResumeBuilderState(userId); } catch (error) { loadError = error; }
  }
  if (!state) {
    const needsResume = loadError instanceof ResumeBuilderError && loadError.code === "BASE_RESUME_REQUIRED";
    if (needsResume) {
      const sourceContext = await getResumeBuilderSourceContext(userId, user).catch(() => null);
      return <BuilderOnboarding defaultName={user?.name ?? ""} defaultEmail={user?.email ?? ""} initialSourceContext={sourceContext} />;
    }
    const detail = loadError instanceof ResumeBuilderError ? loadError.message : "Resume Builder storage is temporarily unavailable.";
    return <div className="mx-auto max-w-2xl rounded-lg border border-ui bg-surface px-6 py-14 text-center shadow-card sm:px-10"><span className="mx-auto flex h-11 w-11 items-center justify-center rounded-md border border-brand/20 bg-brand/10 text-brand-light"><FileEdit className="h-5 w-5" /></span><h1 className="mt-5 text-2xl font-semibold">Resume Builder is unavailable</h1><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted">{detail}</p><Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-md bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background">Back to dashboard</Link></div>;
  }

  let journeyContext: ResumeBuilderJourneyContext | null = null;
  if (applicationId && focusedVariantId && /^[0-9a-f]{64}$/.test(planFingerprint)) {
    journeyContext = await loadApplicationTailoringJourney({
      userId,
      applicationId,
      variantId: focusedVariantId,
      planFingerprint,
      recommendationId,
      currentBaseVersionId: state.baseVersionId,
    }).catch(() => null);
  } else if (reportId && recommendationId) {
    const record = await getCheckerReport(userId, reportId);
    const recommendation = record?.report?.intelligence?.recommendations.find(
      (item) => item.recommendationId === recommendationId,
    );
    if (record && recommendation) {
      const baseResume = record.metadata?.baseResume;
      const baseVersionId = baseResume && typeof baseResume === "object" && typeof (baseResume as Record<string, unknown>).versionId === "string"
        ? String((baseResume as Record<string, unknown>).versionId)
        : null;
      const score = record.overall_score ?? record.report?.overallScore ?? null;
      journeyContext = {
        source: "resume_check",
        baseVersionId,
        scoreBefore: typeof score === "number" && Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null,
        targetRole: record.report?.targetRole ?? null,
        recommendation,
      };
    }
  } else if (githubRecommendationId) {
    journeyContext = await loadGithubResumeBuilderJourney({
      userId,
      recommendationId: githubRecommendationId,
    }).catch(() => null);
  }

  let linkedinReviewContext: LinkedInResumeReviewContext | null = null;
  if (linkedinAnalysisId && linkedinStep) {
    const [analysis, currentSnapshot, latestAnalysisId] = await Promise.all([
      getLinkedInAnalysisById(userId, linkedinAnalysisId).catch(() => null),
      loadCurrentLinkedInEvidenceSnapshot(userId, { strict: true }).catch(() => null),
      getLatestLinkedInCoachAnalysisId(userId),
    ]);
    const classifiedAnalysis = analysis
      ? withLinkedInEvidenceFreshness(analysis, currentSnapshot, latestAnalysisId)
      : null;
    const step = classifiedAnalysis?.intelligence.coach?.steps.find((item) => item.id === linkedinStep) ?? null;
    if (classifiedAnalysis && step) {
      linkedinReviewContext = {
        analysisId: linkedinAnalysisId,
        generatedAt: classifiedAnalysis.analyzedAt ?? classifiedAnalysis.intelligence.generatedAt,
        evidenceFreshness: classifiedAnalysis.evidenceFreshness,
        targetRole: classifiedAnalysis.targetRole ?? classifiedAnalysis.intelligence.coach?.targetPosition ?? null,
        stepId: linkedinStep,
        stepTitle: step.title,
        stepSummary: step.summary,
        issues: classifiedAnalysis.intelligence.comparison.slice(0, 30),
      };
    }
  }

  return <div className="mx-auto w-full max-w-[1920px]"><h1 className="sr-only">Resume Builder</h1><BuilderWorkspace initialState={state} canAi={canAi} canExport={canExport} focusedVariantId={focusedVariantId} journeyContext={journeyContext} linkedinReviewContext={linkedinReviewContext} initialInspector={initialInspector} arrivalSource={arrivalSource} /></div>;
}
