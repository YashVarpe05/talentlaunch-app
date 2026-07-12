import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseCareerGuidanceIntake } from "../src/lib/career-guidance";

const valid = parseCareerGuidanceIntake({
  targetRole: "Frontend Developer",
  experienceLevel: "fresher",
  focusAreas: ["resume", "linkedin", "resume", "unsupported"],
  currentChallenge: "I need a practical roadmap for stronger applications.",
  timezone: "Asia/Kolkata",
});
assert.equal(valid.ok, true);
if (valid.ok) assert.deepEqual(valid.value.focusAreas, ["resume", "linkedin"]);

assert.deepEqual(parseCareerGuidanceIntake({}), { ok: false, error: "Enter the role or career direction you want to discuss." });
assert.equal(parseCareerGuidanceIntake({
  targetRole: "Engineer",
  experienceLevel: "fresher",
  focusAreas: ["resume"],
  currentChallenge: "Too short",
  timezone: "invalid timezone",
}).ok, false);

const migration = readFileSync("supabase/migrations/20260712070000_career_launch_guidance.sql", "utf8");
assert.match(migration, /create table if not exists public\.career_guidance_bookings/);
assert.match(migration, /career_launch_call[^\n]+50000/);
assert.match(migration, /enable row level security/);

console.log("career guidance tests passed");
