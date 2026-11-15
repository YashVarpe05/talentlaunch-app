import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, MessageSquareText, ShieldCheck } from "lucide-react";
import { InterviewWorkspace } from "@/components/interviews/interview-workspace";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";
import { getCurrentAdmin } from "@/lib/admin";
import { getInterviewWorkspace } from "@/lib/interview-intelligence-service";
import { getLiveCallConfig, isVoiceAnswerAvailable } from "@/lib/interview-voice-service";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";

export const metadata: Metadata = {
  title: "Interview Coach | TalentLaunch",
  description: "Practice evidence-grounded interview answers for a target role or saved application.",
};

export default async function InterviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string | string[] }>;
}) {
  const [user, admin, params] = await Promise.all([
    ensureAppUser(),
    getCurrentAdmin(),
    searchParams,
  ]);
  if (!user) return null;

  const canUse = Boolean(admin) || await appUserAllowsConfiguredFeature(user, "interview_prep");
  const requestedApplicationId = typeof params.applicationId === "string" ? params.applicationId : undefined;

  return (
    <Page className="pb-12">
      <PageHeader
        eyebrow="Interview Intelligence"
        title="Interview Coach"
        description="Practice one question at a time, ground every answer in verified career evidence, and leave with a clear readiness plan."
        actions={(
          <Link href="/dashboard/applications" className={buttonStyles({ variant: "secondary" })}>
            <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
            Applications
          </Link>
        )}
      />

      {!canUse ? (
        <Card as="section" className="mt-8 flex min-h-72 flex-col items-center justify-center p-6 text-center sm:p-10">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-ui bg-surface-raised text-brand-light" aria-hidden="true">
            <MessageSquareText className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Unlock evidence-grounded practice</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            Build role-specific practice rounds from your Base Resume and saved applications, then review evidence, communication, and technical-depth feedback.
          </p>
          <Link href="/dashboard/billing" className={buttonStyles({ variant: "primary", size: "lg", className: "mt-5" })}>
            View interview access
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Card>
      ) : (
        <InterviewExperience userId={user.id} requestedApplicationId={requestedApplicationId} />
      )}
    </Page>
  );
}

async function InterviewExperience({
  userId,
  requestedApplicationId,
}: {
  userId: string;
  requestedApplicationId?: string;
}) {
  const [workspace, liveCall, voiceAvailable] = await Promise.all([getInterviewWorkspace(userId), getLiveCallConfig(), isVoiceAnswerAvailable()]);
  const selectedApplicationId = requestedApplicationId && workspace.applications.some((item) => item.id === requestedApplicationId)
    ? requestedApplicationId
    : undefined;

  return (
    <>
      <Alert className="mt-6 max-sm:pr-16" title="You control every practice round">
        <span className="inline-flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Answers stay tied to your account. Coaching may suggest stronger evidence, but it never invents experience or edits your Resume.
        </span>
      </Alert>
      <div className="mt-7">
        <InterviewWorkspace initialWorkspace={workspace} initialApplicationId={selectedApplicationId} liveCallEnabled={liveCall.enabled} voiceEnabled={voiceAvailable} />
      </div>
    </>
  );
}
