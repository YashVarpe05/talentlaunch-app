-- Forward-only repair for databases that applied the Profile Sync tables before
-- atomic suggestion decisions were added to the original migration.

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
