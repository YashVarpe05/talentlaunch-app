import { PortfolioWorkspace } from "@/components/portfolio/portfolio-workspace";
import { getPortfolioIntelligenceState } from "@/lib/portfolio-intelligence-service";
import { getBaseResumeResource, getResumeVersion } from "@/lib/resume-repository";
import { getAuthUserId } from "@/lib/server-auth";

export const metadata = { title: "Portfolio Intelligence", description: "Analyze portfolio evidence, projects, accessibility, SEO, performance, and professional branding." };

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
  return <PortfolioWorkspace initialState={state} initialUrl={initialUrl} unavailableReason={unavailableReason} />;
}
