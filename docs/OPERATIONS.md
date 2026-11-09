# TalentLaunch Operations Guide

## Local setup

Requirements:

- Node.js 24
- npm with lockfile installs
- a Clerk development instance
- a Supabase project for persistence tests

```bash
npm ci
copy .env.local.example .env.local
npm run dev
```

Never commit `.env.local`, downloaded provider credentials, database passwords or generated test
artifacts.

## Database deployment

For an existing database, apply pending files from `supabase/migrations` in timestamp order. Do not
re-run migrations already recorded or paste the complete schema snapshot over a live database.
`supabase/schema.sql` is the idempotent bootstrap baseline for a new project; apply every migration
that is not already represented in the target database after loading it.

If migration history disagrees with the live catalog, stop normal deployment. Do not bulk-repair
history or run an ambiguous `db push`. Use the staging-first, evidence-gated procedure in
[`SUPABASE_MIGRATION_RECOVERY_RUNBOOK.md`](./SUPABASE_MIGRATION_RECOVERY_RUNBOOK.md).

After migrations run:

```bash
SUPABASE_QA_PROJECT_REF=<non-production-project-ref>
npm run qa:checker-db
npm run qa:db
npm run qa:providers
```

The live QA commands require the explicit project ref to match `SUPABASE_URL` and hard-block the
TalentLaunch production project. `qa:db` creates and cleans up disposable database and private
Storage records, so run it only against an isolated non-production project.

Run this in the Supabase SQL editor when investigating catalog health:

```sql
select public.database_integrity_report();
```

All application tables use RLS with browser-role grants revoked. The service-role key is server-only.

## Required production environment

### Application and authentication

- `APP_URL`: canonical HTTPS origin. Vercel can fall back to
  `VERCEL_PROJECT_PRODUCTION_URL`, but an explicit custom-domain value is preferred.
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`: production Clerk instance key.
- `CLERK_SECRET_KEY`: production Clerk secret.
- Clerk sign-in, sign-up and fallback redirect variables from `.env.local.example`.

### Supabase and encryption

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CONFIG_ENCRYPTION_KEY`: 32-byte base64 key for encrypted integration configuration.
- `TOKEN_ENCRYPTION_KEY`: independent 32-byte base64 key for GitHub OAuth tokens.

Rotate encryption keys only with a migration plan for existing ciphertext.

### GitHub

- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- OAuth callback: `${APP_URL}/api/github/callback`

Use separate OAuth applications for localhost and production because a GitHub OAuth App supports
one callback URL. Verify the authorization page shows the intended HTTPS origin before launch.

### Razorpay

- `NEXT_PUBLIC_RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- Webhook endpoint: `${APP_URL}/api/payments/webhook`

Do not enable non-zero production prices until a low-value order, verification, webhook replay and
refund have all been tested. Missing production keys return a service-unavailable response; mock
paid activation is restricted to development and Playwright.

### AI

Preferred production configuration is encrypted through `/dashboard/admin/ai`. Environment keys
are bootstrap fallbacks. At least one enabled provider, key, model and feature route is required.

Supported bootstrap providers are listed in `.env.local.example`. `AI_SERVICE_URL` is an advanced
override. Keep `ALLOW_PRIVATE_AI_ENDPOINTS=false` unless the service is intentionally hosted on a
trusted private network.

### LinkedIn Coach

- Apply `20260723223523_linkedin_upload_manifest.sql` before enabling direct LinkedIn Coach uploads.
  It creates the service-role-only upload manifest, atomic capacity reservation, replay protection,
  account-deletion reservation, and Resume quarantine safeguards.
- The service creates or hardens three private buckets when first used:
  `linkedin-coach-archive-staging`, `linkedin-coach-document-staging`, and
  `linkedin-coach-media-staging`. Confirm they remain private and retain their configured MIME and
  size limits after infrastructure changes.
- Signed upload targets last two hours and their manifests last three hours. Analysis claims each
  target once, verifies exact MIME and byte size, and replaces the raw object with a tiny private
  blocker. Keep `/api/admin/reminders/run` scheduled so expired blockers and abandoned objects
  are removed from database-indexed batches.
- The analysis request itself is capped below the platform function-body limit. Browser uploads use
  private Storage directly; the inline fallback is intentionally limited to 3 MiB and is only for a
  temporary Storage outage.
- Profile evidence must come from the member's data-export ZIP, saved profile PDF, manual input, or
  a future approved official API. A supplied LinkedIn URL is normalized but never fetched. Apply
  `20260724093000_linkedin_base_resume_draft_source.sql` to enable the explicitly unverified
  `base_resume_draft` URL-first planning source. Optional
  photo and banner review stores technical metadata and findings only; raw images, original image
  filenames, and file hashes are not saved in analysis history.
- Checklist email requires all Coach findings to have persisted decisions, a verified primary
  account address, plus an Admin Integrations email
  configuration with provider `resend`, a valid From address, and an encrypted API key. Sending is
  user-triggered after the full review. Each analysis UUID claims one `notification_deliveries` row
  under a two-minute pre-provider processing lease and becomes the provider idempotency key. The
  same migration installs a service-role-only, row-locked progress RPC so decisions cannot race or
  change after delivery starts. Delivered requests are idempotent and explicit failed/skipped
  requests may be retried up to the safe limit. Immediately before contacting the provider, the
  delivery receives a durable attempt fence. An ambiguous outcome or a failure to persist the
  provider result remains fenced and is never retried automatically; an operator must reconcile it
  against the Resend message log before marking the row delivered or failed.
- Run `npm run qa:linkedin-calibration` before activating a new LinkedIn prompt version. Prompt
  activation remains an explicit admin operation; a deploy must not silently replace the active
  production prompt.

### Portfolio Intelligence

- `BROWSERLESS_URL` and `BROWSERLESS_TOKEN` enable the bounded rendered-HTML fallback for
  JavaScript-heavy portfolio websites. They may instead be stored encrypted in Admin Integrations.
- `PAGESPEED_API_KEY` is optional and may instead be stored encrypted in
  `/dashboard/admin/integrations`.
- Apply `20260711125000_portfolio_intelligence_platform.sql` before enabling portfolio analysis.
- Without Browser Rendering, JavaScript shells are marked incomplete instead of being scored as a
  complete website. Without PageSpeed, Lighthouse and Core Web Vitals fields are marked unavailable.
- The crawler accepts public HTTP/HTTPS pages only, rejects private networks and custom ports,
  revalidates redirects, respects `robots.txt`, and stores only bounded structured evidence.

### Application Intelligence

- Apply `20260711210000_application_intelligence_platform.sql` before enabling intelligent
  analysis, custom stages, reminders, company profiles, and private attachments.
- The existing five application statuses remain a compatibility projection; `stage_key` is the
  customizable workflow state.
- The reminder cron also delivers due application follow-ups into `user_notifications`.
- Application documents use the hardened PDF/DOCX validator and private Resume Storage bucket.
  Signed download links expire after five minutes.
- Match and outcome-readiness scores describe visible preparation evidence, not hiring probability.

### Career Memory

- Apply `20260711230000_career_memory_knowledge_graph.sql` after the Profile Sync, Portfolio, and
  Application Intelligence migrations.
- `CONFIG_ENCRYPTION_KEY` also encrypts the reusable AI career context. Losing or rotating this key
  without re-encrypting stored contexts makes those contexts unreadable.
- Career Memory tables are service-role only. Source modules remain authoritative; snapshots and
  graph records are derived, append-only projections.
- Users can export or delete derived memory from `/dashboard/memory`. Account deletion removes it
  through the existing `app_users` cascade.
- Source updates schedule idempotent post-response refreshes. Opening Career Memory also repairs a
  missed refresh from the latest source records.

### Learning recommendations

- Apply `20261108140500_learning_resources.sql`. It adds `learning_resources`,
  `learning_catalog_searches`, and `learning_resource_proposals`, all service-role only.
- Set `YOUTUBE_API_KEY` (YouTube Data API v3, a key restricted to that API). Without it the sync
  skips YouTube and still refreshes the seed and Microsoft Learn.
- `GET /api/internal/jobs/learning-catalog` runs daily with `Authorization: Bearer <CRON_SECRET>`.
  The response reports each source's status, resource count, and YouTube searches used.
- The quota guard counts searches in the last 24 hours from `learning_catalog_searches`, so a manual
  rerun on the same day cannot exceed 80 searches (8,000 of the 10,000 daily units). A failed
  search stops the YouTube step for that run.
- To retire a resource, set `active = false`; the next sync of a seed or Microsoft Learn row sets it
  back to active, so remove it from the seed too.

### Interview Intelligence

- Apply `20260711233000_interview_intelligence_platform.sql` after Resume Foundation, Profile Sync,
  Application Intelligence, and Career Memory migrations.
- The existing `interview_prep` entitlement and daily usage limit govern session creation; this does
  not introduce a second billing model.
- Answer attempts are append-only. Session answer and completion writes use ownership-checked,
  row-locked database functions.
- AI feedback uses configured model routing and Career Memory. Deterministic scoring remains available
  during provider outages, and protected traits are excluded from scoring.
- Completing a session schedules a Career Memory refresh after the response. Opening Career Memory
  repairs a missed derived refresh from source records.

### Interview voice

- Voice answers need an OpenAI or Groq key (env or Admin > AI). Rate limits: 60 voice answers and
  120 typed answers per hour per user.
- Live calls need migration `20261108120000_interview_live_call_audit.sql`, an OpenAI key, and
  `INTERVIEW_LIVE_ENABLED=true`. Admin > Integrations > Interview Live Call sets model, voice, daily
  minutes (default 20), and cost per minute; calls cap at 15 minutes and 6 starts per day.
- Before setting `INTERVIEW_LIVE_ENABLED=true`, resolve two open risks. Nothing on the server ends a
  call at its granted length yet, so a modified client that never sends the end request keeps the call
  open until the provider's session limit (its minutes are charged, not refunded). And the browser owns
  the Realtime data channel, so a modified client can send `session.update` to replace the interviewer
  instructions and use the call as a general voice model on the operator's key. The fix is a scheduled
  sweeper that hangs up calls past `startedAt + grantedMinutes`, plus a server sideband connection
  (`wss://api.openai.com/v1/realtime?call_id=…`) that re-asserts or ends a modified session.
- Concurrent starts keep only the earliest call, and a unique index makes ending a call (and refunding
  its unused minutes) happen once. Voice uploads are capped at 48 KB per stated second, and
  transcription cost uses the provider's measured duration when it reports one.

### Account deletion lifecycle

- Apply `20260723223523_linkedin_upload_manifest.sql` before enabling self-service account deletion.
  The service-role-only reservation function deactivates the app account and creates its durable
  cleanup tombstone atomically.
- Deletion seals outstanding private resume upload paths until their conservative three-hour token
  window expires. After Clerk identity removal, the raw tombstone remains for at least 15 minutes
  so the scheduled finalizer performs another storage sweep after ordinary in-flight writes stop.
- Finalization deletes product rows and replaces the raw Clerk user ID with a SHA-256-only deletion
  receipt. The receipt expires after 30 days and blocks accidental account re-creation during that
  window; it is never exposed to browser roles.
- Immutable admin, recruiter, and enterprise ledgers retain their event structure for operational
  integrity, but finalization removes direct user foreign keys and recursively scrubs the raw Clerk
  user ID from identifiers, text, and JSON payloads before deleting the account row. AI request and
  configuration actor fields use `ON DELETE SET NULL` foreign keys so delayed attempts cannot restore
  a deleted identity.
- Expired admin-audit movement runs only through the service-role archive RPC in batches of at most
  1,000. The source copy, secret-key redaction, archive insert, and active-ledger delete are one
  transaction under the same global and per-user locks as account finalization; the archive table is
  otherwise read-only to the service role.
- Keep `/api/admin/reminders/run` scheduled. Its response reports account-deletion
  `completed`, `deferred`, and `failed` counts; investigate repeated failures without logging raw
  user IDs or storage tokens.

### Scheduled work

- `CRON_SECRET`: bearer credential for reminder and domain-event worker endpoints.

Configure a scheduler for:

- `GET /api/internal/jobs/domain-events`
- `GET /api/admin/reminders/run`
- `GET /api/internal/jobs/job-feed` (daily job board sync; `maxDuration` 300 with a 240-second
  sync budget, so sources that do not fit wait for the next run)

All three calls require `Authorization: Bearer <CRON_SECRET>`. Authenticated `POST` remains available for
external scheduler compatibility.

The checked-in `vercel.json` uses one daily invocation per route so the project remains deployable on
Vercel Hobby. Reminder delivery uses the rule's UTC timestamp and a bounded 72-hour catch-up window,
so a daily invocation never sends early and can recover a delayed or missed invocation before a
delivery row is reserved. This is a low-volume fallback: each worker uses bounded batches, and
sustained daily arrivals above those limits create backlog rather than merely a one-day delay.
Failed, skipped, or interrupted subscription-delivery rows are retained for operator review and are
not automatically retried.

For production-scale or user-visible scheduled publishing, use Vercel Pro/Enterprise or another
reliable authenticated scheduler. Change domain events to `*/5 * * * *` and reminders to
`*/15 * * * *`, then monitor backlog, duration, failures, and overlapping invocations.

### Job feed

- Apply `20261109090000_job_feed.sql`. It seeds 29 public employer boards verified on 2026-11-08.
- Manage boards at `/dashboard/admin/job-sources`. "Verify and add" runs a live fetch and refuses a
  board with no roles open to India. "Sync now" runs a 45-second admin sync; the cron covers the rest.
- A board that fails repeatedly shows its failure count and last error. Pause it if the employer
  moved to another platform; its open roles close on the next sync after the board is fixed or removed.
- Adzuna stays off unless `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` and `ADZUNA_LICENSED=true` are set.
  Only set the flag once a commercial licence is signed; listings then carry the required "Adzuna" label.
- Outbound board fetches use the shared SSRF guard. Networks whose DNS returns NAT64 addresses
  (`64:ff9b::/96`) are treated as private by that guard, so local syncs on such networks fail while
  Vercel deployments are unaffected.

### Recruiter Workspace

- Apply `20260712010000_recruiter_workspace.sql` after the Profile Sync, Application Intelligence,
  Career Memory, and Interview Intelligence migrations.
- Confirm `/dashboard/admin` reports the recruiter tables and consent functions as ready.
- Test with two accounts: a recruiter requests specific scopes, the candidate approves only some,
  and the recruiter sees only those sources.
- Revoke the grant from `/dashboard/sharing`; the recruiter must immediately lose candidate detail,
  match snapshots must clear, and non-final pipeline entries must become withdrawn.
- Resume downloads must use expiring signed URLs. Never make the existing Resume bucket public.

### Enterprise Workspaces

- Apply `20260712050000_enterprise_workspaces.sql` after
  `20260712010000_recruiter_workspace.sql`.
- Confirm `/dashboard/admin` reports the enterprise tables and invitation/workspace functions as
  ready before enabling `/dashboard/organization`.
- Test isolation with two workspaces: a manager from one workspace must not read, invite, update,
  export, or restore records from the other.
- Accept invitations only from an active TalentLaunch account whose verified email exactly matches
  the invited address.
- Rotate enterprise API keys by creating a replacement and revoking the previous key. Plaintext keys
  cannot be recovered because only the hash and display prefix are stored.
- Treat enterprise backups as configuration backups. Student records, consent, API keys, and audit
  history are deliberately excluded and cannot be overwritten by restore.
- Run `npm run test:recruiter` after schema or permission changes.

## Optional observability

### Sentry

- `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`
- `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` for source maps
- server and browser trace sample rates

### PostHog

- browser project token and host
- optional server project token and host for domain events
- replay remains disabled unless explicitly enabled

### Langfuse

- `LANGFUSE_PUBLIC_KEY`
- `LANGFUSE_SECRET_KEY`
- `LANGFUSE_BASE_URL`

Telemetry intentionally excludes resume text, prompts, model output and secrets.

## CI and evaluations

`.github/workflows/quality.yml` runs clean install, lint, TypeScript, tests, production build and
Playwright on pushes and pull requests.

AI evaluations are manual unless repository variable `AI_EVALS_ENABLED=true`. Add one supported AI
provider secret and optionally `AI_EVAL_MODEL`. Evaluation JUnit output is uploaded as a short-lived
artifact and must remain ignored locally.

## Production verification

1. Confirm the Vercel deployment is Ready and the canonical alias resolves.
2. Confirm Clerk uses a production instance and sign-in/sign-out work.
3. Upload a disposable resume and open its report, builder and history.
4. Create an application and reuse its job description in the checker.
5. Verify GitHub OAuth, public scan and one disposable repository push.
6. Complete one Razorpay payment and refund; verify admin revenue and entitlement state.
7. Verify admin users, projects, integrations, pricing, payments, AI usage and audit logs.
8. Check Sentry, PostHog, Langfuse and worker delivery only when those services are configured.

## Incident defaults

- AI provider outage: fail over through configured candidates; do not return fabricated content.
- Database schema mismatch: fail mutations safely and show the mapped migration in admin health.
- Payment uncertainty: keep entitlement pending until provider confirmation or webhook recovery.
- GitHub failure: retain the unlock and return a retryable error; never report a simulated production
  push as successful.
- Resume parsing failure: retain the source only when secure publication completed; otherwise clean
  quarantine storage and return a safe validation error.
## AI Intelligence Operations

Apply `supabase/migrations/20260712030000_ai_intelligence_platform.sql` after the AI orchestration migrations. The migration is server-only: RLS is enabled, browser roles are revoked, and only `service_role` receives table access.

Use `/dashboard/admin/ai` to inspect prompt, model, agent, cost, latency, fallback, quality, feedback, alert, and experiment metrics. Prompt activation, rollback, experiments, alerts, and recommendation decisions are audited. Generated optimization recommendations are advisory and never modify routing automatically.

Operational checks:

- Treat schema compliance below 90%, failure rates above 30%, model failure above 50%, average latency above 20 seconds, or sustained retries as investigation triggers.
- Keep `CONFIG_ENCRYPTION_KEY` stable; changing it makes encrypted feedback corrections unreadable.
- Run `npm run test:ai` and `npm run eval:ai` before activating a prompt version.
- Never put prompts, resumes, model outputs, API keys, or manual correction plaintext into logs or analytics metadata.
