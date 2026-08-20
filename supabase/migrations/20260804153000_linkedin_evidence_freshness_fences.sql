-- Bind LinkedIn Coach mutations and checklist delivery to the exact evidence
-- snapshot used by the latest owned analysis. The public v1 functions remain
-- as owner-only implementation details so their validated bodies are reused.

create or replace function public.linkedin_current_analysis_fence(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_latest_analysis_id uuid;
  v_checklist jsonb;
begin
  if p_user_id is null
    or char_length(p_user_id) not between 1 and 256
    or p_analysis_id is null
    or p_expected_fingerprint is null
    or p_expected_fingerprint !~ '^[0-9a-f]{64}$'
  then
    return 'unavailable';
  end if;

  -- The immediate linkedin_audits.user_id foreign key must take a key-share
  -- lock on this parent row for inserts. Holding FOR UPDATE therefore prevents
  -- a newer same-user analysis from appearing between this check and mutation.
  perform 1
  from public.app_users
  where id = p_user_id
  for update;

  if not found then
    return 'unavailable';
  end if;

  select id, checklist
    into v_latest_analysis_id, v_checklist
  from public.linkedin_audits
  where user_id = p_user_id
  order by created_at desc, id desc
  limit 1
  for update;

  if not found then
    return 'unavailable';
  end if;
  if v_latest_analysis_id is distinct from p_analysis_id then
    return 'newer_analysis_exists';
  end if;
  if jsonb_typeof(v_checklist) is distinct from 'object'
    or v_checklist #>> '{evidenceSnapshot,schemaVersion}' is distinct from '1.0'
    or coalesce(v_checklist #>> '{evidenceSnapshot,fingerprint}', '') !~ '^[0-9a-f]{64}$'
  then
    return 'snapshot_missing';
  end if;
  if v_checklist #>> '{evidenceSnapshot,fingerprint}' is distinct from p_expected_fingerprint then
    return 'fingerprint_mismatch';
  end if;
  return 'current';
end;
$function$;

revoke all on function public.linkedin_current_analysis_fence(text, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.update_current_linkedin_analysis_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_progress_kind text,
  p_item_id text,
  p_value text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;
  return public.update_linkedin_analysis_progress(
    p_user_id,
    p_analysis_id,
    p_progress_kind,
    p_item_id,
    p_value
  );
end;
$function$;

revoke all on function public.update_current_linkedin_analysis_progress(text, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_current_linkedin_analysis_progress(text, uuid, text, text, text, text)
  to service_role;

create or replace function public.update_current_linkedin_coach_step_progress(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_step_id text,
  p_decision text,
  p_selection jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;
  return public.update_linkedin_coach_step_progress(
    p_user_id,
    p_analysis_id,
    p_step_id,
    p_decision,
    coalesce(p_selection, '{}'::jsonb)
  );
end;
$function$;

revoke all on function public.update_current_linkedin_coach_step_progress(text, uuid, text, text, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.update_current_linkedin_coach_step_progress(text, uuid, text, text, text, jsonb)
  to service_role;

create or replace function public.claim_current_linkedin_coach_email_delivery(
  p_user_id text,
  p_analysis_id uuid,
  p_expected_fingerprint text,
  p_recipient text,
  p_subject text,
  p_claim_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_fence text;
  v_result jsonb;
begin
  v_fence := public.linkedin_current_analysis_fence(
    p_user_id,
    p_analysis_id,
    p_expected_fingerprint
  );
  if v_fence <> 'current' then
    return jsonb_build_object('status', 'stale', 'reason', v_fence);
  end if;

  v_result := public.claim_linkedin_coach_email_delivery(
    p_user_id,
    p_analysis_id,
    p_recipient,
    p_subject,
    p_claim_token
  );
  if v_result ->> 'status' = 'claimed' then
    update public.notification_deliveries
    set payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object(
          'evidenceFingerprint', p_expected_fingerprint
        ),
        updated_at = clock_timestamp()
    where id = p_analysis_id
      and user_id = p_user_id
      and channel = 'email'
      and status = 'processing'
      and payload ->> 'claimToken' = p_claim_token;
    if not found then
      raise exception using
        errcode = 'P0001',
        message = 'LinkedIn checklist freshness fence could not be persisted.';
    end if;
  end if;
  return v_result;
end;
$function$;

revoke all on function public.claim_current_linkedin_coach_email_delivery(text, uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_current_linkedin_coach_email_delivery(text, uuid, text, text, text, text)
  to service_role;

-- The application now calls only the fenced entry points above. Keeping the
-- validated v1 bodies owner-only lets the wrappers reuse them without leaving
-- a service-role bypass.
revoke execute on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  from service_role;
revoke execute on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  from service_role;
revoke execute on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  from service_role;

notify pgrst, 'reload schema';
