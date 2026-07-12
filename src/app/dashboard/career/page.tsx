import Link from "next/link";
import { Target } from "lucide-react";
import { CareerDashboard } from "@/components/career/career-dashboard";
import { CareerIntelligenceError, getCareerIntelligence } from "@/lib/career-service";
import { getAuthUserId } from "@/lib/server-auth";
import { getProfileSyncState } from "@/lib/profile-sync-service";

export const metadata = {
  title: "Career Intelligence",
  description: "Evidence-grounded career health, skill gaps, readiness, and next steps.",
};

export default async function CareerPage() {
  const userId = await getAuthUserId();
  if (!userId) return null;
  let result: Awaited<ReturnType<typeof getCareerIntelligence>> | null = null;
  let profileSync: Awaited<ReturnType<typeof getProfileSyncState>> | null = null;
  let profileSyncError: string | null = null;
  let loadError: unknown = null;
  try {
    [result, profileSync] = await Promise.all([
      getCareerIntelligence(userId),
      getProfileSyncState(userId).catch((error: unknown) => { profileSyncError = error instanceof Error ? error.message : "Profile Sync is unavailable."; return null; }),
    ]);
  } catch (error) {
    loadError = error;
  }
  if (!result) {
    const needsResume = loadError instanceof CareerIntelligenceError && loadError.code === "BASE_RESUME_REQUIRED";
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <Target className="mx-auto h-9 w-9 text-brand-light" />
        <h1 className="mt-4 text-2xl font-semibold">{needsResume ? "Start with your Base Resume" : "Career Intelligence is unavailable"}</h1>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">{needsResume ? "Upload and analyze your resume first. Talent Launch will use that verified structure as the foundation for your career profile." : "The career data store could not be reached. Apply the latest migration and try again."}</p>
        <Link href={needsResume ? "/dashboard/checker" : "/dashboard"} className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-brand px-4 text-sm font-medium text-white">{needsResume ? "Open Resume Checker" : "Back to dashboard"}</Link>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">Career Intelligence</h1><p className="mt-1 text-sm text-foreground/55">Your current evidence, role gaps, and next best work in one living profile.</p></div>
        <span className="rounded border border-white/10 px-2.5 py-1 text-xs text-foreground/45">Evidence-grounded</span>
      </div>
      <div className="mt-7"><CareerDashboard initialReport={result.report} initialPersisted={result.persisted} initialProfileSync={profileSync} profileSyncError={profileSyncError} /></div>
    </div>
  );
}
