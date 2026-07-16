import Link from "next/link";
import { FileEdit } from "lucide-react";
import { BuilderWorkspace } from "@/components/resume/builder-workspace";
import { BuilderOnboarding } from "@/components/resume/builder-onboarding";
import { getResumeBuilderState, ResumeBuilderError } from "@/lib/resume-builder-repository";
import { getResumeBuilderSourceContext } from "@/lib/resume-builder-sources";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { loadApplicationTailoringJourney } from "@/lib/application-tailoring-review";
import type { ResumeBuilderJourneyContext } from "@/lib/resume-builder-contract";
import { getAuthUserId } from "@/lib/server-auth";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isResumeUuid } from "@/lib/resume-api";

export const metadata = { title: "Resume Builder", description: "Edit, version, tailor, and export the Base Resume." };

type BuilderSearchParams = {
  variantId?: string | string[];
  reportId?: string | string[];
  recommendationId?: string | string[];
  applicationId?: string | string[];
  planFingerprint?: string | string[];
};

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
  const [userId, user] = await Promise.all([getAuthUserId(), ensureAppUser()]);
  if (!userId) return null;
  const [canAi, canExport] = await Promise.all([appUserAllowsConfiguredFeature(user, "resume_optimize"), appUserAllowsConfiguredFeature(user, "resume_export")]);
  let state: Awaited<ReturnType<typeof getResumeBuilderState>> | null = null;
  let loadError: unknown = null;
  try { state = await getResumeBuilderState(userId); } catch (error) { loadError = error; }
  if (!state) {
    const needsResume = loadError instanceof ResumeBuilderError && loadError.code === "BASE_RESUME_REQUIRED";
    if (needsResume) {
      const sourceContext = await getResumeBuilderSourceContext(userId, user).catch(() => null);
      return <BuilderOnboarding defaultName={user?.name ?? ""} defaultEmail={user?.email ?? ""} initialSourceContext={sourceContext} />;
    }
    const detail = loadError instanceof ResumeBuilderError ? loadError.message : "Resume Builder storage is temporarily unavailable.";
    return <div className="mx-auto max-w-2xl py-16 text-center"><FileEdit className="mx-auto h-9 w-9 text-brand-light" /><h1 className="mt-4 text-2xl font-semibold">Resume Builder is unavailable</h1><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">{detail}</p><Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-md bg-brand px-4 text-sm font-medium text-white">Back to dashboard</Link></div>;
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
  }

  return <div className="mx-auto w-full max-w-[1920px]"><h1 className="sr-only">Resume Builder</h1><BuilderWorkspace initialState={state} canAi={canAi} canExport={canExport} focusedVariantId={focusedVariantId} journeyContext={journeyContext} /></div>;
}
