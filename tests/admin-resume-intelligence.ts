import assert from "node:assert/strict";
import { buildAdminResumeAnalytics } from "../src/lib/admin-resume-analytics";

const report = (score: number, jdMatchScore: number | null, status: "fail" | "warning" | "pass") => ({
  overallScore: score,
  jdMatchScore,
  categories: [{
    id: "content",
    name: "Content",
    score,
    checks: [{ id: "quantify_impact", title: "Quantified Impact", status }],
  }],
});

const rows = [
  { user_id: "user_1", overall_score: 60, report: report(60, 55, "fail"), created_at: "2026-07-01T10:00:00Z" },
  { user_id: "user_1", overall_score: 80, report: report(80, 75, "warning"), created_at: "2026-07-02T10:00:00Z" },
  { user_id: "user_2", overall_score: 70, report: report(70, null, "pass"), created_at: "2026-07-03T10:00:00Z" },
];

const analytics = buildAdminResumeAnalytics(rows, ["resume_check", "resume_check", "resume_optimize"]);
assert.equal(analytics.totalReports, 3);
assert.equal(analytics.usersAnalyzed, 2);
assert.equal(analytics.averageScore, 70);
assert.equal(analytics.averageJobMatch, 65);
assert.equal(analytics.averageImprovement, 20);
assert.equal(analytics.improvedUsers, 1);
assert.equal(analytics.commonIssues[0]?.id, "quantify_impact");
assert.equal(analytics.commonIssues[0]?.count, 2);
assert.equal(analytics.categoryAverages[0]?.averageScore, 70);
assert.equal(analytics.featureUsage.find((item) => item.id === "resume_check")?.count, 2);

console.log("admin resume intelligence tests passed");
