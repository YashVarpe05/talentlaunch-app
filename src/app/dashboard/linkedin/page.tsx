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

export const metadata = {
  title: "LinkedIn Evidence",
  description: "Review how your LinkedIn profile communicates your verified career evidence.",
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
  const [baseResume, recentHistory, linkedinCapabilities, verifiedContact, requestedAnalysis] = user
    ? await Promise.all([
        getCurrentBaseResume(user.id),
        canUse ? listLinkedInAnalysisHistory(user.id, 6) : Promise.resolve([]),
        canUse
          ? getLinkedInConnectionCapabilities(user.id)
          : Promise.resolve({ identity: false, publishing: false }),
        getVerifiedServerContact(),
        canUse && requestedAnalysisId ? getLinkedInAnalysisById(user.id, requestedAnalysisId) : Promise.resolve(null),
      ])
    : [null, [], { identity: false, publishing: false }, null, null];
  const initialHistory = requestedAnalysis && !recentHistory.some((item) => item.analysisId === requestedAnalysis.analysisId)
    ? [requestedAnalysis, ...recentHistory].slice(0, 6)
    : recentHistory;
  const initialProfileUrl = baseResume?.links?.linkedin?.url ?? "";
  const initialResult = requestedAnalysis ?? initialHistory[0] ?? null;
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
        eyebrow="Career evidence"
        title="LinkedIn evidence"
        description="See what recruiters can understand from your profile, compare it with your Base Resume and verified GitHub work, then improve one high-impact item at a time."
        actions={
          <Link href="/dashboard/career" className={buttonStyles({ variant: "secondary" })}>
            <Target className="h-4 w-4" aria-hidden="true" />
            Career Mission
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
          />
        </>
      )}
    </Page>
  );
}
