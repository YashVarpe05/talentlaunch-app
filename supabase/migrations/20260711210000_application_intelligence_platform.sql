-- Versioned Application Intelligence, customizable pipelines, timelines, reminders, and private attachments.

create table if not exists public.application_stages (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  stage_key text not null check (stage_key ~ '^[a-z0-9][a-z0-9_-]{1,49}$'),
  label text not null check (length(label) between 2 and 60),
  position integer not null check (position between 0 and 10000),
  category text not null default 'active' check (category in ('active', 'won', 'lost', 'archived')),
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, stage_key)
);

insert into public.application_stages (user_id, stage_key, label, position, category, is_custom)
select app_user.id, stage.stage_key, stage.label, stage.position, stage.category, false
from public.app_users as app_user
cross join (values
  ('wishlist', 'Wishlist', 10, 'active'), ('preparing', 'Preparing', 20, 'active'),
  ('resume_tailored', 'Resume Tailored', 30, 'active'), ('applied', 'Applied', 40, 'active'),
  ('application_viewed', 'Application Viewed', 50, 'active'), ('assessment', 'Assessment', 60, 'active'),
  ('recruiter_call', 'Recruiter Call', 70, 'active'), ('technical_interview', 'Technical Interview', 80, 'active'),
  ('manager_interview', 'Manager Interview', 90, 'active'), ('hr_interview', 'HR Interview', 100, 'active'),
  ('offer', 'Offer', 110, 'won'), ('accepted', 'Accepted', 120, 'won'),
  ('rejected', 'Rejected', 130, 'lost'), ('archived', 'Archived', 140, 'archived')
) as stage(stage_key, label, position, category)
on conflict (user_id, stage_key) do nothing;

alter table public.applications add column if not exists department text;
alter table public.applications add column if not exists location text;
alter table public.applications add column if not exists employment_type text;
alter table public.applications add column if not exists salary_min bigint;
alter table public.applications add column if not exists salary_max bigint;
alter table public.applications add column if not exists salary_currency text;
alter table public.applications add column if not exists salary_period text;
alter table public.applications add column if not exists recruiter_name text;
alter table public.applications add column if not exists recruiter_email text;
alter table public.applications add column if not exists recruiter_phone text;
alter table public.applications add column if not exists recruiter_url text;
alter table public.applications add column if not exists resume_version_id uuid references public.resume_versions(id) on delete set null;
alter table public.applications add column if not exists portfolio_analysis_id uuid references public.portfolio_analyses(id) on delete set null;
alter table public.applications add column if not exists github_snapshot jsonb;
alter table public.applications add column if not exists linkedin_snapshot jsonb;
alter table public.applications add column if not exists application_date date;
alter table public.applications add column if not exists application_source text;
alter table public.applications add column if not exists stage_key text;
alter table public.applications add column if not exists priority text not null default 'normal';
alter table public.applications add column if not exists deadline timestamptz;
alter table public.applications add column if not exists offer_expires_at timestamptz;
alter table public.applications add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.applications add column if not exists intelligence jsonb;
alter table public.applications add column if not exists intelligence_version integer;
alter table public.applications add column if not exists match_score integer;
alter table public.applications add column if not exists ats_score integer;
alter table public.applications add column if not exists deleted_at timestamptz;

update public.applications set stage_key = case status
  when 'applied' then 'applied' when 'interviewing' then 'technical_interview'
  when 'offer' then 'offer' when 'rejected' then 'rejected' else 'wishlist' end
where stage_key is null;
alter table public.applications alter column stage_key set default 'wishlist';
alter table public.applications alter column stage_key set not null;

alter table public.applications drop constraint if exists applications_priority_check;
alter table public.applications add constraint applications_priority_check check (priority in ('low', 'normal', 'high', 'urgent'));
alter table public.applications drop constraint if exists applications_salary_check;
alter table public.applications add constraint applications_salary_check check (
  (salary_min is null or salary_min >= 0) and (salary_max is null or salary_max >= 0)
  and (salary_min is null or salary_max is null or salary_max >= salary_min)
  and (salary_currency is null or salary_currency ~ '^[A-Z]{3}$')
  and (salary_period is null or salary_period in ('hour', 'month', 'year'))
);
alter table public.applications drop constraint if exists applications_intelligence_scores_check;
alter table public.applications add constraint applications_intelligence_scores_check check (
  (match_score is null or match_score between 0 and 100) and (ats_score is null or ats_score between 0 and 100)
);
alter table public.applications drop constraint if exists applications_metadata_size_check;
alter table public.applications add constraint applications_metadata_size_check check (octet_length(metadata::text) <= 65536);

create table if not exists public.application_intelligence_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  schema_version text not null,
  engine_version text not null,
  intelligence_json jsonb not null,
  overall_score integer not null check (overall_score between 0 and 100),
  resume_score integer not null check (resume_score between 0 and 100),
  confidence_score integer not null check (confidence_score between 0 and 100),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (application_id, version_number),
  unique (application_id, source_fingerprint)
);

create table if not exists public.application_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  event_type text not null check (event_type in ('created', 'stage_changed', 'application_viewed', 'assessment', 'interview_scheduled', 'interview_completed', 'offer_received', 'offer_updated', 'accepted', 'rejected', 'follow_up', 'note', 'document_requested', 'intelligence_generated')),
  title text not null check (length(title) between 2 and 160),
  summary text check (summary is null or length(summary) <= 4000),
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb check (octet_length(metadata::text) <= 32768),
  idempotency_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists application_events_idempotency_idx
  on public.application_events (user_id, idempotency_key) where idempotency_key is not null;

create table if not exists public.application_follow_ups (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  source_key text not null,
  kind text not null check (kind in ('application_follow_up', 'interview_prep', 'deadline', 'offer_expiration', 'document_request')),
  title text not null check (length(title) between 2 and 160),
  reason text not null check (length(reason) between 2 and 1000),
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'dismissed')),
  completed_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, source_key)
);

create table if not exists public.application_companies (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  company_key text not null,
  name text not null check (length(name) between 1 and 200),
  industry text,
  company_size text,
  website_url text,
  recruiter_notes text check (recruiter_notes is null or length(recruiter_notes) <= 8000),
  metadata jsonb not null default '{}'::jsonb check (octet_length(metadata::text) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, company_key)
);

create table if not exists public.application_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  bucket text not null default 'resumes' check (bucket = 'resumes'),
  object_path text not null unique,
  original_name text not null check (length(original_name) between 1 and 255),
  mime_type text not null,
  byte_size integer not null check (byte_size between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists applications_user_stage_updated_idx on public.applications (user_id, stage_key, updated_at desc) where deleted_at is null;
create index if not exists applications_user_deadline_idx on public.applications (user_id, deadline) where deadline is not null and deleted_at is null;
create index if not exists applications_user_company_idx on public.applications (user_id, lower(company), created_at desc) where deleted_at is null;
create index if not exists application_stages_user_position_idx on public.application_stages (user_id, position);
create index if not exists application_intelligence_application_idx on public.application_intelligence_snapshots (application_id, version_number desc);
create index if not exists application_events_application_time_idx on public.application_events (application_id, occurred_at desc);
create index if not exists application_follow_ups_user_due_idx on public.application_follow_ups (user_id, due_at) where status = 'pending';
create index if not exists application_attachments_application_idx on public.application_attachments (application_id, created_at desc);

alter table public.application_stages enable row level security;
alter table public.application_intelligence_snapshots enable row level security;
alter table public.application_events enable row level security;
alter table public.application_follow_ups enable row level security;
alter table public.application_companies enable row level security;
alter table public.application_attachments enable row level security;
revoke all on table public.application_stages, public.application_intelligence_snapshots, public.application_events, public.application_follow_ups, public.application_companies, public.application_attachments from public, anon, authenticated;
grant select, insert, update, delete on table public.application_stages, public.application_intelligence_snapshots, public.application_events, public.application_follow_ups, public.application_companies, public.application_attachments to service_role;

create or replace function public.save_application_intelligence(
  p_user_id text, p_application_id uuid, p_source_fingerprint text,
  p_schema_version text, p_engine_version text, p_intelligence_json jsonb,
  p_overall_score integer, p_resume_score integer, p_confidence_score integer,
  p_ats_score integer, p_generated_at timestamptz
)
returns table(snapshot_id uuid, version_number integer, was_created boolean)
language plpgsql security invoker set search_path = ''
as $function$
declare existing public.application_intelligence_snapshots%rowtype; next_version integer;
begin
  if not exists (select 1 from public.applications where id = p_application_id and user_id = p_user_id and deleted_at is null) then
    raise exception 'APPLICATION_NOT_FOUND';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':' || p_application_id::text, 0));
  select * into existing from public.application_intelligence_snapshots where application_id = p_application_id and source_fingerprint = p_source_fingerprint;
  if found then return query select existing.id, existing.version_number, false; return; end if;
  select coalesce(max(snapshot.version_number), 0) + 1 into next_version from public.application_intelligence_snapshots as snapshot where snapshot.application_id = p_application_id;
  insert into public.application_intelligence_snapshots (user_id, application_id, version_number, source_fingerprint, schema_version, engine_version, intelligence_json, overall_score, resume_score, confidence_score, generated_at)
  values (p_user_id, p_application_id, next_version, p_source_fingerprint, p_schema_version, p_engine_version, p_intelligence_json, p_overall_score, p_resume_score, p_confidence_score, p_generated_at)
  returning id into snapshot_id;
  update public.applications set intelligence = p_intelligence_json, intelligence_version = next_version, match_score = p_overall_score, ats_score = p_ats_score, updated_at = now() where id = p_application_id and user_id = p_user_id;
  insert into public.application_events (user_id, application_id, event_type, title, summary, occurred_at, metadata, idempotency_key)
  values (p_user_id, p_application_id, 'intelligence_generated', 'Application intelligence refreshed', 'Role evidence and readiness scores were recalculated.', p_generated_at, jsonb_build_object('version', next_version, 'score', p_overall_score), 'intelligence:' || p_source_fingerprint)
  on conflict (user_id, idempotency_key) where idempotency_key is not null do nothing;
  was_created := true; version_number := next_version; return next;
end
$function$;

revoke all on function public.save_application_intelligence(text, uuid, text, text, text, jsonb, integer, integer, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.save_application_intelligence(text, uuid, text, text, text, jsonb, integer, integer, integer, integer, timestamptz) to service_role;

create or replace function public.deliver_application_follow_up_notifications(p_limit integer default 100)
returns integer language plpgsql security invoker set search_path = ''
as $function$
declare delivered integer;
begin
  if p_limit < 1 or p_limit > 500 then raise exception 'INVALID_LIMIT'; end if;
  with due as (
    select follow_up.id from public.application_follow_ups as follow_up
    where follow_up.status = 'pending' and follow_up.due_at <= now() and follow_up.notified_at is null
    order by follow_up.due_at limit p_limit for update skip locked
  ), claimed as (
    update public.application_follow_ups as follow_up set notified_at = now(), updated_at = now()
    from due where follow_up.id = due.id returning follow_up.*
  ), inserted as (
    insert into public.user_notifications (user_id, title, body, type, metadata)
    select claimed.user_id, claimed.title, claimed.reason, 'application_reminder',
      jsonb_build_object('applicationId', claimed.application_id, 'followUpId', claimed.id, 'kind', claimed.kind, 'dueAt', claimed.due_at)
    from claimed returning id
  ) select count(*) into delivered from inserted;
  return delivered;
end
$function$;

revoke all on function public.deliver_application_follow_up_notifications(integer) from public, anon, authenticated;
grant execute on function public.deliver_application_follow_up_notifications(integer) to service_role;

notify pgrst, 'reload schema';
