import "server-only";
import React from "react";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { CheckResult, ResumeReport, ResumeReportSummary } from "./resume-checker";

Font.registerHyphenationCallback((word) => [word]);

const toneColor: Record<CheckResult["status"], string> = {
  pass: "#16794c",
  warning: "#b7791f",
  fail: "#b42318",
  info: "#4b5563",
};

const verdictLabel: Record<ResumeReportSummary["verdict"], string> = {
  launch_ready: "Launch ready",
  strong: "Strong",
  needs_work: "Needs work",
  high_risk: "High risk",
};

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 9.5,
    color: "#172033",
    paddingVertical: 34,
    paddingHorizontal: 38,
    backgroundColor: "#ffffff",
  },
  header: {
    borderWidth: 1,
    borderColor: "#d9e2ef",
    backgroundColor: "#f8fbff",
    padding: 14,
    marginBottom: 14,
  },
  eyebrow: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1.4,
    color: "#64748b",
    marginBottom: 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
  },
  scoreBox: {
    width: 82,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    backgroundColor: "#dbeafe",
    padding: 9,
  },
  score: {
    fontFamily: "Helvetica-Bold",
    fontSize: 25,
    lineHeight: 1,
    color: "#1d4ed8",
    textAlign: "center",
  },
  scoreLabel: {
    marginTop: 3,
    fontSize: 7.5,
    textAlign: "center",
    color: "#475569",
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  headline: {
    fontFamily: "Helvetica-Bold",
    fontSize: 17,
    lineHeight: 1.2,
    color: "#0f172a",
  },
  narrative: {
    marginTop: 6,
    fontSize: 9.5,
    lineHeight: 1.45,
    color: "#475569",
  },
  section: {
    marginTop: 12,
  },
  sectionTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#0f172a",
    marginBottom: 6,
  },
  pageTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 14,
    color: "#0f172a",
    marginBottom: 8,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  categoryTile: {
    width: "31.8%",
    borderWidth: 1,
    borderColor: "#dbe3ef",
    backgroundColor: "#f8fafc",
    padding: 7,
    marginBottom: 7,
  },
  categoryTileTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
    color: "#172033",
  },
  categoryTileScore: {
    marginTop: 4,
    fontFamily: "Helvetica-Bold",
    fontSize: 16,
    color: "#1d4ed8",
  },
  categoryBar: {
    marginTop: 4,
    height: 3,
    backgroundColor: "#e2e8f0",
  },
  categoryBarFill: {
    height: 3,
    backgroundColor: "#2563eb",
  },
  metricGrid: {
    flexDirection: "row",
    gap: 7,
  },
  metric: {
    flexGrow: 1,
    flexBasis: 0,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 7,
  },
  metricLabel: {
    fontSize: 7.5,
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  metricValue: {
    marginTop: 3,
    fontFamily: "Helvetica-Bold",
    fontSize: 14,
    color: "#0f172a",
  },
  action: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 8,
    marginBottom: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  status: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
    textTransform: "uppercase",
    letterSpacing: 0.7,
  },
  itemTitle: {
    flex: 1,
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    color: "#172033",
  },
  muted: {
    color: "#64748b",
  },
  body: {
    marginTop: 4,
    lineHeight: 1.4,
    color: "#475569",
  },
  fix: {
    marginTop: 5,
    padding: 6,
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    lineHeight: 1.35,
    color: "#14532d",
  },
  category: {
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 8,
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 5,
  },
  categoryTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    color: "#0f172a",
  },
  categoryScore: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    color: "#1d4ed8",
  },
  check: {
    marginBottom: 7,
    paddingBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#edf2f7",
  },
  evidence: {
    marginTop: 4,
    padding: 5,
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fed7aa",
    color: "#7c2d12",
    lineHeight: 1.35,
  },
  appendixNote: {
    marginTop: 8,
    padding: 7,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#dbe3ef",
    color: "#475569",
    lineHeight: 1.35,
  },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 38,
    right: 38,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 6,
    fontSize: 7.5,
    color: "#94a3b8",
  },
});

function ActionBlock({ action }: { action: ResumeReport["summary"]["priorityActions"][number] }) {
  return (
    <View style={styles.action} wrap={false}>
      <View style={styles.row}>
        <Text style={[styles.status, { color: toneColor[action.status] }]}>{action.status}</Text>
        <Text style={styles.itemTitle}>{action.title}</Text>
        <Text style={[styles.status, styles.muted]}>{action.category}</Text>
      </View>
      <Text style={styles.body}>{action.detail}</Text>
      <Text style={styles.body}>Priority: {action.priority ?? "medium"} | {action.expectedImpact?.label ?? "Impact not estimated"}</Text>
      {action.evidence ? <Text style={styles.evidence}>Evidence: {action.evidence}</Text> : null}
      {action.fix ? <Text style={styles.fix}>Fix: {action.fix}</Text> : null}
    </View>
  );
}

function CategoryScoreTile({ category }: { category: ResumeReport["categories"][number] }) {
  return (
    <View style={styles.categoryTile} wrap={false}>
      <Text style={styles.categoryTileTitle}>{category.name}</Text>
      <Text style={styles.categoryTileScore}>{category.score}%</Text>
      <View style={styles.categoryBar}>
        <View style={[styles.categoryBarFill, { width: `${Math.max(3, Math.min(100, category.score))}%` }]} />
      </View>
      <Text style={[styles.metricLabel, { marginTop: 5 }]}>
        {category.issues} issue{category.issues === 1 ? "" : "s"} | {category.checks.length} checks | {category.confidence ?? "medium"} confidence
      </Text>
    </View>
  );
}

function CheckBlock({ check }: { check: CheckResult }) {
  const evidence = [
    ...(check.evidence ?? []).map((ev) => `${ev.text}${ev.note ? ` - ${ev.note}` : ""}`),
    ...(check.items ?? []).flatMap((item) => [item.evidence, item.fix ? `Fix: ${item.fix}` : null].filter(Boolean) as string[]),
  ].slice(0, 4);

  return (
    <View style={styles.check}>
      <View style={styles.row}>
        <Text style={[styles.status, { color: toneColor[check.status] }]}>{check.status}</Text>
        <Text style={styles.itemTitle}>{check.title}</Text>
      </View>
      <Text style={styles.body}>{check.summary}</Text>
      {check.detail ? <Text style={styles.body}>{check.detail}</Text> : null}
      <Text style={styles.body}>Confidence: {check.confidence ?? (check.engine === "rule" ? "high" : "medium")}</Text>
      {evidence.map((item, index) => (
        <Text key={`${check.id}-${index}`} style={styles.evidence}>
          Evidence: {item}
        </Text>
      ))}
      {check.fix ? <Text style={styles.fix}>Fix: {check.fix}</Text> : null}
      {check.suggestedRewrite ? <Text style={styles.fix}>Example: {check.suggestedRewrite}</Text> : null}
    </View>
  );
}

function ReportDocument({ report, filename }: { report: ResumeReport; filename?: string }) {
  const activeCategories = report.categories.filter((category) => category.checks.length > 0);
  const generated = new Date(report.generatedAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <Document title="Talent Launch Resume Checker Report" author="Talent Launch">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Talent Launch resume checker report</Text>
          <View style={styles.titleRow}>
            <View style={styles.scoreBox}>
              <Text style={styles.score}>{report.overallScore}</Text>
              <Text style={styles.scoreLabel}>ATS score</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headline}>{report.summary.headline}</Text>
              <Text style={styles.narrative}>{report.summary.narrative}</Text>
              <Text style={[styles.body, styles.muted]}>
                Verdict: {verdictLabel[report.summary.verdict]} | Generated: {generated}
                {filename ? ` | File: ${filename}` : ""}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Scan snapshot</Text>
          <View style={styles.metricGrid}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Words</Text>
              <Text style={styles.metricValue}>{report.scan.wordCount}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Bullets</Text>
              <Text style={styles.metricValue}>{report.scan.bulletCount}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Quantified</Text>
              <Text style={styles.metricValue}>{report.scan.quantifiedBulletCount}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Action verbs</Text>
              <Text style={styles.metricValue}>{report.scan.actionVerbBulletCount}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Score matrix</Text>
          <View style={styles.categoryGrid}>
            {activeCategories.map((category) => (
              <CategoryScoreTile key={category.id} category={category} />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Priority fixes</Text>
          {report.summary.priorityActions.length > 0 ? (
            report.summary.priorityActions.slice(0, 8).map((action) => <ActionBlock key={action.id} action={action} />)
          ) : (
            <Text style={styles.body}>No critical priority fixes were found.</Text>
          )}
        </View>

        <View style={styles.footer} fixed>
          <Text>Talent Launch</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>

      <Page size="A4" style={styles.page}>
        <Text style={styles.pageTitle}>Detailed checks and evidence</Text>
        <Text style={styles.appendixNote}>
          Review failed and warning checks first. Evidence blocks quote resume text or parsed signals that triggered the finding. Scores are advisory and do not predict hiring outcomes.
        </Text>
        {activeCategories.map((category) => (
          <View key={category.id} style={styles.category}>
            <View style={styles.categoryHeader}>
              <Text style={styles.categoryTitle}>{category.name}</Text>
              <Text style={styles.categoryScore}>{category.score}%</Text>
            </View>
            {category.checks.map((check) => (
              <CheckBlock key={check.id} check={check} />
            ))}
          </View>
        ))}
        <View style={styles.footer} fixed>
          <Text>Talent Launch</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function resumeReportToPdf(report: ResumeReport, filename?: string): Promise<Buffer> {
  const buffer = await renderToBuffer(<ReportDocument report={report} filename={filename} />);
  return Buffer.from(buffer);
}
