-- Read-only acceptance gate for the 2026-07 Supabase migration recovery.
-- Run only after the four unresolved migrations have been applied to a
-- production-derived staging database. This query performs no writes.

with
required_relations(name) as (
  values
    ('career_memory_settings'),
    ('career_memory_snapshots'),
    ('career_graph_nodes'),
    ('career_graph_edges'),
    ('career_memory_timeline'),
    ('career_goal_versions'),
    ('career_learning_versions'),
    ('career_recommendation_memory'),
    ('career_recommendation_events'),
    ('career_ai_contexts'),
    ('career_memory_audit_log'),
    ('interview_answer_attempts'),
    ('interview_audit_log'),
    ('enterprise_branches'),
    ('enterprise_custom_roles'),
    ('enterprise_teams'),
    ('enterprise_team_members'),
    ('enterprise_invitations'),
    ('enterprise_placement_drives'),
    ('enterprise_drive_participants'),
    ('enterprise_announcements'),
    ('enterprise_api_keys'),
    ('enterprise_backups'),
    ('enterprise_audit_logs')
),
required_columns(relation_name, column_name) as (
  values
    ('resume_interview_sessions', 'application_id'),
    ('resume_interview_sessions', 'resume_version_id'),
    ('resume_interview_sessions', 'resume_variant_id'),
    ('resume_interview_sessions', 'profile_version_id'),
    ('resume_interview_sessions', 'memory_snapshot_id'),
    ('resume_interview_sessions', 'interview_type'),
    ('resume_interview_sessions', 'difficulty'),
    ('resume_interview_sessions', 'company'),
    ('resume_interview_sessions', 'context_snapshot'),
    ('resume_interview_sessions', 'plan'),
    ('resume_interview_sessions', 'readiness'),
    ('resume_interview_sessions', 'metrics'),
    ('resume_interview_sessions', 'source_fingerprint'),
    ('recruiter_organizations', 'organization_type'),
    ('recruiter_organizations', 'logo_url'),
    ('recruiter_organizations', 'custom_domain'),
    ('recruiter_organizations', 'plan'),
    ('recruiter_workspaces', 'workspace_type'),
    ('recruiter_workspaces', 'feature_flags'),
    ('recruiter_workspaces', 'security_policies'),
    ('recruiter_members', 'department_id'),
    ('recruiter_members', 'branch_id'),
    ('recruiter_members', 'custom_role_id'),
    ('recruiter_members', 'enrollment_id'),
    ('recruiter_members', 'graduation_year'),
    ('recruiter_members', 'cohort'),
    ('recruiter_members', 'metadata')
),
required_functions(name) as (
  values
    ('prevent_career_memory_update'),
    ('save_career_memory'),
    ('save_career_goal_version'),
    ('save_career_learning_version'),
    ('review_career_recommendation'),
    ('delete_career_memory'),
    ('prevent_interview_attempt_update'),
    ('record_interview_answer_attempt'),
    ('complete_interview_session'),
    ('log_interview_session_started'),
    ('create_enterprise_workspace'),
    ('accept_enterprise_invitation'),
    ('guard_enterprise_audit_log_update')
),
required_triggers(relation_name, trigger_name) as (
  values
    ('career_memory_snapshots', 'career_memory_snapshots_immutable'),
    ('career_graph_nodes', 'career_graph_nodes_immutable'),
    ('career_graph_edges', 'career_graph_edges_immutable'),
    ('career_memory_timeline', 'career_memory_timeline_immutable'),
    ('career_ai_contexts', 'career_ai_contexts_immutable'),
    ('career_recommendation_events', 'career_recommendation_events_immutable'),
    ('interview_answer_attempts', 'interview_attempt_immutable'),
    ('resume_interview_sessions', 'interview_session_started_audit'),
    ('enterprise_audit_logs', 'enterprise_audit_log_immutable')
),
missing_relations as (
  select coalesce(jsonb_agg(required.name order by required.name), '[]'::jsonb) as value
  from required_relations as required
  where pg_catalog.to_regclass('public.' || required.name) is null
),
missing_columns as (
  select coalesce(
    jsonb_agg(
      required.relation_name || '.' || required.column_name
      order by required.relation_name, required.column_name
    ),
    '[]'::jsonb
  ) as value
  from required_columns as required
  where not exists (
    select 1
    from information_schema.columns as actual
    where actual.table_schema = 'public'
      and actual.table_name = required.relation_name
      and actual.column_name = required.column_name
  )
),
missing_functions as (
  select coalesce(jsonb_agg(required.name order by required.name), '[]'::jsonb) as value
  from required_functions as required
  where not exists (
    select 1
    from pg_catalog.pg_proc as procedure
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname = required.name
  )
),
missing_triggers as (
  select coalesce(
    jsonb_agg(
      required.relation_name || '.' || required.trigger_name
      order by required.relation_name, required.trigger_name
    ),
    '[]'::jsonb
  ) as value
  from required_triggers as required
  where not exists (
    select 1
    from pg_catalog.pg_trigger as actual
    join pg_catalog.pg_class as relation on relation.oid = actual.tgrelid
    join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and relation.relname = required.relation_name
      and actual.tgname = required.trigger_name
      and not actual.tgisinternal
      and actual.tgenabled <> 'D'
  )
),
required_rls_disabled as (
  select coalesce(jsonb_agg(required.name order by required.name), '[]'::jsonb) as value
  from required_relations as required
  join pg_catalog.pg_class as relation on relation.relname = required.name
  join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
  where namespace.nspname = 'public'
    and relation.relkind in ('r', 'p')
    and not relation.relrowsecurity
),
browser_table_privileges as (
  select coalesce(jsonb_agg(required.name order by required.name), '[]'::jsonb) as value
  from required_relations as required
  join pg_catalog.pg_class as relation on relation.relname = required.name
  join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
  where namespace.nspname = 'public'
    and relation.relkind in ('r', 'p')
    and (
      pg_catalog.has_table_privilege('anon', relation.oid, 'SELECT')
      or pg_catalog.has_table_privilege('anon', relation.oid, 'INSERT')
      or pg_catalog.has_table_privilege('anon', relation.oid, 'UPDATE')
      or pg_catalog.has_table_privilege('anon', relation.oid, 'DELETE')
      or pg_catalog.has_table_privilege('authenticated', relation.oid, 'SELECT')
      or pg_catalog.has_table_privilege('authenticated', relation.oid, 'INSERT')
      or pg_catalog.has_table_privilege('authenticated', relation.oid, 'UPDATE')
      or pg_catalog.has_table_privilege('authenticated', relation.oid, 'DELETE')
    )
),
browser_function_execute as (
  select coalesce(
    jsonb_agg(distinct required.name order by required.name),
    '[]'::jsonb
  ) as value
  from required_functions as required
  join pg_catalog.pg_proc as procedure on procedure.proname = required.name
  join pg_catalog.pg_namespace as namespace
    on namespace.oid = procedure.pronamespace
  where namespace.nspname = 'public'
    and (
      pg_catalog.has_function_privilege('anon', procedure.oid, 'EXECUTE')
      or pg_catalog.has_function_privilege('authenticated', procedure.oid, 'EXECUTE')
    )
),
unvalidated_constraints as (
  select coalesce(
    jsonb_agg(
      relation.relname || '.' || constraint_row.conname
      order by relation.relname, constraint_row.conname
    ),
    '[]'::jsonb
  ) as value
  from pg_catalog.pg_constraint as constraint_row
  join pg_catalog.pg_class as relation on relation.oid = constraint_row.conrelid
  join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
  where namespace.nspname = 'public'
    and not constraint_row.convalidated
),
enterprise_trigger as (
  select coalesce(
    (
      select pg_catalog.pg_get_triggerdef(actual.oid, true)
      from pg_catalog.pg_trigger as actual
      where actual.tgrelid = pg_catalog.to_regclass('public.enterprise_audit_logs')
        and actual.tgname = 'enterprise_audit_log_immutable'
        and not actual.tgisinternal
        and actual.tgenabled <> 'D'
      limit 1
    ),
    ''
  ) as definition
),
catalog_gate as (
  select
    jsonb_array_length(missing_relations.value) = 0
    and jsonb_array_length(missing_columns.value) = 0
    and jsonb_array_length(missing_functions.value) = 0
    and jsonb_array_length(missing_triggers.value) = 0
    and jsonb_array_length(required_rls_disabled.value) = 0
    and jsonb_array_length(browser_table_privileges.value) = 0
    and jsonb_array_length(browser_function_execute.value) = 0
    and jsonb_array_length(unvalidated_constraints.value) = 0
    and enterprise_trigger.definition like '%guard_enterprise_audit_log_update%'
    as passed
  from missing_relations
  cross join missing_columns
  cross join missing_functions
  cross join missing_triggers
  cross join required_rls_disabled
  cross join browser_table_privileges
  cross join browser_function_execute
  cross join unvalidated_constraints
  cross join enterprise_trigger
)
select jsonb_build_object(
  'passed', catalog_gate.passed
    and data_checks.ai_orphans = 0
    and data_checks.invalid_upload_expiry = 0
    and data_checks.invalid_oauth_scopes = 0
    and data_checks.completed_tombstones_without_marker = 0,
  'checkedAt', statement_timestamp(),
  'catalog', jsonb_build_object(
    'passed', catalog_gate.passed,
    'missingRelations', missing_relations.value,
    'missingColumns', missing_columns.value,
    'missingFunctions', missing_functions.value,
    'missingTriggers', missing_triggers.value,
    'requiredRlsDisabled', required_rls_disabled.value,
    'browserTablePrivileges', browser_table_privileges.value,
    'browserFunctionExecute', browser_function_execute.value,
    'unvalidatedConstraints', unvalidated_constraints.value,
    'enterpriseAuditTrigger', enterprise_trigger.definition
  ),
  'data', jsonb_build_object(
    'aiOrphans', data_checks.ai_orphans,
    'invalidUploadExpiry', data_checks.invalid_upload_expiry,
    'invalidOauthScopes', data_checks.invalid_oauth_scopes,
    'completedTombstonesWithoutMarker', data_checks.completed_tombstones_without_marker,
    'usersMissingDefaultApplicationStage', data_checks.users_missing_default_stage,
    'newModuleRows', jsonb_build_object(
      'careerMemorySnapshots', data_checks.career_memory_snapshots,
      'interviewAnswerAttempts', data_checks.interview_answer_attempts,
      'enterpriseAuditLogs', data_checks.enterprise_audit_logs
    )
  ),
  'integrityReport', public.database_integrity_report()
) as migration_recovery_verification
from catalog_gate
cross join missing_relations
cross join missing_columns
cross join missing_functions
cross join missing_triggers
cross join required_rls_disabled
cross join browser_table_privileges
cross join browser_function_execute
cross join unvalidated_constraints
cross join enterprise_trigger
cross join lateral (
  select
    (
      (select count(*) from public.ai_request_logs as source
        where source.user_id is not null
          and not exists (
            select 1 from public.app_users as app_user
            where app_user.id = source.user_id
          ))
      + (select count(*) from public.ai_providers as source
        where source.updated_by is not null
          and not exists (
            select 1 from public.app_users as app_user
            where app_user.id = source.updated_by
          ))
      + (select count(*) from public.ai_provider_keys as source
        where source.updated_by is not null
          and not exists (
            select 1 from public.app_users as app_user
            where app_user.id = source.updated_by
          ))
      + (select count(*) from public.ai_models as source
        where source.updated_by is not null
          and not exists (
            select 1 from public.app_users as app_user
            where app_user.id = source.updated_by
          ))
      + (select count(*) from public.ai_feature_routes as source
        where source.updated_by is not null
          and not exists (
            select 1 from public.app_users as app_user
            where app_user.id = source.updated_by
          ))
    ) as ai_orphans,
    (
      select count(*)
      from public.resume_upload_sessions
      where signed_upload_expires_at is null
         or signed_upload_expires_at < expires_at
         or signed_upload_expires_at <= created_at
    ) as invalid_upload_expiry,
    (
      select count(*)
      from public.linkedin_integrations
      where granted_scopes is null
         or not granted_scopes @> array['openid', 'profile']::text[]
         or not granted_scopes <@ array[
           'openid', 'profile', 'w_member_social'
         ]::text[]
    ) as invalid_oauth_scopes,
    (
      select count(*)
      from public.account_deletion_tombstones as tombstone
      where tombstone.status = 'completed'
        and not exists (
          select 1
          from public.completed_account_deletion_markers as marker
          where marker.identity_hash = pg_catalog.encode(
            pg_catalog.sha256(pg_catalog.convert_to(tombstone.user_id, 'UTF8')),
            'hex'
          )
        )
    ) as completed_tombstones_without_marker,
    (
      select count(*)
      from public.app_users as app_user
      where exists (
        select 1
        from pg_catalog.unnest(array[
          'wishlist', 'preparing', 'resume_tailored', 'applied',
          'application_viewed', 'assessment', 'recruiter_call',
          'technical_interview', 'manager_interview', 'hr_interview',
          'offer', 'accepted', 'rejected', 'archived'
        ]) as expected(stage_key)
        where not exists (
          select 1
          from public.application_stages as actual
          where actual.user_id = app_user.id
            and actual.stage_key = expected.stage_key
        )
      )
    ) as users_missing_default_stage,
    (select count(*) from public.career_memory_snapshots)
      as career_memory_snapshots,
    (select count(*) from public.interview_answer_attempts)
      as interview_answer_attempts,
    (select count(*) from public.enterprise_audit_logs)
      as enterprise_audit_logs
) as data_checks;
