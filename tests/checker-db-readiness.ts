import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  checkResumeCheckerDbReadiness,
  formatResumeCheckerReadiness,
  type ReadinessClient,
} from "../src/lib/checker-db-readiness";
import { isMissingSchemaError, isMissingStorageBucketError } from "../src/lib/supabase-errors";

type ErrorMap = Record<string, { code?: string; message?: string } | null>;

function fakeClient(
  tableErrors: ErrorMap,
  bucketErrors: ErrorMap,
  architecture: { data?: boolean; error?: { code?: string; message?: string } | null } = { data: true },
): ReadinessClient {
  return {
    async rpc() {
      return { data: architecture.data ?? null, error: architecture.error ?? null };
    },
    from(table: string) {
      return {
        select() {
          return {
            async limit() {
              return { error: tableErrors[table] ?? null };
            },
          };
        },
      };
    },
    storage: {
      async getBucket(bucket: string) {
        return { error: bucketErrors[bucket] ?? null };
      },
    },
  };
}

function check(name: string, condition: unknown) {
  assert.ok(condition, name);
}

check("PGRST205 is schema missing", isMissingSchemaError({ code: "PGRST205", message: "schema cache miss" }));
check("PGRST202 is function missing", isMissingSchemaError({ code: "PGRST202", message: "function not found" }));
check("NoSuchBucket is bucket missing", isMissingStorageBucketError({ code: "NoSuchBucket", message: "not found" }));
const baseResumeMigration = readFileSync("supabase/migrations/20260709143000_base_resume_enrichment.sql", "utf8");
check("base resume migration creates table idempotently", baseResumeMigration.includes("create table if not exists public.base_resumes"));
check("base resume migration keeps server-only grants", baseResumeMigration.includes("revoke all on table public.base_resumes from anon, authenticated"));
check("base resume migration enables RLS", baseResumeMigration.includes("alter table public.base_resumes enable row level security"));

async function main() {
  const ready = await checkResumeCheckerDbReadiness(fakeClient({}, {}));
  check("ready state is ok", ready.ok);
  check("ready formatter says OK", formatResumeCheckerReadiness(ready).includes("OK"));

  const missingHealth = await checkResumeCheckerDbReadiness(fakeClient({}, {}, {
    error: { code: "PGRST202", message: "Could not find public.resume_architecture_ready in the schema cache" },
  }));
  check("missing architecture health function is not ready", !missingHealth.ok && missingHealth.architecture.status === "missing");

  const missing = await checkResumeCheckerDbReadiness(
    fakeClient(
      {
        resume_checker_reports: {
          code: "PGRST205",
          message: "Could not find the table 'public.resume_checker_reports' in the schema cache",
        },
      },
      {
        resumes: { code: "NoSuchBucket", message: "Bucket not found" },
      },
      { data: false },
    ),
  );
  check("missing state is not ok", !missing.ok);
  check("missing report table is listed", missing.missingTables.includes("resume_checker_reports"));
  check("missing resumes bucket is listed", missing.missingBuckets.includes("resumes"));
check("formatter includes migration path", formatResumeCheckerReadiness(missing).includes("20260709090000_resume_checker_reports.sql"));
check("formatter includes base resume migration path", formatResumeCheckerReadiness(missing).includes("20260709143000_base_resume_enrichment.sql"));
check("formatter includes interview migration path", formatResumeCheckerReadiness(missing).includes("20260709130000_resume_interview_sessions.sql"));
check("formatter includes architecture migration path", formatResumeCheckerReadiness(missing).includes("20260711103000_resume_architecture_hardening.sql"));
check("formatter includes schema reload SQL", formatResumeCheckerReadiness(missing).includes("notify pgrst, 'reload schema';"));
check("formatter includes notification queue SQL", formatResumeCheckerReadiness(missing).includes("select pg_notification_queue_usage();"));

const inaccessible = await checkResumeCheckerDbReadiness(
    fakeClient({ app_users: { code: "42501", message: "permission denied for table app_users" } }, {}, { data: false }),
  );
  check("permission error is inaccessible", inaccessible.inaccessibleTables.includes("app_users"));

  console.log("checker db readiness tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
