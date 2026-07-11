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
`supabase/schema.sql` is the idempotent bootstrap snapshot for a new project.

After migrations run:

```bash
npm run qa:checker-db
npm run qa:db
npm run qa:providers
```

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

### Scheduled work

- `CRON_SECRET`: bearer credential for reminder and domain-event worker endpoints.

Configure a scheduler for:

- `POST /api/internal/jobs/domain-events`
- `POST /api/admin/reminders/run`

Both calls require `Authorization: Bearer <CRON_SECRET>`.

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
