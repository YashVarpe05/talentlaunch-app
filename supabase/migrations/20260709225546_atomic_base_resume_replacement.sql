-- Atomically replace the current Base Resume and allocate its next version.
-- Server-only function: the application calls it with the service-role client.

create or replace function public.replace_base_resume(
  p_user_id text,
  p_original_name text,
  p_file_path text,
  p_file_mime text,
  p_file_size integer,
  p_resume_text text,
  p_parsed_data jsonb,
  p_report jsonb,
  p_overall_score numeric,
  p_target_role text,
  p_links jsonb,
  p_github_scan jsonb,
  p_linkedin_scan jsonb
)
returns table (
  id uuid,
  version integer,
  uploaded_at timestamptz,
  file_path text
)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  next_version integer;
  inserted_id uuid;
  inserted_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id, 0));

  select coalesce(max(base.version), 0) + 1
    into next_version
    from public.base_resumes as base
   where base.user_id = p_user_id;

  update public.base_resumes
     set is_current = false,
         updated_at = now()
   where user_id = p_user_id
     and is_current = true;

  insert into public.base_resumes (
    user_id,
    version,
    original_name,
    file_path,
    file_mime,
    file_size,
    resume_text,
    parsed_data,
    report,
    overall_score,
    target_role,
    links,
    github_scan,
    linkedin_scan,
    is_current
  )
  values (
    p_user_id,
    next_version,
    p_original_name,
    p_file_path,
    p_file_mime,
    p_file_size,
    p_resume_text,
    p_parsed_data,
    p_report,
    p_overall_score,
    p_target_role,
    p_links,
    p_github_scan,
    p_linkedin_scan,
    true
  )
  returning base_resumes.id, base_resumes.uploaded_at
       into inserted_id, inserted_at;

  update public.app_users
     set linkedin_url = nullif(p_links #>> '{linkedin,url}', ''),
         github_url = nullif(p_links #>> '{github,url}', ''),
         github_username = nullif(p_links #>> '{github,username}', ''),
         base_resume_version = next_version,
         updated_at = now()
   where app_users.id = p_user_id;

  return query select inserted_id, next_version, inserted_at, p_file_path;
end;
$function$;

revoke all on function public.replace_base_resume(
  text, text, text, text, integer, text, jsonb, jsonb, numeric, text, jsonb, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.replace_base_resume(
  text, text, text, text, integer, text, jsonb, jsonb, numeric, text, jsonb, jsonb, jsonb
) to service_role;

notify pgrst, 'reload schema';
