import { apiLogError, withApiContract } from "@/lib/api-contract";
import { requireAdminApi } from "@/lib/admin";
import { NextResponse } from "next/server";
import type { ResumeReport } from "@/lib/resume-checker";
import { normalizeTargetRole } from "@/lib/resume-checker";
import { getCheckerReport } from "@/lib/resume-checker-history";
import { ResumeInterviewError } from "@/lib/resume-interview";
import { InterviewIntelligenceError, startInterviewIntelligenceSession } from "@/lib/interview-intelligence-service";
import { MAX_TEXT_CHARS } from "@/lib/limits";
import { enforceFixedWindowLimit } from "@/lib/usage";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";
const MAX_INTERVIEW_START_BYTES = 1_000_000;

function readMetadataTargetRole(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>).targetRole;
  return typeof raw === "string" ? normalizeTargetRole(raw) : null;
}

function isResumeReport(value: unknown): value is ResumeReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Partial<ResumeReport>;
  return Number.isFinite(report.overallScore) &&
    Array.isArray(report.categories) &&
    report.categories.length <= 20 &&
    report.categories.every((category) => Array.isArray(category.checks) && category.checks.length <= 100) &&
    report.categories.reduce((count, category) => count + category.checks.length, 0) <= 300 &&
    Boolean(report.summary);
}

async function POSTHandler(req: Request) {
  const auth = await requireAdminApi(req);
  if (auth.response) return auth.response;
  const userId = auth.admin.id;

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_INTERVIEW_START_BYTES);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const requestedReportId = typeof body?.reportId === "string" && body.reportId.trim() ? body.reportId.trim() : null;
  if (requestedReportId && !isResumeUuid(requestedReportId)) {
    return NextResponse.json({ error: "Invalid checker report ID." }, { status: 400 });
  }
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
    return NextResponse.json({ error: "Resume text too large." }, { status: 413 });
  }

  const limited = await enforceFixedWindowLimit(userId, "interview_prep", 30, 86_400);
  if (limited) return limited;

  try {
    const session = await startInterviewIntelligenceSession({
      userId,
      targetRole,
      interviewType: "resume",
      difficulty: "auto",
      questionCount: 6,
      checkerContext: requestedReportId ? { id: requestedReportId, report } : undefined,
    });
    return NextResponse.json({ session });
  } catch (error) {
    if (error instanceof ResumeInterviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof InterviewIntelligenceError) return NextResponse.json({ error: error.message }, { status: error.status });
    apiLogError(req, "resume_interview.start_failed", error);
    return NextResponse.json({ error: "Interview simulation is unavailable." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);
