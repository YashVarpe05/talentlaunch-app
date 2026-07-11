import assert from "node:assert/strict";
import { productEventProperties, retryDelaySeconds } from "../src/lib/domain-event-worker";

assert.equal(retryDelaySeconds(1), 15);
assert.equal(retryDelaySeconds(2), 30);
assert.equal(retryDelaySeconds(20), 3_600);

const properties = productEventProperties({
  id: "event-id",
  event_type: "resume.version.activated",
  event_version: 1,
  source: "talentlaunch.resume",
  occurred_at: "2026-07-11T00:00:00.000Z",
  aggregate_type: "resume",
  aggregate_id: "resume-id",
  aggregate_version: 2,
  user_id: "user-id",
  attempt_count: 1,
});
assert.equal(properties.$insert_id, "event-id");
assert.equal("user_id" in properties, false);
assert.equal("payload" in properties, false);

console.log("background worker tests passed");
