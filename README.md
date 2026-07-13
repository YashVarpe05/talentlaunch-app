# Talent Launch — product app

The authenticated SaaS app (separate from the marketing/waitlist site). Helps students optimize their **resume, LinkedIn, and GitHub** against a job description.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 · **Clerk** (auth) · **Supabase** (Postgres + Storage) · Razorpay (payments) · a separate Python AI service (called over HTTP).

## Setup

```bash
npm install
cp .env.local.example .env.local   # then fill in keys
npm run dev                         # http://localhost:3000
```

Before deployment, follow [PRODUCTION_READINESS_AUDIT.md](PRODUCTION_READINESS_AUDIT.md). In
particular, apply every migration, use Clerk production keys, set the canonical `APP_URL`, and
configure Razorpay before enabling paid prices. Mock checkout, GitHub pushes, and in-memory
application storage are disabled automatically in production.

Current implementation and operations documentation:

- [Product requirements and release scope](docs/PRODUCT_REQUIREMENTS.md)
- [Engineering architecture](docs/ENGINEERING.md)
- [Environment, deployment, and production operations](docs/OPERATIONS.md)
- [AI engineering context index](.ai/README.md)

### 1. Clerk (auth)
Create an app at [dashboard.clerk.com](https://dashboard.clerk.com) → API keys → copy:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`

### 2. Supabase (data + storage)
Create a project → run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor → Project Settings → API → copy:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — never `NEXT_PUBLIC`)

> Identity lives in Clerk; Supabase stores app data keyed by the Clerk user id. All DB access is server-side via the service-role key, so RLS is on with no public policies.

## Build status — Phase 0 (shell) ✅

- Clerk auth: sign-in/up pages, modal buttons, `/dashboard` protected by middleware.
- Clerk → Supabase user sync (`ensureAppUser`) on dashboard load (degrades gracefully until Supabase is set).
- Dashboard shell: sidebar (Overview / Resume / LinkedIn / GitHub / Billing) + topbar.
- Product schema for all phases.

## Roadmap

| Phase | What |
|---|---|
| **0** ✅ | Shell — auth, accounts, dashboard, schema |
| **1** ✅ | Resume + JD match (free) — upload, score, gaps |
| **2** ✅ | Razorpay payments + plan gating (dev mode without keys) |
| **3** ✅ | Resume optimize (STAR) — inline Markdown editor, live before→after score, ATS-safe DOCX export |
| **4** ✅ | LinkedIn PDF → JD-matched score + prioritized checklist (analyze-and-advise) |
| **5** ✅ | GitHub OAuth → profile audit + auto repo create + README/project push (Git Data API, one commit; dry-run without keys) |
| **6** ✅ | Provider-agnostic AI orchestration — feature routing, multiple encrypted keys/models, retries, failover, circuit breakers, and metadata-only request observability |
| **7** ✅ | Assisted apply — per-JD Application Kit (tailored resume, cover letter, form answers) + tracker board. No unattended bots (LinkedIn ToS) |
| **8** ✅ | Interview Prep — per-application likely questions (behavioral + technical) with STAR answer guides grounded in the resume, questions to ask the interviewer, prep tips |

### Assisted apply (Phase 7)
`/dashboard/applications` is a tracker board (Saved → Applied → Interviewing → Offer / Rejected) —
free for everyone. Any paid plan unlocks per-JD **Application Kits**: a tailored ATS resume, cover
letter and copy-ready answers to the standard form questions, generated from your resume + the saved
JD (mock engine in dev, configured provider chain in production). Deliberately assistive-only: you review
and paste — no auto-apply bots (LinkedIn ToS). Requires the `applications` table — re-run
[`supabase/schema.sql`](supabase/schema.sql) (it's idempotent) if you set up before Phase 7.

### Interview Prep (Phase 8)
Once a tracked job has a JD, any paid plan can generate **Interview Prep** on the application detail
panel: the questions this exact interview is likely to ask (technical from the JD's stack — including
honest-answer prep for skills you're missing — plus behavioral and why-us), each with a *why they ask
it* and a STAR answer guide grounded in your real resume, smart questions to ask the interviewer, and
prep tips. Same engine seam as kits (mock in dev, configured provider chain in production); stored on the
application (`interview_prep` column — re-run [`supabase/schema.sql`](supabase/schema.sql), it's
idempotent).

**Architecture note:** product AI behavior lives behind `src/lib/ai.ts`; provider selection is isolated in
`src/lib/ai-orchestrator.ts`. Resolution order per call is external `AI_SERVICE_URL` (optional legacy
override) → feature-specific provider/model chain → deterministic mock where the feature allows it.
Transient failures retry with bounded backoff and then advance to the next healthy key, model, or provider.
Match **scoring stays deterministic by design** — instant, explainable and free (it re-runs on every
keystroke in the resume editor); the LLM does the generation (rewrites, checklists, READMEs).

### Configure AI providers
1. Apply `supabase/migrations/20260709204154_ai_orchestration.sql`.
2. Open `/dashboard/admin/ai`, add encrypted provider keys and models, then enable the providers to use.
3. Configure feature routes by priority, cost, quality, latency, manual selection, or explicit fallback chain.
Environment variables in `.env.local.example` remain optional deployment bootstrap fallbacks.
Prompts include hard honesty rules: no invented employers/dates/metrics — unknown numbers become
`[X]` placeholders for the student to fill in.

### GitHub setup (Phase 5)
Create an OAuth App (github.com → Settings → Developer settings → OAuth Apps), callback
`http://localhost:3000/api/github/callback`, then set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
and a `TOKEN_ENCRYPTION_KEY` (see `.env.local.example`). Without keys, pushes run in simulated
dry-run mode during development only; production returns a configuration error. Tokens are
AES-256-GCM encrypted at rest; users can disconnect anytime.
