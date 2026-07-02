# Talent Launch — product app

The authenticated SaaS app (separate from the marketing/waitlist site). Helps students optimize their **resume, LinkedIn, and GitHub** against a job description.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind v4 · **Clerk** (auth) · **Supabase** (Postgres + Storage) · Razorpay (payments) · a separate Python AI service (called over HTTP).

## Setup

```bash
npm install
cp .env.local.example .env.local   # then fill in keys
npm run dev                         # http://localhost:3000
```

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
| **6** ✅ | In-house AI brain — `lib/llm.ts` (Claude API, structured outputs); real LLM powers resume optimize, LinkedIn analysis and README generation when `ANTHROPIC_API_KEY` is set |
| 7 | Assisted apply — per-JD Application Kit (tailored resume, cover letter, form answers) + tracker board. No unattended bots (LinkedIn ToS) |

**Architecture note:** all AI behavior lives behind the seam in `src/lib/ai.ts`. Resolution order per
call: external `AI_SERVICE_URL` (optional override) → in-house LLM (`ANTHROPIC_API_KEY` set) →
deterministic mock. Any LLM error falls back to the mock, so the product never breaks on API issues.
Match **scoring stays deterministic by design** — instant, explainable and free (it re-runs on every
keystroke in the resume editor); the LLM does the generation (rewrites, checklists, READMEs).

### Activate the AI brain (Phase 6)
1. Get an API key at [console.anthropic.com](https://console.anthropic.com) (pay-as-you-go).
2. Set `ANTHROPIC_API_KEY` in `.env.local` (optionally `LLM_MODEL`; default `claude-opus-4-8`).
3. Restart. The dev-mode banners disappear and optimize/LinkedIn/README calls use the real model.
Prompts include hard honesty rules: no invented employers/dates/metrics — unknown numbers become
`[X]` placeholders for the student to fill in.

### GitHub setup (Phase 5)
Create an OAuth App (github.com → Settings → Developer settings → OAuth Apps), callback
`http://localhost:3000/api/github/callback`, then set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
and a `TOKEN_ENCRYPTION_KEY` (see `.env.local.example`). Without keys, pushes run in simulated
dry-run mode. Tokens are AES-256-GCM encrypted at rest; users can disconnect anytime.
