import { auth } from "@clerk/nextjs/server";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isUsingMockAi } from "@/lib/ai";
import { getApplicationWorkspace, usingDevApplicationStore } from "@/lib/applications";
import { listResumeVariants } from "@/lib/resume-builder-repository";
import { ApplicationBoard } from "@/components/applications/application-board";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";

export const metadata = {
  title: "Applications",
  description: "Track job applications, generate tailored kits, and prep for interviews.",
};

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ start?: string | string[]; applicationId?: string | string[] }> }) {
  const params = await searchParams;
  const { userId } = await auth();
  const user = await ensureAppUser();
  const [canKit, canExport] = await Promise.all([
    appUserAllowsConfiguredFeature(user, "application_kit"),
    appUserAllowsConfiguredFeature(user, "resume_export"),
  ]);
  const [workspace, resumeVariants] = userId ? await Promise.all([
    getApplicationWorkspace(userId),
    listResumeVariants(userId).catch(() => []),
  ]) : [{ applications: [], stages: [], followUps: [], companies: [], analytics: { total: 0, active: 0, interviews: 0, offers: 0, accepted: 0, rejected: 0, followUpsDue: 0, interviewRate: 0, offerRate: 0, successRate: 0, averageMatchScore: 0, averageResumeScore: 0, averageAtsScore: 0, applicationsByWeek: [], applicationsByMonth: [], topCompanies: [], topRoles: [], bestResumeVariant: null } }, []];
  const usingMockAi = await isUsingMockAi();
  const requestedApplicationId = typeof params.applicationId === "string" ? params.applicationId : null;
  const initialSelectedId = requestedApplicationId && workspace.applications.some((application) => application.id === requestedApplicationId) ? requestedApplicationId : null;

  return (
    <Page className="pb-12">
      <PageHeader
        title="Applications"
        description="Track each opportunity from saved role to outcome, then prepare job-specific evidence and application materials without giving up control."
        actions={(
          <span className="rounded-md border border-ui bg-surface-raised px-2.5 py-1.5 text-[11px] font-medium text-muted">
            Tracker free / Kits paid
          </span>
        )}
      />

      {(usingDevApplicationStore() || usingMockAi) && (
        <div className="mt-6 space-y-2">
          {usingDevApplicationStore() && (
            <Alert tone="warning" title="Temporary application storage">
              Supabase is not configured. Tracked jobs live in memory and reset when the development server restarts.
            </Alert>
          )}
          {usingMockAi && (
            <Alert tone="warning" title="Mock AI is active">
              Application kits use the built-in mock engine. Configure an enabled provider and model in Admin / AI for generated kits.
            </Alert>
          )}
        </div>
      )}

      <div className="mt-7">
        <ApplicationBoard initialApplications={workspace.applications} initialStages={workspace.stages} initialFollowUps={workspace.followUps} initialCompanies={workspace.companies} initialAnalytics={workspace.analytics} initialResumeVariants={resumeVariants} initialAdding={params.start === "job"} initialSelectedId={initialSelectedId} canKit={canKit} canExport={canExport} />
      </div>
    </Page>
  );
}
