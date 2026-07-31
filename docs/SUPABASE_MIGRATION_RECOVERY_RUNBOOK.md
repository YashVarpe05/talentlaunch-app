# Supabase Migration History Recovery Runbook

Status: Free-plan staging rehearsal completed; production execution remains unapproved. No
production database change is authorized by this document. See
[`SUPABASE_MIGRATION_RECOVERY_STAGING_EVIDENCE.md`](./SUPABASE_MIGRATION_RECOVERY_STAGING_EVIDENCE.md)
for the accepted rehearsal evidence.

## Incident summary

The production schema contains most of the structures represented by the 39 checked-in migrations,
but its migration history records only `20260726030813`. A catalog and invariant audit classified the
other 38 migrations as follows:

| Classification | Count | Treatment |
| --- | ---: | --- |
| Present and strongly evidenced | 26 | Mark applied only after the staging-clone preflight passes |
| Present but superseded by later schema | 8 | Mark applied only after the staging-clone preflight passes |
| Absent | 3 | Apply in timestamp order |
| Partially represented | 1 | Replay after the three absent migrations |

The four migrations that must execute are:

1. `20260711230000_career_memory_knowledge_graph.sql`
2. `20260711233000_interview_intelligence_platform.sql`
3. `20260712050000_enterprise_workspaces.sql`
4. `20260723223523_linkedin_upload_manifest.sql`

The first three are ordered dependencies. The Interview migration references Career Memory, and the
LinkedIn/upload hardening migration conditionally installs an Enterprise audit trigger that could not
be installed when the Enterprise table was absent.

The partial migration is deliberately replayed only in the isolated clone. Static comparison found
no object-definition overlap with the two later migrations (`20260724093000` and `20260726030813`),
so replay does not overwrite their newer LinkedIn progress/email or OAuth-scope changes. Its four
top-level data statements can still repair upload expiries, deletion state, completion markers, and
legacy AI actor references. Their candidate counts must therefore be zero or explicitly reviewed at
the dry-run gate. If that condition cannot be met, stop and design a forward-only completion
migration instead of replaying the file.

Do not run an ordinary linked-project `db push` while the history is inconsistent. Do not mark the
four unresolved migrations as applied. `migration repair` changes only the migration-history table;
it does not apply or undo schema SQL.

## Recovery decision

Use an independent, production-derived staging database as the primary rehearsal target. A normal
Supabase branch is data-less and therefore cannot prove that constraints, replayed hardening SQL, and
existing production-shaped rows interact safely.

Preferred clone method:

1. Create a fresh database backup or confirm the current point-in-time recovery window.
2. In the Supabase dashboard, restore the production backup to a new project.
3. Give the clone a name that clearly says `migration-recovery-staging`.

If restore-to-new-project is unavailable on the current plan, use Supabase's documented logical
backup/restore workflow. It requires Docker and separate roles, schema, and data dumps. Preserve a
separate copy of the production migration-history result as evidence. Database backups do not copy
Storage objects.

A clean, data-less branch can be used later as a secondary from-zero migration test. It is not a
substitute for this staging clone.

## Human-controlled gates

Each gate has a hard stop. Record the operator, UTC timestamp, repository commit, Supabase CLI
version, target project reference, command output, and reviewer approval in the incident record.

| Gate | Pass condition | Stop condition |
| --- | --- | --- |
| 0. Freeze | No migration or schema changes land during the rehearsal | Repository or production schema changes |
| 1. Clone | Independent production-derived staging is available | Target is production, shared development, or data-less only |
| 2. Isolate | External side effects are disabled | Any job can email, charge, publish, or call production systems |
| 3. Preflight | Clone matches the recorded baseline | Catalog, row invariants, or migration history differs unexpectedly |
| 4. Repair history | Exactly 34 represented versions are recorded | Any unresolved version is marked applied, or CLI output differs |
| 5. Dry run | Exactly four migrations are pending, in the expected order | Any extra, missing, or reordered migration |
| 6. Apply | All four migrations complete in staging | SQL error, unexpected row change, lock issue, or timeout |
| 7. Accept | Verifier, module tests, and smoke tests pass | Any catalog, RLS, privilege, data, or application failure |
| 8. Production | Fresh backup, maintenance window, and explicit approval exist | Any evidence is stale or approval is absent |

## Phase A: create and isolate the staging clone

The staging clone contains production data and must be treated as production-sensitive:

- Restrict project and database access to the recovery operators.
- Do not connect a Vercel production deployment to it.
- Use staging Clerk, email, LinkedIn, GitHub, AI-provider, and payment credentials—or leave those
  integrations disabled.
- Disable `pg_cron`, `pg_net`, database webhooks, wrappers, scheduled functions, and any other job
  capable of causing an external side effect.
- Disable real email delivery, reminders, account-deletion workers, LinkedIn publishing, AI requests,
  and payment/webhook processing.
- Remember that Storage objects, Edge Functions, Auth settings, Realtime settings, and project-level
  secrets are not guaranteed to be reproduced by a database restore. Validate them separately and do
  not point staging at production resources.

Use explicit, percent-encoded database URLs in every command. Never rely on the repository's linked
project during the rehearsal.

```powershell
$env:STAGING_DB_URL = '<percent-encoded staging database URL>'
npx.cmd --yes supabase@2.109.1 --version
npx.cmd --yes supabase@2.109.1 migration list --db-url $env:STAGING_DB_URL
```

Before proceeding, have a second operator verify that `STAGING_DB_URL` resolves to the clone—not to
project `mbxgcncckytllkmjycpw`.

## Phase B: capture the preflight baseline

Capture all output without committing credentials or production data:

```powershell
git rev-parse HEAD
npx.cmd --yes supabase@2.109.1 migration list --db-url $env:STAGING_DB_URL
npx.cmd --yes supabase@2.109.1 db query --db-url $env:STAGING_DB_URL "select version();"
npx.cmd --yes supabase@2.109.1 db query --db-url $env:STAGING_DB_URL "select public.database_integrity_report();"
```

The preflight must agree with the incident baseline:

- PostgreSQL 17.6.
- Only `20260726030813` is recorded remotely.
- 85 public application tables, all with RLS enabled.
- No invalid upload expiry, OAuth-scope, or completed-deletion-marker rows.
- No unvalidated constraints or duplicate indexes.

The already-observed default-application-stage drift and Base Resume GitHub projection drift are
separate cleanup items. Record their counts, but do not silently change them in this recovery.

## Phase C: repair represented history in staging

The following 26 versions have strong live-schema evidence:

```powershell
npx.cmd --yes supabase@2.109.1 migration repair --db-url $env:STAGING_DB_URL --status applied 20260709090000 20260709130000 20260709204154 20260709225546 20260710070847 20260710081235 20260710091415 20260710124404 20260710130600 20260710165256 20260711103000 20260711103001 20260711114239 20260711123828 20260711125000 20260711170000 20260711190000 20260711190001 20260711210000 20260712030000 20260712070000 20260712073000 20260713010000 20260713120708 20260713180139 20260724093000
```

Verify the list before recording these eight versions whose original effects are present but have
been superseded by later schema:

```powershell
npx.cmd --yes supabase@2.109.1 migration list --db-url $env:STAGING_DB_URL
npx.cmd --yes supabase@2.109.1 migration repair --db-url $env:STAGING_DB_URL --status applied 20260708023000 20260709143000 20260709200629 20260709211450 20260709215130 20260710222240 20260711075918 20260712010000
npx.cmd --yes supabase@2.109.1 migration list --db-url $env:STAGING_DB_URL
```

After repair, 35 versions must be recorded: the 34 repaired versions plus the previously recorded
`20260726030813`. None of the four unresolved versions may be recorded yet.

## Phase D: prove the pending set

```powershell
npx.cmd --yes supabase@2.109.1 db push --dry-run --include-all --db-url $env:STAGING_DB_URL
```

The dry run must list exactly these four files, in this order:

```text
20260711230000_career_memory_knowledge_graph.sql
20260711233000_interview_intelligence_platform.sql
20260712050000_enterprise_workspaces.sql
20260723223523_linkedin_upload_manifest.sql
```

Stop if the output differs. Do not use `--include-all` as permission to apply an unexpected set.

Immediately before application, capture counts for these replay-sensitive rows:

```sql
select
  (select count(*) from public.resume_upload_sessions
    where signed_upload_expires_at is null) as upload_expiry_backfill_candidates,
  (select count(*) from public.account_deletion_tombstones
    where status = 'completed') as completed_tombstones_to_migrate,
  (select count(*)
     from public.app_users as app_user
     join public.account_deletion_tombstones as tombstone
       on tombstone.user_id = app_user.id
    where app_user.account_status <> 'deactivated'
       or app_user.account_deletion_started_at is null)
    as app_users_to_deactivate,
  (
    (select count(*) from public.ai_request_logs as source
      where source.user_id is not null
        and not exists (
          select 1 from public.app_users as app_user
          where app_user.id = source.user_id
        ))
    + (select count(*) from public.ai_providers as source
      where source.updated_by is not null
        and not exists (
          select 1 from public.app_users as app_user
          where app_user.id = source.updated_by
        ))
    + (select count(*) from public.ai_provider_keys as source
      where source.updated_by is not null
        and not exists (
          select 1 from public.app_users as app_user
          where app_user.id = source.updated_by
        ))
    + (select count(*) from public.ai_models as source
      where source.updated_by is not null
        and not exists (
          select 1 from public.app_users as app_user
          where app_user.id = source.updated_by
        ))
    + (select count(*) from public.ai_feature_routes as source
      where source.updated_by is not null
        and not exists (
          select 1 from public.app_users as app_user
          where app_user.id = source.updated_by
        ))
  ) as ai_actor_references_to_clear;
```

The current production-derived baseline is expected to report zero backfill candidates and zero
completed tombstones. All four values must be zero for an automatic pass. Any non-zero result needs
a row-level review and explicit approval before continuing.

## Phase E: apply only the proven staging set

```powershell
npx.cmd --yes supabase@2.109.1 db push --include-all --db-url $env:STAGING_DB_URL
npx.cmd --yes supabase@2.109.1 migration list --db-url $env:STAGING_DB_URL
```

All 39 local versions must now be recorded. Do not repair an apply failure into an `applied` state.
Capture the error and recreate the staging clone from the untouched backup.

## Phase F: deterministic acceptance

Run the read-only catalog and data verifier:

```powershell
npx.cmd --yes supabase@2.109.1 db query --db-url $env:STAGING_DB_URL --file scripts/verify-supabase-migration-recovery.sql
```

The returned JSON object's top-level `passed` field must be `true`. The verifier checks:

- every required Career Memory, Interview Intelligence, and Enterprise relation and column;
- expected functions and triggers, including the previously missing Enterprise immutable trigger;
- RLS on all new tables;
- no table or function access for `anon` or `authenticated` on server-only modules;
- no unvalidated constraints;
- no AI actor/user foreign-key orphans;
- valid upload expiries and LinkedIn OAuth scopes;
- no completed deletion tombstone missing its privacy-preserving marker.

It reports default-stage drift but does not modify it or fail this recovery on that separate issue.

Run the relevant deterministic application suites with the application configured to use only the
staging clone and non-production integrations:

```powershell
$env:SUPABASE_QA_PROJECT_REF = '<staging project ref>'
npm run qa:checker-db
npm run qa:db
npm run qa:providers
npm run test:career
npm run test:checker
npm run test:recruiter
npm run test:security
npm run test:admin
```

All three live QA commands validate that `SUPABASE_QA_PROJECT_REF` matches `SUPABASE_URL` before
creating a client. They always reject project `mbxgcncckytllkmjycpw`, even if both environment
values point to it.

Then use disposable staging users for one manual smoke path per affected module:

1. Career Memory: create and retrieve a snapshot; confirm the feature remains gated as intended.
2. Interview Intelligence: create a session, record an answer, and complete the session.
3. Enterprise: create an organization/workspace and confirm audit rows cannot be updated.
4. LinkedIn Coach: reserve and consume a private upload manifest without using production Storage.
5. Account deletion: exercise only a disposable staging identity; never test this with a cloned real
   user or a production Clerk identity.

## Production execution gate

This runbook stops before production. A production change requires all of the following:

- reviewed staging evidence from the same repository commit and the pinned CLI version;
- a fresh backup or confirmed point-in-time recovery point;
- a maintenance window and a schema-change freeze;
- named operator and reviewer;
- explicit approval to change project `mbxgcncckytllkmjycpw`;
- a dry run that again lists exactly the four expected migrations;
- a tested restore or forward-fix decision tree.

If approved later, repeat the same repair, dry-run, apply, and acceptance sequence using an explicit
`PRODUCTION_DB_URL`. Do not switch the commands to `--linked`. Copy command output into the incident
record as each gate passes.

## Failure and rollback policy

- `migration repair --status reverted` is not a schema rollback. It only edits migration history.
- On any staging failure, preserve logs, discard the clone, and create a fresh clone from the backup.
- On a production failure, stop traffic-changing jobs and use the pre-approved point-in-time
  restore/backup restore or a reviewed forward fix. Do not improvise reverse DDL.
- Stop on unexpected locks, timeouts, non-zero verifier failures, RLS/privilege exposure, unexpected
  data-repair candidates, migration-list differences, or application test failures.
- Do not delete or rewrite a migration that might have run on any shared environment.

## Follow-up work outside this recovery

1. Make clean database construction deterministic by replacing or regenerating the stale bootstrap
   baseline and testing all migrations from zero in CI.
2. Add a migration-history reconciliation check to release gates.
3. Review the 42 unindexed foreign keys as a separate performance task.
4. The newer-user default-stage drift is repaired by
   `20260731194751_seed_default_application_stages.sql`; it was rehearsed on staging after the
   recovery and still requires the separate production gate.
5. Repair the two Base Resume GitHub projection mismatches through the owning service workflow.
6. Keep Career Memory and Enterprise application features gated until product acceptance is complete,
   even after their database schema exists.
7. Repeat the private Storage bucket/object smoke test in every target environment because database
   clones/backups do not include object binaries.

## Recovery is complete when

- all 39 migrations are recorded in staging and, after separate approval, production;
- the only SQL executed for the incident is the reviewed 34-version history repair plus the four
  expected migrations;
- the read-only verifier returns `passed: true`;
- the affected module tests and disposable-user smoke tests pass;
- no browser-role privilege, external side effect, or unexplained data mutation is introduced;
- the evidence and rollback point are retained with the release record.

## Official references

- [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
- [Supabase CLI database push](https://supabase.com/docs/reference/cli/supabase-db-push)
- [Supabase CLI migration repair](https://supabase.com/docs/reference/cli/supabase-migration-repair)
- [Restore a platform backup to a new project](https://supabase.com/docs/guides/platform/clone-project)
- [Logical backup and restore within Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase branching](https://supabase.com/docs/guides/deployment/branching)
- [Managing development, staging, and production environments](https://supabase.com/docs/guides/deployment/managing-environments)
