-- Allow the URL-first LinkedIn Coach to persist an explicitly unverified
-- profile draft generated from the member's canonical Base Resume.

alter table public.linkedin_audits
  drop constraint if exists linkedin_audits_profile_source_check;

alter table public.linkedin_audits
  add constraint linkedin_audits_profile_source_check
  check (
    profile_source is null
    or profile_source in ('manual', 'data_export', 'pdf', 'official_api', 'base_resume_draft')
  );

create or replace function public.update_linkedin_analysis_progress(
  p_user_id text,
  p_analysis_id uuid,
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
  v_checklist jsonb;
  v_items jsonb;
  v_item jsonb;
  v_progress jsonb;
  v_progress_key text;
  v_progress_value jsonb;
  v_now timestamptz := clock_timestamp();
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_progress_kind is null
    or p_progress_kind not in ('coach_step', 'recommendation')
    or p_item_id is null
    or char_length(p_item_id) not between 1 and 120
    or p_item_id !~ '^[A-Za-z0-9._:-]+$'
    or p_value is null
  then
    return null;
  end if;

  select checklist
    into v_checklist
  from public.linkedin_audits
  where id = p_analysis_id
    and user_id = p_user_id
  for update;

  if not found or jsonb_typeof(v_checklist) is distinct from 'object' then
    return null;
  end if;

  if p_progress_kind = 'coach_step' then
    if p_value not in ('add_to_checklist', 'keep_current', 'confirmed') then
      return null;
    end if;
    v_items := v_checklist #> '{intelligence,coach,steps}';
    if jsonb_typeof(v_items) is distinct from 'array' then
      return null;
    end if;
    select item
      into v_item
    from jsonb_array_elements(v_items) as items(item)
    where item ->> 'id' = p_item_id
    limit 1;
    if not found or (p_value = 'confirmed' and v_item ->> 'status' is distinct from 'pass') then
      return null;
    end if;
    if exists (
      select 1
      from public.notification_deliveries
      where id = p_analysis_id
        and user_id = p_user_id
        and channel = 'email'
        and status in ('processing', 'delivered')
    ) then
      return jsonb_build_object('status', 'locked');
    end if;
    v_progress_key := 'coachStepProgress';
    v_progress_value := jsonb_build_object('decision', p_value, 'updatedAt', v_now);
  else
    if p_value not in ('pending', 'applied', 'needs_clarification', 'dismissed') then
      return null;
    end if;
    v_items := v_checklist #> '{intelligence,recommendations}';
    if jsonb_typeof(v_items) is distinct from 'array' then
      return null;
    end if;
    perform 1
    from jsonb_array_elements(v_items) as items(item)
    where item ->> 'id' = p_item_id
    limit 1;
    if not found then
      return null;
    end if;
    v_progress_key := 'recommendationProgress';
    v_progress_value := jsonb_build_object('status', p_value, 'updatedAt', v_now);
  end if;

  v_progress := case
    when jsonb_typeof(v_checklist -> v_progress_key) = 'object'
      then v_checklist -> v_progress_key
    else '{}'::jsonb
  end;
  v_progress := jsonb_set(v_progress, array[p_item_id], v_progress_value, true);
  v_checklist := jsonb_set(v_checklist, array[v_progress_key], v_progress, true);

  update public.linkedin_audits
  set checklist = v_checklist
  where id = p_analysis_id
    and user_id = p_user_id;

  return jsonb_build_object('status', 'updated', 'progress', v_progress);
end;
$function$;

revoke all on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.update_linkedin_analysis_progress(text, uuid, text, text, text)
  to service_role;

create or replace function public.claim_linkedin_coach_email_delivery(
  p_user_id text,
  p_analysis_id uuid,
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
  v_checklist jsonb;
  v_steps jsonb;
  v_progress jsonb;
  v_delivery public.notification_deliveries%rowtype;
  v_now timestamptz := clock_timestamp();
  v_retry_count integer;
  v_payload jsonb;
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_recipient is null
    or char_length(p_recipient) not between 3 and 320
    or p_recipient ~ '[[:cntrl:]]'
    or p_subject is null
    or char_length(p_subject) not between 1 and 200
    or p_subject ~ '[[:cntrl:]]'
    or p_claim_token is null
    or char_length(p_claim_token) <> 36
    or p_claim_token !~ '^[A-Za-z0-9-]+$'
  then
    return null;
  end if;

  select checklist
    into v_checklist
  from public.linkedin_audits
  where id = p_analysis_id
    and user_id = p_user_id
  for update;

  if not found or jsonb_typeof(v_checklist) is distinct from 'object' then
    return jsonb_build_object('status', 'unavailable');
  end if;

  v_steps := v_checklist #> '{intelligence,coach,steps}';
  v_progress := v_checklist -> 'coachStepProgress';
  if jsonb_typeof(v_steps) is distinct from 'array'
    or jsonb_typeof(v_progress) is distinct from 'object'
  then
    return jsonb_build_object('status', 'incomplete');
  end if;
  if jsonb_array_length(v_steps) = 0
    or exists (
      select 1
      from jsonb_array_elements(v_steps) as steps(item)
      where coalesce(item ->> 'id', '') = ''
        or coalesce(v_progress #>> array[item ->> 'id', 'decision'], '') not in (
          'add_to_checklist',
          'keep_current',
          'confirmed'
        )
        or (
          v_progress #>> array[item ->> 'id', 'decision'] = 'confirmed'
          and item ->> 'status' is distinct from 'pass'
        )
    )
  then
    return jsonb_build_object('status', 'incomplete');
  end if;

  v_payload := jsonb_build_object(
    'kind', 'linkedin_coach_checklist',
    'analysisId', p_analysis_id::text,
    'subject', p_subject,
    'claimToken', p_claim_token
  );

  select *
    into v_delivery
  from public.notification_deliveries
  where id = p_analysis_id
  for update;

  if not found then
    insert into public.notification_deliveries (
      id,
      user_id,
      channel,
      recipient,
      scheduled_for,
      status,
      payload
    )
    values (
      p_analysis_id,
      p_user_id,
      'email',
      p_recipient,
      v_now,
      'processing',
      v_payload
    );
    return jsonb_build_object(
      'status', 'claimed',
      'retryCount', 0,
      'checklist', v_checklist
    );
  end if;

  if v_delivery.user_id is distinct from p_user_id
    or v_delivery.channel is distinct from 'email'
  then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if v_delivery.status = 'delivered' then
    return jsonb_build_object(
      'status', 'delivered',
      'sentAt', v_delivery.sent_at,
      'recipient', v_delivery.recipient
    );
  end if;

  if v_delivery.status = 'processing'
    and coalesce(v_delivery.delivery_result, '') like 'provider_attempt_started:%'
  then
    return jsonb_build_object('status', 'indeterminate');
  end if;

  if v_delivery.status = 'processing'
    and v_delivery.updated_at > v_now - interval '2 minutes'
  then
    return jsonb_build_object('status', 'processing');
  end if;

  if v_delivery.retry_count >= 20 then
    return jsonb_build_object('status', 'exhausted');
  end if;

  v_retry_count := v_delivery.retry_count + 1;
  update public.notification_deliveries
  set status = 'processing',
      recipient = p_recipient,
      scheduled_for = v_now,
      retry_count = v_retry_count,
      delivery_result = null,
      provider_message_id = null,
      payload = v_payload,
      sent_at = null,
      updated_at = v_now
  where id = p_analysis_id;

  return jsonb_build_object(
    'status', 'claimed',
    'retryCount', v_retry_count,
    'checklist', v_checklist
  );
end;
$function$;

revoke all on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_linkedin_coach_email_delivery(text, uuid, text, text, text)
  to service_role;

notify pgrst, 'reload schema';
