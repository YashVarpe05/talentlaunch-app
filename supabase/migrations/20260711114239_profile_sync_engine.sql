-- Versioned Unified Career Profiles and explicit, auditable sync decisions.
-- Source records remain authoritative and are never mutated by this engine.

create table if not exists public.unified_career_profile_versions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  resume_id uuid not null,
  resume_version_id uuid not null,
  schema_version text not null,
  source_fingerprint text not null check (source_fingerprint ~ '^[0-9a-f]{64}$'),
  profile_json jsonb not null check (jsonb_typeof(profile_json) = 'object'),
  completeness_score integer not null check (completeness_score between 0 and 100),
  conflict_count integer not null default 0 check (conflict_count >= 0),
  suggestion_count integer not null default 0 check (suggestion_count >= 0),
  generated_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint unified_profile_resume_owner_fk foreign key (resume_id, user_id)
    references public.resumes(id, user_id) on delete cascade,
  constraint unified_profile_version_owner_fk foreign key (resume_version_id, user_id)
    references public.resume_versions(id, user_id) on delete cascade,
  constraint unified_profile_user_version_unique unique (user_id, version_number),
  constraint unified_profile_user_source_unique unique (user_id, source_fingerprint)
);

create table if not exists public.profile_sync_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  profile_version_id uuid not null references public.unified_career_profile_versions(id) on delete cascade,
  suggestion_key text not null check (suggestion_key ~ '^sync_[0-9a-f]{8}$'),
  target_source text not null check (target_source in ('resume', 'github', 'linkedin', 'project_library', 'applications', 'unified_profile')),
  operation text not null check (operation in ('add', 'review', 'merge', 'verify')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  suggestion_json jsonb not null check (jsonb_typeof(suggestion_json) = 'object'),
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_sync_suggestion_unique unique (profile_version_id, suggestion_key),
  constraint profile_sync_suggestion_decision_check check (
    (status = 'pending' and decided_at is null) or
    (status in ('approved', 'rejected') and decided_at is not null)
  )
);

create table if not exists public.profile_sync_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.app_users(id) on delete cascade,
  profile_version_id uuid references public.unified_career_profile_versions(id) on delete set null,
  suggestion_id uuid references public.profile_sync_suggestions(id) on delete set null,
  action text not null check (action in ('profile.generated', 'suggestion.approved', 'suggestion.rejected')),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists unified_profile_user_created_idx
  on public.unified_career_profile_versions (user_id, created_at desc);
create index if not exists unified_profile_resume_version_idx
  on public.unified_career_profile_versions (resume_version_id, user_id);
create index if not exists profile_sync_suggestions_user_status_idx
  on public.profile_sync_suggestions (user_id, status, updated_at desc);
create index if not exists profile_sync_suggestions_profile_idx
  on public.profile_sync_suggestions (profile_version_id, created_at);
create index if not exists profile_sync_audit_user_created_idx
  on public.profile_sync_audit_log (user_id, created_at desc);
create index if not exists profile_sync_audit_profile_idx
  on public.profile_sync_audit_log (profile_version_id, created_at desc)
  where profile_version_id is not null;

alter table public.unified_career_profile_versions enable row level security;
alter table public.profile_sync_suggestions enable row level security;
alter table public.profile_sync_audit_log enable row level security;

revoke all on table public.unified_career_profile_versions from public, anon, authenticated;
revoke all on table public.profile_sync_suggestions from public, anon, authenticated;
revoke all on table public.profile_sync_audit_log from public, anon, authenticated;

grant select, insert, update, delete on table public.unified_career_profile_versions to service_role;
grant select, insert, update, delete on table public.profile_sync_suggestions to service_role;
grant select, insert on table public.profile_sync_audit_log to service_role;

create or replace function public.save_unified_career_profile(
  p_user_id text,
  p_resume_id uuid,
  p_resume_version_id uuid,
  p_schema_version text,
  p_source_fingerprint text,
  p_profile_json jsonb,
  p_completeness_score integer,
  p_conflict_count integer,
  p_suggestion_count integer,
  p_generated_at timestamptz
)
returns table (profile_version_id uuid, version_number integer, was_created boolean)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  existing_id uuid;
  existing_version integer;
  next_version integer;
begin
  if p_user_id is null or char_length(p_user_id) < 3
    or p_source_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_profile_json) <> 'object'
    or p_completeness_score not between 0 and 100
    or p_conflict_count < 0 or p_suggestion_count < 0 then
    raise exception 'INVALID_UNIFIED_PROFILE_INPUT';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id || ':unified-profile', 0));

  select profile.id, profile.version_number
    into existing_id, existing_version
  from public.unified_career_profile_versions as profile
  where profile.user_id = p_user_id
    and profile.source_fingerprint = p_source_fingerprint;

  if existing_id is not null then
    return query select existing_id, existing_version, false;
    return;
  end if;

  select coalesce(max(profile.version_number), 0) + 1
    into next_version
  from public.unified_career_profile_versions as profile
  where profile.user_id = p_user_id;

  insert into public.unified_career_profile_versions (
    user_id, version_number, resume_id, resume_version_id, schema_version,
    source_fingerprint, profile_json, completeness_score, conflict_count,
    suggestion_count, generated_at
  ) values (
    p_user_id, next_version, p_resume_id, p_resume_version_id, p_schema_version,
    p_source_fingerprint, p_profile_json, p_completeness_score, p_conflict_count,
    p_suggestion_count, p_generated_at
  ) returning id into existing_id;

  return query select existing_id, next_version, true;
end;
$function$;

revoke all on function public.save_unified_career_profile(text, uuid, uuid, text, text, jsonb, integer, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_unified_career_profile(text, uuid, uuid, text, text, jsonb, integer, integer, integer, timestamptz)
  to service_role;

create or replace function public.review_profile_sync_suggestion(
  p_user_id text,
  p_suggestion_id uuid,
  p_status text,
  p_reason text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  suggestion public.profile_sync_suggestions%rowtype;
  decision_time timestamptz := pg_catalog.now();
begin
  if p_status not in ('approved', 'rejected')
    or (p_reason is not null and char_length(p_reason) > 500) then
    raise exception 'INVALID_PROFILE_SYNC_DECISION';
  end if;

  select * into suggestion
  from public.profile_sync_suggestions
  where id = p_suggestion_id and user_id = p_user_id
  for update;

  if not found then return 'not_found'; end if;
  if suggestion.status <> 'pending' then return 'already_decided'; end if;

  update public.profile_sync_suggestions
  set status = p_status,
      suggestion_json = pg_catalog.jsonb_set(suggestion_json, '{status}', pg_catalog.to_jsonb(p_status), true),
      decision_reason = p_reason,
      decided_at = decision_time,
      updated_at = decision_time
  where id = p_suggestion_id;

  insert into public.profile_sync_audit_log (
    user_id, profile_version_id, suggestion_id, action, details, created_at
  ) values (
    p_user_id,
    suggestion.profile_version_id,
    p_suggestion_id,
    case when p_status = 'approved' then 'suggestion.approved' else 'suggestion.rejected' end,
    pg_catalog.jsonb_build_object('suggestionKey', suggestion.suggestion_key, 'reason', p_reason),
    decision_time
  );
  return 'reviewed';
end;
$function$;

revoke all on function public.review_profile_sync_suggestion(text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.review_profile_sync_suggestion(text, uuid, text, text)
  to service_role;

notify pgrst, 'reload schema';
