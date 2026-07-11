import "server-only";
import { getSupabaseAdmin } from "./supabase/admin";
import { isMissingSchemaError } from "./supabase-errors";

type RequiredAdminTable = {
  table: string;
  column: string;
};

export type AdminSchemaHealth = {
  configured: boolean;
  ok: boolean;
  missingTables: string[];
  inaccessibleTables: string[];
  missingFunctions: string[];
  inaccessibleFunctions: string[];
  pendingMigrations: string[];
  databaseIssues: DatabaseIntegrityIssues | null;
  message: string | null;
};

export type DatabaseIntegrityIssues = {
  unindexedForeignKeys: unknown[];
  unvalidatedConstraints: unknown[];
  rlsDisabledTables: unknown[];
  duplicateIndexes: unknown[];
};

const MIGRATION_BY_TABLE: Record<string, string> = {
  app_users: "20260709200629_admin_user_management.sql",
  ai_providers: "20260709204154_ai_orchestration.sql",
  ai_provider_keys: "20260709204154_ai_orchestration.sql",
  ai_models: "20260709204154_ai_orchestration.sql",
  ai_feature_routes: "20260709204154_ai_orchestration.sql",
  ai_request_logs: "20260709204154_ai_orchestration.sql",
  notification_templates: "20260709215130_payment_audit_enhancement.sql",
  subscription_reminder_rules: "20260709215130_payment_audit_enhancement.sql",
  notification_deliveries: "20260709215130_payment_audit_enhancement.sql",
  user_notifications: "20260709215130_payment_audit_enhancement.sql",
  admin_audit_settings: "20260709215130_payment_audit_enhancement.sql",
  admin_audit_archives: "20260709215130_payment_audit_enhancement.sql",
  resume_versions: "20260710070847_resume_foundation.sql",
  resume_files: "20260710070847_resume_foundation.sql",
  resume_upload_sessions: "20260710070847_resume_foundation.sql",
  career_timeline_events: "20260710070847_resume_foundation.sql",
  domain_event_outbox: "20260711190000_domain_event_worker.sql",
  resume_audit_log: "20260710070847_resume_foundation.sql",
  resume_parse_results: "20260710081235_resume_parser_engine.sql",
  resume_intelligence_analyses: "20260710091415_resume_intelligence_engine.sql",
  career_intelligence_snapshots: "20260710124404_career_intelligence_engine.sql",
  resume_builder_drafts: "20260710130600_resume_builder_variants.sql",
  resume_variants: "20260710130600_resume_builder_variants.sql",
  payment_webhook_events: "20260711170000_application_security_hardening.sql",
};

const MIGRATION_BY_FUNCTION: Record<string, string> = {
  get_ai_usage_analytics: "20260710165256_ai_usage_analytics.sql",
  database_integrity_report: "20260710222240_database_production_hardening.sql",
  resume_architecture_ready: "20260711103000_resume_architecture_hardening.sql",
  resume_canonical_json_ready: "20260711103001_canonical_resume_json.sql",
  claim_domain_events: "20260711190000_domain_event_worker.sql",
};

const REQUIRED_ADMIN_TABLES: RequiredAdminTable[] = [
  { table: "app_users", column: "id, account_status, role, feature_overrides" },
  { table: "admin_project_templates", column: "id, deleted_at, deleted_by" },
  { table: "user_project_assignments", column: "id" },
  { table: "generated_projects", column: "id" },
  { table: "payments", column: "id, invoice_number, final_amount, verification_status" },
  { table: "admin_integration_configs", column: "id" },
  { table: "admin_pricing_configs", column: "key" },
  { table: "project_unlocks", column: "id" },
  { table: "admin_audit_logs", column: "id, module, success, severity, request_id" },
  { table: "notification_templates", column: "key, is_active" },
  { table: "subscription_reminder_rules", column: "id, offset_days, is_active" },
  { table: "notification_deliveries", column: "id, status, scheduled_for" },
  { table: "user_notifications", column: "id, user_id, read_at" },
  { table: "admin_audit_settings", column: "id, retention_days" },
  { table: "admin_audit_archives", column: "id, original_log_id" },
  { table: "ai_providers", column: "id, enabled, priority" },
  { table: "ai_provider_keys", column: "id, provider_id, enabled" },
  { table: "ai_models", column: "id, provider_id, enabled" },
  { table: "ai_feature_routes", column: "feature, mode" },
  { table: "ai_request_logs", column: "id, request_id, status" },
  { table: "resume_versions", column: "id, resume_id, version_number, status" },
  { table: "resume_files", column: "id, security_status" },
  { table: "resume_upload_sessions", column: "id, status, expires_at" },
  { table: "career_timeline_events", column: "id, event_type, occurred_at" },
  { table: "domain_event_outbox", column: "id, event_type, delivery_status, locked_at, locked_by" },
  { table: "resume_audit_log", column: "id, action, result" },
  { table: "resume_parse_results", column: "id, resume_version_id, status" },
  { table: "resume_intelligence_analyses", column: "analysis_id, resume_version_id, status" },
  { table: "career_intelligence_snapshots", column: "snapshot_id, resume_id, resume_version_id" },
  { table: "resume_builder_drafts", column: "id, base_resume_id, base_version_id" },
  { table: "resume_variants", column: "id, base_resume_id, base_version_id" },
  { table: "payment_webhook_events", column: "event_id, status, processed_at" },
  { table: "applications", column: "id, resume_variant_id, tailoring_report" },
];

function parseDatabaseIssues(value: unknown): DatabaseIntegrityIssues | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const array = (key: string) => Array.isArray(record[key]) ? record[key] : [];
  return {
    unindexedForeignKeys: array("unindexedForeignKeys"),
    unvalidatedConstraints: array("unvalidatedConstraints"),
    rlsDisabledTables: array("rlsDisabledTables"),
    duplicateIndexes: array("duplicateIndexes"),
  };
}

export async function getAdminSchemaHealth(): Promise<AdminSchemaHealth> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      configured: false,
      ok: false,
      missingTables: [],
      inaccessibleTables: [],
      missingFunctions: [],
      inaccessibleFunctions: [],
      pendingMigrations: [],
      databaseIssues: null,
      message: "Supabase bootstrap env is missing, so admin data cannot be checked.",
    };
  }

  const checks = await Promise.all(
    REQUIRED_ADMIN_TABLES.map(async ({ table, column }) => {
      const { error } = await supabase
        .from(table)
        .select(column)
        .limit(1);
      return { table, error };
    }),
  );
  const functionChecks = await Promise.all([
    supabase.rpc("get_ai_usage_analytics", {
      p_window_start: new Date().toISOString(),
      p_window_end: new Date().toISOString(),
      p_user_id: null,
      p_user_limit: 1,
    }).then(({ error }) => ({ name: "get_ai_usage_analytics", error })),
    supabase.rpc("database_integrity_report").then(({ data, error }) => ({
      name: "database_integrity_report",
      data,
      error,
    })),
    supabase.rpc("resume_architecture_ready").then(({ error }) => ({
      name: "resume_architecture_ready",
      error,
    })),
    supabase.rpc("resume_canonical_json_ready").then(({ error }) => ({
      name: "resume_canonical_json_ready",
      error,
    })),
    supabase.rpc("claim_domain_events", { p_worker_id: "admin-health", p_limit: 0 }).then(({ error }) => ({
      name: "claim_domain_events",
      error,
    })),
  ]);

  const missingTables = checks.filter((check) => isMissingSchemaError(check.error)).map((check) => check.table);
  const inaccessibleTables = checks
    .filter((check) => check.error && !isMissingSchemaError(check.error))
    .map((check) => check.table);
  const missingFunctions = functionChecks.filter((check) => isMissingSchemaError(check.error)).map((check) => check.name);
  const inaccessibleFunctions = functionChecks.filter((check) => check.error && !isMissingSchemaError(check.error)).map((check) => check.name);
  const pendingMigrations = [...new Set([
    ...missingTables.map((table) => MIGRATION_BY_TABLE[table]),
    ...missingFunctions.map((name) => MIGRATION_BY_FUNCTION[name]),
  ].filter(Boolean))];
  const integrityResult = functionChecks.find((check) => check.name === "database_integrity_report");
  const databaseIssues = integrityResult && !integrityResult.error
    ? parseDatabaseIssues("data" in integrityResult ? integrityResult.data : null)
    : null;
  const hasDatabaseIssues = databaseIssues
    ? Object.values(databaseIssues).some((issues) => issues.length > 0)
    : false;

  const ok = missingTables.length === 0 && inaccessibleTables.length === 0 && missingFunctions.length === 0 && inaccessibleFunctions.length === 0 && !hasDatabaseIssues;
  return {
    configured: true,
    ok,
    missingTables,
    inaccessibleTables,
    missingFunctions,
    inaccessibleFunctions,
    pendingMigrations,
    databaseIssues,
    message: ok
      ? null
      : hasDatabaseIssues && pendingMigrations.length === 0
        ? "Database integrity checks found constraints, indexes, or RLS settings that need attention."
        : "Admin schema is not fully ready. Apply the latest Supabase migration before using admin mutations.",
  };
}
