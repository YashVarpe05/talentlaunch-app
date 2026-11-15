import Link from "next/link";
import { MessageSquareText, ShieldCheck, Target } from "lucide-react";
import { CareerDashboard } from "@/components/career/career-dashboard";
import { EvidenceLedger } from "@/components/career/evidence-ledger";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";
import { listCareerLearning } from "@/lib/career-memory-repository";
import { CareerIntelligenceError, getSavedCareerIntelligence } from "@/lib/career-service";
import { getSkillDemandForUser } from "@/lib/job-demand";
import { recommendLearningForSkills } from "@/lib/learning-recommendations";
import { getAuthUserId } from "@/lib/server-auth";
import { getProfileSyncState } from "@/lib/profile-sync-service";

export const metadata = {
  title: "Career Mission",
  description: "Evidence-grounded career goals, progress, milestones, and next steps.",
};

export default async function CareerPage() {
  const userId = await getAuthUserId();
  if (!userId) return null;
  let result: Awaited<ReturnType<typeof getSavedCareerIntelligence>> | null = null;
  let profileSync: Awaited<ReturnType<typeof getProfileSyncState>> | null = null;
  let profileSyncError: string | null = null;
  let learning: Awaited<ReturnType<typeof listCareerLearning>> = [];
  let loadError: unknown = null;
  try {
    [result, profileSync, learning] = await Promise.all([
      getSavedCareerIntelligence(userId),
      getProfileSyncState(userId).catch((error: unknown) => { profileSyncError = error instanceof Error ? error.message : "Profile Sync is unavailable."; return null; }),
      // Learning progress is supplementary; the page renders without it.
      listCareerLearning(userId).catch(() => []),
    ]);
  } catch (error) {
    loadError = error;
  }
  if (!result) {
    const needsResume = loadError instanceof CareerIntelligenceError && loadError.code === "BASE_RESUME_REQUIRED";
    return (
      <Page size="narrow" className="pb-12">
        <PageHeader
          title={needsResume ? "Start with your Base Resume" : "Career Intelligence is unavailable"}
          description={needsResume
            ? "Talent Launch needs one verified Resume foundation before it can compare career evidence and role readiness."
            : "Your saved career data could not be reached. No profile information was changed."}
        />
        <EmptyState
          className="mt-8"
          icon={needsResume ? <Target className="h-5 w-5 text-brand-light" /> : <ShieldCheck className="h-5 w-5 text-warning" />}
          title={needsResume ? "Build your evidence foundation" : "Your profile is still protected"}
          description={needsResume
            ? "Upload and analyze a Resume once. The verified structure becomes the source for readiness, skill evidence, and future recommendations."
            : "Return to the dashboard for now. Career Intelligence can be retried after the data service is available."}
          action={(
            <Link
              href={needsResume ? "/dashboard/checker" : "/dashboard"}
              className={buttonStyles({ variant: needsResume ? "primary" : "secondary", size: "lg" })}
            >
              {needsResume ? "Open Resume Checker" : "Back to dashboard"}
            </Link>
          )}
        />
      </Page>
    );
  }
  const learningRecommendations = await recommendLearningForSkills(result.report.gaps.slice(0, 8).map((gap) => gap.skill), { demand: userId ? await getSkillDemandForUser(userId) : {} });
  return (
    <Page className="pb-12">
      <PageHeader
        eyebrow="Career Intelligence"
        title="Career mission"
        description="Keep one role goal in focus, see the evidence behind your progress, and move to the next useful action."
        actions={<>
          <span className="inline-flex min-h-9 items-center gap-2 rounded-md border border-success/20 bg-success/8 px-3 text-xs font-medium text-success-light">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Evidence-grounded
          </span>
          <Link href="/dashboard/interviews" className={buttonStyles({ variant: "secondary" })}>
            <MessageSquareText className="h-4 w-4" aria-hidden="true" />
            Practice interview
          </Link>
        </>}
      />
      {/* Above the dashboard on purpose: what is provable is the first thing
          worth knowing, and it is the one answer no competing tool gives. */}
      {profileSync?.profile.evidenceGraph && (
        <EvidenceLedger graph={profileSync.profile.evidenceGraph} className="mt-7" />
      )}
      <div className="mt-7">
        <CareerDashboard
          initialReport={result.report}
          initialPersisted={result.persisted}
          initialProfileSync={profileSync}
          profileSyncError={profileSyncError}
          initialLearningRecommendations={learningRecommendations}
          initialLearning={learning}
        />
      </div>
    </Page>
  );
}
