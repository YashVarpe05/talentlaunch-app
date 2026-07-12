import assert from "node:assert/strict";
import { buildAdminPortfolioAnalytics } from "../src/lib/admin-portfolio-analytics";

const now = new Date().toISOString();
const analytics = buildAdminPortfolioAnalytics([
  { user_id: "user-1", overall_score: 60, seo_score: 70, accessibility_score: 80, analysis_json: { verification: { verifiedProjects: [{ sources: ["portfolio", "github"] }] }, recommendations: [{ title: "Add a clear contact action", priority: "critical" }] }, created_at: now },
  { user_id: "user-1", overall_score: 80, seo_score: 90, accessibility_score: 95, analysis_json: { verification: { verifiedProjects: [{ sources: ["portfolio", "github"] }, { sources: ["portfolio"] }] }, recommendations: [{ title: "Complete page metadata", priority: "high" }] }, created_at: now },
  { user_id: "user-2", overall_score: 50, seo_score: 55, accessibility_score: 65, analysis_json: { verification: { verifiedProjects: [] }, recommendations: [{ title: "Add a clear contact action", priority: "critical" }] }, created_at: now },
], 10);

assert.equal(analytics.ready, true);
assert.equal(analytics.totalAnalyses, 3);
assert.equal(analytics.usersAnalyzed, 2);
assert.equal(analytics.completionRate, 20);
assert.equal(analytics.averageScore, 65);
assert.equal(analytics.averageSeo, 72.5);
assert.equal(analytics.averageAccessibility, 80);
assert.equal(analytics.averageVerifiedProjects, 0.5);
assert.equal(analytics.commonIssues[0]?.label, "Add a clear contact action");
assert.equal(analytics.commonIssues[0]?.count, 2);

console.log("admin portfolio analytics tests passed");
