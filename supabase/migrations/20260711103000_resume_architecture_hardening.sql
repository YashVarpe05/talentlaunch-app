-- Keep the app-user resume projection synchronized with the current Base Resume.
-- This covers upload, GitHub refresh, version restore, and version removal paths.

alter table public.app_users add column if not exists linkedin_url text;
alter table public.app_users add column if not exists github_url text;
alter table public.app_users add column if not exists github_username text;
alter table public.app_users add column if not exists base_resume_version integer not null default 0;
alter table public.app_users add column if not exists resume_status text not null default 'missing';
alter table public.app_users add column if not exists github_scan jsonb;
alter table public.app_users add column if not exists linkedin_scan jsonb;
alter table public.app_users add column if not exists github_scanned_at timestamptz;
alter table public.app_users add column if not exists linkedin_scanned_at timestamptz;
alter table public.app_users add column if not exists updated_at timestamptz not null default now();

create or replace function public.sync_current_base_resume_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  target_user_id text;
  current_row public.base_resumes%rowtype;
begin
  if tg_op = 'DELETE' then
    target_user_id := old.user_id;
  else
    target_user_id := new.user_id;
  end if;

  select * into current_row
  from public.base_resumes
  where user_id = target_user_id and is_current = true
  order by version desc
  limit 1;

  update public.app_users
  set linkedin_url = nullif(current_row.links #>> '{linkedin,url}', ''),
      github_url = nullif(current_row.links #>> '{github,url}', ''),
      github_username = nullif(current_row.links #>> '{github,username}', ''),
      base_resume_version = coalesce(current_row.version, 0),
      resume_status = case when current_row.id is null then 'missing' else 'current' end,
      github_scan = current_row.github_scan,
      linkedin_scan = current_row.linkedin_scan,
      github_scanned_at = case when current_row.github_scan is null then null else now() end,
      linkedin_scanned_at = case when current_row.linkedin_scan is null then null else now() end,
      updated_at = now()
  where id = target_user_id;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$function$;

drop trigger if exists base_resumes_profile_sync_insert_delete on public.base_resumes;
create trigger base_resumes_profile_sync_insert_delete
after insert or delete on public.base_resumes
for each row execute function public.sync_current_base_resume_profile();

drop trigger if exists base_resumes_profile_sync_update on public.base_resumes;
create trigger base_resumes_profile_sync_update
after update of is_current, links, github_scan, linkedin_scan on public.base_resumes
for each row execute function public.sync_current_base_resume_profile();

update public.app_users as app_user
set linkedin_url = nullif(base.links #>> '{linkedin,url}', ''),
    github_url = nullif(base.links #>> '{github,url}', ''),
    github_username = nullif(base.links #>> '{github,username}', ''),
    base_resume_version = base.version,
    resume_status = 'current',
    github_scan = base.github_scan,
    linkedin_scan = base.linkedin_scan,
    github_scanned_at = case when base.github_scan is null then null else now() end,
    linkedin_scanned_at = case when base.linkedin_scan is null then null else now() end,
    updated_at = now()
from public.base_resumes as base
where base.user_id = app_user.id and base.is_current = true;

revoke all on function public.sync_current_base_resume_profile() from public, anon, authenticated;
grant execute on function public.sync_current_base_resume_profile() to service_role;

create or replace function public.resume_architecture_ready()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    (
      select pg_catalog.bool_and(pg_catalog.to_regclass(required.name) is not null)
      from pg_catalog.unnest(array[
        'public.app_users',
        'public.resume_checker_reports',
        'public.base_resumes',
        'public.resume_interview_sessions',
        'public.resume_versions',
        'public.resume_files',
        'public.resume_upload_sessions',
        'public.career_timeline_events',
        'public.domain_event_outbox',
        'public.resume_audit_log',
        'public.resume_parse_results',
        'public.resume_intelligence_analyses'
      ]::text[]) as required(name)
    )
    and (
      select pg_catalog.count(*) = 10
      from pg_catalog.pg_attribute
      where attrelid = pg_catalog.to_regclass('public.app_users')
        and attname = any(array[
          'linkedin_url', 'github_url', 'github_username', 'base_resume_version',
          'resume_status', 'github_scan', 'linkedin_scan', 'github_scanned_at',
          'linkedin_scanned_at', 'updated_at'
        ]::text[])
        and not attisdropped
    )
    and (
      select pg_catalog.count(*) = 6
      from pg_catalog.pg_attribute
      where attrelid = pg_catalog.to_regclass('public.base_resumes')
        and attname = any(array[
          'resume_id', 'resume_version_id', 'source_file_id',
          'links', 'github_scan', 'linkedin_scan'
        ]::text[])
        and not attisdropped
    )
    and (
      select pg_catalog.count(*) = 2
      from pg_catalog.pg_trigger
      where tgrelid = pg_catalog.to_regclass('public.base_resumes')
        and tgname = any(array[
          'base_resumes_profile_sync_insert_delete',
          'base_resumes_profile_sync_update'
        ]::text[])
        and not tgisinternal
    )
    and exists (select 1 from storage.buckets where id = 'resumes' and public = false);
$function$;

revoke all on function public.resume_architecture_ready() from public, anon, authenticated;
grant execute on function public.resume_architecture_ready() to service_role;

notify pgrst, 'reload schema';
