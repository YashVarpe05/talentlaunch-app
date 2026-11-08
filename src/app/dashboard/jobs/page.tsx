import { JobFeed } from "@/components/jobs/job-feed";
import { Page, PageHeader } from "@/components/ui/page";

export const metadata = {
  title: "Jobs",
  description: "Live openings from employer career pages, ranked against your resume.",
};

export default function JobsPage() {
  return (
    <Page className="pb-12">
      <PageHeader
        title="Jobs"
        description="Open roles in India and remote roles open to India, taken from employer career pages and refreshed every day. Apply directly on the company's site; TalentLaunch never applies for you."
        actions={(
          <span className="rounded-md border border-ui bg-surface-raised px-2.5 py-1.5 text-[11px] font-medium text-muted">
            Updated daily
          </span>
        )}
      />
      <div className="mt-7">
        <JobFeed />
      </div>
    </Page>
  );
}
