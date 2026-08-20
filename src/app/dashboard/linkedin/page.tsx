import Link from "next/link";
import { ArrowRight, ContactRound, Target } from "lucide-react";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isUsingMockAi } from "@/lib/ai";
import { LinkedInFlow } from "@/components/linkedin/linkedin-flow";
import { getCurrentBaseResume } from "@/lib/base-resume";
import { getLinkedInAnalysisById, listLinkedInAnalysisHistory } from "@/lib/linkedin-repository";
import { getLinkedInConnectionCapabilities } from "@/lib/linkedin-publishing";
import { getVerifiedServerContact } from "@/lib/server-auth";
import { isResumeUuid } from "@/lib/resume-api";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";
import { withLinkedInEvidenceFreshness } from "@/lib/linkedin-evidence-freshness";
import { loadLinkedInEvidenceSources, snapshotLinkedInEvidenceSources } from "@/lib/linkedin-evidence-sources";
import { listCareerRoleProfiles } from "@/lib/career-roles";
import { buildPracticeJobTargets } from "@/lib/role-discovery";

export const metadata = {
  title: "LinkedIn Profile Review",
  description: "Check your LinkedIn profile and improve it one clear suggestion at a time.",
};

type LinkedInSearchParams = {
  analysisId?: string | string[];
  linkedinConnected?: string | string[];
  linkedinError?: string | string[];
  publishingConnected?: string | string[];
  publishingError?: string | string[];
};

export default async function LinkedInPage({ searchParams }: { searchParams: Promise<LinkedInSearchParams> }) {
  const params = await searchParams;
  const requestedAnalysisId = typeof params.analysisId === "string" && isResumeUuid(params.analysisId.trim())
    ? params.analysisId.trim()
    : null;
  const user = await ensureAppUser();
  const canUse = await appUserAllowsConfiguredFeature(user, "linkedin");
  const usingMockAi = await isUsingMockAi();
  const [baseResumeFallback, recentHistory, linkedinCapabilities, verifiedContact, requestedAnalysis, evidenceSources] = user
    ? await Promise.all([
        getCurrentBaseResume(user.id),
        canUse ? listLinkedInAnalysisHistory(user.id, 6) : Promise.resolve([]),
        canUse
          ? getLinkedInConnectionCapabilities(user.id)
          : Promise.resolve({ identity: false, publishing: false }),
        getVerifiedServerContact(),
        canUse && requestedAnalysisId ? getLinkedInAnalysisById(user.id, requestedAnalysisId) : Promise.resolve(null),
        canUse ? loadLinkedInEvidenceSources(user.id, { strict: true }).catch(() => null) : Promise.resolve(null),
      ])
    : [null, [], { identity: false, publishing: false }, null, null, null];
  const baseResume = evidenceSources?.baseResume ?? baseResumeFallback;
  const rawInitialHistory = requestedAnalysis && !recentHistory.some((item) => item.analysisId === requestedAnalysis.analysisId)
    ? [requestedAnalysis, ...recentHistory].slice(0, 6)
    : recentHistory;
  const latestAnalysisId = recentHistory[0]?.analysisId ?? null;
  const currentSnapshot = user && evidenceSources
    ? snapshotLinkedInEvidenceSources(user.id, evidenceSources)
    : null;
  const initialHistory = rawInitialHistory.map((analysis) => withLinkedInEvidenceFreshness(
    analysis,
    currentSnapshot,
    latestAnalysisId,
  ));
  const initialProfileUrl = baseResume?.links?.linkedin?.url ?? "";
  const initialResult = requestedAnalysis
    ? initialHistory.find((analysis) => analysis.analysisId === requestedAnalysis.analysisId) ?? null
    : initialHistory[0] ?? null;
  const currentTargetRole = initialResult?.targetRole
    ?? initialResult?.intelligence.coach?.targetPosition
    ?? null;
  const practiceTargets = evidenceSources?.resumeDocument
    ? buildPracticeJobTargets(evidenceSources.resumeDocument, currentTargetRole, 10)
    : [];
  const targetPositionSuggestions = uniqueSuggestions([
    currentTargetRole,
    ...(evidenceSources?.applicationJobDescriptions.map((application) => application.role_title) ?? []),
    ...practiceTargets.map((target) => target.roleTitle),
    ...listCareerRoleProfiles().map((profile) => profile.label),
  ], 5);
  const competencySuggestions = uniqueSuggestions([
    ...(initialResult?.targetCompetencies ?? initialResult?.intelligence.coach?.competencies ?? []),
    ...(evidenceSources?.resumeDocument?.skills ?? []).map((skill) => skill.displayName),
  ], 10);
  const connectedIntent = typeof params.linkedinConnected === "string" ? params.linkedinConnected : null;
  const identityConnectedNow = linkedinCapabilities.identity && connectedIntent === "identity";
  const publishingConnectedNow = linkedinCapabilities.publishing
    && (connectedIntent === "publishing" || params.publishingConnected === "1");
  const connectionErrorParam = typeof params.linkedinError === "string"
    ? params.linkedinError
    : typeof params.publishingError === "string"
      ? params.publishingError
      : "";
  const connectionError = connectionErrorParam.trim()
    ? {
        "LinkedIn connection is not configured": "Add the LinkedIn app credentials in Admin > Integrations, then try again.",
        "LinkedIn identity is not configured": "Add the LinkedIn app credentials in Admin > Integrations, then try again.",
        "LinkedIn publishing is not configured": "Add the LinkedIn app credentials in Admin > Integrations, then try again.",
        "LinkedIn authorization did not complete safely. Try again.": "The authorization session expired or could not be verified. Start the connection again.",
        "LinkedIn connected, but the secure token could not be saved.": "LinkedIn approved the connection, but TalentLaunch could not store it securely. Try again or contact support.",
        "LinkedIn authorization failed. Try again.": "LinkedIn did not complete the authorization. Check the app callback and requested permissions, then try again.",
        "LinkedIn identity authorization failed. Try again.": "LinkedIn did not complete profile authorization. Check the app callback and OpenID permissions, then try again.",
        "LinkedIn publishing authorization failed. Try again.": "LinkedIn did not complete the authorization. Check the app callback and permissions, then try again.",
      }[connectionErrorParam.trim()] ?? "LinkedIn could not complete the connection. Start the connection again."
    : null;

  return (
    <Page className="space-y-8 pb-10">
      <PageHeader
        eyebrow="Profile review"
        title="Improve your LinkedIn profile"
        description="Start with your LinkedIn link. TalentLaunch will guide you to clear, ready-to-copy improvements without changing your profile automatically."
        actions={
          <Link href="/dashboard/career" className={buttonStyles({ variant: "secondary" })}>
            <Target className="h-4 w-4" aria-hidden="true" />
            My career goal
          </Link>
        }
      />

      {!canUse ? (
        <Card as="section" className="flex min-h-64 flex-col items-center justify-center p-6 text-center sm:p-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
            <ContactRound className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Unlock LinkedIn evidence</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted">
            Compare your profile with your Base Resume and verified GitHub work, then review grounded improvements without automatic profile edits.
          </p>
          <Link
            href="/dashboard/billing"
            className={buttonStyles({ variant: "primary", size: "lg", className: "mt-5" })}
          >
            Unlock LinkedIn
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      ) : (
        <>
          {usingMockAi && (
            <Alert tone="warning" title="Deterministic development analysis">
              The profile audit is fully available. Configure an enabled provider and model in Admin &gt; AI to add generated rewrite wording.
            </Alert>
          )}
          <LinkedInFlow
            initialProfileUrl={initialProfileUrl ?? ""}
            initialResult={initialResult}
            initialHistory={initialHistory}
            linkedinConnected={linkedinCapabilities.identity}
            linkedinPublishingConnected={linkedinCapabilities.publishing}
            initialConnectionNotice={publishingConnectedNow ? "publishing" : identityConnectedNow ? "identity" : null}
            initialConnectionError={connectionError}
            hasBaseResume={Boolean(baseResume?.resume_text)}
            verifiedEmail={verifiedContact?.email ?? null}
            targetPositionSuggestions={targetPositionSuggestions}
            competencySuggestions={competencySuggestions}
          />
        </>
      )}
    </Page>
  );
}

function uniqueSuggestions(values: Array<string | null | undefined>, limit: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = value?.replace(/\s+/g, " ").trim();
    if (!normalized || seen.has(normalized.toLowerCase())) continue;
    seen.add(normalized.toLowerCase());
    result.push(normalized);
    if (result.length >= limit) break;
  }
  return result;
}
