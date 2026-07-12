import assert from "node:assert/strict";
import { buildAdminLinkedInAnalytics } from "../src/lib/admin-linkedin-analytics";

const analytics = buildAdminLinkedInAnalytics([
  {
    user_id: "user-1",
    branding_score: 70,
    seo_score: 60,
    completeness_score: 80,
    intelligence: { missingSections: ["featured", "recommendations"], recommendations: [{ title: "Strengthen the headline", priority: "high" }] },
    created_at: new Date().toISOString(),
  },
  {
    user_id: "user-2",
    branding_score: 90,
    seo_score: 80,
    completeness_score: 60,
    intelligence: { missingSections: ["featured"], recommendations: [{ title: "Strengthen the headline", priority: "medium" }] },
    created_at: new Date().toISOString(),
  },
], 10, 4);

assert.equal(analytics.ready, true);
assert.equal(analytics.totalAudits, 2);
assert.equal(analytics.usersAnalyzed, 2);
assert.equal(analytics.connectionRate, 40);
assert.equal(analytics.averageBranding, 80);
assert.equal(analytics.averageSeo, 70);
assert.equal(analytics.averageCompletion, 70);
assert.equal(analytics.commonMissingSections[0]?.label, "Featured");
assert.equal(analytics.commonMissingSections[0]?.count, 2);
assert.equal(analytics.commonBrandingIssues[0]?.count, 2);

console.log("admin LinkedIn analytics tests passed");
