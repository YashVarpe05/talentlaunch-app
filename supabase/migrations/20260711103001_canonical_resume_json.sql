-- Remove the retired embedded parser projection and synchronize compatibility
-- columns with the canonical Resume JSON stored in resume_versions.

create extension if not exists pgcrypto;

-- Match the application's stable JSON serialization so migrated immutable
-- versions retain a valid document_hash after removing retired extensions.
create or replace function public._migration_stable_resume_json(value jsonb)
returns text
language sql
immutable
strict
parallel safe
security invoker
set search_path = ''
as $function$
  select case pg_catalog.jsonb_typeof(value)
    when 'object' then coalesce((
      select '{' || pg_catalog.string_agg(
        pg_catalog.to_jsonb(entry.key)::text || ':' || public._migration_stable_resume_json(entry.value),
        ',' order by entry.key collate "C"
      ) || '}'
      from pg_catalog.jsonb_each(value) as entry(key, value)
    ), '{}')
    when 'array' then coalesce((
      select '[' || pg_catalog.string_agg(
        public._migration_stable_resume_json(item.value),
        ',' order by item.ordinality
      ) || ']'
      from pg_catalog.jsonb_array_elements(value) with ordinality as item(value, ordinality)
    ), '[]')
    else value::text
  end;
$function$;

revoke all on function public._migration_stable_resume_json(jsonb) from public, anon, authenticated;

do $migration$
declare
  immutable_trigger_exists boolean;
begin
  select exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = pg_catalog.to_regclass('public.resume_versions')
      and tgname = 'resume_versions_immutable_ready'
      and not tgisinternal
  ) into immutable_trigger_exists;

  if immutable_trigger_exists then
    execute 'alter table public.resume_versions disable trigger resume_versions_immutable_ready';
  end if;

  begin
    with candidates as (
      select
        id,
        (document_json #- array['extensions', 'talentlaunch:structured'])
          #- array['extensions', 'talentlaunch:legacyParsedData'] as canonical_document
      from public.resume_versions
      where document_json #> array['extensions', 'talentlaunch:structured'] is not null
         or document_json #> array['extensions', 'talentlaunch:legacyParsedData'] is not null
    )
    update public.resume_versions as version
    set document_json = candidate.canonical_document,
        document_hash = pg_catalog.encode(
          digest(
            pg_catalog.convert_to(public._migration_stable_resume_json(candidate.canonical_document), 'UTF8'),
            'sha256'
          ),
          'hex'
        )
    from candidates as candidate
    where version.id = candidate.id;
  exception when others then
    if immutable_trigger_exists then
      execute 'alter table public.resume_versions enable trigger resume_versions_immutable_ready';
    end if;
    raise;
  end;

  if immutable_trigger_exists then
    execute 'alter table public.resume_versions enable trigger resume_versions_immutable_ready';
  end if;
end
$migration$;

drop function if exists public._migration_stable_resume_json(jsonb);

update public.base_resumes as base
set parsed_data = version.document_json
from public.resume_versions as version
where base.resume_version_id = version.id
  and version.document_json ? 'documentId'
  and version.document_json ? 'metadata'
  and base.parsed_data is distinct from version.document_json;

update public.resume_checker_reports as report
set metadata = jsonb_set(
  coalesce(report.metadata, '{}'::jsonb),
  '{resumeDocument}',
  version.document_json,
  true
)
from public.resume_versions as version
where report.resume_version_id = version.id
  and version.document_json ? 'documentId'
  and version.document_json ? 'metadata'
  and report.metadata #> '{resumeDocument}' is distinct from version.document_json;

create or replace function public.sync_base_resume_canonical_document()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  canonical_document jsonb;
begin
  if new.resume_version_id is null then return new; end if;
  select version.document_json into canonical_document
  from public.resume_versions as version
  where version.id = new.resume_version_id and version.user_id = new.user_id;
  if canonical_document is not null then new.parsed_data := canonical_document; end if;
  return new;
end
$function$;

drop trigger if exists base_resumes_canonical_document_sync on public.base_resumes;
create trigger base_resumes_canonical_document_sync
before insert or update of resume_version_id, parsed_data on public.base_resumes
for each row execute function public.sync_base_resume_canonical_document();

revoke all on function public.sync_base_resume_canonical_document() from public, anon, authenticated;
grant execute on function public.sync_base_resume_canonical_document() to service_role;

create or replace function public.resume_canonical_json_ready()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from pg_catalog.pg_trigger
    where tgrelid = pg_catalog.to_regclass('public.base_resumes')
      and tgname = 'base_resumes_canonical_document_sync'
      and not tgisinternal
  );
$function$;

revoke all on function public.resume_canonical_json_ready() from public, anon, authenticated;
grant execute on function public.resume_canonical_json_ready() to service_role;

notify pgrst, 'reload schema';
