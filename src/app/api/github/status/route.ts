import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { auditProfile, githubConfigured } from "@/lib/github";
import { getIntegration, updateAudit } from "@/lib/github-store";

export const runtime = "nodejs";

export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const integration = await getIntegration(userId);
  if (!integration) {
    return NextResponse.json({ connected: false, configured: githubConfigured });
  }

  try {
    const audit = await auditProfile(integration.token);
    await updateAudit(userId, audit.score, audit.repoCount);
    return NextResponse.json({
      connected: true,
      configured: githubConfigured,
      username: audit.username,
      score: audit.score,
      repoCount: audit.repoCount,
      gaps: audit.gaps,
    });
  } catch {
    // Token revoked on GitHub's side — surface as disconnected.
    return NextResponse.json({ connected: false, configured: githubConfigured, revoked: true });
  }
}
