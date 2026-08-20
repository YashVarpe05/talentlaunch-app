import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const migration = readFileSync(
  resolve(root, "supabase/migrations/20260710222240_database_production_hardening.sql"),
  "utf8",
);
const health = readFileSync(resolve(root, "src/lib/admin-health.ts"), "utf8");
const projects = readFileSync(resolve(root, "src/lib/admin-projects.ts"), "utf8");
const workerMigration = readFileSync(
  resolve(root, "supabase/migrations/20260711190000_domain_event_worker.sql"),
  "utf8",
);
const securityMigration = readFileSync(
  resolve(root, "supabase/migrations/20260711170000_application_security_hardening.sql"),
  "utf8",
);
const integrityCleanupMigration = readFileSync(
  resolve(root, "supabase/migrations/20260711190001_release_integrity_cleanup.sql"),
  "utf8",
);
const linkedinCoachSelectionsMigration = readFileSync(
  resolve(root, "supabase/migrations/20260801192453_linkedin_coach_selections.sql"),
  "utf8",
);
const linkedinCoachSelectionFixMigration = readFileSync(
  resolve(root, "supabase/migrations/20260803183820_fix_linkedin_coach_selection_functions.sql"),
  "utf8",
);
const linkedinEvidenceFreshnessMigration = readFileSync(
  resolve(root, "supabase/migrations/20260804153000_linkedin_evidence_freshness_fences.sql"),
  "utf8",
);
const schema = readFileSync(resolve(root, "supabase/schema.sql"), "utf8");

for (const required of [
  "admin_project_templates_deleted_state_check",
  "payments_amount_currency_check",
  "payments_provider_payment_unique_idx",
  "resume_versions_parent_fkey",
  "applications_resume_variant_idx",
  "database_integrity_report",
  "admin_audit_logs_immutable",
  "resume_audit_log_immutable",
]) {
  assert.match(migration, new RegExp(required), `missing database hardening: ${required}`);
}

assert.match(migration, /drop index if exists public\.payments_razorpay_order_id_unique_idx/i);
assert.match(migration, /resume_versions\.document_json is the canonical Resume JSON/i);
assert.match(migration, /revoke all on function public\.database_integrity_report\(\) from public, anon, authenticated/i);
assert.doesNotMatch(migration, /add constraint if not exists/i, "Postgres does not support ADD CONSTRAINT IF NOT EXISTS");
assert.match(workerMigration, /for update skip locked/i);
assert.match(workerMigration, /delivery_status in \('pending', 'delivering', 'delivered', 'failed', 'dead_letter'\)/i);
assert.match(workerMigration, /revoke all on function public\.claim_domain_events\(text, integer\) from public, anon, authenticated/i);
assert.match(workerMigration, /grant execute on function public\.claim_domain_events\(text, integer\) to service_role/i);
assert.doesNotMatch(securityMigration, /alter function if exists/i, "Postgres ALTER FUNCTION has no IF EXISTS form");
assert.doesNotMatch(schema, /alter function if exists/i, "schema snapshot cannot contain invalid ALTER FUNCTION syntax");
for (const linkedinCoachMigration of [
  linkedinCoachSelectionsMigration,
  linkedinCoachSelectionFixMigration,
  linkedinEvidenceFreshnessMigration,
]) {
  assert.doesNotMatch(
    linkedinCoachMigration,
    /\b(?:if|and)\s+not\s+case\b/i,
    "PL/pgSQL IF conditions must parenthesize CASE expressions",
  );
}
assert.match(linkedinEvidenceFreshnessMigration, /create or replace function public\.linkedin_current_analysis_fence/);
assert.match(linkedinEvidenceFreshnessMigration, /from public\.app_users[\s\S]*for update/);
assert.match(linkedinEvidenceFreshnessMigration, /order by created_at desc, id desc[\s\S]*for update/);
assert.match(linkedinEvidenceFreshnessMigration, /evidenceSnapshot,fingerprint/);
assert.match(linkedinEvidenceFreshnessMigration, /p_expected_fingerprint !~ '\^\[0-9a-f\]\{64\}\$'/);
for (const functionName of [
  "update_current_linkedin_analysis_progress",
  "update_current_linkedin_coach_step_progress",
  "claim_current_linkedin_coach_email_delivery",
]) {
  assert.match(
    linkedinEvidenceFreshnessMigration,
    new RegExp(`revoke all on function public\\.${functionName}[\\s\\S]*from public, anon, authenticated, service_role`),
  );
  assert.match(
    linkedinEvidenceFreshnessMigration,
    new RegExp(`grant execute on function public\\.${functionName}[\\s\\S]*to service_role`),
  );
}
for (const legacyFunction of [
  "update_linkedin_analysis_progress",
  "update_linkedin_coach_step_progress",
  "claim_linkedin_coach_email_delivery",
]) {
  assert.match(
    linkedinEvidenceFreshnessMigration,
    new RegExp(`revoke execute on function public\\.${legacyFunction}[\\s\\S]*from service_role`),
    `${legacyFunction} must not remain a service-role freshness bypass`,
  );
}
assert.match(linkedinEvidenceFreshnessMigration, /notify pgrst, 'reload schema'/);
for (const functionName of [
  "linkedin_current_analysis_fence",
  "update_current_linkedin_analysis_progress",
  "update_current_linkedin_coach_step_progress",
  "claim_current_linkedin_coach_email_delivery",
]) {
  const pattern = new RegExp(
    `create or replace function public\\.${functionName}\\([\\s\\S]*?\\n\\$function\\$;`,
  );
  assert.equal(
    schema.match(pattern)?.[0].replace(/\r\n/g, "\n"),
    linkedinEvidenceFreshnessMigration.match(pattern)?.[0].replace(/\r\n/g, "\n"),
    `${functionName} must stay aligned between the forward migration and bootstrap schema`,
  );
}
assert.doesNotMatch(
  schema,
  /\b(?:if|and)\s+not\s+case\b/i,
  "schema snapshot must parenthesize CASE expressions inside PL/pgSQL IF conditions",
);
assert.match(securityMigration, /to_regprocedure\('public\.record_ai_attempt_result\(uuid,uuid,boolean,text\)'\)/i);
assert.match(integrityCleanupMigration, /drop constraint payments_order_id_unique/i);
for (const required of [
  "resume_versions_resume_owner_idx",
  "resume_parse_results_version_owner_idx",
  "resume_parse_results_resume_owner_idx",
  "resume_intelligence_version_owner_idx",
]) {
  assert.match(integrityCleanupMigration, new RegExp(required), `missing integrity cleanup index: ${required}`);
}

for (const required of [
  "20260710124404_career_intelligence_engine.sql",
  "20260710130600_resume_builder_variants.sql",
  "20260710222240_database_production_hardening.sql",
  "20260711103000_resume_architecture_hardening.sql",
  "20260711103001_canonical_resume_json.sql",
  "20260711190000_domain_event_worker.sql",
]) {
  assert.match(health, new RegExp(required.replaceAll(".", "\\.")), `admin health does not report ${required}`);
}

assert.match(projects, /deleted_at: now/);
assert.match(projects, /\.is\("deleted_at", null\)/);

console.log("database production readiness checks passed");
