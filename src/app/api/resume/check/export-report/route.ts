import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import type { ResumeReport } from "@/lib/resume-checker";
import { attachCheckerReportPdf, getCheckerReport } from "@/lib/resume-checker-history";
import { resumeReportToPdf } from "@/lib/resume-report-pdf";
import { removeResumeFiles, storeResumeFile } from "@/lib/resume-storage";
import { getAuthUserId } from "@/lib/server-auth";
import { handleResumeApiError, isResumeUuid, readResumeJson } from "@/lib/resume-api";

export const runtime = "nodejs";
const MAX_REPORT_BODY_BYTES = 1_000_000;

function json(data: unknown, status: number) {
  return NextResponse.json(data, { status });
}

function isReport(value: unknown): value is ResumeReport {
  const report = value as ResumeReport | null;
  return Boolean(
    report &&
      Number.isFinite(report.overallScore) &&
      report.overallScore >= 0 &&
      report.overallScore <= 100 &&
      report.summary &&
      Array.isArray(report.categories) &&
      report.categories.length <= 20 &&
      report.categories.every((category) => Array.isArray(category.checks) && category.checks.length <= 100) &&
      report.categories.reduce((count, category) => count + category.checks.length, 0) <= 300 &&
      report.scan,
  );
}

function safeBase(name: unknown): string {
  const raw = typeof name === "string" && name.trim() ? name : "resume-checker-report";
  return raw.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 80) || "resume-checker-report";
}

async function POSTHandler(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return json({ error: "Unauthorized" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await readResumeJson(req, MAX_REPORT_BODY_BYTES);
  } catch (error) {
    return handleResumeApiError(req, error);
  }
  const reportId = typeof body?.reportId === "string" ? body.reportId : "";
  const filename = safeBase(body?.filename);

  let report: ResumeReport | null = null;
  let originalName: string | null | undefined;
  let previousPdfPath: string | null = null;

  if (reportId && !isResumeUuid(reportId)) return json({ error: "Invalid reportId." }, 400);
  if (reportId) {
    const row = await getCheckerReport(userId, reportId);
    if (!row) return json({ error: "Report not found." }, 404);
    report = row.report;
    originalName = row.original_name;
    previousPdfPath = row.report_pdf_path;
  } else if (isReport(body?.report)) {
    report = body.report;
    originalName = typeof body?.originalName === "string" ? body.originalName : undefined;
  }

  if (!report) return json({ error: "Valid report required." }, 400);

  const buffer = await resumeReportToPdf(report, originalName ?? filename);
  if (reportId) {
    const path = await storeResumeFile(
      userId,
      `${filename}.pdf`,
      new Uint8Array(buffer),
      "application/pdf",
    );
    if (path) {
      const attached = await attachCheckerReportPdf(userId, reportId, path);
      if (!attached) await removeResumeFiles([path]);
      else if (previousPdfPath && previousPdfPath !== path) await removeResumeFiles([previousPdfPath]);
    }
  }

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}.pdf"`,
    },
  });
}

export const POST = withApiContract(POSTHandler);
