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
  ai_request_logs: "20260712030000_ai_intelligence_platform.sql",
  ai_prompts: "20260712030000_ai_intelligence_platform.sql",
  ai_prompt_versions: "20260712030000_ai_intelligence_platform.sql",
  ai_prompt_experiments: "20260712030000_ai_intelligence_platform.sql",
  ai_feedback_events: "20260712030000_ai_intelligence_platform.sql",
  ai_quality_evaluations: "20260712030000_ai_intelligence_platform.sql",
  ai_observability_alerts: "20260712030000_ai_intelligence_platform.sql",
  ai_optimization_recommendations: "20260712030000_ai_intelligence_platform.sql",
  ai_prompt_audit_log: "20260712030000_ai_intelligence_platform.sql",
  notification_templates: "20260709215130_payment_audit_enhancement.sql",
  subscription_reminder_rules: "20260709215130_payment_audit_enhancement.sql",
  notification_deliveries: "20260709215130_payment_audit_enhancement.sql",
  user_notifications: "20260709215130_payment_audit_enhancement.sql",
  admin_audit_settings: "20260709215130_payment_audit_enhancement.sql",
  admin_audit_archives: "20260709215130_payment_audit_enhancement.sql",
  resume_versions: "20260710070847_resume_foundation.sql",
  resume_files: "20260710070847_resume_foundation.sql",
  resume_upload_sessions: "20260723223523_linkedin_upload_manifest.sql",
  account_deletion_tombstones: "20260723223523_linkedin_upload_manifest.sql",
  completed_account_deletion_markers: "20260723223523_linkedin_upload_manifest.sql",
  linkedin_upload_manifests: "20260723223523_linkedin_upload_manifest.sql",
  career_timeline_events: "20260710070847_resume_foundation.sql",
  domain_event_outbox: "20260711190000_domain_event_worker.sql",
  resume_audit_log: "20260710070847_resume_foundation.sql",
  resume_parse_results: "20260710081235_resume_parser_engine.sql",
  resume_intelligence_analyses: "20260710091415_resume_intelligence_engine.sql",
  career_intelligence_snapshots: "20260710124404_career_intelligence_engine.sql",
  resume_builder_drafts: "20260710130600_resume_builder_variants.sql",
  resume_variants: "20260710130600_resume_builder_variants.sql",
  payment_webhook_events: "20260711170000_application_security_hardening.sql",
  career_guidance_bookings: "20260712070000_career_launch_guidance.sql",
  linkedin_integrations: "20260712073000_linkedin_content_publishing.sql",
  linkedin_content_posts: "20260712073000_linkedin_content_publishing.sql",
  unified_career_profile_versions: "20260711114239_profile_sync_engine.sql",
  profile_sync_suggestions: "20260711114239_profile_sync_engine.sql",
  profile_sync_audit_log: "20260711114239_profile_sync_engine.sql",
  portfolio_analyses: "20260711125000_portfolio_intelligence_platform.sql",
  portfolio_recommendations: "20260711125000_portfolio_intelligence_platform.sql",
  portfolio_audit_log: "20260711125000_portfolio_intelligence_platform.sql",
  application_stages: "20260711210000_application_intelligence_platform.sql",
  application_intelligence_snapshots: "20260711210000_application_intelligence_platform.sql",
  application_events: "20260711210000_application_intelligence_platform.sql",
  application_follow_ups: "20260711210000_application_intelligence_platform.sql",
  application_companies: "20260711210000_application_intelligence_platform.sql",
  application_attachments: "20260711210000_application_intelligence_platform.sql",
};

const MIGRATION_BY_FUNCTION: Record<string, string> = {
  get_ai_usage_analytics: "20260710165256_ai_usage_analytics.sql",
  database_integrity_report: "20260710222240_database_production_hardening.sql",
  resume_architecture_ready: "20260711103000_resume_architecture_hardening.sql",
  resume_canonical_json_ready: "20260711103001_canonical_resume_json.sql",
  claim_domain_events: "20260711190000_domain_event_worker.sql",
  save_portfolio_analysis: "20260711125000_portfolio_intelligence_platform.sql",
  review_portfolio_recommendation: "20260711125000_portfolio_intelligence_platform.sql",
  save_application_intelligence: "20260711210000_application_intelligence_platform.sql",
  deliver_application_follow_up_notifications: "20260711210000_application_intelligence_platform.sql",
};

const MIGRATION_BY_MISSING_COLUMN: Record<string, Record<string, string>> = {
  linkedin_integrations: {
    granted_scopes: "20260726030813_linkedin_oauth_least_privilege.sql",
  },
};

function migrationForTableFailure(table: string, error: { message?: string } | null): string | undefined {
  const message = (error?.message ?? "").toLowerCase();
  const columnMigration = Object.entries(MIGRATION_BY_MISSING_COLUMN[table] ?? {})
    .find(([column]) => message.includes(column))?.[1];
  return columnMigration ?? MIGRATION_BY_TABLE[table];
}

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
  { table: "ai_request_logs", column: "id, request_id, status, prompt_id, prompt_version, prompt_variant, schema_valid, quality_score" },
  { table: "ai_prompts", column: "prompt_id, active_version, deprecated" },
  { table: "ai_prompt_versions", column: "id, prompt_id, version, content_hash" },
  { table: "ai_prompt_experiments", column: "id, prompt_id, status" },
  { table: "ai_feedback_events", column: "id, user_id, outcome, experiment_id, prompt_variant" },
  { table: "ai_quality_evaluations", column: "id, request_id, evaluation_source, quality_score, prompt_variant" },
  { table: "ai_observability_alerts", column: "id, alert_type, severity, status" },
  { table: "ai_optimization_recommendations", column: "id, category, priority, status" },
  { table: "ai_prompt_audit_log", column: "id, prompt_id, action" },
  { table: "resume_versions", column: "id, resume_id, version_number, status" },
  { table: "resume_files", column: "id, security_status" },
  { table: "resume_upload_sessions", column: "id, status, expires_at, signed_upload_expires_at" },
  { table: "account_deletion_tombstones", column: "user_id, status, identity_deleted_at" },
  { table: "completed_account_deletion_markers", column: "identity_hash, expires_at" },
  { table: "linkedin_upload_manifests", column: "id, user_id, status, expires_at" },
  { table: "career_timeline_events", column: "id, event_type, occurred_at" },
  { table: "domain_event_outbox", column: "id, event_type, delivery_status, locked_at, locked_by" },
  { table: "resume_audit_log", column: "id, action, result" },
  { table: "resume_parse_results", column: "id, resume_version_id, status" },
  { table: "resume_intelligence_analyses", column: "analysis_id, resume_version_id, status" },
  { table: "career_intelligence_snapshots", column: "snapshot_id, resume_id, resume_version_id" },
  { table: "resume_builder_drafts", column: "id, base_resume_id, base_version_id" },
  { table: "resume_variants", column: "id, base_resume_id, base_version_id" },
  { table: "payment_webhook_events", column: "event_id, status, processed_at" },
  { table: "career_guidance_bookings", column: "id, user_id, payment_id, status, scheduled_at" },
  { table: "linkedin_integrations", column: "user_id, member_id, expires_at, granted_scopes" },
  { table: "linkedin_content_posts", column: "id, user_id, status, scheduled_at, provider_post_urn" },
  { table: "applications", column: "id, resume_variant_id, tailoring_report, stage_key, intelligence_version, match_score" },
  { table: "application_stages", column: "id, user_id, stage_key, position" },
  { table: "application_intelligence_snapshots", column: "id, application_id, version_number, source_fingerprint" },
  { table: "application_events", column: "id, application_id, event_type, occurred_at" },
  { table: "application_follow_ups", column: "id, application_id, due_at, status" },
  { table: "application_companies", column: "id, user_id, company_key" },
  { table: "application_attachments", column: "id, application_id, object_path" },
  { table: "unified_career_profile_versions", column: "id, user_id, version_number, source_fingerprint" },
  { table: "profile_sync_suggestions", column: "id, user_id, profile_version_id, status" },
  { table: "profile_sync_audit_log", column: "id, user_id, action, created_at" },
  { table: "portfolio_analyses", column: "id, user_id, version_number, source_fingerprint" },
  { table: "portfolio_recommendations", column: "id, user_id, analysis_id, status" },
  { table: "portfolio_audit_log", column: "id, user_id, action, created_at" },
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
    supabase.rpc("save_portfolio_analysis", {
      p_user_id: "health_check",
      p_portfolio_url: "x",
      p_source_fingerprint: "x",
      p_schema_version: "x",
      p_engine_version: "x",
      p_analysis_json: {},
      p_overall_score: -1,
      p_performance_score: -1,
      p_seo_score: -1,
      p_accessibility_score: -1,
      p_project_quality_score: -1,
      p_lighthouse_status: "invalid",
      p_generated_at: new Date().toISOString(),
    }).then(({ error }) => ({ name: "save_portfolio_analysis", error: error && isMissingSchemaError(error) ? error : null })),
    supabase.rpc("review_portfolio_recommendation", { p_user_id: "health_check", p_recommendation_id: "00000000-0000-4000-8000-000000000000", p_status: "approved", p_reason: null }).then(({ error }) => ({ name: "review_portfolio_recommendation", error })),
  ]);

  const missingTables = checks.filter((check) => isMissingSchemaError(check.error)).map((check) => check.table);
  const inaccessibleTables = checks
    .filter((check) => check.error && !isMissingSchemaError(check.error))
    .map((check) => check.table);
  const missingFunctions = functionChecks.filter((check) => isMissingSchemaError(check.error)).map((check) => check.name);
  const inaccessibleFunctions = functionChecks.filter((check) => check.error && !isMissingSchemaError(check.error)).map((check) => check.name);
  const pendingMigrations = [...new Set([
    ...checks
      .filter((check) => isMissingSchemaError(check.error))
      .map((check) => migrationForTableFailure(check.table, check.error)),
    ...missingFunctions.map((name) => MIGRATION_BY_FUNCTION[name]),
  ].filter((migration): migration is string => Boolean(migration)))];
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
