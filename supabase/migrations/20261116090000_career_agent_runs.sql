-- Career Agent: one resumable run per student per input fingerprint. A run holds each specialist
-- agent's bounded output (steps) and the coordinator's plan. It stores references and projections
-- of data other modules already own; it never stores resume text, prompts or model responses.

create table if not exists public.career_agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  trigger text not null check (trigger in ('resume_upload', 'job_saved', 'interview_finished', 'manual', 'page_view')),
  status text not null default 'running' check (status in ('running', 'completed', 'partial', 'failed')),
  input_fingerprint text not null check (input_fingerprint ~ '^[0-9a-f]{64}$'),
  engine_version text not null check (char_length(engine_version) between 1 and 40),
  steps jsonb not null default '[]'::jsonb check (
    jsonb_typeof(steps) = 'array'
    and jsonb_array_length(steps) <= 12
    and pg_column_size(steps) <= 65536
  ),
  plan jsonb check (plan is null or (jsonb_typeof(plan) = 'object' and pg_column_size(plan) <= 65536)),
  attempts integer not null default 0 check (attempts between 0 and 20),
  lease_until timestamptz,
  error text check (error is null or char_length(error) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint career_agent_runs_user_fingerprint_key unique (user_id, input_fingerprint),
  constraint career_agent_runs_time_check check (
    updated_at >= created_at
    and (completed_at is null or completed_at >= created_at)
  )
);

create index if not exists career_agent_runs_user_recent_idx
  on public.career_agent_runs (user_id, updated_at desc);

alter table public.career_agent_runs enable row level security;
revoke all on table public.career_agent_runs from public, anon, authenticated;
grant select, insert, update, delete on table public.career_agent_runs to service_role;
