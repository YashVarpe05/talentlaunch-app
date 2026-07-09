-- Talent Launch resume checker report history.
-- Idempotent migration: safe to run more than once in Supabase SQL editor.

create table if not exists public.resume_checker_reports (
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null references public.app_users(id) on delete cascade,
  original_name    text,
  resume_text      text not null,
  builder_markdown text not null,
  report           jsonb not null,
  overall_score    numeric,
  report_pdf_path  text,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.resume_checker_reports add column if not exists original_name text;
alter table public.resume_checker_reports add column if not exists resume_text text not null default '';
alter table public.resume_checker_reports add column if not exists builder_markdown text not null default '';
alter table public.resume_checker_reports add column if not exists report jsonb not null default '{}'::jsonb;
alter table public.resume_checker_reports add column if not exists overall_score numeric;
alter table public.resume_checker_reports add column if not exists report_pdf_path text;
alter table public.resume_checker_reports add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.resume_checker_reports add column if not exists created_at timestamptz not null default now();
alter table public.resume_checker_reports add column if not exists updated_at timestamptz not null default now();

create index if not exists resume_checker_reports_user_idx
  on public.resume_checker_reports (user_id, updated_at desc);
create index if not exists resume_checker_reports_score_idx
  on public.resume_checker_reports (overall_score, updated_at desc);

alter table public.resume_checker_reports enable row level security;

-- Server-only table: accessed from Next.js route handlers through service_role.
revoke all on table public.resume_checker_reports from anon, authenticated;
grant select, insert, update, delete on table public.resume_checker_reports to service_role;

-- Refresh PostgREST so Supabase Data API clients can see the table/grants immediately.
notify pgrst, 'reload schema';
