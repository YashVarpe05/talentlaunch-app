import { withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin";
import { listAdminAuditLogsAdvanced, redactSensitive, type AuditFilters } from "@/lib/admin-audit";
import { renderAuditPdf } from "@/lib/admin-exports";

export const runtime = "nodejs";

async function GETHandler(request: Request) {
  const gate = await requireAdminApi(request);
  if (gate.response) return gate.response;
  const url = new URL(request.url);
  const filters = Object.fromEntries(url.searchParams.entries()) as AuditFilters;
  const format = url.searchParams.get("format") ?? "csv";
  if (!["csv", "json", "pdf", "xls"].includes(format)) {
    return NextResponse.json({ error: "Unsupported export format." }, { status: 400 });
  }
  const rows = (await listAdminAuditLogsAdvanced(filters, true)).rows;
  if (format === "json") {
    return new NextResponse(JSON.stringify(redactSensitive(rows), null, 2), { headers: downloadHeaders("application/json", "talent-launch-audit.json") });
  }
  if (format === "pdf") {
    const bytes = await renderAuditPdf(rows);
    return new NextResponse(Uint8Array.from(bytes).buffer, { headers: downloadHeaders("application/pdf", "talent-launch-audit.pdf") });
  }
  const table = rows.map((row) => [row.id, row.createdAt, row.adminEmail ?? row.adminUserId ?? "system", row.affectedUserEmail ?? row.affectedUserId ?? "", row.module, row.action, row.reason ?? "", row.success, row.severity, row.method, row.ipAddress ?? "", row.requestId ?? ""]);
  const header = ["Audit ID", "Timestamp", "Administrator", "User", "Module", "Action", "Reason", "Success", "Severity", "Method", "IP", "Request ID"];
  if (format === "xls") {
    const xmlRows = [header, ...table].map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${xml(String(cell ?? ""))}</Data></Cell>`).join("")}</Row>`).join("");
    const body = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Audit"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    return new NextResponse(body, { headers: downloadHeaders("application/vnd.ms-excel", "talent-launch-audit.xls") });
  }
  const csv = [header, ...table].map((row) => row.map(csvCell).join(",")).join("\n");
  return new NextResponse(csv, { headers: downloadHeaders("text/csv; charset=utf-8", "talent-launch-audit.csv") });
}

function csvCell(value: unknown): string { return `"${String(value ?? "").replaceAll('"', '""')}"`; }
function xml(value: string): string { return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"); }
function downloadHeaders(contentType: string, filename: string) { return { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" }; }

export const GET = withApiContract(GETHandler);
