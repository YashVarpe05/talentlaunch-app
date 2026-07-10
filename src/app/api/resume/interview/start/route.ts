import { NextResponse } from "next/server";
import type { ResumeReport } from "@/lib/resume-checker";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { createResumeInterviewSession, ResumeInterviewError } from "@/lib/resume-interview";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { requireFeature } from "@/lib/users";
import { enforceDailyLimit } from "@/lib/usage";

export const runtime = "nodejs";

function readMetadataTargetRole(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>).targetRole;
  return typeof raw === "string" ? normalizeTargetRole(raw) : null;
}

function isResumeReport(value: unknown): value is ResumeReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Partial<ResumeReport>;
  return typeof report.overallScore === "number" && Array.isArray(report.categories) && Boolean(report.summary);
}

export async function POST(req: Request) {
  const gate = await requireFeature("interview_prep");
  if (gate.response) return gate.response;
  const userId = gate.user.id;

  const body = await req.json().catch(() => ({}));
  const requestedReportId = typeof body?.reportId === "string" && body.reportId.trim() ? body.reportId.trim() : null;
  let targetRole = normalizeTargetRole(typeof body?.targetRole === "string" ? body.targetRole : "");
  let resumeText = typeof body?.resumeText === "string" ? body.resumeText.trim() : "";
  let report = isResumeReport(body?.report) ? body.report : null;

  if (requestedReportId) {
    const saved = await getCheckerReport(userId, requestedReportId);
    if (!saved) return NextResponse.json({ error: "Checker report not found." }, { status: 404 });
    resumeText = saved.resume_text ?? "";
    report = saved.report;
    targetRole = targetRole ?? readMetadataTargetRole(saved.metadata) ?? normalizeTargetRole(saved.report?.targetRole);
  }

  if (!targetRole) {
    return NextResponse.json({ error: "Target role is required before interview simulation." }, { status: 400 });
  }
  if (!report) {
    return NextResponse.json({ error: "Checker report is required before interview simulation." }, { status: 400 });
  }
  if (resumeText.length < 80) {
    return NextResponse.json({ error: "Resume text is too short for interview simulation." }, { status: 400 });
  }
  if (resumeText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "Resume text too large." }, { status: 400 });
  }

  const limited = await enforceDailyLimit(userId, gate.user.current_plan, "interview_prep");
  if (limited) return limited;

  try {
    const session = await createResumeInterviewSession({
      userId,
      checkerReportId: requestedReportId,
      targetRole,
      resumeText,
      report,
    });
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[resume/interview/start] failed:", error);
    return NextResponse.json({ error: "Interview simulation is unavailable." }, { status: 502 });
  }
}
