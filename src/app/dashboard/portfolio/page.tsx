import Link from "next/link";
import { Target } from "lucide-react";
import { PortfolioWorkspace } from "@/components/portfolio/portfolio-workspace";
import { getPortfolioIntelligenceState } from "@/lib/portfolio-intelligence-service";
import { getBaseResumeResource, getResumeVersion } from "@/lib/resume-repository";
import { getAuthUserId } from "@/lib/server-auth";
import { buttonStyles } from "@/components/ui/button";
import { Page, PageHeader } from "@/components/ui/page";

export const metadata = {
  title: "Portfolio Evidence",
  description: "Review how a public portfolio supports verified career evidence and recruiter readiness.",
};

export default async function PortfolioPage() {
  const userId = await getAuthUserId();
  if (!userId) return null;
  let state: Awaited<ReturnType<typeof getPortfolioIntelligenceState>> = null;
  let initialUrl = "";
  let unavailableReason: string | null = null;
  try { state = await getPortfolioIntelligenceState(userId); }
  catch (error) { unavailableReason = error instanceof Error ? error.message : "Portfolio Intelligence is unavailable."; }
  if (!state) {
    try {
      const lineage = await getBaseResumeResource(userId);
      const version = lineage?.currentVersionId ? await getResumeVersion(userId, lineage.currentVersionId) : null;
      initialUrl = version?.document.basics.links?.find((link) => link.type === "portfolio" || link.type === "website")?.url ?? "";
    } catch { initialUrl = ""; }
  }
  return (
    <Page className="space-y-8 pb-10">
      <PageHeader
        eyebrow="Career evidence"
        title="Portfolio evidence"
        description="See what recruiters can verify from your public work, compare it with your Resume, GitHub, and LinkedIn evidence, then improve one high-impact item at a time."
        actions={
          <Link href="/dashboard/career" className={buttonStyles({ variant: "secondary" })}>
            <Target className="h-4 w-4" aria-hidden="true" />
            Career Mission
          </Link>
        }
      />
      <PortfolioWorkspace initialState={state} initialUrl={initialUrl} unavailableReason={unavailableReason} />
    </Page>
  );
}
