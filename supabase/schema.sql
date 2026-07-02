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
  created_at            timestamptz not null default now(),
  unique (user_id)
);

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
  razorpay_order_id  text,
  razorpay_payment_id text,
  amount             integer,                          -- paise
  status             text not null default 'created',  -- created | paid | failed
  created_at         timestamptz not null default now()
);

-- Lock everything down: server-side (service role) access only.
alter table public.app_users           enable row level security;
alter table public.job_descriptions    enable row level security;
alter table public.resumes             enable row level security;
alter table public.linkedin_audits     enable row level security;
alter table public.github_integrations enable row level security;
alter table public.generated_projects  enable row level security;
alter table public.payments            enable row level security;
