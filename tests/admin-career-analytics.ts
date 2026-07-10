import assert from "node:assert/strict";
import { buildAdminCareerAnalytics } from "../src/lib/admin-career-analytics";

const rows = [
  { user_id: "user-1", target_role: "Backend Developer", career_score: 60, skill_gaps: [{ skill: "Docker" }, { skill: "Testing" }], recommended_skills: ["Docker", "Testing"], project_recommendations: [{ title: "API Monitor" }], created_at: "2026-07-01T10:00:00Z" },
  { user_id: "user-1", target_role: "Backend Developer", career_score: 75, skill_gaps: [{ skill: "Testing" }], recommended_skills: ["Testing"], project_recommendations: [{ title: "API Monitor" }], created_at: "2026-07-08T10:00:00Z" },
  { user_id: "user-2", target_role: "Frontend Developer", career_score: 80, skill_gaps: [{ skill: "Accessibility" }], recommended_skills: ["Accessibility"], project_recommendations: [{ title: "Accessible Dashboard" }], created_at: "2026-07-09T10:00:00Z" },
];

const analytics = buildAdminCareerAnalytics(rows);
assert.equal(analytics.ready, true);
assert.equal(analytics.totalSnapshots, 3);
assert.equal(analytics.usersAnalyzed, 2);
assert.equal(analytics.averageCareerScore, 71.7);
assert.equal(analytics.averageProgress, 15);
assert.equal(analytics.requestedRoles[0]?.label, "Backend Developer");
assert.equal(analytics.commonGaps[0]?.label, "Testing");
assert.equal(analytics.recommendedSkills[0]?.count, 2);
assert.equal(analytics.projectTrends[0]?.label, "API Monitor");

console.log("admin career analytics tests passed");
