// On-demand integration check against the live Supabase project (service
// role; reads .env.local). Validates: app_users row exists, storage
// round-trip, signed URLs, and the usage_events rate limiter. Cleans up
// everything it creates. Run: npm run qa:db
// (Not part of `npm test` — it touches the real database.)
import { readFileSync } from "fs";
import { randomUUID } from "node:crypto";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
  if (m) process.env[m[1]] ??= m[2];
}

import { getSupabaseAdmin } from "../src/lib/supabase/admin";
import { storeResumeFile, signResumeUrl } from "../src/lib/resume-storage";
import { enforceDailyLimit } from "../src/lib/usage";

async function main() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Supabase admin client is not configured.");

  const userId = `test_integration_${randomUUID()}`;
  const { error: userError } = await supabase
    .from("app_users")
    .insert({ id: userId, email: `${userId}@integration.local` });
  if (userError) throw new Error(`Integration user setup failed: ${userError.message}`);

  let storagePath: string | null = null;
  try {
    const payload = new TextEncoder().encode("integration-test-resume-bytes");
    storagePath = await storeResumeFile(userId, "integration-test-resume.pdf", payload, "application/pdf");
    if (!storagePath) throw new Error("Resume storage upload failed.");
    console.log("storage path:", storagePath);

    const url = await signResumeUrl(storagePath, 120);
    if (!url) throw new Error("Signed resume URL creation failed.");
    const response = await fetch(url);
    const body = new Uint8Array(await response.arrayBuffer());
    const bytesMatch = response.ok && Buffer.from(body).equals(Buffer.from(payload));
    if (!bytesMatch) throw new Error(`Signed URL verification failed with status ${response.status}.`);
    console.log(`signed URL fetch: ${response.status}, bytes match: true`);

    const results: ("429" | null)[] = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await enforceDailyLimit(userId, "free", "resume_match");
      results.push(result ? "429" : null);
    }
    console.log("limiter calls 1-6:", results.map((result) => result ?? "ok").join(", "));
  } finally {
    if (storagePath) {
      const { error } = await supabase.storage.from("resumes").remove([storagePath]);
      console.log("storage cleanup:", error?.message ?? "done");
    }
    const { error: usageError, count } = await supabase
      .from("usage_events")
      .delete({ count: "exact" })
      .eq("user_id", userId);
    console.log("usage cleanup:", usageError?.message ?? `${count ?? 0} rows deleted`);

    const { error: userCleanupError } = await supabase.from("app_users").delete().eq("id", userId);
    console.log("integration user cleanup:", userCleanupError?.message ?? "done");
  }
}

main();
