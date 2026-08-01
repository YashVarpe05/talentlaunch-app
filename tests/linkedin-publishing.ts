import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  linkedinOAuthScopesForIntent,
  parseLinkedInGrantedScopes,
  parseLinkedInOAuthIntent,
  parseLinkedInOidcProfile,
  validateLinkedInPostContent,
} from "../src/lib/linkedin-publishing";

assert.equal(parseLinkedInOAuthIntent("identity"), "identity");
assert.equal(parseLinkedInOAuthIntent("publishing"), "publishing");
assert.equal(parseLinkedInOAuthIntent("unknown"), null);
assert.deepEqual(linkedinOAuthScopesForIntent("identity"), ["openid", "profile"]);
assert.deepEqual(
  linkedinOAuthScopesForIntent("publishing"),
  ["openid", "profile", "w_member_social"],
);
assert.equal(
  linkedinOAuthScopesForIntent("identity").includes("w_member_social"),
  false,
  "photo-only connection must not request permission to publish",
);
assert.deepEqual(
  parseLinkedInGrantedScopes("profile%20openid%20w_member_social"),
  ["openid", "profile", "w_member_social"],
);
assert.deepEqual(
  parseLinkedInGrantedScopes("openid+profile+profile"),
  ["openid", "profile"],
);
assert.deepEqual(
  parseLinkedInGrantedScopes("profile,openid,w_member_social"),
  ["openid", "profile", "w_member_social"],
);
assert.deepEqual(parseLinkedInGrantedScopes("openid%ZZprofile"), []);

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

const scopeMigration = readFileSync("supabase/migrations/20260726030813_linkedin_oauth_least_privilege.sql", "utf8");
assert.match(scopeMigration, /add column if not exists granted_scopes text\[\]/);
assert.match(scopeMigration, /array\['openid', 'profile', 'w_member_social'\]::text\[\]/);
assert.match(scopeMigration, /alter column granted_scopes set not null/);
assert.match(scopeMigration, /granted_scopes @> array\['openid', 'profile'\]::text\[\]/);
assert.match(scopeMigration, /granted_scopes <@ array\['openid', 'profile', 'w_member_social'\]::text\[\]/);
assert.doesNotMatch(
  scopeMigration,
  /(?:alter column granted_scopes set default|granted_scopes text\[\][^;\n]*default)/i,
  "the historical publishing backfill must never become the default for new OAuth grants",
);
const schema = readFileSync("supabase/schema.sql", "utf8");
assert.match(schema, /linkedin_integrations_granted_scopes_check/);
assert.match(schema, /granted_scopes @> array\['openid', 'profile'\]::text\[\]/);
assert.match(schema, /granted_scopes <@ array\['openid', 'profile', 'w_member_social'\]::text\[\]/);
const adminHealth = readFileSync("src/lib/admin-health.ts", "utf8");
assert.match(adminHealth, /linkedin_integrations: "20260712073000_linkedin_content_publishing\.sql"/);
assert.match(adminHealth, /granted_scopes: "20260726030813_linkedin_oauth_least_privilege\.sql"/);
assert.match(adminHealth, /migrationForTableFailure/);

const oauth = readFileSync("src/lib/linkedin-publishing.ts", "utf8");
assert.match(oauth, /identity: "openid profile"/);
assert.match(oauth, /openid profile w_member_social/);
assert.match(oauth, /encryptToken\(integration\.token\)/);
assert.match(oauth, /granted_scopes: integration\.grantedScopes/);
assert.match(oauth, /getLinkedInConnectionCapabilities/);
assert.match(oauth, /getLinkedInIntegration\(userId, "identity"\)/);
assert.match(oauth, /getLinkedInIntegration\(userId, "publishing"\)/);
assert.match(oauth, /isMissingGrantedScopesColumn\(error\)/);
assert.match(oauth, /hasLinkedInScopes\(integration\.grantedScopes, "publishing"\)/);
assert.match(oauth, /https:\/\/api\.linkedin\.com\/v2\/userinfo/);
assert.match(oauth, /redirect: "error"/);
assert.match(oauth, /AbortSignal\.timeout\(10_000\)/);
assert.match(oauth, /readBoundedResponseText\(profileResponse, MAX_LINKEDIN_USERINFO_BYTES\)/);
assert.match(oauth, /profile\.memberId === integration\.memberId/);
assert.doesNotMatch(oauth, /linkedin\.com\/login.*password/i);

const connectRoute = readFileSync("src/app/api/linkedin/connect/route.ts", "utf8");
assert.match(connectRoute, /li_oauth_intent/);
assert.match(connectRoute, /linkedinAuthorizationUrl\(state, callback, intent\)/);
assert.match(connectRoute, /intent === "identity" && capabilities\.publishing/);
assert.match(connectRoute, /linkedinConnected=publishing/);
assert.ok(
  connectRoute.indexOf('if (intent === "identity" && capabilities.publishing)') < connectRoute.indexOf("linkedinAuthorizationUrl(state, callback, intent)"),
  "an existing broader grant must short-circuit before an identity-only OAuth flow can downgrade it",
);

const callbackRoute = readFileSync("src/app/api/linkedin/callback/route.ts", "utf8");
assert.match(callbackRoute, /intentCookie \? parseLinkedInOAuthIntent\(intentCookie\.value\) : "publishing"/);
assert.match(callbackRoute, /\["li_oauth_state", "li_oauth_user", "li_oauth_intent"\]/);
assert.match(callbackRoute, /exchangeLinkedInCode\(code, await linkedinCallbackUrl\(req\.url\), intent\)/);
assert.match(callbackRoute, /linkedinConnected=\$\{intent\}/);

const contentStudio = readFileSync("src/components/linkedin/linkedin-content-studio.tsx", "utf8");
assert.match(contentStudio, /\/api\/linkedin\/connect\?intent=publishing/);
assert.match(contentStudio, /Disconnect LinkedIn/);
assert.match(contentStudio, /onDisconnected\?\.\(\)/, "disconnecting the shared grant must update the photo-connection UI");
assert.match(contentStudio, /payload\?\.disconnected !== true/);
const disconnectRoute = readFileSync("src/app/api/linkedin/disconnect/route.ts", "utf8");
assert.match(disconnectRoute, /disconnected\s*\?[\s\S]*disconnected: true[\s\S]*status: 503/);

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
