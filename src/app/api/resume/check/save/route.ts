import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { updateCheckerReportDraft } from "@/lib/resume-checker-history";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";
import { normalizeBuilderSettings } from "@/lib/resume-templates";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_TEXT_CHARS * 2);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const reportId = typeof body?.reportId === "string" ? body.reportId : "";
  const builderMarkdown = typeof body?.builderMarkdown === "string" ? body.builderMarkdown : "";
  const builderSettings = body?.builderSettings ? normalizeBuilderSettings(body.builderSettings) : null;

  if (!isResumeUuid(reportId)) return NextResponse.json({ error: "A valid reportId is required." }, { status: 400 });
  if (!builderMarkdown.trim()) return NextResponse.json({ error: "builderMarkdown required" }, { status: 400 });
  if (builderMarkdown.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Draft too large to save." }, { status: 413 });
  }

  const saved = await updateCheckerReportDraft(userId, reportId, builderMarkdown, builderSettings);
  if (!saved) return NextResponse.json({ error: "Report history is not available yet." }, { status: 503 });

  return NextResponse.json({ ok: true });
}

export const POST = withApiContract(POSTHandler);
