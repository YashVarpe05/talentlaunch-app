import { auth } from "@clerk/nextjs/server";
import { appUserAllowsConfiguredFeature, ensureAppUser } from "@/lib/users";
import { isUsingMockAi } from "@/lib/ai";
import { getApplicationWorkspace, usingDevApplicationStore } from "@/lib/applications";
import { listResumeVariants } from "@/lib/resume-builder-repository";
import { ApplicationBoard } from "@/components/applications/application-board";

export const metadata = {
  title: "Applications",
  description: "Track job applications, generate tailored kits, and prep for interviews.",
};

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ start?: string | string[] }> }) {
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

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Applications</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Tracker free · Kits paid
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        Track every application, and generate a per-JD Application Kit — tailored resume, cover letter
        and form answers. You stay in control: review, copy, paste. No auto-apply bots.
      </p>

      {usingDevApplicationStore() && (
        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — Supabase isn&apos;t configured, so tracked jobs live in memory and reset on server
          restart.
        </p>
      )}
      {usingMockAi && (
        <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — kits use the built-in mock engine. Configure an enabled provider and model in Admin → AI for generated kits.
        </p>
      )}

      <div className="mt-8">
        <ApplicationBoard initialApplications={workspace.applications} initialStages={workspace.stages} initialFollowUps={workspace.followUps} initialCompanies={workspace.companies} initialAnalytics={workspace.analytics} initialResumeVariants={resumeVariants} initialAdding={params.start === "job"} canKit={canKit} canExport={canExport} />
      </div>
    </div>
  );
}
