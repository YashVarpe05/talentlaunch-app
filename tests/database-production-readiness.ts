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
