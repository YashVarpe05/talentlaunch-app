# Supabase Migration Recovery Staging Evidence

Status: accepted Free-plan staging rehearsal plus default-stage follow-up. Production was not
changed.

## Execution identity

| Field | Value |
| --- | --- |
| Local execution date | 2026-08-01 (Asia/Calcutta) |
| Evidence timestamp | 2026-07-31T19:57:31Z |
| Recovery baseline commit | `48d5dcce6af99c27ef17d9a85046c0f24f771878` |
| Supabase CLI | `2.109.1` |
| Source project | `mbxgcncckytllkmjycpw` (`Talent_hub_app`) |
| Staging project | `gbjdapqmgkickxfiebir` (`TalentLaunch Migration Recovery Staging`) |
| Region | Northeast Asia (Tokyo), `ap-northeast-1` |
| PostgreSQL | `17.6` |
| Billing decision | Supabase Free; no paid restore, PITR, or plan upgrade |

The repository remained linked to the source project for read-only inspection. Every staging
database command used an explicit staging connection. No Vercel environment was pointed at staging.

## Clone and isolation evidence

Supabase's paid Restore-to-New-Project flow was unavailable on the Free plan, so the staging project
was populated through the documented logical roles/schema/data workflow with PostgreSQL 18 client
tools. The temporary dump excluded migration history, which was reconciled separately.

- Source database size at preflight: `29,920,403` bytes.
- Source external-operation extensions: `pg_cron=false`, `pg_net=false`, `wrappers=false`.
- Public tables: source `85`, staging `85`.
- Public rows: source `1,773`, staging `1,773`.
- Per-table row-count SHA-256 on both projects:
  `e8f3ea489aff72dde39d5f56848b109ddd098b984f247a9c618e4ea3d06be490`.
- Supabase Auth users: source `0`, staging `0` (TalentLaunch uses Clerk identity).
- Storage metadata rows: source `16`, staging `16`.

Storage object binaries, Edge Functions, project secrets, Auth settings, and Realtime settings were
not copied by this database-only rehearsal. No application deployment uses the staging project.

## Migration gates

The replay-sensitive preflight returned zero for all four values:

- upload expiry backfill candidates;
- completed deletion tombstones to migrate;
- application users to deactivate;
- orphaned AI actor references to clear.

Logical restore produced an empty staging migration history. The one version recorded in production,
`20260726030813`, was first restored to staging history. The rehearsal then marked 26 strongly
evidenced versions and 8 superseded-but-present versions as applied. This produced exactly 35
recorded versions.

The dry run returned exactly these four pending files, in order:

1. `20260711230000_career_memory_knowledge_graph.sql`
2. `20260711233000_interview_intelligence_platform.sql`
3. `20260712050000_enterprise_workspaces.sql`
4. `20260723223523_linkedin_upload_manifest.sql`

All four applied successfully to staging. The recovery migration-history count was `39`.

After accepting the recovery, the separate, forward-only
`20260731194751_seed_default_application_stages.sql` migration was created through the pinned CLI.
Its dry run listed only that file. It backfilled the 14 canonical stages idempotently and installed
an `AFTER INSERT` trigger using a `SECURITY INVOKER` function for future users. After application,
staging records `40` migrations. Production remains at its original single recorded migration,
`20260726030813`.

## Acceptance evidence

`scripts/verify-supabase-migration-recovery.sql` returned `passed=true` and
`catalog.passed=true` with:

- zero missing relations, columns, functions, or triggers;
- zero required tables with RLS disabled;
- zero browser table privileges or function execute grants;
- zero unvalidated constraints;
- zero AI actor orphans;
- zero invalid upload expiries;
- zero invalid LinkedIn OAuth-scope rows;
- zero completed deletion tombstones without a marker.

Before the follow-up migration, the verifier reported `5` users missing default application stages.
After the backfill it reports `0`; the trigger and invoker-security function were also confirmed in
the PostgreSQL catalog. A fresh disposable API user received all `14` stages automatically.

The original recovery acceptance suites passed:

- `npm run test:career`
- `npm run test:checker`
- `npm run test:recruiter`
- `npm run test:security`
- `npm run test:admin`

After adding the target lock and default-stage migration, the complete `npm test` suite, touched-file
ESLint, TypeScript (`tsc --noEmit`), and the Next.js production build all passed.

The live QA commands now require `SUPABASE_QA_PROJECT_REF` to match the canonical project URL and
always reject the TalentLaunch production ref before creating a client. The staging secret API key
was retrieved into process memory for this run and was neither printed nor persisted.

- `npm run qa:checker-db`: passed; all required Resume tables, functions, and the private `resumes`
  bucket were available.
- `npm run qa:providers`: passed; the only warning was expected because Razorpay is not configured
  while project unlock pricing remains `0 INR`.
- `npm run qa:db`: passed; the disposable user received 14 stages, private Storage upload and signed
  download returned matching bytes, the sixth limited call returned `429`, and all created rows and
  the object were removed.

The three LinkedIn Coach buckets were also inspected directly. All are private and retain their
configured limits: archive ZIP `20 MiB`, document PDF `5 MiB`, and JPEG/PNG media `8 MiB`. The final
read-only recovery verifier returned `passed=true`, `catalog.passed=true`, and
`usersMissingDefaultApplicationStage=0`.

## Retention and next gate

Production-derived local SQL dump files were removed after parity and acceptance passed. They are not
recoverable locally, but can be recreated from the unchanged source using the documented logical dump
procedure. The staging database password remains only in the ignored, Windows-DPAPI-encrypted local
file under `tmp/migration-recovery-staging/` so the staging project can be revisited.

This evidence does not authorize production repair. Production still requires the explicit human
gate, a fresh backup or recovery point, a maintenance window, a fresh migration dry run, and a
reviewed decision about including the separate default-stage migration.
