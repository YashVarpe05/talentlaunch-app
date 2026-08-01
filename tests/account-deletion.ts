import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  ACCOUNT_DELETION_POST_IDENTITY_QUIESCENCE_MS,
  accountDeletionIdentityHash,
  accountDeletionPostIdentityQuiescenceElapsed,
} from "../src/lib/account-deletion";
import {
  planResumeQuarantineCleanup,
  type ResumeQuarantineCleanupPlan,
} from "../src/lib/resume-storage";
import type { ResumeUploadDeletionTarget } from "../src/lib/resume-repository";

const root = process.cwd();
const source = (file: string) => readFileSync(`${root}/${file}`, "utf8");
const now = Date.parse("2026-07-23T18:00:00.000Z");
const future: ResumeUploadDeletionTarget = {
  id: "00000000-0000-4000-8000-000000000001",
  objectPath:
    "quarantine/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.upload",
  expectedMime: "application/pdf",
  signedUploadExpiresAt: "2026-07-23T19:00:00.000Z",
};
const expired: ResumeUploadDeletionTarget = {
  id: "00000000-0000-4000-8000-000000000003",
  objectPath:
    "quarantine/00000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000004.upload",
  expectedMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  signedUploadExpiresAt: "2026-07-23T17:00:00.000Z",
};

const plan: ResumeQuarantineCleanupPlan = planResumeQuarantineCleanup(
  [future, expired],
  now,
);
assert.deepEqual(plan.seal, [future], "unexpired signed targets are overwritten with blockers");
assert.deepEqual(plan.remove, [expired], "targets are removed only after the token guard expires");
assert.equal(plan.outstandingTokens, 1);
assert.throws(
  () => planResumeQuarantineCleanup([{ ...future, objectPath: "../unsafe" }], now),
  /invalid/,
  "cleanup fails closed on an unexpected storage path",
);
assert.throws(
  () => planResumeQuarantineCleanup([{
    ...future,
    objectPath:
      "quarantine/00000000-0000-4000-8000-000000000099/00000000-0000-4000-8000-000000000002.upload",
  }], now),
  /invalid/,
  "cleanup cannot overwrite a quarantine path reserved by a different session",
);
assert.equal(accountDeletionIdentityHash("user_123"), accountDeletionIdentityHash("user_123"));
assert.match(accountDeletionIdentityHash("user_123"), /^[0-9a-f]{64}$/);
assert.notEqual(accountDeletionIdentityHash("user_123"), accountDeletionIdentityHash("user_124"));
assert.equal(ACCOUNT_DELETION_POST_IDENTITY_QUIESCENCE_MS, 15 * 60 * 1_000);
assert.equal(
  accountDeletionPostIdentityQuiescenceElapsed("2026-07-23T17:46:00.000Z", now),
  false,
  "ordinary in-flight writes keep the durable tombstone during quiescence",
);
assert.equal(
  accountDeletionPostIdentityQuiescenceElapsed("2026-07-23T17:45:00.000Z", now),
  true,
  "the final sweep may run once the conservative quiescence window elapses",
);
assert.equal(accountDeletionPostIdentityQuiescenceElapsed(null, now), false);

const migration = source(
  "supabase/migrations/20260723223523_linkedin_upload_manifest.sql",
);
const schema = source("supabase/schema.sql");
const marker =
  "-- Durable, service-role-only replay protection for private LinkedIn Coach staging uploads.";
const schemaBlock = schema
  .slice(schema.indexOf(marker))
  .split("notify pgrst, 'reload schema';")[0]
  .trim();
const migrationBlock = migration
  .split("notify pgrst, 'reload schema';")[0]
  .trim();
assert.equal(schemaBlock, migrationBlock, "canonical schema and migration lifecycle blocks match");

for (const sql of [migration, schema]) {
  assert.match(sql, /create table if not exists public\.completed_account_deletion_markers/);
  const completedTable = sql.match(
    /create table if not exists public\.completed_account_deletion_markers \(([\s\S]*?)\n\);/,
  )?.[1] ?? "";
  assert.match(completedTable, /identity_hash text primary key/);
  assert.doesNotMatch(completedTable, /\buser_id\b/, "completed markers do not retain raw identity");
  assert.match(
    sql,
    /status in \('cleanup_pending', 'identity_pending', 'identity_deleted'\)/,
  );
  assert.match(sql, /create or replace function public\.reserve_account_deletion\(p_user_id text\)/);
  assert.match(sql, /pg_catalog\.pg_advisory_xact_lock/);
  assert.match(sql, /create or replace function public\.finalize_account_deletion\(p_user_id text\)/);
  assert.match(sql, /create or replace function public\.guard_admin_audit_log_update\(\)/);
  assert.match(sql, /create or replace function public\.guard_admin_audit_archive_update\(\)/);
  assert.match(sql, /create or replace function public\.guard_recruiter_decision_log_update\(\)/);
  assert.match(sql, /create or replace function public\.guard_recruiter_access_audit_update\(\)/);
  assert.match(sql, /create or replace function public\.guard_enterprise_audit_log_update\(\)/);
  assert.match(
    sql,
    /create or replace function public\.archive_expired_admin_audit_logs\([\s\S]*?security definer[\s\S]*?set search_path = ''/,
  );
  assert.match(
    sql,
    /create or replace function public\.anonymize_account_deletion_audit_ledgers\([\s\S]*?security definer/,
  );
  assert.match(
    sql,
    /revoke all on function public\.anonymize_account_deletion_audit_ledgers\(text\)[\s\S]*?from public, anon, authenticated, service_role/,
  );
  assert.match(sql, /pg_catalog\.to_regclass\('public\.recruiter_decision_logs'\)/);
  assert.match(sql, /pg_catalog\.to_regclass\('public\.recruiter_access_audit'\)/);
  assert.match(sql, /pg_catalog\.to_regclass\('public\.enterprise_audit_logs'\)/);
  assert.match(sql, /pg_catalog\.to_regclass\('public\.admin_audit_archives'\)/);
  assert.match(
    sql,
    /deleted_at_value > statement_timestamp\(\) - interval '15 minutes'[\s\S]*return false/,
  );
  assert.match(sql, /insert into public\.completed_account_deletion_markers/);
  assert.match(sql, /delete from public\.account_deletion_tombstones/);
  assert.match(sql, /add column if not exists signed_upload_expires_at timestamptz/);
  assert.match(sql, /resume_upload_sessions_quarantine_path_check/);
  assert.match(sql, /split_part\(object_path, '\/', 2\) = id::text/);
  assert.match(sql, /create or replace function public\.guard_resume_upload_session_owner\(\)/);
  assert.match(sql, /before insert on public\.resume_upload_sessions/);
  assert.match(sql, /from public\.app_users[\s\S]*for update/);
}

const archiveFunction = migration.slice(
  migration.indexOf("create or replace function public.archive_expired_admin_audit_logs"),
  migration.indexOf("revoke all on function public.archive_expired_admin_audit_logs"),
);
assert.match(archiveFunction, /p_limit integer default 1000/);
assert.match(archiveFunction, /p_limit not between 1 and 1000/);
assert.match(archiveFunction, /talentlaunch\.admin_audit_archive/);
assert.match(archiveFunction, /hashtextextended\(identity_value, 20260723\)/);
assert.match(archiveFunction, /distinct identities\.user_id collate "C"/);
assert.ok(
  archiveFunction.indexOf("pg_advisory_xact_lock")
    < archiveFunction.indexOf("for update skip locked"),
  "archive RPC takes its global/user advisory locks before audit row locks",
);
assert.ok(
  archiveFunction.indexOf("for update skip locked")
    < archiveFunction.indexOf("insert into public.admin_audit_archives"),
  "archive RPC locks and rereads source rows before copying them",
);
assert.ok(
  archiveFunction.indexOf("insert into public.admin_audit_archives")
    < archiveFunction.indexOf("delete from public.admin_audit_logs"),
  "archive insertion and source deletion happen in one ordered transaction",
);
assert.match(archiveFunction, /on conflict \(original_log_id\) do nothing/);
assert.match(archiveFunction, /public\._redact_admin_audit_archive_jsonb/);
const archivePermissions = migration.slice(
  migration.indexOf("revoke all on function public.archive_expired_admin_audit_logs"),
  migration.indexOf("-- Older AI orchestration tables"),
);
assert.match(archivePermissions, /from public, anon, authenticated, service_role/);
assert.match(archivePermissions, /grant execute[\s\S]*to service_role/);
assert.doesNotMatch(
  migration.slice(
    migration.indexOf("revoke all on function public._redact_admin_audit_archive_jsonb"),
    migration.indexOf("create or replace function public.archive_expired_admin_audit_logs"),
  ),
  /grant execute/,
  "the archive JSON helper is callable only by owner-running database functions",
);

const aiForeignKeyHardening = migration.slice(
  migration.indexOf("-- Older AI orchestration tables"),
  migration.indexOf("create or replace function public.guard_admin_audit_log_update"),
);
for (const constraint of [
  "ai_request_logs_user_id_app_users_fk",
  "ai_providers_updated_by_app_users_fk",
  "ai_provider_keys_updated_by_app_users_fk",
  "ai_models_updated_by_app_users_fk",
  "ai_feature_routes_updated_by_app_users_fk",
]) {
  assert.match(aiForeignKeyHardening, new RegExp(constraint));
}
assert.match(
  aiForeignKeyHardening,
  /foreign key \(%I\) references public\.app_users\(id\) '\s*\|\| 'on delete set null not valid/,
);
assert.ok(
  aiForeignKeyHardening.indexOf("add constraint %I")
    < aiForeignKeyHardening.indexOf("set %I = null"),
  "NOT VALID AI identity FKs enforce concurrent writes before legacy orphan repair",
);
assert.ok(
  aiForeignKeyHardening.indexOf("set %I = null")
    < aiForeignKeyHardening.indexOf("validate constraint %I"),
  "legacy AI orphans are repaired before FK validation",
);

const appUserGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_app_user_deletion_tombstone"),
  migration.indexOf("revoke all on function public.guard_app_user_deletion_tombstone"),
);
assert.ok(
  appUserGuard.indexOf("pg_catalog.pg_advisory_xact_lock")
    < appUserGuard.indexOf("if tg_op = 'UPDATE'"),
  "app-user creation and status changes enter the same per-user critical section as deletion",
);
assert.match(
  appUserGuard,
  /not \([\s\S]*tg_op = 'UPDATE'[\s\S]*new\.account_status = 'deactivated'[\s\S]*new\.account_deletion_started_at is not null[\s\S]*\)[\s\S]*account_deletion_tombstones/,
  "the guard permits only idempotent repair toward the reserved deletion state",
);
assert.match(
  appUserGuard,
  /protected_state_change and exists \([\s\S]*completed_account_deletion_markers/,
  "a completed deletion receipt still blocks account recreation or status changes",
);
assert.match(
  migration,
  /before insert or update of account_status, account_deletion_started_at[\s\S]*on public\.app_users/,
  "the guard also serializes and protects deletion-timestamp changes",
);

const reserveFunction = migration.slice(
  migration.indexOf("create or replace function public.reserve_account_deletion"),
  migration.indexOf("revoke all on function public.reserve_account_deletion"),
);
assert.ok(
  reserveFunction.indexOf("update public.app_users")
    < reserveFunction.indexOf("insert into public.account_deletion_tombstones"),
  "account deactivation and durable tombstone creation share the atomic reservation RPC",
);
assert.ok(
  reserveFunction.indexOf("update public.app_users")
    < reserveFunction.indexOf("select status"),
  "a retry repairs active app-user state before returning an existing tombstone",
);
assert.ok(
  reserveFunction.indexOf("select status")
    < reserveFunction.indexOf("return deletion_status"),
  "the repaired reservation returns the durable tombstone status",
);
assert.match(
  migration,
  /update public\.app_users as app_user[\s\S]*from public\.account_deletion_tombstones as tombstone[\s\S]*app_user\.account_status <> 'deactivated'/,
  "migration repairs active app-user rows left beside pre-existing tombstones",
);

const auditGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_admin_audit_log_update"),
  migration.indexOf("revoke all on function public.guard_admin_audit_log_update"),
);
assert.match(auditGuard, /current_user = anonymizer_owner/);
assert.match(auditGuard, /pg_catalog\.to_jsonb\(new\) = expected_row/);
assert.match(auditGuard, /pg_catalog\.to_jsonb\(new\) is distinct from pg_catalog\.to_jsonb\(old\)/);
assert.match(auditGuard, /raise exception 'AUDIT_LOG_IMMUTABLE'/);
for (const identifierColumn of ["admin_user_id", "affected_user_id", "target_id"]) {
  assert.match(
    auditGuard,
    new RegExp(`'${identifierColumn}'`),
    `admin audit anonymization validates ${identifierColumn}`,
  );
}

const recruiterDecisionGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_recruiter_decision_log_update"),
  migration.indexOf("revoke all on function public.guard_recruiter_decision_log_update"),
);
assert.match(recruiterDecisionGuard, /current_user = anonymizer_owner/);
assert.match(recruiterDecisionGuard, /candidate_belongs_to_user/);
assert.match(recruiterDecisionGuard, /pg_catalog\.to_jsonb\(new\) = expected_row/);
assert.match(recruiterDecisionGuard, /raise exception 'RECRUITER_LEDGER_IMMUTABLE'/);

const recruiterAccessGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_recruiter_access_audit_update"),
  migration.indexOf("revoke all on function public.guard_recruiter_access_audit_update"),
);
assert.match(recruiterAccessGuard, /current_user = anonymizer_owner/);
assert.match(recruiterAccessGuard, /'candidate_user_id'/);
assert.match(recruiterAccessGuard, /'actor_user_id'/);
assert.match(recruiterAccessGuard, /'resource_id'/);
assert.match(recruiterAccessGuard, /pg_catalog\.to_jsonb\(new\) = expected_row/);
assert.match(recruiterAccessGuard, /raise exception 'RECRUITER_LEDGER_IMMUTABLE'/);

const archiveGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_admin_audit_archive_update"),
  migration.indexOf("revoke all on function public.guard_admin_audit_archive_update"),
);
assert.match(archiveGuard, /current_user = anonymizer_owner/);
assert.match(archiveGuard, /'archived_by'/);
assert.match(archiveGuard, /'payload'/);
assert.match(archiveGuard, /pg_catalog\.to_jsonb\(new\) = expected_row/);
assert.match(archiveGuard, /raise exception 'AUDIT_ARCHIVE_IMMUTABLE'/);

const enterpriseAuditGuard = migration.slice(
  migration.indexOf("create or replace function public.guard_enterprise_audit_log_update"),
  migration.indexOf("revoke all on function public.guard_enterprise_audit_log_update"),
);
assert.match(enterpriseAuditGuard, /current_user = anonymizer_owner/);
for (const field of [
  "actor_user_id",
  "resource_id",
  "previous_value",
  "new_value",
  "metadata",
]) {
  assert.match(enterpriseAuditGuard, new RegExp(`'${field}'`));
}
assert.match(enterpriseAuditGuard, /pg_catalog\.to_jsonb\(new\) = expected_row/);
assert.match(enterpriseAuditGuard, /raise exception 'ENTERPRISE_AUDIT_LOG_IMMUTABLE'/);

const ledgerAnonymizer = migration.slice(
  migration.indexOf("create or replace function public.anonymize_account_deletion_audit_ledgers"),
  migration.indexOf("revoke all on function public.anonymize_account_deletion_audit_ledgers"),
);
assert.match(ledgerAnonymizer, /security definer/);
assert.match(ledgerAnonymizer, /talentlaunch\.account_deletion_audit_user/);
assert.match(ledgerAnonymizer, /update public\.admin_audit_logs/);
assert.match(ledgerAnonymizer, /update public\.admin_audit_archives/);
assert.match(
  ledgerAnonymizer,
  /set archived_by = case[\s\S]*payload = public\._redact_account_deletion_audit_jsonb/,
);
assert.match(ledgerAnonymizer, /update public\.recruiter_decision_logs/);
assert.match(ledgerAnonymizer, /update public\.recruiter_access_audit/);
assert.match(ledgerAnonymizer, /update public\.enterprise_audit_logs/);
assert.match(ledgerAnonymizer, /audit_log\.new_value/);
assert.match(ledgerAnonymizer, /update public\.ai_request_logs[\s\S]*set user_id = null/);
for (const table of [
  "ai_providers",
  "ai_provider_keys",
  "ai_models",
  "ai_feature_routes",
]) {
  assert.match(
    ledgerAnonymizer,
    new RegExp(`update public\\.${table}[\\s\\S]*?set updated_by = null`),
  );
}
assert.match(ledgerAnonymizer, /public\._redact_account_deletion_audit_jsonb/);
assert.doesNotMatch(
  migration.slice(
    migration.indexOf("revoke all on function public.anonymize_account_deletion_audit_ledgers"),
    migration.indexOf("create or replace function public.finalize_account_deletion"),
  ),
  /grant execute/,
  "only the owner-running finalizer can invoke ledger anonymization",
);

const finalizerFunction = migration.slice(
  migration.indexOf("create or replace function public.finalize_account_deletion"),
  migration.indexOf("revoke all on function public.finalize_account_deletion"),
);
assert.ok(
  finalizerFunction.indexOf("talentlaunch.admin_audit_archive")
    < finalizerFunction.indexOf("hashtextextended(p_user_id, 20260723)"),
  "finalization follows the global then per-user advisory-lock order",
);
assert.ok(
  finalizerFunction.indexOf("update public.app_users")
    < finalizerFunction.indexOf("deleted_at_value is null"),
  "scheduled finalization repairs legacy active-row/tombstone pairs before deferring",
);
assert.match(
  finalizerFunction,
  /from public\.recruiter_candidates as candidate[\s\S]*order by candidate\.id[\s\S]*for update/,
  "candidate rows are locked before immutable decision history is anonymized",
);
assert.ok(
  finalizerFunction.indexOf("from public.recruiter_candidates as candidate")
    < finalizerFunction.indexOf("from public.app_users as app_user"),
  "candidate locks precede the app-user lock to avoid candidate/app-user lock inversion",
);
assert.ok(
  finalizerFunction.indexOf("from public.app_users as app_user")
    < finalizerFunction.indexOf("anonymize_account_deletion_audit_ledgers"),
  "a full app-user row lock drains FK writers before recursive audit anonymization",
);
assert.match(finalizerFunction, /from public\.app_users as app_user[\s\S]*for update/);
assert.ok(
  finalizerFunction.indexOf("anonymize_account_deletion_audit_ledgers")
    < finalizerFunction.indexOf("delete from public.app_users"),
  "immutable audit ledgers are narrowly anonymized before app-user foreign keys fire",
);

const route = source("src/app/api/account/delete/route.ts");
const accountDeletion = source("src/lib/account-deletion.ts");
const resumeRepository = source("src/lib/resume-repository.ts");
const resumeService = source("src/lib/resume-service.ts");
const resumeStorage = source("src/lib/resume-storage.ts");
const deleteCopy = source("src/components/delete-account-button.tsx");
const serverAuth = source("src/lib/server-auth.ts");
const users = source("src/lib/users.ts");
const adminHealth = source("src/lib/admin-health.ts");

assert.ok(
  route.indexOf("reserveAccountDeletion(userId)")
    < route.indexOf("prepareAccountDeletionPrivateStorage(userId)"),
  "the route reserves deletion before any storage snapshot",
);
assert.match(route, /pending: true[\s\S]*status: 202/);
assert.match(accountDeletion, /\.rpc\("reserve_account_deletion"/);
assert.match(accountDeletion, /\.rpc\("finalize_account_deletion"/);
assert.match(accountDeletion, /finalizeResumeStorageAfterIdentityDeletion/);
assert.match(accountDeletion, /accountDeletionPostIdentityQuiescenceElapsed\(identityDeletedAt\)/);
assert.match(accountDeletion, /\.from\("completed_account_deletion_markers"\)[\s\S]*\.select\("identity_hash"\)/);
assert.match(resumeRepository, /listResumeUploadDeletionTargets/);
assert.match(resumeRepository, /signed_upload_expires_at/);
assert.match(resumeService, /RESUME_SIGNED_UPLOAD_PROTECTION_MS/);
assert.match(resumeStorage, /upsert: true/);
assert.match(resumeStorage, /outstandingTokens === 0/);
assert.ok(
  serverAuth.indexOf('if (data?.account_status === "active") return userId;')
    < serverAuth.lastIndexOf("hasAccountDeletionTombstone(userId)"),
  "normal active authentication avoids redundant deletion-marker queries",
);
const existingUserBranch = users.slice(
  users.indexOf("if (existing) {"),
  users.indexOf("if (!readError) {"),
);
assert.match(existingUserBranch, /existing\.account_status !== "active"/);
assert.doesNotMatch(existingUserBranch, /hasAccountDeletionTombstone/);
assert.match(
  users.slice(users.indexOf("if (!readError) {")),
  /hasAccountDeletionTombstone\(user\.id\)[\s\S]*\.upsert\(/,
  "missing-user recreation remains guarded immediately before the database trigger",
);
assert.match(
  adminHealth,
  /resume_upload_sessions", column: "id, status, expires_at, signed_upload_expires_at"/,
);
assert.match(adminHealth, /completed_account_deletion_markers", column: "identity_hash, expires_at"/);
assert.match(
  deleteCopy,
  /scheduled cleanup removes[\s\S]*after in-flight operations and short-lived upload tokens/,
);
assert.match(
  deleteCopy,
  /one-way deletion receipt[\s\S]*does not contain your[\s\S]*original account ID[\s\S]*30 days/,
);
const operations = source("docs/OPERATIONS.md");
assert.match(operations, /### Account deletion lifecycle/);
assert.match(operations, /SHA-256-only deletion[\s\S]*expires after 30 days/);

console.log("account deletion lifecycle tests passed");
