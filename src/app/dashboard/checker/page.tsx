import { CheckerFlow } from "@/components/resume/checker-flow";
import { isUsingMockAi } from "@/lib/ai";
import { getApplication } from "@/lib/applications";
import { getCheckerPersistenceStatus } from "@/lib/resume-checker-persistence";
import { getAuthUserId } from "@/lib/server-auth";
import { isCurrentUserAdmin } from "@/lib/admin";
import { Alert } from "@/components/ui/feedback";
import { Page, PageHeader } from "@/components/ui/page";

export const metadata = {
  title: "Resume Checker",
  description: "20+ checks across content, ATS readiness, HR red flags, bias signals, and seniority.",
};

export default async function CheckerPage({
  searchParams,
}: {
  searchParams: Promise<{ applicationId?: string }>;
}) {
  const [usingMockAi, persistence, userId, params, canUseInterview] = await Promise.all([
    isUsingMockAi(),
    getCheckerPersistenceStatus(),
    getAuthUserId(),
    searchParams,
    isCurrentUserAdmin(),
  ]);
  const applicationId = params.applicationId?.trim();
  const application = userId && applicationId && applicationId.length <= 100
    ? await getApplication(userId, applicationId)
    : null;
  const applicationJobDescription = application && application.jd_text.trim().length >= 20
    ? {
        id: application.id,
        company: application.company,
        roleTitle: application.role_title,
        jobDescription: application.jd_text,
        uploadedAt: application.created_at,
      }
    : null;
  return (
    <Page size="full" className="min-w-0 overflow-x-clip pb-12">
      <PageHeader
        title="Resume Checker"
        description="Create or update your Base Resume, understand its ATS and recruiter signals, and apply evidence-backed improvements."
        actions={
          <span className="inline-flex min-h-9 items-center rounded-md border border-brand/20 bg-brand/8 px-3 text-xs font-medium text-brand-light">
            Free analysis
          </span>
        }
      />

      {usingMockAi && (
        <Alert tone="warning" title="Development analysis" className="mt-5">
          Rule-based checks run fully. Configure an enabled provider and model in Admin AI for credibility and interview-risk analysis.
        </Alert>
      )}

      <div className="mt-6 min-w-0">
        <CheckerFlow
          persistence={persistence}
          canUseInterview={canUseInterview}
          applicationJobDescription={applicationJobDescription}
        />
      </div>
    </Page>
  );
}
