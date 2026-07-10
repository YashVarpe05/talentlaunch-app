-- Talent Launch resume checker interview simulation sessions.
-- Idempotent migration: safe to run more than once in Supabase SQL editor.

create table if not exists public.resume_interview_sessions (
  id                uuid primary key default gen_random_uuid(),
  user_id           text not null references public.app_users(id) on delete cascade,
  checker_report_id uuid references public.resume_checker_reports(id) on delete set null,
  target_role       text not null,
  resume_snapshot   text not null,
  report_snapshot   jsonb not null,
  questions         jsonb not null default '[]'::jsonb,
  answers           jsonb not null default '[]'::jsonb,
  final_report      jsonb,
  status            text not null default 'in_progress',
  metadata          jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);

alter table public.resume_interview_sessions add column if not exists checker_report_id uuid;
alter table public.resume_interview_sessions add column if not exists target_role text not null default 'Target role';
alter table public.resume_interview_sessions add column if not exists resume_snapshot text not null default '';
alter table public.resume_interview_sessions add column if not exists report_snapshot jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists questions jsonb not null default '[]'::jsonb;
alter table public.resume_interview_sessions add column if not exists answers jsonb not null default '[]'::jsonb;
alter table public.resume_interview_sessions add column if not exists final_report jsonb;
alter table public.resume_interview_sessions add column if not exists status text not null default 'in_progress';
alter table public.resume_interview_sessions add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.resume_interview_sessions add column if not exists completed_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'resume_interview_sessions_checker_report_id_fkey') then
    alter table public.resume_interview_sessions
      add constraint resume_interview_sessions_checker_report_id_fkey
      foreign key (checker_report_id)
      references public.resume_checker_reports(id)
      on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'resume_interview_sessions_status_check') then
    alter table public.resume_interview_sessions
      add constraint resume_interview_sessions_status_check
      check (status in ('in_progress', 'completed'));
  end if;
end $$;

create index if not exists resume_interview_sessions_user_idx
  on public.resume_interview_sessions (user_id, updated_at desc);
create index if not exists resume_interview_sessions_report_idx
  on public.resume_interview_sessions (checker_report_id, created_at desc);

alter table public.resume_interview_sessions enable row level security;

-- Server-only table: accessed from Next.js route handlers through service_role.
revoke all on table public.resume_interview_sessions from anon, authenticated;
grant select, insert, update, delete on table public.resume_interview_sessions to service_role;

notify pgrst, 'reload schema';
