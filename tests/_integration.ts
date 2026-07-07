// On-demand integration check against the live Supabase project (service
// role; reads .env.local). Validates: app_users row exists, storage
// round-trip, signed URLs, and the usage_events rate limiter. Cleans up
// everything it creates. Run: npm run qa:db
// (Not part of `npm test` — it touches the real database.)
import { readFileSync } from "fs";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
  if (m) process.env[m[1]] ??= m[2];
}

import { getSupabaseAdmin } from "../src/lib/supabase/admin";
import { storeResumeFile, signResumeUrl } from "../src/lib/resume-storage";
import { enforceDailyLimit } from "../src/lib/usage";

async function main() {
  const supabase = getSupabaseAdmin()!;

  // 1. Real user present? (from the first sign-in)
  const { data: users } = await supabase.from("app_users").select("id, email, current_plan").limit(3);
  console.log("app_users:", users?.length ? users : "EMPTY — sign-in hasn't created a row yet");
  const userId = users?.[0]?.id ?? "test_user_integration";
  let createdFakeUser = false;
  if (!users?.length) {
    await supabase.from("app_users").insert({ id: userId, email: "test@integration.local" });
    createdFakeUser = true;
  }

  // 2. Storage round-trip
  const payload = new TextEncoder().encode("integration-test-resume-bytes");
  const path = await storeResumeFile(userId, "integration test résumé.pdf", payload, "application/pdf");
  console.log("storage path:", path ?? "FAILED");
  if (path) {
    const url = await signResumeUrl(path, 120);
    if (url) {
      const res = await fetch(url);
      const body = new Uint8Array(await res.arrayBuffer());
      const match = res.ok && Buffer.from(body).equals(Buffer.from(payload));
      console.log(`signed URL fetch: ${res.status}, bytes match: ${match}`);
    } else {
      console.log("signed URL: FAILED");
    }
    await supabase.storage.from("resumes").remove([path]);
    console.log("storage cleanup: done");
  }

  // 3. Rate limiter (free plan: 5/day on resume_match)
  const results: (string | null)[] = [];
  for (let i = 0; i < 6; i++) {
    const r = await enforceDailyLimit(userId, "free", "resume_match");
    results.push(r ? `429` : null);
  }
  console.log("limiter calls 1-6:", results.map((r) => r ?? "ok").join(", "));
  const { error: cleanupErr, count } = await supabase
    .from("usage_events")
    .delete({ count: "exact" })
    .eq("user_id", userId)
    .eq("feature", "resume_match");
  console.log("usage cleanup:", cleanupErr ? cleanupErr.message : `${count} rows deleted`);

  if (createdFakeUser) {
    await supabase.from("app_users").delete().eq("id", userId);
    console.log("fake user cleanup: done");
  }
}

main();
