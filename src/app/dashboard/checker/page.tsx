import { CheckerFlow } from "@/components/resume/checker-flow";
import { isUsingMockAi } from "@/lib/ai";
import { getApplication, listApplications } from "@/lib/applications";
import { getCheckerPersistenceStatus } from "@/lib/resume-checker-persistence";
import { getAuthUserId } from "@/lib/server-auth";

export const metadata = {
  title: "Resume Checker",
  description: "20+ checks across content, ATS readiness, HR red flags, bias signals, and seniority.",
};

export default async function CheckerPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const [userId, params] = await Promise.all([getAuthUserId(), searchParams]);
  const applicationId = typeof params.applicationId === "string" ? params.applicationId : "";
  const application = userId
    ? applicationId
      ? await getApplication(userId, applicationId)
      : (await listApplications(userId))[0] ?? null
    : null;
  const applicationJd =
    application && application.jd_text.trim().length >= 30
      ? {
          id: application.id,
          company: application.company,
          roleTitle: application.role_title,
          jdText: application.jd_text,
          uploadedAt: application.created_at,
        }
      : null;

  const [usingMockAi, persistence] = await Promise.all([
    isUsingMockAi(),
    getCheckerPersistenceStatus(),
  ]);
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1800px] overflow-x-clip">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Resume Checker</h1>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground/40">
          Free
        </span>
      </div>
      <p className="mt-1 text-sm text-foreground/55">
        A full intelligence report on your resume — 20+ checks across content, sections, ATS
        readiness, HR red flags, bias signals and seniority, with the exact fix for every issue.
      </p>

      {usingMockAi && (
        <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-300/80">
          Dev mode — the rule-based checks run fully; configure an enabled provider and model in Admin → AI for credibility and interview-risk analysis.
        </p>
      )}

      <div className="mt-8 min-w-0">
        <CheckerFlow persistence={persistence} applicationJd={applicationJd} />
      </div>
    </div>
  );
}
