import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifiedPrimaryContactFromUser } from "../src/lib/server-auth";
import {
  classifyTransactionalEmailHttpStatus,
  sendTransactionalEmail,
} from "../src/lib/transactional-email";

const primary = {
  id: "email_primary",
  emailAddress: "Primary@Example.com",
  verification: { status: "verified" },
};
const secondary = {
  id: "email_secondary",
  emailAddress: "secondary@example.com",
  verification: { status: "verified" },
};

assert.deepEqual(
  verifiedPrimaryContactFromUser({
    primaryEmailAddressId: primary.id,
    emailAddresses: [secondary, primary],
    firstName: "Avery",
    lastName: "Morgan",
  }),
  { email: "primary@example.com", name: "Avery Morgan" },
);
assert.equal(
  verifiedPrimaryContactFromUser({
    primaryEmailAddressId: "missing_primary",
    emailAddresses: [secondary],
    firstName: "Avery",
    lastName: "Morgan",
  }),
  null,
  "A verified secondary address must not replace a missing primary address.",
);
assert.equal(
  verifiedPrimaryContactFromUser({
    primaryEmailAddressId: primary.id,
    emailAddresses: [{ ...primary, verification: { status: "unverified" } }],
  }),
  null,
  "The live primary address must be verified.",
);
assert.equal(
  verifiedPrimaryContactFromUser({
    primaryEmailAddressId: null,
    emailAddresses: [secondary],
  }),
  null,
  "A primary email ID is required.",
);

const source = fs.readFileSync(
  path.join(process.cwd(), "src/lib/transactional-email.ts"),
  "utf8",
);
assert.match(source, /"Idempotency-Key": idempotencyKey/);
assert.match(source, /status:\s*"ambiguous"/);
assert.doesNotMatch(source, /status:\s*"failed",\s*\n\s*message:\s*error instanceof Error/);
assert.equal(classifyTransactionalEmailHttpStatus(202), "delivered");
assert.equal(classifyTransactionalEmailHttpStatus(400), "failed");
assert.equal(classifyTransactionalEmailHttpStatus(429), "failed");
assert.equal(classifyTransactionalEmailHttpStatus(500), "ambiguous");
assert.equal(classifyTransactionalEmailHttpStatus(503), "ambiguous");

void (async () => {
  const invalidKey = await sendTransactionalEmail({
    to: "primary@example.com",
    subject: "Checklist",
    text: "Checklist body",
    idempotencyKey: "unsafe key",
  });
  assert.equal(invalidKey.status, "failed");
  assert.match(invalidKey.message, /idempotency key is invalid/i);

  console.log("transactional email security tests passed");
})();
