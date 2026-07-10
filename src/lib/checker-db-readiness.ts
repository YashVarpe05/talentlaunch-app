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
  tables: ReadinessCheck[];
  buckets: ReadinessCheck[];
  missingTables: string[];
  inaccessibleTables: string[];
  missingBuckets: string[];
  inaccessibleBuckets: string[];
  message: string;
};

type QueryResult = { error: SupabaseLikeError };

export type ReadinessClient = {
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
  const tables = await Promise.all(
    REQUIRED_CHECKER_TABLES.map(async ({ table, column, purpose }) => {
      const { error } = await supabase
        .from(table)
        .select(column)
        .limit(1);
      return checkFromError(table, purpose, error, isMissingSchemaError);
    }),
  );

  const buckets = await Promise.all(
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
    missingTables.length === 0 &&
    inaccessibleTables.length === 0 &&
    missingBuckets.length === 0 &&
    inaccessibleBuckets.length === 0;

  return {
    ok,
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

  for (const table of readiness.tables) lines.push(lineForCheck("table", table));
  for (const bucket of readiness.buckets) lines.push(lineForCheck("bucket", bucket));

  if (!readiness.ok) {
    lines.push(
      `Next: run ${migrationPath}, ${BASE_RESUME_MIGRATION_PATH}, and ${RESUME_INTERVIEW_MIGRATION_PATH} in the Supabase SQL editor, confirm the resumes bucket exists, then re-run ${command}.`,
    );
    if (readiness.missingTables.length > 0) {
      lines.push(
        `If SQL was already run and PGRST205 persists, run ${POSTGREST_SCHEMA_RELOAD_SQL} and then ${POSTGREST_NOTIFICATION_QUEUE_SQL}`,
      );
    }
  }

  return lines.join("\n");
}
