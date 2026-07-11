import assert from "node:assert/strict";
import { PROJECT_TEMPLATES } from "../src/lib/projects";
import {
  ensureFreeProjectUnlock,
  getProjectUnlockStatus,
  listProjectUnlockStatuses,
  setDevProjectUnlockPriceForTests,
} from "../src/lib/project-unlocks";

const template = PROJECT_TEMPLATES[0];

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

async function main() {
  setDevProjectUnlockPriceForTests(0);
  let status = await getProjectUnlockStatus("user_free", template);
  assert.equal(status.requiresUnlock, true);
  assert.equal(status.unlocked, false);
  assert.equal(status.amount, 0);

  const freeUnlock = await ensureFreeProjectUnlock("user_free", template);
  assert.equal(freeUnlock.ok, true);
  status = await getProjectUnlockStatus("user_free", template);
  assert.equal(status.unlocked, true);
  const statuses = await listProjectUnlockStatuses("user_free", PROJECT_TEMPLATES.slice(0, 3));
  assert.equal(statuses.get(template.id)?.unlocked, true);
  assert.equal(statuses.size, 3);

  setDevProjectUnlockPriceForTests(49900);
  status = await getProjectUnlockStatus("user_paid", template);
  assert.equal(status.unlocked, false);
  assert.equal(status.amount, 49900);

  const paidAttempt = await ensureFreeProjectUnlock("user_paid", template);
  assert.equal(paidAttempt.ok, false);
  if (!paidAttempt.ok) {
    assert.equal(paidAttempt.status.amount, 49900);
  }

  console.log("project unlock tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
