import "server-only";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { CategoryReport, CheckResult, ResumeReport } from "./resume-checker";
import {
  formatFindingCount,
  getCategoryFindingCount,
  getCheckFindingCount,
  getReportFindingCount,
} from "./resume-report-presentation";

Font.registerHyphenationCallback((word) => [word]);

const palette = {
  ink: "#202637",
  muted: "#5f6879",
  border: "#dfe4ef",
  page: "#f4f6fc",
  category: "#e9edf8",
  card: "#ffffff",
  brand: "#4e85bf",
  brandSoft: "#eaf2fb",
  good: "#1f9d72",
  goodSoft: "#e9f8f1",
  warn: "#b7791f",
  warnSoft: "#fff7e6",
  bad: "#dd4964",
  badSoft: "#fff0f3",
};

const styles = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 8.5, color: palette.ink, backgroundColor: palette.page, paddingTop: 42, paddingRight: 24, paddingBottom: 30, paddingLeft: 24 },
  header: { position: "absolute", left: 24, right: 24, top: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontFamily: "Helvetica-Bold", fontSize: 8, letterSpacing: 0.8, textTransform: "uppercase", color: palette.brand },
  meta: { fontSize: 7, color: palette.muted },
  overview: { marginBottom: 12, padding: 12, borderWidth: 1, borderColor: "#cbd9ea", borderRadius: 9, backgroundColor: palette.card },
  overviewTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  overviewScore: { width: 76, paddingVertical: 9, borderWidth: 1, borderColor: "#b8d1ed", borderRadius: 7, backgroundColor: palette.brandSoft, alignItems: "center" },
  overviewScoreValue: { fontFamily: "Helvetica-Bold", fontSize: 22, color: palette.brand },
  overviewScoreLabel: { marginTop: 2, fontFamily: "Helvetica-Bold", fontSize: 6.5, letterSpacing: 0.55, textTransform: "uppercase", color: palette.muted },
  overviewCopy: { flex: 1 },
  overviewHeadline: { fontFamily: "Helvetica-Bold", fontSize: 13, color: palette.ink },
  overviewNarrative: { marginTop: 4, lineHeight: 1.45, color: palette.muted },
  overviewIssues: { marginTop: 4, fontFamily: "Helvetica-Bold", fontSize: 7, color: palette.brand },
  overviewCategories: { marginTop: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: palette.border, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  overviewCategory: { width: "24%", padding: 6, borderWidth: 1, borderColor: palette.border, borderRadius: 5, backgroundColor: "#f8fafc" },
  overviewCategoryRow: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  overviewCategoryName: { flex: 1, fontFamily: "Helvetica-Bold", fontSize: 6.8, color: palette.ink },
  overviewCategoryScore: { fontFamily: "Helvetica-Bold", fontSize: 7.2, color: palette.brand },
  overviewCategoryMeta: { marginTop: 3, fontSize: 6.2, color: palette.muted },
  category: { marginBottom: 12, padding: 9, borderWidth: 1, borderColor: "#dce3f3", borderRadius: 10, backgroundColor: palette.category },
  categoryHeader: { marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  categoryName: { fontFamily: "Helvetica-Bold", fontSize: 10, letterSpacing: 0.6, textTransform: "uppercase", color: palette.ink },
  issuePill: { paddingVertical: 3, paddingHorizontal: 7, borderWidth: 1, borderColor: palette.border, borderRadius: 9, backgroundColor: palette.card, fontSize: 6.5, color: palette.muted },
  check: { marginBottom: 7, padding: 9, borderWidth: 1, borderColor: palette.border, borderRadius: 7, backgroundColor: palette.card },
  checkTitle: { fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 0.45, textTransform: "uppercase", color: palette.ink },
  detail: { marginTop: 4, lineHeight: 1.45, color: palette.muted },
  verdict: { marginTop: 7, padding: 9, borderWidth: 1, borderColor: palette.border, borderRadius: 6, alignItems: "center", backgroundColor: "#f8fafc" },
  statusBadge: { paddingVertical: 3, paddingHorizontal: 6, borderRadius: 8, fontFamily: "Helvetica-Bold", fontSize: 6.5, letterSpacing: 0.5 },
  verdictTitle: { marginTop: 4, fontFamily: "Helvetica-Bold", fontSize: 9.5, color: palette.ink },
  verdictSummary: { marginTop: 3, maxWidth: 290, textAlign: "center", lineHeight: 1.45, color: palette.muted },
  parseTrack: { marginTop: 8, height: 6, padding: 1, borderWidth: 1, borderColor: "#cfd6e5", borderRadius: 4, backgroundColor: "#ffffff" },
  parseFill: { height: 3, borderRadius: 2, backgroundColor: "#35c795" },
  evidence: { marginTop: 5, padding: 6, borderWidth: 1, borderColor: "#ffd4db", borderRadius: 5, backgroundColor: palette.badSoft, lineHeight: 1.4, color: "#823346" },
  item: { marginTop: 5, padding: 6, borderWidth: 1, borderColor: palette.border, borderRadius: 5, backgroundColor: "#ffffff" },
  itemTitle: { fontFamily: "Helvetica-Bold", fontSize: 7.5, color: palette.ink },
  itemBody: { marginTop: 3, lineHeight: 1.4, color: palette.muted },
  compare: { marginTop: 4, flexDirection: "row", gap: 6 },
  compareColumn: { flex: 1, padding: 5, borderWidth: 1, borderColor: palette.border, backgroundColor: "#f8fafc" },
  compareLabel: { fontFamily: "Helvetica-Bold", fontSize: 6, textTransform: "uppercase", color: palette.muted },
  compareText: { marginTop: 2, fontSize: 7, lineHeight: 1.35, color: palette.ink },
  fix: { marginTop: 6, padding: 7, borderWidth: 1, borderColor: "#bfd3e9", borderRadius: 5, backgroundColor: palette.brandSoft, lineHeight: 1.4, color: "#234f7d" },
  faq: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: palette.border },
  faqQuestion: { fontFamily: "Helvetica-Bold", fontSize: 7.2, color: palette.brand },
  faqAnswer: { marginTop: 2, lineHeight: 1.4, color: palette.muted },
  tailoring: { padding: 12, borderWidth: 1, borderColor: "#dce3f3", borderRadius: 10, backgroundColor: palette.category, alignItems: "center" },
  tailoringTitle: { fontFamily: "Helvetica-Bold", fontSize: 10, textTransform: "uppercase", color: palette.ink },
  tailoringBody: { marginTop: 5, maxWidth: 300, textAlign: "center", lineHeight: 1.45, color: palette.muted },
  footer: { position: "absolute", left: 24, right: 24, bottom: 14, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#d7dce7", paddingTop: 5, fontSize: 6.5, color: "#8c94a3" },
});

function text(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/[\u2010-\u2015\u2212\u2192]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u00b7/g, "-");
}

function statusMeta(status: CheckResult["status"]) {
  if (status === "pass") return { label: "PASSED", color: palette.good, backgroundColor: palette.goodSoft, headline: "Great!" };
  if (status === "warning") return { label: "REVIEW", color: palette.warn, backgroundColor: palette.warnSoft, headline: "Heads up!" };
  if (status === "fail") return { label: "ISSUE", color: palette.bad, backgroundColor: palette.badSoft, headline: "Oh, no!" };
  return { label: "INFO", color: palette.brand, backgroundColor: palette.brandSoft, headline: "Good to know" };
}

function percentFromSummary(summary: string): number | null {
  const match = summary.match(/(\d{1,3})%/);
  return match ? Math.max(0, Math.min(100, Number(match[1]))) : null;
}

function ScoreOverview({ report }: { report: ResumeReport }) {
  const categories = report.categories.filter((category) => category.checks.length > 0);
  const issues = getReportFindingCount(report);
  return (
    <View style={styles.overview} wrap={false}>
      <View style={styles.overviewTop}>
        <View style={styles.overviewScore}>
          <Text style={styles.overviewScoreValue}>{report.overallScore}/100</Text>
          <Text style={styles.overviewScoreLabel}>Your Score</Text>
        </View>
        <View style={styles.overviewCopy}>
          <Text style={styles.overviewHeadline}>{text(report.summary.headline)}</Text>
          <Text style={styles.overviewNarrative}>{text(report.summary.narrative)}</Text>
          <Text style={styles.overviewIssues}>{formatFindingCount(issues)} across {categories.length} report sections</Text>
        </View>
      </View>
      <View style={styles.overviewCategories}>
        {categories.map((category) => (
          <View key={category.id} style={styles.overviewCategory}>
            <View style={styles.overviewCategoryRow}>
              <Text style={styles.overviewCategoryName}>{text(category.name)}</Text>
              <Text style={styles.overviewCategoryScore}>{category.score}%</Text>
            </View>
            <Text style={styles.overviewCategoryMeta}>{formatFindingCount(getCategoryFindingCount(category))}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Evidence({ check }: { check: CheckResult }) {
  const evidence = check.evidence ?? [];
  return (
    <>
      {evidence.map((item, index) => (
        <Text key={`${check.id}-evidence-${index}`} style={styles.evidence}>
          {text(item.text)}{item.note ? ` - ${text(item.note)}` : ""}
        </Text>
      ))}
    </>
  );
}

function Items({ check }: { check: CheckResult }) {
  return (
    <>
      {(check.items ?? []).map((item, index) => (
        <View key={`${check.id}-item-${index}`} style={styles.item} wrap={false}>
          {item.title ? <Text style={styles.itemTitle}>{text(item.title)}</Text> : null}
          {item.evidence ? <Text style={styles.itemBody}>{text(item.evidence)}</Text> : null}
          {item.question ? <Text style={styles.itemBody}>Recruiter question: {text(item.question)}</Text> : null}
          {item.compare ? (
            <View style={styles.compare}>
              <View style={styles.compareColumn}><Text style={styles.compareLabel}>Resume</Text><Text style={styles.compareText}>{text(item.compare.resume) || "Not found"}</Text></View>
              <View style={styles.compareColumn}><Text style={styles.compareLabel}>LinkedIn</Text><Text style={styles.compareText}>{text(item.compare.linkedin) || "Not found"}</Text></View>
            </View>
          ) : null}
          {item.fix ? <Text style={styles.fix}>How to fix: {text(item.fix)}</Text> : null}
        </View>
      ))}
    </>
  );
}

function CheckCard({ check }: { check: CheckResult }) {
  const meta = statusMeta(check.status);
  const findingCount = getCheckFindingCount(check);
  const parseRate = check.id === "ats_parse_rate" ? percentFromSummary(check.summary) : null;
  return (
    <View style={styles.check}>
      <View wrap={false}>
        <Text style={styles.checkTitle}>{text(check.title)}</Text>
        {check.detail ? <Text style={styles.detail}>{text(check.detail)}</Text> : null}
        <View style={styles.verdict}>
          <Text style={[styles.statusBadge, { color: meta.color, backgroundColor: meta.backgroundColor }]}>
            {findingCount > 0 ? `${meta.label} - ${findingCount} ${findingCount === 1 ? "FINDING" : "FINDINGS"}` : meta.label}
          </Text>
          <Text style={styles.verdictTitle}>{meta.headline}</Text>
          <Text style={styles.verdictSummary}>{text(check.summary)}</Text>
        </View>
        {parseRate != null ? <View style={styles.parseTrack}><View style={[styles.parseFill, { width: `${parseRate}%` }]} /></View> : null}
      </View>
      <Evidence check={check} />
      <Items check={check} />
      {check.fix ? <Text style={styles.fix}>Recommended fix: {text(check.fix)}</Text> : null}
      {check.suggestedRewrite ? <Text style={styles.fix}>Example: {text(check.suggestedRewrite)}</Text> : null}
      {check.faqs.map((faq, index) => (
        <View key={`${check.id}-faq-${index}`} style={styles.faq} wrap={false}>
          <Text style={styles.faqQuestion}>{text(faq.q)}</Text>
          <Text style={styles.faqAnswer}>{text(faq.a)}</Text>
        </View>
      ))}
    </View>
  );
}

function CategorySection({ category }: { category: CategoryReport }) {
  const findings = getCategoryFindingCount(category);
  return (
    <View style={styles.category} minPresenceAhead={90}>
      <View style={styles.categoryHeader}>
        <Text style={styles.categoryName}>{text(category.name)}</Text>
        <Text style={styles.issuePill}>{findings} issue{findings === 1 ? "" : "s"} found</Text>
      </View>
      {category.checks.map((check) => <CheckCard key={check.id} check={check} />)}
    </View>
  );
}

function ReportDocument({ report, filename }: { report: ResumeReport; filename?: string }) {
  const categories = report.categories.filter((category) => category.checks.length > 0);
  const generated = new Date(report.generatedAt).toLocaleDateString("en-IN", { dateStyle: "medium" });
  const jobMatchScore = report.jobMatch?.score ?? report.jdMatchScore;
  return (
    <Document title="Talent Launch Resume Checker Report" author="Talent Launch">
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.header} fixed>
          <Text style={styles.brand}>Talent Launch Resume Report</Text>
          <Text style={styles.meta}>{text(filename) || "Resume"} - {generated}</Text>
        </View>
        <ScoreOverview report={report} />
        {categories.map((category) => <CategorySection key={category.id} category={category} />)}
        <View style={styles.tailoring} wrap={false}>
          <Text style={styles.tailoringTitle}>Resume Tailoring</Text>
          <Text style={styles.tailoringBody}>
            {jobMatchScore != null
              ? `Current job-match score: ${Math.round(jobMatchScore)}%. Review missing evidence and keywords in the Talent Launch editor.`
              : "Add a target job in Talent Launch to compare required skills, missing evidence, and role-specific keywords."}
          </Text>
        </View>
        <View style={styles.footer} fixed>
          <Text>Scores are advisory and do not predict hiring outcomes.</Text>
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
