-- Forward-only replacement for LinkedIn Coach selection and checklist-delivery functions.
-- The earlier migration version may already be recorded remotely, so this migration
-- installs the validated current definitions without rewriting migration history.

create or replace function public.update_linkedin_coach_step_progress(
  p_user_id text,
  p_analysis_id uuid,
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
  v_checklist jsonb;
  v_steps jsonb;
  v_step jsonb;
  v_presentation jsonb;
  v_progress jsonb;
  v_progress_value jsonb;
  v_selection jsonb := coalesce(p_selection, '{}'::jsonb);
  v_option_id text;
  v_now timestamptz := clock_timestamp();
begin
  if p_user_id is null
    or p_analysis_id is null
    or p_step_id is null
    or char_length(p_step_id) not between 1 and 120
    or p_step_id !~ '^[A-Za-z0-9._:-]+$'
    or p_decision is null
    or p_decision not in ('add_to_checklist', 'keep_current', 'confirmed')
    or jsonb_typeof(v_selection) is distinct from 'object'
    or octet_length(v_selection::text) > 4096
  then
    return null;
  end if;
  if exists (
    select 1
    from jsonb_object_keys(v_selection) as keys(key)
    where key not in ('optionId', 'skillIds', 'rewriteIds', 'clarificationIds', 'experienceActionIds', 'experienceClarificationIds')
  ) then
    return null;
  end if;

  if v_selection ? 'optionId' then
    if jsonb_typeof(v_selection -> 'optionId') is distinct from 'string' then
      return null;
    end if;
    v_option_id := btrim(v_selection ->> 'optionId');
    if char_length(v_option_id) not between 1 and 120
      or v_option_id !~ '^[A-Za-z0-9._:-]+$'
    then
      return null;
    end if;
    v_selection := jsonb_set(v_selection, '{optionId}', to_jsonb(v_option_id), false);
  end if;

  if v_selection ? 'skillIds' then
    if jsonb_typeof(v_selection -> 'skillIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'skillIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'skillIds') as skills(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 80
          or (item #>> '{}') ~ '[[:cntrl:]]'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'skillIds') as skill_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'rewriteIds' then
    if jsonb_typeof(v_selection -> 'rewriteIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'rewriteIds') > 3
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'rewriteIds') as rewrites(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'rewriteIds') as rewrite_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'clarificationIds' then
    if jsonb_typeof(v_selection -> 'clarificationIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'clarificationIds') > 3
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'clarificationIds') as clarifications(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'clarificationIds') as clarification_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'experienceActionIds' then
    if jsonb_typeof(v_selection -> 'experienceActionIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'experienceActionIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'experienceActionIds') as experience_actions(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as experience_action_values(item)
      )
    then
      return null;
    end if;
  end if;

  if v_selection ? 'experienceClarificationIds' then
    if jsonb_typeof(v_selection -> 'experienceClarificationIds') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_selection -> 'experienceClarificationIds') > 12
      or exists (
        select 1
        from jsonb_array_elements(v_selection -> 'experienceClarificationIds') as experience_clarifications(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      )
      or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as experience_clarification_values(item)
      )
    then
      return null;
    end if;
  end if;

  if coalesce(jsonb_array_length(v_selection -> 'experienceActionIds'), 0)
      + coalesce(jsonb_array_length(v_selection -> 'experienceClarificationIds'), 0) > 12
  then
    return null;
  end if;

  if v_selection ? 'rewriteIds'
    and v_selection ? 'clarificationIds'
    and exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'rewriteIds') as rewrites(item)
      join jsonb_array_elements_text(v_selection -> 'clarificationIds') as clarifications(item)
        on clarifications.item = rewrites.item
    )
  then
    return null;
  end if;

  if v_selection ? 'experienceActionIds'
    and v_selection ? 'experienceClarificationIds'
    and exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as experience_actions(item)
      join jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as experience_clarifications(item)
        on experience_clarifications.item = experience_actions.item
    )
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

  v_steps := v_checklist #> '{intelligence,coach,steps}';
  if jsonb_typeof(v_steps) is distinct from 'array' then
    return null;
  end if;

  select item
    into v_step
  from jsonb_array_elements(v_steps) as steps(item)
  where item ->> 'id' = p_step_id
  limit 1;

  if not found
    or (p_decision = 'confirmed' and v_step ->> 'status' is distinct from 'pass')
  then
    return null;
  end if;

  v_presentation := v_step -> 'presentation';
  if p_decision = 'add_to_checklist'
    and not (case v_presentation ->> 'kind'
      when 'copy-comparison' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or coalesce(btrim(v_presentation ->> 'suggested'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'options') = 'array'
            then jsonb_array_length(v_presentation -> 'options') > 0
          else false
        end
      when 'skills-evidence' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'suggested') = 'array'
            then jsonb_array_length(v_presentation -> 'suggested') > 0
          else false
        end
      when 'rewrite-pairs' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'items') = 'array'
            then jsonb_array_length(v_presentation -> 'items') > 0
          else false
        end
      when 'experience-entries' then case
        when v_presentation ->> 'decisionMode' = 'role-reminders' then
          coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
          or case
            when jsonb_typeof(v_presentation -> 'entries') = 'array'
              then jsonb_array_length(v_presentation -> 'entries') > 0
            else false
          end
        else coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
      end
      when 'recommendation-templates' then case
        when jsonb_typeof(v_presentation -> 'templates') = 'array'
          then jsonb_array_length(v_presentation -> 'templates') > 0
        else false
      end
      when 'media-diagnostic' then true
      else coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
    end)
  then
    return null;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'copy-comparison'
  then
    if jsonb_typeof(v_presentation -> 'options') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'options') > 0
      and (
        v_option_id is null
        or not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'options') as options(item)
          where item ->> 'id' = v_option_id
        )
      )
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'skills-evidence'
  then
    if jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'suggested') > 0
      and coalesce(jsonb_array_length(v_selection -> 'skillIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'rewrite-pairs'
  then
    if jsonb_typeof(v_presentation -> 'items') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'items') > 0
      and coalesce(jsonb_array_length(v_selection -> 'rewriteIds'), 0)
        + coalesce(jsonb_array_length(v_selection -> 'clarificationIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if p_decision = 'add_to_checklist'
    and v_presentation ->> 'kind' = 'experience-entries'
    and v_presentation ->> 'decisionMode' = 'role-reminders'
  then
    if jsonb_typeof(v_presentation -> 'entries') is distinct from 'array' then
      return null;
    end if;
    if jsonb_array_length(v_presentation -> 'entries') > 0
      and coalesce(jsonb_array_length(v_selection -> 'experienceActionIds'), 0)
        + coalesce(jsonb_array_length(v_selection -> 'experienceClarificationIds'), 0) = 0
    then
      return null;
    end if;
  end if;

  if v_option_id is not null and (
    v_presentation ->> 'kind' is distinct from 'copy-comparison'
    or jsonb_typeof(v_presentation -> 'options') is distinct from 'array'
    or not exists (
      select 1
      from jsonb_array_elements(v_presentation -> 'options') as options(item)
      where item ->> 'id' = v_option_id
    )
  ) then
    return null;
  end if;

  if v_selection ? 'skillIds' and (
    v_presentation ->> 'kind' is distinct from 'skills-evidence'
    or jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements(v_selection -> 'skillIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'suggested') as allowed(item)
        where allowed.item = requested.item
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'rewriteIds' and (
    v_presentation ->> 'kind' is distinct from 'rewrite-pairs'
    or jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'rewriteIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'clarificationIds' and (
    v_presentation ->> 'kind' is distinct from 'rewrite-pairs'
    or jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'clarificationIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'experienceActionIds' and (
    v_presentation ->> 'kind' is distinct from 'experience-entries'
    or v_presentation ->> 'decisionMode' is distinct from 'role-reminders'
    or jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceActionIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item ->> 'status' = 'warning'
          and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
      )
    )
  ) then
    return null;
  end if;

  if v_selection ? 'experienceClarificationIds' and (
    v_presentation ->> 'kind' is distinct from 'experience-entries'
    or v_presentation ->> 'decisionMode' is distinct from 'role-reminders'
    or jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
    or exists (
      select 1
      from jsonb_array_elements_text(v_selection -> 'experienceClarificationIds') as requested(item)
      where not exists (
        select 1
        from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
        where allowed.item ->> 'id' = requested.item
          and allowed.item ->> 'status' = 'warning'
          and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
      )
    )
  ) then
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

  if p_decision <> 'add_to_checklist' then
    v_selection := '{}'::jsonb;
  end if;
  v_progress_value := jsonb_build_object(
    'decision', p_decision,
    'updatedAt', v_now
  );
  if v_selection <> '{}'::jsonb then
    v_progress_value := v_progress_value || jsonb_build_object('selection', v_selection);
  end if;

  v_progress := case
    when jsonb_typeof(v_checklist -> 'coachStepProgress') = 'object'
      then v_checklist -> 'coachStepProgress'
    else '{}'::jsonb
  end;
  v_progress := jsonb_set(v_progress, array[p_step_id], v_progress_value, true);
  v_checklist := jsonb_set(v_checklist, array['coachStepProgress'], v_progress, true);

  update public.linkedin_audits
  set checklist = v_checklist
  where id = p_analysis_id
    and user_id = p_user_id;

  return jsonb_build_object('status', 'updated', 'progress', v_progress);
end;
$function$;

revoke all on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.update_linkedin_coach_step_progress(text, uuid, text, text, jsonb)
  to service_role;

-- Refuse checklist delivery unless every decision carries the exact selection required
-- by its frozen report presentation.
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
  v_step jsonb;
  v_presentation jsonb;
  v_selection jsonb;
  v_primary_ids jsonb;
  v_clarification_ids jsonb;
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
  if v_checklist #>> '{intelligence,schemaVersion}' is distinct from '1.1'
    or v_checklist #>> '{intelligence,profile,schemaVersion}' is distinct from '1.1'
  then
    return jsonb_build_object('status', 'incomplete');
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

  for v_step in
    select item
    from jsonb_array_elements(v_steps) as steps(item)
  loop
    continue when v_progress #>> array[v_step ->> 'id', 'decision'] <> 'add_to_checklist';

    v_presentation := v_step -> 'presentation';
    v_selection := coalesce(
      v_progress #> array[v_step ->> 'id', 'selection'],
      '{}'::jsonb
    );

    if not (case v_presentation ->> 'kind'
      when 'copy-comparison' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or coalesce(btrim(v_presentation ->> 'suggested'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'options') = 'array'
            then jsonb_array_length(v_presentation -> 'options') > 0
          else false
        end
      when 'skills-evidence' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'suggested') = 'array'
            then jsonb_array_length(v_presentation -> 'suggested') > 0
          else false
        end
      when 'rewrite-pairs' then
        coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
        or case
          when jsonb_typeof(v_presentation -> 'items') = 'array'
            then jsonb_array_length(v_presentation -> 'items') > 0
          else false
        end
      when 'experience-entries' then case
        when v_presentation ->> 'decisionMode' = 'role-reminders' then
          coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
          or case
            when jsonb_typeof(v_presentation -> 'entries') = 'array'
              then jsonb_array_length(v_presentation -> 'entries') > 0
            else false
          end
        else coalesce(btrim(v_step ->> 'action'), '') <> ''
          or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
      end
      when 'recommendation-templates' then case
        when jsonb_typeof(v_presentation -> 'templates') = 'array'
          then jsonb_array_length(v_presentation -> 'templates') > 0
        else false
      end
      when 'media-diagnostic' then true
      else coalesce(btrim(v_step ->> 'action'), '') <> ''
        or coalesce(btrim(v_step ->> 'suggestion'), '') <> ''
    end)
    then
      return jsonb_build_object('status', 'incomplete');
    end if;

    if v_presentation ->> 'kind' = 'copy-comparison' then
      if jsonb_typeof(v_presentation -> 'options') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key <> 'optionId'
        )
        or (
          v_selection ? 'optionId'
          and jsonb_typeof(v_selection -> 'optionId') is distinct from 'string'
        )
        or (
          jsonb_array_length(v_presentation -> 'options') > 0
          and not (v_selection ? 'optionId')
        )
        or (
          v_selection ? 'optionId'
          and not exists (
            select 1
            from jsonb_array_elements(v_presentation -> 'options') as options(item)
            where item ->> 'id' = v_selection ->> 'optionId'
          )
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'skills-evidence' then
      if jsonb_typeof(v_presentation -> 'suggested') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key <> 'skillIds'
        )
        or (
          v_selection ? 'skillIds'
          and jsonb_typeof(v_selection -> 'skillIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'skillIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 12
        or (
          jsonb_array_length(v_presentation -> 'suggested') > 0
          and jsonb_array_length(v_primary_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 80
          or (item #>> '{}') ~ '[[:cntrl:]]'
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'suggested') as allowed(item)
          where allowed.item = requested.item
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'rewrite-pairs' then
      if jsonb_typeof(v_presentation -> 'items') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key not in ('rewriteIds', 'clarificationIds')
        )
        or (
          v_selection ? 'rewriteIds'
          and jsonb_typeof(v_selection -> 'rewriteIds') is distinct from 'array'
        )
        or (
          v_selection ? 'clarificationIds'
          and jsonb_typeof(v_selection -> 'clarificationIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'rewriteIds', '[]'::jsonb);
      v_clarification_ids := coalesce(v_selection -> 'clarificationIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 3
        or jsonb_array_length(v_clarification_ids) > 3
        or (
          jsonb_array_length(v_presentation -> 'items') > 0
          and jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids || v_clarification_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_clarification_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as primary_items(item)
        join jsonb_array_elements_text(v_clarification_ids) as clarification_items(item)
          on clarification_items.item = primary_items.item
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
        )
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_clarification_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'items') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;

    if v_presentation ->> 'kind' = 'experience-entries'
      and v_presentation ->> 'decisionMode' = 'role-reminders'
    then
      if jsonb_typeof(v_presentation -> 'entries') is distinct from 'array'
        or jsonb_typeof(v_selection) is distinct from 'object'
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
          select 1
          from jsonb_object_keys(v_selection) as keys(key)
          where key not in ('experienceActionIds', 'experienceClarificationIds')
        )
        or (
          v_selection ? 'experienceActionIds'
          and jsonb_typeof(v_selection -> 'experienceActionIds') is distinct from 'array'
        )
        or (
          v_selection ? 'experienceClarificationIds'
          and jsonb_typeof(v_selection -> 'experienceClarificationIds') is distinct from 'array'
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;

      v_primary_ids := coalesce(v_selection -> 'experienceActionIds', '[]'::jsonb);
      v_clarification_ids := coalesce(v_selection -> 'experienceClarificationIds', '[]'::jsonb);
      if jsonb_array_length(v_primary_ids) > 12
        or jsonb_array_length(v_clarification_ids) > 12
        or jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) > 12
        or (
          jsonb_array_length(v_presentation -> 'entries') > 0
          and jsonb_array_length(v_primary_ids) + jsonb_array_length(v_clarification_ids) = 0
        )
      then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_primary_ids || v_clarification_ids) as selected(item)
        where jsonb_typeof(item) is distinct from 'string'
          or char_length(btrim(item #>> '{}')) not between 1 and 120
          or (item #>> '{}') !~ '^[A-Za-z0-9._:-]+$'
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_primary_ids) as selected(item)
      ) or (
        select count(*) <> count(distinct item)
        from jsonb_array_elements_text(v_clarification_ids) as selected(item)
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as primary_items(item)
        join jsonb_array_elements_text(v_clarification_ids) as clarification_items(item)
          on clarification_items.item = primary_items.item
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
      if exists (
        select 1
        from jsonb_array_elements_text(v_primary_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item ->> 'status' = 'warning'
            and allowed.item -> 'requiresClarification' is distinct from 'true'::jsonb
        )
      ) or exists (
        select 1
        from jsonb_array_elements_text(v_clarification_ids) as requested(item)
        where not exists (
          select 1
          from jsonb_array_elements(v_presentation -> 'entries') as allowed(item)
          where allowed.item ->> 'id' = requested.item
            and allowed.item ->> 'status' = 'warning'
            and allowed.item -> 'requiresClarification' is not distinct from 'true'::jsonb
        )
      ) then
        return jsonb_build_object('status', 'incomplete');
      end if;
    end if;
  end loop;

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
