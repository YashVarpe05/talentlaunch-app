import { NextResponse } from "next/server";
import { updateCheckerReportDraft } from "@/lib/resume-checker-history";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { getAuthUserId } from "@/lib/server-auth";
import { normalizeBuilderSettings } from "@/lib/resume-templates";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const reportId = typeof body?.reportId === "string" ? body.reportId : "";
  const builderMarkdown = typeof body?.builderMarkdown === "string" ? body.builderMarkdown : "";
  const builderSettings = body?.builderSettings ? normalizeBuilderSettings(body.builderSettings) : null;

  if (!reportId) return NextResponse.json({ error: "reportId required" }, { status: 400 });
  if (!builderMarkdown.trim()) return NextResponse.json({ error: "builderMarkdown required" }, { status: 400 });
  if (builderMarkdown.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Draft too large to save." }, { status: 400 });
  }

  const saved = await updateCheckerReportDraft(userId, reportId, builderMarkdown, builderSettings);
  if (!saved) return NextResponse.json({ error: "Report history is not available yet." }, { status: 503 });

  return NextResponse.json({ ok: true });
}
