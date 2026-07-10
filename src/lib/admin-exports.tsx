import "server-only";

import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { AdminPaymentRow } from "./admin-payments";
import type { AuditLogRow } from "./admin-audit";

const styles = StyleSheet.create({
  page: { padding: 34, fontFamily: "Helvetica", fontSize: 9, color: "#172033" },
  title: { fontSize: 20, fontWeight: 700, marginBottom: 4 },
  subtitle: { fontSize: 9, color: "#5b6475", marginBottom: 20 },
  section: { marginTop: 14, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#d9deea" },
  sectionTitle: { fontSize: 11, fontWeight: 700, marginBottom: 7 },
  row: { flexDirection: "row", paddingVertical: 3 },
  label: { width: "34%", color: "#687287" },
  value: { width: "66%" },
  audit: { marginBottom: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#e4e7ee" },
  auditTitle: { fontSize: 9, fontWeight: 700 },
  auditMeta: { marginTop: 2, color: "#687287", fontSize: 7.5 },
});

export async function renderPaymentPdf(payment: AdminPaymentRow, kind: "invoice" | "receipt"): Promise<Uint8Array> {
  const title = kind === "invoice" ? "Invoice" : "Payment Receipt";
  const buffer = await renderToBuffer(
    <Document title={`${title} ${payment.invoiceNumber}`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>Talent Launch | {payment.invoiceNumber}</Text>
        <Section title="Customer">
          <Row label="Name" value={payment.userName ?? "Not provided"} />
          <Row label="Email" value={payment.userEmail ?? "Not provided"} />
          <Row label="User ID" value={payment.userId} />
        </Section>
        <Section title="Payment">
          <Row label="Item" value={payment.itemLabel} />
          <Row label="Billing cycle" value={payment.billingCycle} />
          <Row label="Subtotal" value={money(payment.amount - payment.taxAmount + payment.discountAmount, payment.currency)} />
          <Row label="Discount" value={money(payment.discountAmount, payment.currency)} />
          <Row label="Tax" value={money(payment.taxAmount, payment.currency)} />
          <Row label="Final amount" value={money(payment.finalAmount, payment.currency)} />
          <Row label="Status" value={payment.lifecycleStatus} />
          <Row label="Method" value={payment.paymentMethod} />
          <Row label="Gateway" value={payment.provider} />
          <Row label="Transaction ID" value={payment.transactionId} />
          <Row label="Order ID" value={payment.orderId ?? "Not available"} />
          <Row label="Payment date" value={new Date(payment.createdAt).toLocaleString("en-IN", { timeZone: "UTC" }) + " UTC"} />
        </Section>
        <Text style={{ marginTop: 24, fontSize: 8, color: "#687287" }}>
          Generated from the Talent Launch payment ledger. Refund status and access changes are reflected in the current payment status.
        </Text>
      </Page>
    </Document>,
  );
  return new Uint8Array(buffer);
}

export async function renderAuditPdf(rows: AuditLogRow[]): Promise<Uint8Array> {
  const buffer = await renderToBuffer(
    <Document title="Talent Launch Audit Export">
      <Page size="A4" style={styles.page} wrap>
        <Text style={styles.title}>Audit Log Export</Text>
        <Text style={styles.subtitle}>{rows.length} event(s) | Generated {new Date().toISOString()}</Text>
        {rows.map((row) => (
          <View key={row.id} style={styles.audit} wrap={false}>
            <Text style={styles.auditTitle}>{row.action} | {row.success ? "Success" : "Failure"} | {row.severity}</Text>
            <Text style={styles.auditMeta}>What: {row.targetType}{row.targetId ? ` ${row.targetId}` : ""}</Text>
            <Text style={styles.auditMeta}>Why: {row.reason ?? "No reason provided"}</Text>
            <Text style={styles.auditMeta}>Who: {row.adminEmail ?? row.adminUserId ?? "System"}</Text>
            <Text style={styles.auditMeta}>Where: {row.module}{row.feature ? ` / ${row.feature}` : ""}</Text>
            <Text style={styles.auditMeta}>When: {new Date(row.createdAt).toISOString()}</Text>
            <Text style={styles.auditMeta}>How: {row.method}{row.requestId ? ` | Request ${row.requestId}` : ""}</Text>
          </View>
        ))}
      </Page>
    </Document>,
  );
  return new Uint8Array(buffer);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{children}</View>;
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}

function money(amount: number, currency: string): string {
  return `${currency.toUpperCase()} ${(amount / 100).toFixed(2)}`;
}
