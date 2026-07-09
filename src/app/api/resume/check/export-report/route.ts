import { NextResponse } from "next/server";
import type { ResumeReport } from "@/lib/resume-checker";
import { attachCheckerReportPdf, getCheckerReport } from "@/lib/resume-checker-history";
import { resumeReportToPdf } from "@/lib/resume-report-pdf";
import { storeResumeFile } from "@/lib/resume-storage";
import { getAuthUserId } from "@/lib/server-auth";

export const runtime = "nodejs";

function json(data: unknown, status: number) {
  return NextResponse.json(data, { status });
}

function isReport(value: unknown): value is ResumeReport {
  const report = value as ResumeReport | null;
  return Boolean(
    report &&
      typeof report.overallScore === "number" &&
      report.summary &&
      Array.isArray(report.categories) &&
      report.scan,
  );
}

function safeBase(name: unknown): string {
  const raw = typeof name === "string" && name.trim() ? name : "resume-checker-report";
  return raw.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 80) || "resume-checker-report";
}

export async function POST(req: Request) {
  const userId = await getAuthUserId();
  if (!userId) return json({ error: "Unauthorized" }, 401);

  const body = await req.json().catch(() => ({}));
  const reportId = typeof body?.reportId === "string" ? body.reportId : "";
  const filename = safeBase(body?.filename);

  let report: ResumeReport | null = null;
  let originalName: string | null | undefined;

  if (reportId) {
    const row = await getCheckerReport(userId, reportId);
    if (!row) return json({ error: "Report not found." }, 404);
    report = row.report;
    originalName = row.original_name;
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
    if (path) await attachCheckerReportPdf(userId, reportId, path);
  }

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}.pdf"`,
    },
  });
}
