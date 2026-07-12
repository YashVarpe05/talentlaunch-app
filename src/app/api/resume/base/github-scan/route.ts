import { apiLogError, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { getCurrentBaseResume, refreshCurrentBaseGithubScan } from "@/lib/base-resume";
import { buildGithubEnrichmentChecks } from "@/lib/github-public-scan";
import { getAuthUserId } from "@/lib/server-auth";
import { buildCanonicalResumeDocument, normalizeCanonicalResumeDocument } from "@/lib/resume-foundation";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { after } from "next/server";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await enforceFixedWindowLimit(userId, "github_scan", 30, 60 * 60);
  if (limited) return limited;

  const current = await getCurrentBaseResume(userId);
  if (!current) {
    return NextResponse.json({ error: "Upload and check a resume first so Talent Launch can create your Base Resume." }, { status: 404 });
  }
  if (!current.resume_text) {
    return NextResponse.json({ error: "Your current Base Resume is missing parsed text. Update your resume and try again." }, { status: 409 });
  }

  try {
    const refreshed = await refreshCurrentBaseGithubScan(userId);
    if (!refreshed) {
      return NextResponse.json({ error: "No GitHub profile URL was detected in your Base Resume." }, { status: 400 });
    }
    let document;
    try {
      document = normalizeCanonicalResumeDocument(current.parsed_data);
    } catch {
      document = buildCanonicalResumeDocument(current.resume_text, { source: "migration" }).document;
    }
    after(() => refreshCareerMemoryInBackground(userId));
    return NextResponse.json({
      baseResume: refreshed.baseResume,
      githubScan: refreshed.githubScan,
      checks: buildGithubEnrichmentChecks(document, refreshed.githubScan),
    });
  } catch (error) {
    apiLogError(req, "base_resume.github_scan_failed", error);
    return NextResponse.json({ error: "GitHub scan failed. Check the profile URL or try again shortly." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
