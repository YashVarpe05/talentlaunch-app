import assert from "node:assert/strict";

import {
  assertSupabaseQaTarget,
  supabaseProjectRef,
  TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF,
} from "../scripts/supabase-qa-target";

const stagingRef = "gbjdapqmgkickxfiebir";
const stagingUrl = `https://${stagingRef}.supabase.co`;

assert.equal(supabaseProjectRef(stagingUrl), stagingRef);
assert.equal(supabaseProjectRef(`${stagingUrl}/`), stagingRef);
assert.equal(assertSupabaseQaTarget(stagingUrl, stagingRef), stagingRef);

assert.throws(
  () => assertSupabaseQaTarget(stagingUrl, undefined),
  /SUPABASE_QA_PROJECT_REF must be an explicit/,
);
assert.throws(
  () => assertSupabaseQaTarget(stagingUrl, "aaaaaaaaaaaaaaaaaaaa"),
  /Supabase QA target mismatch/,
);
assert.throws(
  () =>
    assertSupabaseQaTarget(
      `https://${TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`,
      TALENTLAUNCH_PRODUCTION_SUPABASE_PROJECT_REF,
    ),
  /Live QA is blocked for the production Supabase project/,
);
assert.throws(() => supabaseProjectRef("not-a-url"), /canonical/);
assert.throws(() => supabaseProjectRef(`http://${stagingRef}.supabase.co`), /canonical/);
assert.throws(() => supabaseProjectRef(`${stagingUrl}/rest/v1`), /canonical/);
assert.throws(() => supabaseProjectRef(`${stagingUrl}?unsafe=true`), /canonical/);

console.log("Supabase QA target tests passed");
