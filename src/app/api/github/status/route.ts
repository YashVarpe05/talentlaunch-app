import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUserId } from "@/lib/server-auth";
import { auditProfile, GhError, isGithubConfigured, isGithubDevModeAllowed } from "@/lib/github";
import { getCachedAudit, getIntegration, saveAudit } from "@/lib/github-store";
import { ensureAppUser } from "@/lib/users";

export const runtime = "nodejs";

const AUDIT_TTL_MS = 60 * 60 * 1000; // re-audit at most hourly (or ?refresh=1)

async function GETHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await ensureAppUser();

  // Dev mode: simulate a connected account (set by /api/github/connect).
  if (!(await isGithubConfigured())) {
    const devModeAllowed = isGithubDevModeAllowed();
    if (!devModeAllowed) {
      return NextResponse.json({ connected: false, configured: false, devModeAllowed: false });
    }
    const dev = (await cookies()).get("gh_dev")?.value === "1";
    if (!dev) return NextResponse.json({ connected: false, configured: false, devModeAllowed });
    return NextResponse.json({
      connected: true,
      configured: false,
      devModeAllowed,
      username: "dev-user",
      score: 58,
      repoCount: 4,
      gaps: [
        "2 of your recent repos have no README — they read as unfinished.",
        "Little language diversity — add a project in a second stack.",
      ],
      auditedAt: new Date().toISOString(),
    });
  }

  const integration = await getIntegration(userId);
  if (!integration) {
    return NextResponse.json({ connected: false, configured: true });
  }

  // Serve the cached audit when fresh — a full audit is ~8 GitHub calls.
  const wantRefresh = new URL(req.url).searchParams.get("refresh") === "1";
  if (!wantRefresh) {
    const cached = await getCachedAudit(userId, AUDIT_TTL_MS);
    if (cached) {
      return NextResponse.json({
        connected: true,
        configured: true,
        username: integration.username,
        cached: true,
        ...cached,
      });
    }
  }

  try {
    const audit = await auditProfile(integration.token);
    await saveAudit(userId, audit);
    return NextResponse.json({
      connected: true,
      configured: true,
      username: audit.username,
      score: audit.score,
      repoCount: audit.repoCount,
      gaps: audit.gaps,
      auditedAt: new Date().toISOString(),
    });
  } catch (e) {
    // Only a 401 means the user revoked our authorization. Anything else
    // (rate limit, 5xx, network) is transient — never report it as revoked.
    if (e instanceof GhError && e.status === 401) {
      return NextResponse.json({ connected: false, configured: true, revoked: true });
    }
    apiLogError(req, "github.audit_failed", e);
    return NextResponse.json(
      { error: "GitHub is temporarily unavailable (rate limit or outage) — try again shortly." },
      { status: 502 },
    );
  }
}

export const GET = withApiContract(GETHandler);
