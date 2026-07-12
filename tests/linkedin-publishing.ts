import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { validateLinkedInPostContent } from "../src/lib/linkedin-publishing";

assert.deepEqual(validateLinkedInPostContent("short"), { ok: false, error: "Write at least 20 characters before saving a post." });
const valid = validateLinkedInPostContent("A grounded project lesson with real technical evidence.   \n\nNext step.");
assert.equal(valid.ok, true);
if (valid.ok) assert.equal(valid.content, "A grounded project lesson with real technical evidence.\n\nNext step.");
assert.equal(validateLinkedInPostContent("x".repeat(3_001)).ok, false);

const migration = readFileSync("supabase/migrations/20260712073000_linkedin_content_publishing.sql", "utf8");
assert.match(migration, /linkedin_integrations/);
assert.match(migration, /linkedin_content_posts_due_idx/);
assert.match(migration, /approved_at is not null/);
assert.match(migration, /enable row level security/g);

const oauth = readFileSync("src/lib/linkedin-publishing.ts", "utf8");
assert.match(oauth, /openid profile w_member_social/);
assert.match(oauth, /encryptToken\(integration\.token\)/);
assert.doesNotMatch(oauth, /linkedin\.com\/login.*password/i);

for (const route of [
  "src/app/api/linkedin/connect/route.ts",
  "src/app/api/linkedin/posts/route.ts",
  "src/app/api/linkedin/posts/[id]/route.ts",
]) {
  assert.match(readFileSync(route, "utf8"), /requireFeature\("linkedin", req\)/, `${route} must enforce the paid LinkedIn feature server-side`);
}

console.log("LinkedIn publishing tests passed");
