import { NextResponse } from "next/server";
import { getCurrentBaseResume, refreshCurrentBaseGithubScan } from "@/lib/base-resume";
import { buildGithubEnrichmentChecks } from "@/lib/github-public-scan";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

export async function POST() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
    return NextResponse.json({
      baseResume: refreshed.baseResume,
      githubScan: refreshed.githubScan,
      checks: buildGithubEnrichmentChecks(current.resume_text, refreshed.githubScan),
    });
  } catch (error) {
    console.error("[resume/base/github-scan] refresh failed:", error);
    return NextResponse.json({ error: "GitHub scan failed. Check the profile URL or try again shortly." }, { status: 502 });
  }
}
