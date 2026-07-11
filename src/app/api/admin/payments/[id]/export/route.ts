import { isApiUuid, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/admin";
import { redactSensitive } from "@/lib/admin-audit";
import { renderPaymentPdf } from "@/lib/admin-exports";
import { getAdminPaymentById } from "@/lib/admin-payments";

export const runtime = "nodejs";

async function GETHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminApi(request);
  if (gate.response) return gate.response;
  const { id } = await params;
  if (!isApiUuid(id)) return NextResponse.json({ error: "Invalid payment ID." }, { status: 400 });
  const payment = await getAdminPaymentById(id);
  if (!payment) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  const format = new URL(request.url).searchParams.get("format") ?? "invoice";
  if (!["invoice", "receipt", "json", "csv"].includes(format)) {
    return NextResponse.json({ error: "Unsupported export format." }, { status: 400 });
  }
  if (format === "json") {
    return new NextResponse(JSON.stringify(redactSensitive(payment), null, 2), {
      headers: downloadHeaders("application/json", `${payment.invoiceNumber}.json`),
    });
  }
  if (format === "csv") {
    const rows = [
      ["Invoice", "User", "Email", "Plan", "Amount", "Tax", "Discount", "Currency", "Status", "Transaction", "Order", "Date"],
      [payment.invoiceNumber, payment.userId, payment.userEmail ?? "", payment.itemLabel, payment.finalAmount, payment.taxAmount, payment.discountAmount, payment.currency, payment.status, payment.transactionId, payment.orderId ?? "", payment.createdAt],
    ];
    return new NextResponse(rows.map((row) => row.map(csvCell).join(",")).join("\n"), {
      headers: downloadHeaders("text/csv; charset=utf-8", `${payment.invoiceNumber}.csv`),
    });
  }
  const kind = format === "receipt" ? "receipt" : "invoice";
  const bytes = await renderPaymentPdf(payment, kind);
  return new NextResponse(Uint8Array.from(bytes).buffer, {
    headers: downloadHeaders("application/pdf", `${payment.invoiceNumber}-${kind}.pdf`),
  });
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function downloadHeaders(contentType: string, filename: string) {
  return { "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" };
}

export const GET = withApiContract(GETHandler);
