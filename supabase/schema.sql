-- ─────────────────────────────────────────────────────────────────────
-- Talent Launch (product app) — schema
-- Run once in Supabase → SQL Editor.
--
-- Identity lives in Clerk; Supabase stores app data keyed by the Clerk
-- user id (text). All access is server-side via the SERVICE ROLE key
-- (Next.js API routes / server components), so RLS is enabled with NO
-- public policies — the service role bypasses RLS, the anon key sees nothing.
-- ─────────────────────────────────────────────────────────────────────

create table if not exists public.app_users (
  id              text primary key,                  -- Clerk user id
  email           text,
  name            text,
  current_plan    text not null default 'free',      -- free | resume_ats | resume_linkedin | full_package
  plan_expires_at timestamptz,
  created_at      timestamptz not null default now()
);

create table if not exists public.job_descriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references public.app_users(id) on delete cascade,
  company     text,
  title       text,
  category    text,                                   -- dsa | web_dev | ai_ml
  raw_text    text,
  parsed_data jsonb,
  created_at  timestamptz not null default now()
);

create table if not exists public.resumes (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null references public.app_users(id) on delete cascade,
  jd_id           uuid references public.job_descriptions(id) on delete set null,
  original_name   text,
  storage_path    text,                               -- Supabase Storage path of the upload
  parsed_data     jsonb,
  ats_score       numeric,
  match_breakdown jsonb,
  optimized_path  text,                               -- Storage path of the generated DOCX/PDF
  created_at      timestamptz not null default now()
);

create table if not exists public.linkedin_audits (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references public.app_users(id) on delete cascade,
  jd_id        uuid references public.job_descriptions(id) on delete set null,
  storage_path text,
  score        numeric,
  checklist    jsonb,
  created_at   timestamptz not null default now()
);

create table if not exists public.github_integrations (
  id                    uuid primary key default gen_random_uuid(),
  user_id               text not null references public.app_users(id) on delete cascade,
  github_username       text,
  access_token_encrypted text,                        -- encrypt before storing
  profile_score         integer,
  repo_count            integer,
  audit_gaps            jsonb,                        -- cached audit gap list
  audited_at            timestamptz,                  -- when the audit was last run
  created_at            timestamptz not null default now(),
  unique (user_id)
);
-- If upgrading an existing database, run:
--   alter table public.github_integrations add column if not exists audit_gaps jsonb;
--   alter table public.github_integrations add column if not exists audited_at timestamptz;

create table if not exists public.generated_projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null references public.app_users(id) on delete cascade,
  repo_name    text,
  repo_url     text,
  category     text,
  skills       jsonb,
  readme       text,
  pushed_files jsonb,
  created_at   timestamptz not null default now()
);

create table if not exists public.payments (
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null references public.app_users(id) on delete cascade,
  plan_id            text,
  razorpay_order_id  text unique,                      -- markPaymentPaid relies on uniqueness (.single())
  razorpay_payment_id text,
  amount             integer,                          -- paise
  status             text not null default 'created',  -- created | paid | failed
  created_at         timestamptz not null default now()
);
-- If upgrading an existing database, run:
--   alter table public.payments add constraint payments_order_id_unique unique (razorpay_order_id);

-- Lock everything down: server-side (service role) access only.
alter table public.app_users           enable row level security;
alter table public.job_descriptions    enable row level security;
alter table public.resumes             enable row level security;
alter table public.linkedin_audits     enable row level security;
alter table public.github_integrations enable row level security;
alter table public.generated_projects  enable row level security;
alter table public.payments            enable row level security;

-- Phase 7: assisted apply — per-JD application tracker + generated kit.
create table if not exists public.applications (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references public.app_users(id) on delete cascade,
  company     text not null,
  role_title  text not null,
  jd_text     text not null,
  status      text not null default 'saved',  -- saved | applied | interviewing | offer | rejected
  notes       text,
  kit         jsonb,                           -- ApplicationKit (cover letter, form answers, resume)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists applications_user_idx on public.applications (user_id, created_at desc);

alter table public.applications enable row level security;

-- Phase 8: interview prep — generated per-application (questions, answer
-- guides, questions to ask, tips). Idempotent for existing installs.
alter table public.applications add column if not exists interview_prep jsonb;

-- Phase 9: per-user, per-feature usage counters (rate limiting). One row per
-- call; daily caps are enforced by counting rows created since UTC midnight
-- (see src/lib/usage.ts). Cheap to store, easy to reason about, and doubles
-- as a usage-analytics log later.
create table if not exists public.usage_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null references public.app_users(id) on delete cascade,
  feature    text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_events_user_feature_idx
  on public.usage_events (user_id, feature, created_at desc);
alter table public.usage_events enable row level security;
