import {
  isMissingSchemaError,
  isMissingStorageBucketError,
  type SupabaseLikeError,
} from "./supabase-errors";

export const RESUME_CHECKER_MIGRATION_PATH =
  "supabase/migrations/20260709090000_resume_checker_reports.sql";
export const RESUME_INTERVIEW_MIGRATION_PATH =
  "supabase/migrations/20260709130000_resume_interview_sessions.sql";
export const BASE_RESUME_MIGRATION_PATH =
  "supabase/migrations/20260709143000_base_resume_enrichment.sql";
export const RESUME_FOUNDATION_MIGRATION_PATH =
  "supabase/migrations/20260710070847_resume_foundation.sql";
export const RESUME_PARSER_MIGRATION_PATH =
  "supabase/migrations/20260710081235_resume_parser_engine.sql";
export const RESUME_INTELLIGENCE_MIGRATION_PATH =
  "supabase/migrations/20260710091415_resume_intelligence_engine.sql";
export const RESUME_ARCHITECTURE_MIGRATION_PATH =
  "supabase/migrations/20260711103000_resume_architecture_hardening.sql";

export const POSTGREST_SCHEMA_RELOAD_SQL = "notify pgrst, 'reload schema';";
export const POSTGREST_NOTIFICATION_QUEUE_SQL = "select pg_notification_queue_usage();";

const REQUIRED_CHECKER_TABLES = [
  {
    table: "app_users",
    column: "id",
    purpose: "links checker reports to signed-in users",
  },
  {
    table: "resume_checker_reports",
    column: "id",
    purpose: "stores checker report JSON, drafts, scores, and PDF paths",
  },
  {
    table: "base_resumes",
    column: "id",
    purpose: "stores the user's current Base Resume, versions, extracted links, and enrichment scans",
  },
  {
    table: "resume_interview_sessions",
    column: "id",
    purpose: "stores typed interview simulation sessions and final readiness reports",
  },
  {
    table: "resume_versions",
    column: "id",
    purpose: "stores immutable canonical Resume JSON versions",
  },
  {
    table: "resume_files",
    column: "id",
    purpose: "stores private source-file metadata and security status",
  },
  {
    table: "resume_upload_sessions",
    column: "id",
    purpose: "stores bounded, expiring resume upload sessions",
  },
  {
    table: "career_timeline_events",
    column: "id",
    purpose: "stores the user-visible resume timeline",
  },
  {
    table: "domain_event_outbox",
    column: "id",
    purpose: "stores transactional Resume domain events",
  },
  {
    table: "resume_audit_log",
    column: "id",
    purpose: "stores security-sensitive Resume actions without document content",
  },
  {
    table: "resume_parse_results",
    column: "id",
    purpose: "stores immutable parser confidence, provenance, entities, timeline, and DIR artifacts",
  },
  {
    table: "resume_intelligence_analyses",
    column: "analysis_id",
    purpose: "stores immutable fixed-methodology scores, factors, findings, and recommendations",
  },
] as const;

const REQUIRED_CHECKER_BUCKETS = [
  {
    bucket: "resumes",
    purpose: "stores exported private checker report PDFs",
  },
] as const;

type ReadinessStatus = "ok" | "missing" | "inaccessible";

type ReadinessCheck = {
  name: string;
  purpose: string;
  status: ReadinessStatus;
  code: string | null;
  message: string | null;
};

export type ResumeCheckerDbReadiness = {
  ok: boolean;
  architecture: ReadinessCheck;
  tables: ReadinessCheck[];
  buckets: ReadinessCheck[];
  missingTables: string[];
  inaccessibleTables: string[];
  missingBuckets: string[];
  inaccessibleBuckets: string[];
  message: string;
};

type QueryResult = { data?: unknown; error: SupabaseLikeError };

export type ReadinessClient = {
  rpc(functionName: string): Promise<QueryResult>;
  from(table: string): {
    select(column: string): {
      limit(count: number): Promise<QueryResult>;
    };
  };
  storage: {
    getBucket(bucket: string): Promise<QueryResult>;
  };
};

function checkFromError(
  name: string,
  purpose: string,
  error: SupabaseLikeError,
  missing: (error: SupabaseLikeError) => boolean,
): ReadinessCheck {
  if (!error) {
    return { name, purpose, status: "ok", code: null, message: null };
  }
  return {
    name,
    purpose,
    status: missing(error) ? "missing" : "inaccessible",
    code: error.code ?? null,
    message: error.message ?? null,
  };
}

export async function checkResumeCheckerDbReadiness(
  supabase: ReadinessClient,
): Promise<ResumeCheckerDbReadiness> {
  const health = await supabase.rpc("resume_architecture_ready");
  const architecture = health.error
    ? checkFromError("resume_architecture_ready", "verifies Resume tables, profile synchronization, and private storage", health.error, isMissingSchemaError)
    : health.data === true
      ? { name: "resume_architecture_ready", purpose: "verifies Resume tables, profile synchronization, and private storage", status: "ok" as const, code: null, message: null }
      : { name: "resume_architecture_ready", purpose: "verifies Resume tables, profile synchronization, and private storage", status: "missing" as const, code: "ARCHITECTURE_INCOMPLETE", message: "The Resume architecture health check returned false." };

  const tables = architecture.status === "ok"
    ? REQUIRED_CHECKER_TABLES.map(({ table, purpose }) => ({ name: table, purpose, status: "ok" as const, code: null, message: null }))
    : await Promise.all(
        REQUIRED_CHECKER_TABLES.map(async ({ table, column, purpose }) => {
          const { error } = await supabase
            .from(table)
            .select(column)
            .limit(1);
          return checkFromError(table, purpose, error, isMissingSchemaError);
        }),
      );

  const buckets = architecture.status === "ok"
    ? REQUIRED_CHECKER_BUCKETS.map(({ bucket, purpose }) => ({ name: bucket, purpose, status: "ok" as const, code: null, message: null }))
    : await Promise.all(
        REQUIRED_CHECKER_BUCKETS.map(async ({ bucket, purpose }) => {
          const { error } = await supabase.storage.getBucket(bucket);
          return checkFromError(bucket, purpose, error, isMissingStorageBucketError);
        }),
      );

  const missingTables = tables.filter((check) => check.status === "missing").map((check) => check.name);
  const inaccessibleTables = tables.filter((check) => check.status === "inaccessible").map((check) => check.name);
  const missingBuckets = buckets.filter((check) => check.status === "missing").map((check) => check.name);
  const inaccessibleBuckets = buckets.filter((check) => check.status === "inaccessible").map((check) => check.name);
  const ok =
    architecture.status === "ok" &&
    missingTables.length === 0 &&
    inaccessibleTables.length === 0 &&
    missingBuckets.length === 0 &&
    inaccessibleBuckets.length === 0;

  return {
    ok,
    architecture,
    tables,
    buckets,
    missingTables,
    inaccessibleTables,
    missingBuckets,
    inaccessibleBuckets,
    message: ok
      ? "Resume checker history is ready."
      : "Resume checker history is not ready. Apply the checker migration and verify the private resumes bucket.",
  };
}

function lineForCheck(kind: string, check: ReadinessCheck): string {
  const status = check.status === "ok" ? "ok" : check.status;
  const reason = check.message ? ` (${check.code ?? "error"}: ${check.message})` : "";
  return `[${status}] ${kind} ${check.name} - ${check.purpose}${reason}`;
}

export function formatResumeCheckerReadiness(
  readiness: ResumeCheckerDbReadiness,
  opts: { migrationPath?: string; command?: string } = {},
): string {
  const migrationPath = opts.migrationPath ?? RESUME_CHECKER_MIGRATION_PATH;
  const command = opts.command ?? "npm run qa:checker-db";
  const lines = [`Resume checker DB readiness: ${readiness.ok ? "OK" : "NOT READY"}`];

  lines.push(lineForCheck("function", readiness.architecture));
  for (const table of readiness.tables) lines.push(lineForCheck("table", table));
  for (const bucket of readiness.buckets) lines.push(lineForCheck("bucket", bucket));

  if (!readiness.ok) {
    const dataObjectsReady = readiness.missingTables.length === 0 &&
      readiness.inaccessibleTables.length === 0 &&
      readiness.missingBuckets.length === 0 &&
      readiness.inaccessibleBuckets.length === 0;
    lines.push(dataObjectsReady
      ? `Next: run ${RESUME_ARCHITECTURE_MIGRATION_PATH} in the Supabase SQL editor, then re-run ${command}.`
      : `Next: run ${migrationPath}, ${BASE_RESUME_MIGRATION_PATH}, ${RESUME_INTERVIEW_MIGRATION_PATH}, ${RESUME_FOUNDATION_MIGRATION_PATH}, ${RESUME_PARSER_MIGRATION_PATH}, ${RESUME_INTELLIGENCE_MIGRATION_PATH}, and ${RESUME_ARCHITECTURE_MIGRATION_PATH} in the Supabase SQL editor, confirm the resumes bucket exists, then re-run ${command}.`);
    if (readiness.missingTables.length > 0 || readiness.architecture.status === "missing") {
      lines.push(
        `If SQL was already run and the schema cache error persists, run ${POSTGREST_SCHEMA_RELOAD_SQL} and then ${POSTGREST_NOTIFICATION_QUEUE_SQL}`,
      );
    }
  }

  return lines.join("\n");
}
