import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  parseLinkedInOidcProfile,
  validateLinkedInPostContent,
} from "../src/lib/linkedin-publishing";

assert.deepEqual(validateLinkedInPostContent("short"), { ok: false, error: "Write at least 20 characters before saving a post." });
const valid = validateLinkedInPostContent("A grounded project lesson with real technical evidence.   \n\nNext step.");
assert.equal(valid.ok, true);
if (valid.ok) assert.equal(valid.content, "A grounded project lesson with real technical evidence.\n\nNext step.");
assert.equal(validateLinkedInPostContent("x".repeat(3_001)).ok, false);

assert.deepEqual(
  parseLinkedInOidcProfile({
    sub: "member-123",
    name: "  Avery   Morgan  ",
    picture: "https://media.licdn.com/dms/image/profile-displayphoto-shrink_100_100/example",
  }),
  {
    memberId: "member-123",
    name: "Avery Morgan",
    pictureUrl: "https://media.licdn.com/dms/image/profile-displayphoto-shrink_100_100/example",
  },
);
assert.equal(parseLinkedInOidcProfile({ name: "Missing subject" }), null);
assert.equal(
  parseLinkedInOidcProfile({ sub: "member-123", picture: `https://media.licdn.com/${"x".repeat(2_048)}` })?.pictureUrl,
  null,
  "oversized signed asset URLs must be discarded rather than truncated",
);

const migration = readFileSync("supabase/migrations/20260712073000_linkedin_content_publishing.sql", "utf8");
assert.match(migration, /linkedin_integrations/);
assert.match(migration, /linkedin_content_posts_due_idx/);
assert.match(migration, /approved_at is not null/);
assert.match(migration, /enable row level security/g);

const oauth = readFileSync("src/lib/linkedin-publishing.ts", "utf8");
assert.match(oauth, /openid profile w_member_social/);
assert.match(oauth, /encryptToken\(integration\.token\)/);
assert.match(oauth, /https:\/\/api\.linkedin\.com\/v2\/userinfo/);
assert.match(oauth, /redirect: "error"/);
assert.match(oauth, /AbortSignal\.timeout\(10_000\)/);
assert.match(oauth, /readBoundedResponseText\(profileResponse, MAX_LINKEDIN_USERINFO_BYTES\)/);
assert.match(oauth, /profile\.memberId === integration\.memberId/);
assert.doesNotMatch(oauth, /linkedin\.com\/login.*password/i);

const media = readFileSync("src/lib/linkedin-media.ts", "utf8");
assert.match(media, /assertSafeOutboundUrl/);
assert.match(media, /LINKEDIN_PROFILE_PICTURE_HOST/);
assert.match(media, /redirect: "manual"/);
assert.match(media, /MAX_LINKEDIN_MEDIA_REDIRECTS = 2/);
assert.match(media, /AbortSignal\.timeout\(LINKEDIN_MEDIA_FETCH_TIMEOUT_MS\)/);
assert.match(media, /readBoundedLinkedInMedia\(response\)/);
assert.doesNotMatch(
  media,
  /Authorization/,
  "the bearer token must never be sent to LinkedIn's image CDN",
);

for (const route of [
  "src/app/api/linkedin/connect/route.ts",
  "src/app/api/linkedin/posts/route.ts",
  "src/app/api/linkedin/posts/[id]/route.ts",
]) {
  assert.match(readFileSync(route, "utf8"), /requireFeature\("linkedin", req\)/, `${route} must enforce the paid LinkedIn feature server-side`);
}

console.log("LinkedIn publishing tests passed");
