-- Talent Launch Base Resume + public GitHub enrichment.
-- Idempotent migration: safe to run more than once in Supabase SQL editor.

alter table public.app_users add column if not exists linkedin_url text;
alter table public.app_users add column if not exists github_url text;
alter table public.app_users add column if not exists github_username text;
alter table public.app_users add column if not exists base_resume_version integer not null default 0;

create table if not exists public.base_resumes (
  id             uuid primary key default gen_random_uuid(),
  user_id        text not null references public.app_users(id) on delete cascade,
  version        integer not null,
  original_name  text,
  file_path      text,
  file_mime      text,
  file_size      integer,
  resume_text    text not null,
  parsed_data    jsonb not null default '{}'::jsonb,
  report         jsonb not null default '{}'::jsonb,
  overall_score  numeric,
  target_role    text,
  links          jsonb not null default '{}'::jsonb,
  github_scan    jsonb,
  linkedin_scan  jsonb,
  is_current     boolean not null default true,
  uploaded_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (user_id, version)
);

alter table public.base_resumes add column if not exists version integer not null default 1;
alter table public.base_resumes add column if not exists original_name text;
alter table public.base_resumes add column if not exists file_path text;
alter table public.base_resumes add column if not exists file_mime text;
alter table public.base_resumes add column if not exists file_size integer;
alter table public.base_resumes add column if not exists resume_text text not null default '';
alter table public.base_resumes add column if not exists parsed_data jsonb not null default '{}'::jsonb;
alter table public.base_resumes add column if not exists report jsonb not null default '{}'::jsonb;
alter table public.base_resumes add column if not exists overall_score numeric;
alter table public.base_resumes add column if not exists target_role text;
alter table public.base_resumes add column if not exists links jsonb not null default '{}'::jsonb;
alter table public.base_resumes add column if not exists github_scan jsonb;
alter table public.base_resumes add column if not exists linkedin_scan jsonb;
alter table public.base_resumes add column if not exists is_current boolean not null default true;
alter table public.base_resumes add column if not exists uploaded_at timestamptz not null default now();
alter table public.base_resumes add column if not exists created_at timestamptz not null default now();
alter table public.base_resumes add column if not exists updated_at timestamptz not null default now();

create unique index if not exists base_resumes_current_unique
  on public.base_resumes (user_id)
  where is_current;

create index if not exists base_resumes_user_version_idx
  on public.base_resumes (user_id, version desc);

create index if not exists base_resumes_uploaded_idx
  on public.base_resumes (uploaded_at desc);

alter table public.base_resumes enable row level security;

-- Server-only table: accessed from Next.js route handlers through service_role.
revoke all on table public.base_resumes from anon, authenticated;
grant select, insert, update, delete on table public.base_resumes to service_role;

notify pgrst, 'reload schema';

